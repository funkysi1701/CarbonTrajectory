// Home Assistant Energy CSV columns are UTC interval starts. Manual times are UK wall times.
const hour = 3600000;
const london = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export const ukTime = instant => london.format(instant).replace(' ', 'T');
const round = n => Math.round(n * 1e9) / 1e9;

export function ukInstant(local) {
  const utc = Date.parse(local + ':00Z');
  if (!Number.isFinite(utc)) throw Error('Enter a date and time for both readings.');
  // A UK wall time can occur twice in October or never in March. Never guess a boundary.
  const matches = [utc, utc - hour].filter(t => ukTime(t) === local);
  if (matches.length !== 1) throw Error('Check the UK clock change. Choose a boundary outside the skipped or repeated hour.');
  return matches[0];
}

export function monthWindow(month) {
  const date = new Date(month + '-01T00:00Z');
  if (!Number.isFinite(date.getTime())) throw Error('Choose a whole month.');
  date.setUTCMonth(date.getUTCMonth() + 1);
  return { start: month + '-01T00:00', end: date.toISOString().slice(0, 10) + 'T00:00' };
}

function energy(raw) {
  if (!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(raw).trim())) return null;
  return Number.isFinite(Number(raw)) ? Number(raw) : null;
}

// Read only physical device energy and purchased grid electricity. Ignore power, costs,
// exports and derived totals. Entity names are used only in the temporary row picker.
export function readEnergy(csv) {
  const lines = csv.trim().split(/\r?\n/);
  const [id, type, unit, ...headers] = lines.shift().split(',');
  if (id !== 'entity_id' || type !== 'type' || unit !== 'unit' || headers.length < 2)
    throw Error('Choose a Home Assistant Energy CSV with at least two interval starts, or enter readings manually.');
  const times = headers.map(value => {
    const time = Date.parse(value);
    if (!/^\d{4}-\d\d-\d\dT\d\d:00:00(?:\.000)?Z$/.test(value) || !Number.isFinite(time) ||
        new Date(time).toISOString().slice(0, 13) !== value.slice(0, 13))
      throw Error('Expected hourly or daily UTC timestamps from Home Assistant Energy.');
    return time;
  });
  const steps = times.slice(1).map((t, i) => t - times[i]);
  if (steps.some(s => s <= 0)) throw Error('Duplicate or unordered times. Download the period again.');
  const daily = times.every(t => ukTime(t).endsWith('T00:00'));
  if (!daily && !steps.includes(hour)) throw Error('Cannot confirm hourly coverage. Use start and end counter readings.');
  const rows = [];
  for (const line of lines) {
    const [entity, kind, unit, ...values] = line.split(',');
    if (!['device_consumption', 'grid_consumption'].includes(kind) || !['Wh', 'kWh'].includes(unit)) continue;
    if (values.length !== times.length) throw Error('Incomplete CSV row. Download the period again.');
    const samples = new Map(times.map((t, i) => {
      const value = energy(values[i]);
      return [t, value == null ? null : value / (unit === 'Wh' ? 1000 : 1)];
    }));
    rows.push({ entity, kind: kind === 'device_consumption' ? 'device' : 'grid', unit, daily, samples });
  }
  if (!rows.length) throw Error('No device or grid import in Wh or kWh. Use energy readings, not instantaneous watts.');
  return rows;
}

function intervals(row, start, end) {
  if (row.daily && row.kind === 'device')
    throw Error('Daily totals cannot show idle use. Take start and end kWh counter readings for the idle window.');
  if (start % hour || end % hour) throw Error('Use whole hours for this file or enter exact counter readings.');
  let total = 0, expected = 0, covered = 0, firstGap;
  for (let t = start; t < end; t += hour) {
    if (row.daily && !ukTime(t).endsWith('T00:00')) continue;
    expected++;
    const value = row.samples.get(t);
    if (value == null) {
      firstGap ??= ukTime(t);
      continue;
    }
    total += value;
    covered++;
  }
  return { total, covered, expected, firstGap };
}

export function previewMeasurement(input, row, now = Date.now()) {
  const kind = row?.kind ?? input.kind;
  const { start, end } = kind === 'grid' ? monthWindow(input.month) : input;
  const from = ukInstant(start), until = ukInstant(end);
  if (until <= from) throw Error('Choose an end after the start, using the following date for an overnight window.');
  if (until > now) throw Error('This period has not finished. Wait for the final readings.');
  const device = kind === 'grid' ? 'Grid import' : input.device?.trim();
  if (!device) throw Error('Give the device a short household label.');
  let source, total, covered, expected, firstGap;
  if (row) {
    source = 'Home Assistant Energy · ' + (row.daily ? 'daily' : 'hourly') + ' ' + row.unit;
    ({ total, covered, expected, firstGap } = intervals(row, from, until));
  } else if (input.method === 'counter') {
    const first = energy(input.first), last = energy(input.last);
    if (first == null || last == null) throw Error('Read the kWh counter at both boundaries. Repeat if a reading is missing or unavailable.');
    if (last < first) throw Error('The counter fell or reset. Repeat with an uninterrupted counter.');
    total = last - first;
    source = 'Manual · kWh counter';
    covered = expected = 2;
  } else if (input.method === 'total') {
    total = energy(input.total);
    if (total == null) throw Error('Enter the measured energy for the full period in kWh.');
    source = 'Manual · energy total';
    covered = expected = 1;
  } else throw Error('Select a meter reading or a supported Energy series.');
  if (!Number.isFinite(round(total))) throw Error('Check the energy readings and units.');
  const coverage = { covered, expected };
  const hours = (until - from) / hour;
  const problem = firstGap ? `Missing or invalid interval at ${firstGap.replace('T', ' ')} UK time. Wait for late data or repeat the measurement.` :
    !input.verified ? 'Check that the meter was available, current and uninterrupted. Repeat stale, reset or uncertain readings.' : '';
  return { kind, device, start, end, hours, source, coverage, kwh: problem ? null : round(total), problem };
}

export function sameObservation(a, b) {
  return a.kind === b.kind && a.device.toLowerCase() === b.device.toLowerCase() &&
    a.start === b.start && a.end === b.end;
}

export function saveObservation(observations, observation) {
  if (observation.problem || !Number.isFinite(observation.kwh) ||
      observation.coverage.covered !== observation.coverage.expected)
    throw Error('Only verified, complete measurements can be saved.');
  return [observation, ...observations.filter(o => !sameObservation(o, observation))]
    .sort((a, b) => b.start.localeCompare(a.start));
}

export function reconcile(observation, history) {
  if (observation.kind !== 'grid') throw Error('Only grid imports can be reconciled with a bill.');
  const line = history.get(observation.start.slice(0, 10))?.lines.find(l => l.category === 'electricity');
  if (!line || line.unit !== 'kWh' || line.coverage || observation.kwh == null)
    return 'Waiting for complete electricity readings for this month.';
  const delta = round(observation.kwh - line.quantity);
  return delta === 0 ? 'Matches the ledger.' :
    `Review · ${Math.abs(delta)} kWh ${delta > 0 ? 'above' : 'below'} the ledger (${line.quantity} kWh). Check dates, meter coverage and late data.`;
}

export function trialReduction(observation, remaining, windows) {
  if (observation.kind !== 'device' || observation.problem || !Number.isFinite(observation.kwh) ||
      observation.coverage.covered !== observation.coverage.expected || !Number.isFinite(remaining) ||
      remaining < 0 || remaining >= observation.kwh || !Number.isSafeInteger(windows) || windows < 1)
    throw Error('Use a positive number of comparable windows and a remaining kWh value below the measured use.');
  return round((observation.kwh - remaining) * windows);
}
