import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readStores, exportFile, parseFile, replaceStores, monthChanges,
} from '../src/CarbonTrajectory.Web/wwwroot/backup.js';

const key = 'ct.home.v1';
const month = '2026-01-01';
const entry = {
  month, electricity: 0, gas: 250, gasPrice: .06, octopusGas: true, gasCalorificValue: 39.2,
  gasCoverage: { covered: 1470, expected: 1488 }, gasOrigin: { source: 'Octopus', estimated: true },
};
const measurement = {
  kind: 'device', device: 'Screens', start: '2026-01-05T18:00', end: '2026-01-05T21:00', hours: 3,
  kwh: .3, coverage: { covered: 3, expected: 3 }, problem: '', source: 'Home Assistant Energy · hourly kWh',
};
const weather = { other: 2, local: { [month]: 201.5 } };
const legacy = {
  month, months: 1, budget: 0,
  baseline: {
    usage: { month, gas: 500 }, kg: 100, cost: null, fallback: false,
    factors: { year: 2026, version: '1', gas: .2, electricity: .2, petrol: 2.3, miles: .3,
      source: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026' },
    lines: [{ category: 'gas', unit: 'kWh', quantity: 500, factor: .2, estimated: false, kg: 100 }],
  },
  option: { affordable: true, reductionKg: 10, netSavings: null, paybackMonths: null,
    change: { category: 'gas', percent: 10, upfront: 0, extraMonthly: 0 } },
};
const data = { entries: [entry], plans: [legacy] };

function storage(failOnWrite) {
  const values = new Map([
    [key, JSON.stringify(data)], [key + '.evidence', JSON.stringify([measurement])],
    [key + '.weather', JSON.stringify(weather)], ['ct.demo.v1', 'separate-household'],
    ['octopus', 'private-credentials'], ['ct.active', 'home'],
  ]);
  let writes = 0;
  return {
    getItem: name => values.get(name) ?? null,
    setItem(name, value) {
      if (++writes === failOnWrite) throw Error('Quota exceeded');
      values.set(name, value);
    },
    removeItem: name => values.delete(name),
  };
}

const backup = () => JSON.parse(exportFile(readStores(storage(), key), 'home'));

test('export includes only the selected household, with units, provenance and original historical factors', () => {
  const contents = exportFile(readStores(storage(), key), 'home');
  assert.doesNotMatch(contents, /private-credentials|separate-household|apiKey|ct.active/);
  const file = parseFile(contents, 'home');
  assert.equal(file.units.gas, 'kWh');
  assert.equal(file.units.currency, 'GBP');
  assert.deepEqual(file.book, data);
  assert.deepEqual(file.weather, weather);
  assert.deepEqual(file.measurements, [measurement]);
  assert.throws(() => parseFile(contents, 'demo'), /Switch to My household/);
});

test('reject malformed, unsupported or unsafe content before restoring', () => {
  assert.throws(() => parseFile('{', 'home'), /JSON/);
  for (const corrupt of [
    f => f.version++,
    f => f.units.gas = 'm3',
    f => f.book.entries[0].month = '2026-13-01',
    f => f.book.entries[0].electricity = -1,
    f => f.book.entries[0].gasCoverage.covered = 1500,
    f => f.book.entries[0].gasPrice = '0.06',
    f => f.book.entries[0].gasOrigin.apiKey = 'private',
    f => f.book.plans[0].baseline.factors.source = 'javascript:alert(1)',
    f => f.book.plans[0].baseline.lines[0].unit = 'litres',
    f => f.book.plans[0].option.change.category = 'driving',
    f => f.book.plans[0].option.change.percent = 150,
    f => f.book.plans[0].option = null,
    f => f.measurements[0].hours = 7,
    f => f.measurements[0].coverage.covered = 2,
    f => f.measurements[0].source = '<script>',
    f => f.measurements.push(measurement),
    f => f.weather.local[month] = -1,
    f => f.weather.local.invalid = 0,
    f => f.book = JSON.parse('{"entries":[],"plans":[],"__proto__":{}}'),
  ]) {
    const file = backup();
    corrupt(file);
    assert.throws(() => parseFile(JSON.stringify(file), 'home'), String(corrupt));
  }
  const stores = readStores(storage(), key);
  stores.book = JSON.stringify({ ...data, apiKey: 'private' });
  assert.throws(() => exportFile(stores, 'home'));
});

test('preview separates changed, new and removed months and ignores identical records', () => {
  const feb = { month: '2026-02-01', gas: 0 };
  const march = { month: '2026-03-01', gas: 10 };
  const april = { month: '2026-04-01', gas: 25 };
  assert.deepEqual(monthChanges([entry, feb, march], [{ ...entry, gasPrice: .05 }, feb, april]), {
    changed: [month], added: [april.month], removed: [march.month],
  });
});

test('replacing a household also removes absent measurements and weather, leaving other stores alone', () => {
  const store = storage();
  const file = backup();
  file.book = { entries: [], plans: [] };
  file.measurements = [];
  file.weather = {};
  replaceStores(store, key, readStores(store, key), file);
  assert.deepEqual(readStores(store, key), { book: JSON.stringify(file.book), measurements: '[]', weather: '{}' });
  assert.equal(store.getItem('ct.demo.v1'), 'separate-household');
  assert.equal(store.getItem('octopus'), 'private-credentials');
});

test('a quota error on any store restores the exact previous values, including absent keys', () => {
  for (const write of [1, 2, 3]) {
    const store = storage(write);
    store.removeItem(key + '.weather');
    const before = readStores(store, key);
    const file = backup();
    file.measurements = [];
    file.book.entries.push({ month: '2026-02-01', gas: 500, gasPrice: .055, electricity: 200 });
    assert.throws(() => replaceStores(store, key, before, file), /storage space/);
    assert.deepEqual(readStores(store, key), before);
  }
});
