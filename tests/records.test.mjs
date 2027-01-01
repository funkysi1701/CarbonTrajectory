import test from 'node:test';
import assert from 'node:assert/strict';
import { factorDetails, originFor, readEntry, setImportedReading, sourceLabel } from '../src/CarbonTrajectory.Web/wwwroot/records.js';
import { scenarios } from '../src/CarbonTrajectory.Web/wwwroot/scenarios.js';

const month = '2026-07-01';
const fields = values => new URLSearchParams({ month: '2026-07', ...values });

test('correcting only gas preserves measured usage, purchases and supporting mileage', () => {
  const input = fields({
    electricity: 200, electricitySource: 'Bill', gas: 500, gasSource: 'Manual', gasEstimated: 'on',
    petrol: 40, petrolSource: 'Receipts', miles: 300, milesSource: 'Odometer',
  });
  const saved = JSON.parse(JSON.stringify(readEntry(input)));
  assert.deepEqual(saved.electricityOrigin, { source: 'Bill', estimated: false });
  assert.deepEqual(saved.gasOrigin, { source: 'Manual', estimated: true });
  assert.deepEqual(saved.petrolOrigin, { source: 'Receipts', estimated: true });
  assert.deepEqual(saved.milesOrigin, { source: 'Odometer', estimated: false });
  assert.deepEqual(saved.vehicle, { type: 'Car', fuel: 'Petrol' });
  assert.equal(saved.purchasedFuel, true);
  input.set('gas', '501');
  input.set('gasSource', 'Bill');
  input.delete('gasEstimated');
  assert.deepEqual(readEntry(input, saved), {
    ...saved, gas: 501, gasOrigin: { source: 'Bill', estimated: false },
  });
  input.delete('petrol');
  const mileage = readEntry(input, saved);
  assert.equal(mileage.purchasedFuel, undefined);
  assert.equal(mileage.petrolOrigin, undefined);
  assert.deepEqual(mileage.vehicle, saved.vehicle);
});

test('legacy sources remain unknown unless the record provides evidence', () => {
  const old = { month, estimated: true, gas: 250, electricity: 0, petrol: 15, purchasedFuel: true };
  assert.equal(sourceLabel(old, 'gas'), 'Source unknown · Estimated');
  assert.equal(sourceLabel(old, 'petrol'), 'Receipts · Estimated');
  assert.equal(sourceLabel(old, 'electricity'), 'Source unknown · Estimated');
  const saved = readEntry(fields({
    gas: 250, gasSource: 'Unknown', gasEstimated: 'on', petrol: 15, petrolSource: 'Receipts',
    electricity: 0, electricityEstimated: 'on', electricitySource: 'Unknown',
  }), old);
  assert.equal(saved.electricity, 0);
  assert.deepEqual(saved.gasOrigin, originFor(old, 'gas'));
  assert.equal(saved.purchasedFuel, true);
  assert.equal(originFor(saved, 'miles').estimated, false);
});

test('Octopus flags, calorific value and partial coverage survive unrelated edits', () => {
  const coverage = { covered: 1300, expected: 1488 };
  const saved = { month, electricity: 50, octopusElectricity: true, electricityCoverage: coverage,
    gas: 200, octopusGas: true, gasCalorificValue: 39.2, gasCoverage: coverage };
  const input = fields({ electricity: 50, electricitySource: 'Octopus', electricityPrice: .25,
    gas: 200, gasSource: 'Octopus', miles: 20, milesSource: 'Trip log' });
  const edited = readEntry(input, saved);
  assert.deepEqual(edited.gasOrigin, { source: 'Octopus', estimated: true });
  assert.deepEqual(edited.electricityOrigin, { source: 'Octopus', estimated: false });
  for (const key of Object.keys(saved)) assert.deepEqual(edited[key], saved[key]);
  input.set('gas', '201');
  input.set('gasSource', 'Bill');
  const corrected = readEntry(input, edited);
  assert.deepEqual(corrected.gasOrigin, { source: 'Bill', estimated: false });
  assert.equal(corrected.octopusGas, undefined);
  assert.equal(corrected.gasCoverage, undefined);
  assert.equal(corrected.gasCalorificValue, undefined);
  assert.deepEqual(corrected.electricityCoverage, coverage);
  assert.equal(corrected.octopusElectricity, true);
});

test('a replacement import updates only the chosen reading and clears stale metadata', () => {
  const entry = { month, estimated: true, gas: 120, gasOrigin: { source: 'Bill', estimated: true },
    electricity: 20, petrol: 40, purchasedFuel: true };
  setImportedReading(entry, 'gas', { kwh: 100, status: 'partial', covered: 1000, expected: 1488 }, 39.1);
  assert.deepEqual(entry.gasCoverage, { covered: 1000, expected: 1488 });
  assert.equal(entry.gasCalorificValue, 39.1);
  assert.equal(sourceLabel(entry, 'gas'), 'Octopus · Estimated');
  setImportedReading(entry, 'gas', { kwh: 150, status: 'complete' }, null);
  assert.equal(entry.gasCoverage, undefined);
  assert.equal(entry.gasCalorificValue, null);
  assert.equal(sourceLabel(entry, 'gas'), 'Octopus · Measured');
  assert.equal(sourceLabel(entry, 'electricity'), 'Source unknown · Estimated');
  assert.equal(entry.purchasedFuel, true);
});

test('saved plans show their own edition and factor even when the ledger has a newer one', () => {
  const usage = { month };
  const line = { category: 'electricity', unit: 'kWh', quantity: 100, factor: .177, factorValue: '0.17700' };
  const factors = { year: 2025, version: '1', source: 'https://www.gov.uk/2025',
    worksheet: 'Factors by Category', rows: { electricity: 3066 } };
  const baseline = { usage, lines: [line], factors, fallback: true };
  const plan = { baseline, period: [baseline], month, months: 1, budget: 500,
    option: { change: { category: 'electricity', percent: 10, upfront: 0, extraMonthly: 0 }, reductionKg: 1.77 } };
  const current = { usage, lines: [{ ...line, factor: .13096, factorValue: '0.13096' }],
    factors: { ...factors, year: 2026, version: '1.2' } };
  const html = scenarios(current, [JSON.parse(JSON.stringify(plan))]);
  assert.match(html, /2025 v1/);
  assert.match(html, /fallback/);
  assert.match(html, /0\.17700 kg CO₂e\/kWh/);
  assert.match(html, /Scope 2/);
  assert.match(html, /Factors by Category, row 3066/);
  assert.doesNotMatch(html, /0\.13096/);
  const old = factorDetails({ factors: { ...factors, rows: undefined } }, { ...line, factorValue: undefined });
  assert.match(old, /0\.177 kg CO₂e/);
  assert.doesNotMatch(old, /row|undefined/);
});
