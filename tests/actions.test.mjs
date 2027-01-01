import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assess, logDay, matchesWindow, monthlyReview, shortlist, snapshot, sources, trialProgress,
} from '../src/CarbonTrajectory.Web/wwwroot/action-trials.js';

const month = '2026-01-01';
const startDate = '2026-02-01';
const today = '2026-02-10';
const date = n => '2026-02-0' + n;
const window = (day, kwh = .1) => ({
  device: 'Screens', kind: 'device', source: 'Counter', start: day + 'T18:00', end: day + 'T21:00', hours: 3,
  kwh, coverage: { covered: 1, expected: 1 },
});
const baseline = {
  usage: { month, electricity: 200, petrol: 480, miles: 3600 }, factors: { year: 2026, version: 'fictional' },
  kg: 1144, lines: [
    { category: 'electricity', quantity: 200, unit: 'kWh', factor: .2, kg: 40, unitPrice: .25 },
    { category: 'driving', quantity: 480, unit: 'litres', factor: 2.3, kg: 1104, unitPrice: 1.5 },
  ],
};
const free = { status: 'Consider', upfront: 0, extraMonthly: 0, difficulty: 'Easy' };
const electricity = { ...free, observation: window(month, .3), remaining: .05, count: 20 };
const driving = { ...free, distance: 6, count: 5, trip: 'Library' };
const preferences = { budget: 0, electricity, driving, gas: free };
const commitment = { startDate, step: 'Enable sleep', schedule: 'Weekdays', reviewDate: today };

// Responses for the same fictional changes exercised against the ledger in LedgerTests.
function compare(entries, { budget, end, changes }) {
  assert.deepEqual(entries, [baseline.usage]);
  assert.equal(end, month);
  assert.equal(budget, 0);
  const options = changes.map(change => {
    const car = change.category === 'driving';
    assert.deepEqual(change, { category: change.category, difficulty: 'Easy', upfront: 0, extraMonthly: 0,
      quantity: car ? 30 : 5, unit: car ? 'miles' : 'kWh' });
    return { change, reductionKg: car ? 9.2 : 1, netSavings: car ? 6 : 1.25,
      after: { activities: [{ category: change.category, quantity: car ? 476 : 195 }] } };
  });
  return { comparison: { options: options.reverse() } };
}

test('rank by monthly carbon, use only the selected record and leave unavailable evidence unranked', async () => {
  assert.deepEqual(sources(baseline).map(s => s.category), ['driving', 'electricity', 'gas']);
  const { ranked, measure } = await shortlist(baseline, preferences, {}, compare);
  assert.deepEqual(ranked.map(a => [a.category, a.avoided, a.option.reductionKg, a.option.netSavings]),
    [['driving', 4, 9.2, 6], ['electricity', 5, 1, 1.25]]);
  assert.equal(ranked[1].share, 100 / 1144);
  assert.match(measure[0].problem, /gas/);
  const unpriced = await shortlist(baseline, preferences, {}, (...args) => {
    const response = compare(...args);
    for (const option of response.comparison.options) option.netSavings = null;
    return response;
  });
  assert.equal(unpriced.ranked[0].category, 'driving');
  assert.equal(unpriced.ranked[0].option.netSavings, null);
});

test('skip unaffordable and rejected journeys and retain the household reason', async () => {
  for (const update of [{ upfront: 1 }, ...['Skip', 'Impractical', 'Dismissed', 'Already done'].map(status => ({ status }))]) {
    const prefs = { ...preferences, driving: { ...driving, ...update, reason: 'No safe route' } };
    const { ranked, excluded } = await shortlist(baseline, prefs, {}, compare);
    assert.deepEqual(ranked.map(a => a.category), ['electricity']);
    assert.equal(excluded[0].inputs.reason, 'No safe route');
  }
});

test('unsupported changes and empty records produce measurement trials without calling the ledger', async () => {
  const empty = await shortlist(undefined, preferences, {}, assert.fail);
  assert.equal(empty.measure.length, 3);
  const problem = (c, patch, s = baseline) => assess(c, s, { ...preferences[c], ...patch }, {}).problem;
  assert.ok(problem('electricity', { remaining: null }));
  assert.ok(problem('electricity', { remaining: .3 }));
  assert.ok(problem('electricity', { count: 32 }));
  assert.ok(problem('electricity', { observation: { ...electricity.observation, hours: 48 } }));
  assert.ok(problem('driving', { count: .5 }));
  assert.ok(problem('driving', { distance: 800 }));
  assert.ok(problem('driving', {}, { ...baseline, usage: { month, miles: 3600 } }));
  assert.ok(problem('electricity', {}, { ...baseline, lines: [{ category: 'electricity', coverage: {} }] }));
});

test('five matched windows stay separate from gaps, skipped days and changed routines', async () => {
  const { ranked } = await shortlist(baseline, preferences, {}, compare);
  const original = snapshot(ranked[1], baseline, month, 0, commitment);
  let plan = JSON.parse(JSON.stringify(original));
  for (let i = 1; i <= 5; i++)
    plan = logDay(plan, { date: date(i), status: 'Done', window: window(date(i)) }, today);
  assert.deepEqual(trialProgress(plan), { done: 5, skipped: 0, changed: 0, matched: 5, missing: 0,
    observed: 1, predicted: 1.25, unreported: 15 });
  plan = logDay(plan, { date: date(6), status: 'Done' }, today);
  plan = logDay(plan, { date: date(7), status: 'Skipped', notes: 'Busy' }, today);
  plan = logDay(plan, { date: date(8), status: 'Different routine' }, today);
  assert.deepEqual(trialProgress(plan), { done: 6, skipped: 1, changed: 1, matched: 5, missing: 1,
    observed: 1, predicted: 1.25, unreported: 12 });
  plan = logDay(plan, { date: date(5), status: 'Skipped' }, today);
  assert.equal(trialProgress(plan).matched, 4);
  assert.equal(plan.logs.length, 8);
  assert.equal(original.logs.length, 0);
  assert.equal(trialProgress(original).observed, null);
  assert.equal(plan.action.inputs.count, 20);
  assert.equal(plan.option.reductionKg, 1);
});

test('reject mismatched device, hours, incomplete coverage and logs outside the trial', () => {
  const plan = snapshot(assess('electricity', baseline, electricity, {}), baseline, month, 0, commitment);
  for (const patch of [{ device: 'TV' }, { hours: 2 }, { start: date(2) + 'T17:00' }, { kwh: null },
    { coverage: { covered: 0, expected: 1 } }])
    assert.equal(matchesWindow(electricity.observation, { ...window(date(2)), ...patch }), false);
  for (const day of [month, '2026-02-11', date(3)])
    assert.throws(() => logDay(plan, { date: day, status: 'Done', window: window(date(2)) }, today));
  assert.ok(matchesWindow(electricity.observation, window(date(2), 0)));
});

test('count actual trips only and flag a changed price, edition, partial or missing report', async () => {
  const { ranked } = await shortlist(baseline, preferences, {}, compare);
  const plan = snapshot(ranked[0], baseline, month, 0, commitment);
  assert.throws(() => logDay(plan, { date: today, status: 'Done', trips: 0 }, today));
  const logged = logDay(plan, { date: today, status: 'Done', trips: 2 }, today);
  assert.equal(trialProgress(logged).miles, 12);
  const line = { ...baseline.lines[1], quantity: 470, unitPrice: 1.6, estimated: true };
  const history = new Map([[startDate, { lines: [line], factors: { year: 2026, version: 'revised' } }]]);
  const report = monthlyReview(logged, history, {}, startDate);
  assert.equal(report.actual, 470);
  assert.equal(report.target, 476);
  assert.deepEqual(report.flags, ['Unit price changed', 'Factor or edition changed', 'Includes estimates']);
  assert.ok(monthlyReview(logged, history, {}, month).gap);
  assert.ok(monthlyReview(logged, new Map(), {}, startDate).gap);
  line.coverage = { covered: 1, expected: 2 };
  assert.ok(monthlyReview(logged, history, {}, startDate).gap);
});

test('require comfortable comparable heating evidence, freeze baseline HDD and use reporting weather', () => {
  const gas = { ...free, other: 2, target: 3, comparable: true };
  const weather = { local: { [month]: 100, [startDate]: 80 } };
  const statement = quantity => ({ usage: { month }, factors: baseline.factors,
    lines: [{ category: 'gas', unit: 'kWh', quantity, factor: .2, unitPrice: .06 }] });
  const before = statement(462);
  for (const patch of [{ comparable: false }, { target: null }, { other: null }, { target: 5 }])
    assert.ok(assess('gas', before, { ...gas, ...patch }, weather).problem);
  const action = assess('gas', before, gas, weather);
  assert.equal(action.change.quantity, 100);
  const plan = snapshot({ ...action, avoided: 100, option: { effectivePercent: 10000 / 462 } }, before, month, 0, commitment);
  weather.local[month] = 200;
  const history = new Map([[startDate, statement(336)]]);
  const report = monthlyReview(plan, history, weather, startDate);
  assert.deepEqual(report.heating, { original: 4, intensity: 3.5, predicted: 80, observed: 40 });
  assert.ok(report.flags.includes('Heating degree days changed'));
  assert.equal(monthlyReview(plan, history, {}, startDate).heating, undefined);
});
