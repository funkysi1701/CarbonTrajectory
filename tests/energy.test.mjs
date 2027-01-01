import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  monthWindow, previewMeasurement, readEnergy, reconcile, saveObservation, trialReduction, ukInstant, ukTime,
} from '../src/CarbonTrajectory.Web/wwwroot/energy.js';
import { savedTrial } from '../src/CarbonTrajectory.Web/wwwroot/evidence.js';

const csv = readFileSync(new URL('./fixtures/energy-fictional.csv', import.meta.url), 'utf8');
const idle = { kind: 'device', device: 'Office screens', start: '2026-01-05T18:00', end: '2026-01-05T21:00', verified: true };
const counter = { ...idle, method: 'counter', first: '41.2', last: '41.5' };
const month = '2026-01';
const grid = { month, kind: 'grid', method: 'total', total: '200', verified: true };

test('Energy export uses interval changes, converts Wh and keeps identifiers out of the observation', () => {
  const [screens, lamp, mains] = readEnergy(csv);
  assert.equal(mains.kind, 'grid');
  const reading = previewMeasurement(idle, screens);
  assert.equal(reading.hours, 3);
  assert.deepEqual(reading.coverage, { covered: 3, expected: 3 });
  assert.equal(reading.kwh, .3);
  assert.equal(previewMeasurement(idle, lamp).kwh, .005);
  assert.doesNotMatch(JSON.stringify(reading), /sensor\.|samples/);
  assert.throws(() => readEnergy('entity_id,state,last_changed\nsensor.power,3000,2026-01-01'), /Energy CSV/);
});

test('verified counters can stay at zero but resets, missing boundaries and stale readings cannot be used', () => {
  assert.equal(previewMeasurement(counter).kwh, .3);
  assert.equal(previewMeasurement({ ...counter, last: '41.2' }).kwh, 0);
  for (const last of ['', 'unavailable', '40', undefined])
    assert.throws(() => previewMeasurement({ ...counter, last }), /reset|boundaries/);
  const stale = previewMeasurement({ ...counter, verified: false });
  assert.equal(stale.kwh, null);
  assert.match(stale.problem, /stale/);
  assert.throws(() => saveObservation([], stale), /verified/);
  assert.throws(() => previewMeasurement(counter, null, ukInstant(idle.start)), /not finished/);
});

test('a stale power value cannot inflate a tiny measured energy change', () => {
  const mixed = csv.split('\n')[0] + '\nkettle,device_consumption,W,3000,3000,3000\nkettle,device_consumption,kWh,0,0.001,0';
  const rows = readEnergy(mixed);
  assert.equal(rows.length, 1);
  assert.equal(previewMeasurement(idle, rows[0]).kwh, .001);
  assert.throws(() => readEnergy(mixed.split('\n').slice(0, 2).join('\n')), /watts/);
});

test('missing, negative and unavailable intervals remain gaps, including holes in the header', () => {
  for (const value of ['', 'unavailable', '-0.01']) {
    const result = previewMeasurement(idle, readEnergy(csv.replace('0.12', value))[0]);
    assert.equal(result.kwh, null);
    assert.equal(result.coverage.covered, 2);
    assert.match(result.problem, /19:00/);
  }
  const skipped = csv.replace('20:00:00', '21:00:00');
  assert.match(previewMeasurement(idle, readEnergy(skipped)[0]).problem, /20:00/);
  assert.throws(() => readEnergy(csv.replace('20:00:00', '19:00:00')), /Duplicate/);
  assert.throws(() => readEnergy(csv.replace('18:00:00.000Z', '18:00:00')), /UTC/);
});

test('UK overnight windows count every elapsed hour and reject ambiguous or nonexistent boundaries', () => {
  for (const [date, hours] of [['2026-03-29', 3], ['2026-10-25', 5]]) {
    const start = date + 'T00:00';
    const times = Array.from({ length: hours }, (_, i) => new Date(ukInstant(start) + i * 3600000).toISOString());
    const row = readEnergy('entity_id,type,unit,' + times.join(',') + '\nx,device_consumption,kWh,' + times.map(() => '1').join(','))[0];
    const result = previewMeasurement({ ...idle, start, end: date + 'T04:00' }, row);
    assert.equal(result.hours, hours);
    assert.equal(result.kwh, hours);
    assert.throws(() => ukInstant(date + 'T01:30'), /clock change/);
  }
  assert.equal(ukTime(Date.parse('2026-07-01T23:00:00Z')), '2026-07-02T00:00');
});

test('a missing day never becomes zero and daily energy cannot prove overnight use', () => {
  const days = Array.from({ length: 31 }, (_, i) => '2026-03-' + String(i + 1).padStart(2, '0') + 'T00:00');
  const header = 'entity_id,type,unit,' + days.map(d => new Date(ukInstant(d)).toISOString()).join(',');
  const values = days.map(() => '5');
  const row = kind => readEnergy(header + '\nx,' + kind + ',kWh,' + values.join(','))[0];
  const result = previewMeasurement({ ...grid, month: '2026-03' }, row('grid_consumption'));
  assert.equal(result.kwh, 155);
  assert.equal(result.hours, 743);
  assert.equal(result.end, monthWindow('2026-03').end);
  assert.throws(() => previewMeasurement(idle, row('device_consumption')), /Daily totals/);
  values[30] = '';
  const late = previewMeasurement({ ...grid, month: '2026-03' }, row('grid_consumption'));
  assert.equal(late.kwh, null);
  assert.equal(late.coverage.covered, 30);
  assert.throws(() => saveObservation([], late));
});

test('matching, partial and conflicting grid readings leave one bill alone and imports are idempotent', () => {
  const bill = { category: 'electricity', unit: 'kWh', quantity: 200 };
  const history = new Map([['2026-01-01', { lines: [bill] }]]);
  const mains = previewMeasurement(grid);
  const plug = previewMeasurement({ ...idle, method: 'total', total: '12' });
  const list = saveObservation(saveObservation([], mains), plug);
  assert.equal(list.length, 2);
  assert.deepEqual(saveObservation(list, plug), list);
  assert.match(reconcile(mains, history), /Matches/);
  const conflict = previewMeasurement({ ...grid, total: '211' });
  assert.match(reconcile(conflict, history), /11 kWh above/);
  assert.equal(saveObservation(list, conflict).length, 2);
  assert.equal(bill.quantity, 200);
  bill.coverage = { covered: 1400, expected: 1488 };
  assert.match(reconcile(mains, history), /Waiting/);
  assert.match(reconcile(mains, new Map()), /Waiting/);
});

test('comparison uses explicit assumptions and keeps the original measurement when corrected', () => {
  const observation = previewMeasurement(counter);
  const trial = { observation, remaining: .05, windows: 20 };
  assert.equal(trialReduction(observation, .05, 20), 5);
  assert.throws(() => trialReduction(observation, NaN, 20));
  assert.throws(() => trialReduction(observation, 0, 0));
  assert.throws(() => trialReduction(observation, .35, 20));
  const corrected = saveObservation([observation], previewMeasurement({ ...counter, last: '41.6' }));
  assert.equal(corrected[0].kwh, .4);
  assert.match(savedTrial(trial), /0\.3 kWh/);
  assert.match(savedTrial(trial), /20 comparable windows/);
});
