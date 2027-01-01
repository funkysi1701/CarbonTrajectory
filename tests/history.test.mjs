import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePeriods, differenceLabel } from '../src/CarbonTrajectory.Web/wwwroot/comparisons.js';
import { dashboard, shift } from '../src/CarbonTrajectory.Web/wwwroot/dashboard.js';
import { heatingIntensity, localHdd, ukHdd } from '../src/CarbonTrajectory.Web/wwwroot/weather.js';

const power = (quantity, factor = .177) => ({
  category: 'electricity', unit: 'kWh', kg: quantity * factor, factor, quantity, cost: null,
});
const gas = { category: 'gas', unit: 'kWh', kg: 36, factor: .18, quantity: 200, cost: 12 };
const statement = (month, ...lines) => ({
  usage: { month }, factors: { year: Number(month.slice(0, 4)), version: 'test' }, lines,
  kg: lines.reduce((total, l) => total + l.kg, 0), cost: null, incomplete: lines.some(l => l.coverage),
});

test('same-month comparison separates factor changes from usage changes', () => {
  const end = '2026-01-01';
  const now = statement(end, power(200, .13096), gas);
  const prior = statement('2025-01-01', power(200));
  const previous = statement('2025-12-01', power(0));
  const history = new Map([now, prior, previous].map(s => [s.usage.month, s]));
  const html = dashboard(now, history, 12);
  assert.match(html, /vs January 2025/);
  assert.match(html, /Electricity only/);
  assert.match(html, /No change/);
  assert.match(html, /CO₂e −26%/);
  assert.match(html, /35.4 kg CO₂e/);
  assert.match(html, /26.2 kg CO₂e/);
  assert.match(dashboard(now, history, 12, 1), /vs December 2025/);
  assert.match(dashboard(now, history, 12, 1), /\+26.2 kg/);
  assert.equal(differenceLabel(0, 0, 'kg', String), 'No change');
});

test('rolling comparison needs complete paired months per category and preserves unknown prices', () => {
  const year = offset => Array.from({ length: 12 }, (_, i) =>
    statement(shift('2024-03-01', i + offset), power(100), gas));
  const current = year(12), previous = year(0);
  previous[5].lines[1] = { ...gas, coverage: { covered: 5, expected: 10 } };
  const rows = comparePeriods(current, previous);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].now.quantity, 1200);
  assert.equal(rows[0].before.cost, null);
  previous[5] = undefined;
  assert.deepEqual(comparePeriods(current, previous), []);
});

test('driving keeps mileage separate and never subtracts litres from miles', () => {
  const drive = (unit, quantity) => ({
    usage: { miles: 200 }, lines: [{ unit, quantity, category: 'driving', kg: 50 }],
  });
  const [row] = comparePeriods([drive('litres', 20)], [drive('miles', 200)]);
  assert.equal(row.now.quantity, null);
  assert.equal(row.before.miles, 200);
  assert.equal(row.now.kg, 50);
});

test('UK daily averages are converted to monthly HDD without inventing missing weather', () => {
  assert.equal(ukHdd('2026-11-01'), 9.270396825396826 * 30);
  assert.equal(ukHdd('2026-12-01'), null);
  assert.equal(ukHdd('2001-01-01'), null);
  assert.equal(ukHdd('2026-07-01'), 0);
});

test('local daily CSV rejects duplicates and skips incomplete or invalid months', () => {
  const days = Array.from({ length: 29 }, (_, i) =>
    `2024-02-${String(i + 1).padStart(2, '0')},${i === 0 ? 20 : 10.5}`).join('\n');
  assert.deepEqual(localHdd('date,mean_c\n' + days + '\n2024-03-01,5'), { '2024-02-01': 140 });
  assert.throws(() => localHdd(days + '\n2024-02-29,7'));
  assert.throws(() => localHdd('2024-02-01,'));
  assert.throws(() => localHdd('2025-02-29,1'));
  assert.throws(() => localHdd('2024-01-01,2'));
});

test('a mild winter can lower gas consumption while increasing gas per HDD', () => {
  assert.equal(heatingIntensity(1320, '2025-11-01', 300, 0), 4.4);
  assert.equal(heatingIntensity(1180, '2026-11-01', 250, 0), 4.72);
  assert.equal(heatingIntensity(1180, '2026-11-01', 250, 3), 4.36);
  assert.equal(heatingIntensity(100, '2024-02-01', 14, 2), 3);
  assert.equal(heatingIntensity(10, '2024-02-01', 0, 0), null);
  assert.equal(heatingIntensity(10, '2024-02-01', 50, 2), null);
});
