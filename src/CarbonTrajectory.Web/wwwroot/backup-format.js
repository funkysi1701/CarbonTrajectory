import { ukInstant, ukTime } from './energy.js';
import { matchesWindow } from './action-trials.js';

// Only these fields can cross the file boundary. Apply the same rules in both
// directions, including nested snapshots that are rendered without recalculation.
const object = v => v != null && typeof v === 'object' && !Array.isArray(v);
const shape = (fields, check = () => true) => v => object(v) &&
  Object.keys(v).every(k => Object.hasOwn(fields, k)) &&
  Object.entries(fields).every(([k, valid]) => valid(v[k])) && check(v);
const optional = valid => v => v === undefined || valid(v);
const maybe = valid => v => v == null || valid(v);
const one = (...values) => v => values.includes(v);
const list = (valid, max = Infinity) => v => Array.isArray(v) && v.length <= max && v.every(valid);
const distinct = (items, key) => new Set(items.map(key)).size === items.length;
const bool = v => typeof v === 'boolean';
const text = v => typeof v === 'string';
const number = Number.isFinite;
const range = (min, max) => v => number(v) && v >= min && v <= max;
const amount = range(0, 1000000);
const positive = v => number(v) && v > 0;
const count = v => Number.isSafeInteger(v) && v >= 0;
const date = v => text(v) && /^\d{4}-\d\d-\d\d$/.test(v) && v >= '1900-01-01' &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const month = v => date(v) && v.endsWith('-01');
const category = one('electricity', 'gas', 'driving');
const unit = one('kWh', 'miles', 'litres');
const difficulty = one('Unspecified', 'Easy', 'Moderate', 'Hard');
const coverage = shape({ covered: count, expected: count }, c => c.expected > 0 && c.covered <= c.expected);
const origin = shape({
  source: one('Manual', 'Bill', 'Meter', 'Fuel log', 'Receipts', 'Odometer', 'Trip log', 'Demo', 'Octopus', 'Unknown'),
  estimated: bool,
});
const usage = shape({
  month, electricity: maybe(amount), gas: maybe(amount), petrol: maybe(amount), miles: maybe(amount),
  electricityPrice: maybe(range(-10000, 10000)), gasPrice: maybe(range(0, 10000)), petrolPrice: maybe(range(0, 10000)),
  electricityOrigin: maybe(origin), gasOrigin: maybe(origin), petrolOrigin: maybe(origin), milesOrigin: maybe(origin),
  vehicle: maybe(shape({ type: one('Car'), fuel: one('Petrol') })),
  estimated: optional(bool), purchasedFuel: optional(bool), gasCalorificValue: maybe(range(30, 50)),
  electricityCoverage: maybe(coverage), gasCoverage: maybe(coverage),
  octopusElectricity: optional(bool), octopusGas: optional(bool),
}, u => [u.electricity, u.gas, u.petrol, u.miles].some(number) && !(u.petrol === 0 && u.miles > 0) &&
  (!u.electricityCoverage || u.electricity != null) && (!u.gasCoverage || u.gas != null));

const factors = shape({
  year: count, version: v => text(v) && /^\d+(\.\d+)*$/.test(v),
  electricity: number, gas: number, petrol: number, miles: number,
  rows: maybe(shape({ electricity: count, gas: count, petrol: count, miles: count })),
  worksheet: optional(one('Factors by Category')), source: text,
}, f => f.source === 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-' + f.year);
const activity = { category, unit, quantity: number, kg: number, cost: maybe(number), estimated: bool };
const validUnit = a => a.category === 'driving' ? a.unit !== 'kWh' : a.unit === 'kWh';
const line = shape({
  ...activity, unitPrice: maybe(number), factor: number, coverage: maybe(coverage),
  factorValue: optional(v => text(v) && /^\d+(\.\d+)?$/.test(v)),
}, validUnit);
const statement = shape({
  usage, factors, lines: list(line, 3), kg: number, cost: maybe(number), fallback: bool, incomplete: optional(bool),
}, s => s.lines.length > 0 && distinct(s.lines, l => l.category) && s.lines.every(l => {
  const key = l.category !== 'driving' ? l.category : s.usage.petrol == null ? 'miles' : 'petrol';
  return l.quantity === s.usage[key] && l.factor === s.factors[key] &&
    (l.category !== 'driving' || l.unit === (key === 'petrol' ? 'litres' : 'miles'));
}));

const change = shape({
  category, percent: maybe(range(0, 100)), quantity: maybe(positive), unit: maybe(unit),
  upfront: amount, extraMonthly: amount, difficulty: optional(difficulty),
  estimate: maybe(shape({ quantity: positive, miles: maybe(range(0, 12000000)) })),
}, c => c.percent != null ? c.percent > 0 && c.quantity == null && c.unit == null :
  c.quantity != null && c.unit != null && validUnit(c));
const option = shape({
  change, affordable: bool, reductionKg: number, netSavings: maybe(number), paybackMonths: maybe(number),
  firstYearBenefit: maybe(number), effectivePercent: optional(range(0, 100)),
  after: optional(shape({
    activities: list(shape({ ...activity, miles: maybe(number) }, validUnit), 3), kg: number, cost: maybe(number),
  })),
}, o => o.effectivePercent != null || o.change.percent != null);

const localTime = v => text(v) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v);
const observation = shape({
  kind: one('device', 'grid'), device: text, start: localTime, end: localTime,
  hours: positive, kwh: number, coverage, problem: one(''),
  source: v => text(v) && /^(Manual · (kWh counter|energy total)|Home Assistant Energy · (daily|hourly) (kWh|Wh))$/.test(v),
}, o => o.device.trim() && o.kwh >= 0 && o.coverage.covered === o.coverage.expected &&
  (ukInstant(o.end) - ukInstant(o.start)) / 3600000 === o.hours);
const trial = shape({ observation, remaining: amount, windows: count },
  t => t.windows > 0 && t.remaining < t.observation.kwh);
const inputs = shape({
  status: one('Consider', 'Already done', 'Impractical', 'Skip', 'Dismissed'), reason: text, difficulty,
  upfront: maybe(amount), extraMonthly: maybe(amount), remaining: maybe(amount), count: maybe(amount),
  other: maybe(amount), target: maybe(amount), comparable: optional(bool), distance: maybe(amount),
  trip: optional(text), deviceKey: optional(text), observation: optional(observation),
});
const preferences = shape({ month, budget: amount, electricity: inputs, driving: inputs, gas: inputs });
const evidence = shape({
  hdd: maybe(number), source: optional(one('Local', 'UK')), intensity: optional(number),
  miles: optional(positive), petrol: optional(positive), purchased: optional(bool), estimatedMiles: optional(bool),
});
const action = shape({
  category, inputs, evidence: optional(evidence), change: optional(change), problem: optional(text),
  share: optional(number), avoided: optional(number), step: text, schedule: text, startDate: date, reviewDate: date,
}, a => a.reviewDate > a.startDate && number(a.inputs.upfront) && number(a.inputs.extraMonthly));
const log = shape({
  date, status: one('Done', 'Skipped', 'Different routine'), notes: text,
  window: optional(observation), trips: optional(count),
});
const review = shape({
  date, month, decision: one('Keep', 'Adapt', 'Stop', 'Try another'), notes: text,
  stats: shape({ done: count, skipped: count, changed: count, trips: optional(count), miles: maybe(number),
    matched: optional(count), missing: optional(count), unreported: maybe(count), predicted: maybe(number), observed: maybe(number) }),
  report: v => shape({ gap: text })(v) || shape({
    flags: list(text), unit, actual: number, baseline: number, target: optional(number),
    heating: optional(shape({ original: number, intensity: number, predicted: maybe(number), observed: number })),
  })(v),
});

function validPlan(p) {
  const { option, action, baseline, period } = p;
  if (!action && !option) return false;
  if (baseline && baseline.usage.month !== p.month) return false;
  if (period && !distinct(period, s => s.usage.month)) return false;
  if (option) {
    const c = option.change.category;
    const valid = s => s.lines.some(l => l.category === c && !l.coverage);
    if (!baseline || !valid(baseline) || (period && !period.every(valid))) return false;
    if (p.trial && c !== 'electricity') return false;
  }
  if (!action) return !p.logs && !p.reviews;
  if (p.startDate !== action.startDate || !p.logs || !p.reviews || !distinct(p.logs, l => l.date)) return false;
  const { inputs, category, evidence } = action;
  for (const l of p.logs) {
    if (l.date < p.startDate) return false;
    if (l.status === 'Done' && category === 'driving' && !(l.trips > 0)) return false;
    if (l.window && (l.status !== 'Done' || !inputs.observation || l.window.start.slice(0, 10) !== l.date ||
        !matchesWindow(inputs.observation, l.window))) return false;
  }
  if (!option) return !!action.problem;
  if (category !== option.change.category || category !== action.change?.category ||
      !number(action.share) || !number(action.avoided)) return false;
  if (category === 'gas') return positive(evidence?.hdd) && number(evidence.intensity) &&
    number(inputs.other) && number(inputs.target) && inputs.comparable;
  if (!count(inputs.count) || !inputs.count) return false;
  return category === 'electricity' ? inputs.observation?.kind === 'device' && number(inputs.remaining) :
    positive(inputs.distance) && positive(evidence?.petrol) && positive(evidence?.miles);
}

const plan = shape({
  month, months: one(1, 12), startDate: optional(date), budget: amount,
  baseline: optional(statement), period: optional(list(statement, 12)), option: maybe(option),
  trial: optional(trial), action: optional(action), logs: optional(list(log)), reviews: optional(list(review)),
}, validPlan);
const weather = shape({
  other: maybe(v => number(v) && v >= 0),
  local: optional(v => object(v) && Object.entries(v).every(([m, hdd]) => month(m) && number(hdd) && hdd >= 0)),
});

export const units = Object.freeze({
  electricity: 'kWh', gas: 'kWh', petrol: 'litres', miles: 'miles', currency: 'GBP',
  emissions: 'kg CO2e', deviceEnergy: 'kWh', weather: 'HDD', timeZone: 'Europe/London',
});

const envelope = shape({
  format: one('Carbon Trajectory'), version: one(1), household: one('home', 'demo'),
  exportedAt: v => text(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v,
  units: shape(Object.fromEntries(Object.entries(units).map(([key, value]) => [key, one(value)]))),
  book: shape({ entries: Array.isArray, plans: Array.isArray, actionPreferences: optional(preferences) }),
  measurements: Array.isArray, weather,
});

export function validateBackup(file, household) {
  if (file?.format !== 'Carbon Trajectory' || file.version !== 1)
    throw Error('Choose a Carbon Trajectory version 1 backup.');
  if (!envelope(file)) throw Error('Check the backup structure, units, preferences and weather settings.');
  if (file.household !== household)
    throw Error('Switch to ' + (file.household === 'home' ? 'My household' : 'Demo household') + ' to restore this backup.');
  const { entries, plans } = file.book;
  const latest = ukTime(Date.now()).slice(0, 7) + '-01';
  if (entries.length > 1200 || !entries.every(u => usage(u) && u.month <= latest) || !distinct(entries, u => u.month))
    throw Error('Expected valid usage for up to 1,200 distinct months.');
  if (!plans.every(plan)) throw Error('A saved plan, prediction or review is invalid.');
  if (!file.measurements.every(observation) ||
      !distinct(file.measurements, o => JSON.stringify([o.kind, o.device.toLowerCase(), o.start, o.end])))
    throw Error('Check for invalid or duplicate device or grid measurements.');
  return file;
}
