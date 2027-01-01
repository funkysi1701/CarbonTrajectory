import test from 'node:test';
import assert from 'node:assert/strict';
import { shift } from '../src/CarbonTrajectory.Web/wwwroot/dashboard.js';
import { firstReport, goalProgress } from '../src/CarbonTrajectory.Web/wwwroot/goals.js';
import { scenarios } from '../src/CarbonTrajectory.Web/wwwroot/scenarios.js';

const gas = (month, quantity, factor = .2, unitPrice = .06) => ({
  usage: { month },
  lines: [{ category: 'gas', unit: 'kWh', quantity, factor, unitPrice, kg: quantity * factor,
    cost: unitPrice == null ? null : quantity * unitPrice }],
});
const history = (...statements) => new Map(statements.map(s => [s.usage.month, s]));
const period = Array.from({ length: 12 }, (_, i) =>
  gas(shift('2025-01-01', i), i === 6 ? 200 : 1000));
const change = { category: 'gas', percent: 10, difficulty: 'Moderate', upfront: 30, extraMonthly: 2 };
const plan = {
  month: '2025-12-01', startDate: '2026-06-15', baseline: period.at(-1), period, months: 12, budget: 500,
  option: { change, reductionKg: 224, netSavings: 43.2, paybackMonths: 30 * 12 / 43.2 },
};
const july = gas('2026-07-01', 190, .18, .07);
const end = july.usage.month;

test('only full calendar months count, including year boundaries and older plans', () => {
  assert.equal(firstReport('2026-07-01'), '2026-07-01');
  assert.equal(firstReport('2026-12-31'), '2027-01-01');
  assert.equal(firstReport('2028-02-29'), '2028-03-01');
  const before = goalProgress(plan, history(gas('2026-06-01', 0)), '2026-06-01');
  assert.equal(before.rows.length, 0);
  assert.equal(before.first.target, 180);
  const old = { ...plan, startDate: undefined };
  const progress = goalProgress(old, history(july), end);
  assert.equal(progress.start, '2026-01-01');
  assert.equal(progress.rows.length, 7);
  assert.equal(progress.totals.count, 1);
  assert.equal(progress.rows.at(-1).delta, 10);
});

test('July target and cumulative differences use saved July factors and reported prices', () => {
  const book = history(gas('2025-07-01', 400), gas('2026-06-01', 500), july, gas('2026-08-01', 0));
  const snapshot = JSON.parse(JSON.stringify(plan));
  const progress = goalProgress(snapshot, book, end);
  assert.equal(progress.rows.length, 1);
  assert.equal(progress.rows[0].base.target, 180);
  assert.equal(progress.totals.quantity, 10);
  assert.ok(Math.abs(progress.totals.kg - (190 * .18 - 180 * .2)) < 1e-9);
  assert.ok(Math.abs(progress.totals.cost - (190 * .07 - 180 * .06)) < 1e-9);
  const html = scenarios(july, [snapshot, plan], book, end);
  for (const value of ['10 kWh above target', 'January 2025 to December 2025', '£500.00',
    'Moderate', '£30.00', '£2.00', '£43.20/year', '8.3 months', 'Earlier plan'])
    assert.ok(html.includes(value), value);
  assert.deepEqual(snapshot, plan);
});

test('an absolute annual change apportions usage by season, repeating each year', () => {
  const absolute = { ...plan, option: { ...plan.option, effectivePercent: 10,
    change: { ...change, percent: null, quantity: 1120, unit: 'kWh' } } };
  const progress = goalProgress(absolute, history(july), '2027-07-01');
  assert.equal(progress.rows[5].base.target, 900);
  assert.equal(progress.rows.at(-1).base.target, 180);
  assert.equal(progress.rows.slice(0, 12).reduce((sum, r) => sum + r.base.target, 0), 11200 - 1120);
  const html = scenarios(july, [absolute], history(july), end);
  assert.match(html, /1,120 kWh per year/);
  assert.match(html, /in proportion/);
});

test('gaps and incomplete readings stay out of totals, zero counts and missing prices remain unknown', () => {
  const partial = gas('2026-09-01', 10);
  partial.lines[0].coverage = { covered: 1, expected: 2 };
  const book = history(july, partial, gas('2026-10-01', 0), gas('2026-11-01', 950, .2, null));
  const progress = goalProgress(plan, book, '2026-12-01');
  assert.equal(progress.rows[1].issue, 'Missing reading');
  assert.equal(progress.rows[2].issue, 'Incomplete reading');
  assert.equal(progress.rows[3].delta, -900);
  assert.equal(progress.totals.count, 3);
  assert.equal(progress.totals.quantity, 10 - 900 + 50);
  assert.equal(progress.totals.cost, null);
  assert.ok(Number.isFinite(progress.totals.kg));
  const html = scenarios(undefined, [plan], book, '2026-12-01');
  assert.match(html, /Variable cost Unknown/);
  assert.match(html, /Missing reading/);
  assert.doesNotMatch(html, /id="options"/);
});

test('single-month and estimated annual targets are fixed and clearly distinguished', () => {
  const monthly = { ...plan, months: 1, period: [plan.baseline] };
  assert.equal(goalProgress(monthly, history(july), end).first.target, 900);
  assert.match(scenarios(july, [monthly], history(july), end), /Single-month baseline/);
  const estimated = { ...plan, period: [], option: { ...plan.option,
    change: { ...change, estimate: { quantity: 2400 } } } };
  assert.equal(goalProgress(estimated, history(july), end).first.target, 180);
  assert.match(scenarios(july, [estimated], history(july), end), /split evenly/);
});

test('mileage-only reports never count against a litre target', () => {
  const baseline = { usage: { month: plan.month }, lines: [
    { category: 'driving', quantity: 40, unit: 'litres', factor: 2, unitPrice: 1.5 }] };
  const fuelPlan = { ...plan, baseline, months: 1, period: [baseline],
    option: { ...plan.option, change: { ...change, category: 'driving' } } };
  const mileage = { usage: { month: end }, lines: [{ category: 'driving', unit: 'miles', quantity: 36 }] };
  const progress = goalProgress(fuelPlan, history(mileage), end);
  assert.equal(progress.rows[0].issue, 'Incompatible units');
  assert.equal(progress.totals.count, 0);
});
