import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisonTable, rankedOptions, readChanges, scenarios } from '../src/CarbonTrajectory.Web/wwwroot/scenarios.js';

const month = '2026-12-01';
const change = { category: 'driving', quantity: 360, unit: 'miles', upfront: 120, extraMonthly: 0, difficulty: 'Moderate' };
const activity = { category: 'driving', quantity: 480, unit: 'litres', miles: 3600 };
const baseline = { activities: [activity], kg: 1104, cost: 720 };
const option = {
  change, affordable: true, reductionKg: 110.4, netSavings: 72, paybackMonths: 20, firstYearBenefit: -48,
  effectivePercent: 10, after: { activities: [{ ...activity, quantity: 432, miles: 3240 }], kg: 993.6, cost: 648 },
};

test('form keeps original quantities, units and difficulty, skipping zero reductions', () => {
  const fields = new URLSearchParams({
    budget: 500, driving: 360, drivingUnit: 'miles', drivingUp: 120, drivingExtra: 0,
    drivingDifficulty: 'Moderate', gas: 0,
  });
  assert.deepEqual(readChanges(fields, month), { end: month, budget: 500, changes: [change] });
  fields.set('estimate', 'on');
  fields.set('drivingAnnual', '480');
  fields.set('annualMiles', '3600');
  assert.deepEqual(readChanges(fields, month).changes[0].estimate, { quantity: 480, miles: 3600 });
  fields.set('driving', 0);
  assert.throws(() => readChanges(fields, month), /positive reduction/);
});

test('affordability and money sort preserve carbon order and distinguish unknown, zero and loss', () => {
  const options = [option, { affordable: true, netSavings: null }, { affordable: true, netSavings: -1 },
    { affordable: true, netSavings: 0 }, { affordable: false, netSavings: 100 }];
  const fields = new URLSearchParams({ sort: 'Money saved', affordable: 'on' });
  assert.deepEqual(rankedOptions(options, fields).map(o => o.netSavings), [72, 0, -1, null]);
  assert.deepEqual(rankedOptions(options, new URLSearchParams()).map(o => o.netSavings), [72, null, -1, 0, 100]);
  const over = [{ ...option, affordable: false }];
  assert.equal(rankedOptions(over, fields).length, 0);
  assert.doesNotMatch(comparisonTable(baseline, over, 12), /Save plan/);
});

test('side by side comparison separates monthly savings from annual benefit and payback', () => {
  const annual = comparisonTable(baseline, [option], 12);
  for (const value of ['360 miles', '480 litres', '432 litres', '48 litres saved', '£72.00', '-£48.00', '20 months', 'Moderate'])
    assert.ok(annual.includes(value), value);
  const monthly = comparisonTable(baseline, [{ ...option, netSavings: null }], 1);
  assert.match(monthly, /Unknown/);
  assert.doesNotMatch(monthly, /payback|First-year/);
});

test('older percentage and new quantity plans retain the same monthly target', () => {
  const statement = { usage: { month }, lines: [{ ...activity, quantity: 40 }] };
  const existing = { change: { category: 'driving', percent: 10, upfront: 120 }, reductionKg: 110.4 };
  for (const saved of [existing, option]) {
    const html = scenarios(statement, [{ month, months: 12, baseline: statement, option: saved }]);
    assert.match(html, /10% less/);
    assert.match(html, /Target 36 litres/);
  }
});
