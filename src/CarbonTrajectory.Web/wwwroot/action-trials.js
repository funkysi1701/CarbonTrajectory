import { heatingIntensity, ukHdd } from './weather.js';
import { trialReduction } from './energy.js';
import { firstReport } from './goals.js';

export const routines = {
  electricity: {
    title: 'Put screens to sleep',
    step: 'Enable sleep after work on agreed days.',
    measure: 'Read the device’s kWh counter before and after an idle window, then repeat with sleep enabled.',
    check: 'Compare the same idle hours on similar workdays. A different routine can change consumption.',
  },
  gas: {
    title: 'Adjust the heating timer',
    step: 'Check when the house is empty and trial a shorter heating schedule that keeps everyone comfortable.',
    measure: 'Note the timer, unoccupied hours and comfort. Record complete billed gas and estimate daily hot water and cooking use.',
    check: 'Compare heating kWh per heating degree day (HDD). Weather and non-heating gas use affect the estimate.',
  },
  driving: {
    title: 'Walk or cycle a return trip',
    step: 'Choose a recurring return trip and schedule the first walk or cycle.',
    measure: 'Log the return distance and possible days. Record litres and mileage for the same car and month.',
    check: 'Log trips actually replaced and check the next mileage and fuel record. Short trips may use more fuel per mile.',
  },
};

const lineFor = (s, category) => s?.lines.find(l => l.category === category);
const positiveCount = n => Number.isSafeInteger(n) && n > 0;
const daysIn = month => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
const round = n => Math.round(n * 1e9) / 1e9;

export function weatherFor(month, weather) {
  return weather.local ? { source: 'Local', hdd: weather.local[month] ?? null } :
    { source: 'UK', hdd: ukHdd(month) };
}

export function sources(statement) {
  return Object.keys(routines).map(category => ({ category, line: lineFor(statement, category) }))
    .sort((a, b) => (b.line?.kg ?? -1) - (a.line?.kg ?? -1));
}

// Each action is independent and uses one reference month. The ledger computes
// emissions and net savings using its existing decimal arithmetic and factor edition.
export function assess(category, statement, inputs, weather) {
  const line = lineFor(statement, category);
  let quantity, unit = 'kWh', evidence;
  const missing = problem => ({ category, inputs, problem, evidence });
  if (!line || line.coverage) return missing(category === 'driving' ? 'Add driving records.' :
    'Add a complete ' + (category === 'gas' ? 'gas' : 'electricity') + ' bill in kWh.');
  const month = statement.usage.month;
  if (category === 'electricity') {
    const { observation, remaining, count } = inputs;
    if (!observation) return missing('Measure an idle window in Ledger and select it here.');
    if (observation.hours > 24) return missing('Measure a single idle window of at most 24 hours.');
    if (remaining == null || !positiveCount(count))
      return missing('Enter the expected sleep use and number of comparable days.');
    if (count > daysIn(month)) return missing('Use at most one comparable window per day of the reference month.');
    try {
      quantity = trialReduction(observation, remaining, count);
    } catch (error) {
      return missing(error.message);
    }
  } else if (category === 'driving') {
    const { miles, petrol } = statement.usage;
    if (!(miles > 0 && petrol > 0)) return missing('Record positive mileage and litres together for this car.');
    if (!(inputs.distance > 0) || !positiveCount(inputs.count))
      return missing('Enter miles per return trip and how many trips you could replace.');
    unit = 'miles';
    quantity = round(inputs.distance * inputs.count);
    if (quantity > miles) return missing('Planned trips exceed the recorded mileage. Check distance and frequency.');
    evidence = { miles, petrol, purchased: statement.usage.purchasedFuel, estimatedMiles: statement.usage.milesOrigin?.estimated };
  } else {
    const { other, target, comparable } = inputs;
    const { hdd, source } = weatherFor(month, weather);
    evidence = { hdd, source };
    if (!(hdd > 0)) return missing('Add complete local temperatures in Overview or choose a month with heating degree days.');
    if (other == null || target == null || !comparable)
      return missing('A heating estimate needs non-heating usage and a comparable trial at a comfortable schedule.');
    const intensity = heatingIntensity(line.quantity, month, hdd, other);
    if (intensity == null || !(target >= 0 && target < intensity))
      return missing('The readings do not support a reduction in heating per degree day.');
    evidence = { hdd, source, intensity };
    quantity = round((intensity - target) * hdd);
  }
  if (!(quantity > 0) || (unit === 'kWh' && quantity > line.quantity))
    return missing('Check the assumptions against the recorded usage for this month.');
  const { upfront, extraMonthly, difficulty } = inputs;
  return { category, inputs, evidence, change: { category, upfront, extraMonthly, difficulty, quantity, unit } };
}

export async function shortlist(statement, preferences, weather, calculate) {
  const { budget } = preferences;
  const ranked = [], measure = [], excluded = [];
  const candidates = [];
  for (const { category } of sources(statement)) {
    const inputs = preferences[category];
    if (inputs.status !== 'Consider' || inputs.upfront > budget) {
      excluded.push({ category, reason: inputs.status === 'Consider' ? 'Over budget' : inputs.status, inputs });
      continue;
    }
    const action = assess(category, statement, inputs, weather);
    if (action.problem) measure.push(action);
    else candidates.push(action);
  }
  if (candidates.length) {
    const { comparison } = await calculate([statement.usage], {
      budget, end: statement.usage.month, changes: candidates.map(a => a.change),
    });
    for (const option of comparison.options) {
      const action = candidates.find(a => a.category === option.change.category);
      const before = lineFor(statement, action.category);
      const after = option.after.activities.find(a => a.category === action.category);
      ranked.push({ ...action, option, avoided: round(before.quantity - after.quantity),
        share: 100 * option.reductionKg / statement.kg });
    }
    ranked.sort((a, b) => b.option.reductionKg - a.option.reductionKg);
  }
  return { ranked, measure, excluded };
}

export function snapshot(action, baseline, month, budget, commitment) {
  const { option, ...saved } = action;
  return {
    month, months: 1, budget, baseline, period: baseline ? [baseline] : [],
    option: option ?? null, startDate: commitment.startDate,
    action: { ...saved, ...commitment }, logs: [], reviews: [],
  };
}

export function matchesWindow(base, observed) {
  return observed.kind === 'device' && !observed.problem && Number.isFinite(observed.kwh) &&
    observed.coverage.covered === observed.coverage.expected &&
    base.device.toLowerCase() === observed.device.toLowerCase() && observed.start >= base.end &&
    base.start.slice(11) === observed.start.slice(11) && base.end.slice(11) === observed.end.slice(11) &&
    base.hours === observed.hours;
}

export function logDay(plan, log, today) {
  if (log.date < plan.startDate || log.date > today) throw Error('Choose a trial date through today.');
  const { category, inputs } = plan.action;
  if (log.status === 'Done' && category === 'driving' && !positiveCount(log.trips))
    throw Error('Enter the number of return trips actually replaced.');
  if (log.window && (!inputs.observation || log.status !== 'Done' || log.window.start.slice(0, 10) !== log.date ||
      !matchesWindow(inputs.observation, log.window))) throw Error('Select a comparable measurement for the logged day.');
  return { ...plan, logs: [...plan.logs.filter(l => l.date !== log.date), log].sort((a, b) => a.date.localeCompare(b.date)) };
}

// Compare only logged, equivalent opportunities. A skipped day or a missing
// measurement is never evidence of zero energy use.
export function trialProgress(plan) {
  const { inputs, category } = plan.action;
  const done = plan.logs.filter(l => l.status === 'Done');
  const result = { done: done.length, skipped: plan.logs.filter(l => l.status === 'Skipped').length,
    changed: plan.logs.filter(l => l.status === 'Different routine').length };
  if (category === 'electricity' && inputs.observation) {
    const windows = done.map(l => l.window).filter(w => w && matchesWindow(inputs.observation, w));
    const matched = windows.length;
    const baseline = inputs.observation.kwh;
    return { ...result, matched, missing: done.length - matched,
      unreported: plan.option ? Math.max(0, inputs.count - plan.logs.length) : null,
      predicted: matched && plan.option ? round((baseline - inputs.remaining) * matched) : null,
      observed: matched ? round(windows.reduce((n, w) => n + baseline - w.kwh, 0)) : null };
  }
  if (category === 'driving') {
    const trips = done.reduce((n, l) => n + l.trips, 0);
    return { ...result, trips, miles: inputs.distance ? round(trips * inputs.distance) : null };
  }
  return result;
}

export function monthlyReview(plan, history, weather, month) {
  const { category, inputs, evidence } = plan.action;
  const start = firstReport(plan.startDate);
  if (month < start || month <= plan.month)
    return { gap: 'Select a full month after the baseline and trial start to check the whole household.' };
  const baseline = lineFor(plan.baseline, category);
  const statement = history.get(month);
  const line = lineFor(statement, category);
  if (!line || line.coverage) return { gap: 'Missing or incomplete monthly reading.' };
  if (!baseline || baseline.coverage || baseline.unit !== line.unit)
    return { gap: 'No comparable baseline in the same unit.' };
  const flags = [];
  if (line.unitPrice == null || baseline.unitPrice == null) flags.push('Price unknown');
  else if (line.unitPrice !== baseline.unitPrice) flags.push('Unit price changed');
  if (line.factor !== baseline.factor || statement.factors.year !== plan.baseline.factors.year ||
      statement.factors.version !== plan.baseline.factors.version) flags.push('Factor or edition changed');
  if (line.estimated || baseline.estimated) flags.push('Includes estimates');
  const result = { flags, unit: line.unit, actual: line.quantity, baseline: baseline.quantity };
  if (plan.option) result.target = baseline.quantity - plan.action.avoided;
  if (category === 'gas') {
    const { hdd, source } = weatherFor(month, weather);
    const before = evidence ?? {};
    const intensity = heatingIntensity(line.quantity, month, hdd, inputs.other);
    const original = before.intensity ?? heatingIntensity(baseline.quantity, plan.month, before.hdd, inputs.other);
    if (hdd !== before.hdd) flags.push('Heating degree days changed');
    if (source !== before.source || original == null || intensity == null)
      flags.push('Need matching weather data and non-heating use');
    else {
      result.heating = { original, intensity, observed: round((original - intensity) * hdd),
        predicted: plan.option ? round((original - inputs.target) * hdd) : null };
    }
  }
  return result;
}
