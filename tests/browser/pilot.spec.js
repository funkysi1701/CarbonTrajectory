import { test, expect } from 'playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('../fixtures/energy-fictional.csv', import.meta.url));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, name) => page.locator(`[name="${name}"]`);
const book = page => page.evaluate(() => JSON.parse(localStorage.getItem('ct.home.v1')));
const tab = (page, name) => page.locator('nav').getByRole('link', { name }).click();

test.beforeAll(async ({ browser }, { project }) => {
  console.log(`${project.name} · ${browser.browserType().name()} ${browser.version()}`);
});

test.beforeEach(async ({ page, baseURL }) => {
  // Each test starts in a new context. Only the local ledger can receive a POST.
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== baseURL || (route.request().method() !== 'GET' && pathname !== '/api/ledger'))
      return route.abort();
    return route.continue();
  });
  await page.clock.setFixedTime(new Date('2027-02-10T12:00:00Z'));
  await page.goto('/');
  await expect(page.locator('.statement-tools')).toBeVisible();
  await switchTo(page, 'My household');
  await expect(page.locator('.empty')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

async function switchTo(page, household) {
  await page.locator('#profile').click();
  await button(page.locator('dialog'), household).click();
  await expect(page.locator('#profile')).toHaveText(household);
}

async function usage(page, values, month) {
  if (month) await button(page.locator('.toolbar'), 'Add usage').click();
  else await button(page, 'Edit usage').click();
  const form = page.locator('#entry');
  if (month) await field(form, 'month').fill(month);
  for (const [name, value] of Object.entries(values)) {
    if (name.endsWith('Source')) await field(form, name).selectOption(value);
    else await field(form, name).fill(String(value));
  }
  await button(form, 'Save usage').click();
  await expect(page.locator('dialog')).toBeHidden();
}

test('a bill, a zero reading and an unpriced fuel log remain distinct', async ({ page }) => {
  await usage(page, { electricity: 200, electricityPrice: .25, electricitySource: 'Bill' }, '2026-01');
  const statement = page.locator('.statement').filter({ hasText: 'Monthly statement' });
  const row = name => statement.locator('tbody tr').filter({ hasText: name }).locator('td');
  const totals = statement.locator('tfoot td');
  await expect(row('Electricity').first()).toContainText('Bill');
  await expect(totals.nth(1)).toHaveText('£50.00');
  await expect(totals.nth(2)).toHaveText('26.2 kg');
  for (const category of ['Natural gas', 'Driving'])
    await expect(row(category).nth(1)).toHaveText('—');

  await usage(page, { gas: 0, petrol: 40, petrolSource: 'Fuel log' });
  await expect(row('Natural gas').nth(1)).toHaveText('0 kWh');
  await expect(row('Natural gas').nth(2)).toHaveText('£0.00');
  await expect(row('Driving').nth(1)).toHaveText('40 litres');
  await expect(row('Driving').nth(2)).toHaveText('—');
  await expect(statement.locator('.hint')).toContainText('usage or price data is missing');
  await expect(totals.nth(1)).toHaveText('—');
  await expect(totals.nth(2)).toHaveText('109.2 kg');

  await usage(page, { miles: 300, petrolPrice: 1.5 });
  await expect(totals.nth(1)).toHaveText('£110.00');
  await expect(totals.nth(2)).toHaveText('109.2 kg');
  await expect(statement.locator('.hint')).toHaveCount(0);
});

test('annual budget boundaries, a corrected bill and the first full reporting month', async ({ page }) => {
  // Twelve identical months give the PLAN.md quantities. The app uses its own 2026 factors.
  const entries = Array.from({ length: 12 }, (_, i) => ({
    month: `2026-${String(i + 1).padStart(2, '0')}-01`,
    electricity: 200, gas: 500, petrol: 40, miles: 300,
    electricityPrice: .25, gasPrice: .06, petrolPrice: 1.5,
  }));
  await page.evaluate(entries => localStorage.setItem('ct.home.v1', JSON.stringify({ entries, plans: [] })), entries);
  await page.reload();
  await tab(page, 'Scenarios');
  const results = page.locator('#results');
  await expect(results.getByRole('table')).toBeVisible();
  await field(page, 'drivingUnit').selectOption('miles');
  await field(page, 'driving').fill('360');
  await field(page, 'electricityUnit').selectOption('kWh');
  await field(page, 'electricity').fill('240');
  await field(page, 'gas').fill('0');
  await field(page, 'affordable').check();
  const options = results.getByRole('button');
  const values = label => results.getByRole('rowheader', { name: label, exact: true }).locator('..').locator('td');
  for (const budget of [500, 100, 120]) {
    await field(page, 'budget').fill(String(budget));
    await button(page, 'Compare options').click();
    await expect(options).toHaveCount(budget === 100 ? 1 : 2);
    await expect(options.first()).toHaveAccessibleName(budget === 100 ?
      'Save plan · Use less electricity' : 'Save plan · Walk or cycle instead');
  }
  await expect(values('Saved (kg CO₂e)')).toHaveText(['—', '99.6', '31.4']);
  await expect(values('Variable cost').first()).toHaveText('£1,680.00');
  await expect(values('Emissions (kg CO₂e)').first()).toHaveText('2,404.2');
  await expect(values('Net savings')).toHaveText(['—', '£72.00', '£60.00']);
  await expect(values('Simple payback')).toHaveText(['—', '20 months', 'Immediate']);
  await expect(results).toContainText('48 litres saved');
  await options.first().click();
  const saved = page.locator('.saved');
  await expect(saved).toContainText('Walk or cycle');
  const [original] = (await book(page)).plans;
  expect(original.budget).toBe(120);
  expect(original.period).toHaveLength(12);

  await tab(page, 'Overview');
  await usage(page, { petrol: 50 });
  await page.reload();
  await expect(page.locator('.statement tfoot')).toContainText('£155.00');
  await expect(page.locator('.statement tbody')).toContainText('50 litres');
  await tab(page, 'Scenarios');
  await saved.getByText('Saved plan details').click();
  await expect(saved).toContainText('Saved year · 480 litres');
  await expect(saved).toContainText('Target 432 litres');
  await expect(results).toContainText('490 litres');
  expect((await book(page)).plans[0]).toEqual(original);

  await tab(page, 'Overview');
  await usage(page, { petrol: 38, miles: 275, petrolPrice: 1.6 }, '2027-01');
  await tab(page, 'Scenarios');
  await expect(saved).toContainText('Target 36 litres');
  await expect(saved).toContainText('2 litres above target');
  expect((await book(page)).plans[0]).toEqual(original);
});

test('two goals survive switching households, including the earlier goal', async ({ page }) => {
  await usage(page, { electricity: 200, gas: 500 }, '2026-01');
  await tab(page, 'Scenarios');
  await button(page, 'Save plan · Use less electricity').click();
  await expect(page.locator('.saved')).toContainText('Use less electricity');
  await button(page, 'Save plan · Use less gas').click();
  await expect(page.locator('.saved')).toHaveCount(2);
  const home = await book(page);

  await switchTo(page, 'Demo household');
  await expect(page.locator('.saved')).toHaveCount(0);
  await button(page, 'Save plan · Walk or cycle instead').click();
  await expect(page.locator('.saved')).toContainText('Walk or cycle');
  await tab(page, 'Ledger');
  await expect(page.locator('.statement tbody tr')).toHaveCount(24);
  await switchTo(page, 'My household');
  await page.reload();
  await expect(page.locator('.statement tbody tr')).toHaveCount(1);
  await tab(page, 'Scenarios');
  await page.getByText('Earlier plans (1)').click();
  await expect(page.locator('.saved').first()).toContainText('Use less gas');
  await expect(page.locator('.saved').last()).toBeVisible();
  await expect(page.locator('.saved').last()).toContainText('Use less electricity');
  expect(await book(page)).toEqual(home);
});

test('a simulated partial Octopus reading stays out of comparisons until replaced', async ({ page }) => {
  let complete = false;
  await page.route('**/api/octopus/preview', route => route.fulfill({ json: [{
    month: '2026-01-01',
    electricityCoverage: complete
      ? { status: 'complete', kwh: 200, covered: 1488, expected: 1488 }
      : { status: 'partial', kwh: 199, covered: 1487, expected: 1488,
          gaps: [{ from: '2026-01-01T00:00:00Z', until: '2026-01-01T00:30:00Z' }] },
    gasCoverage: { status: 'complete', kwh: 500, covered: 1488, expected: 1488 },
  }] }));

  async function preview() {
    await tab(page, 'Ledger');
    await button(page, 'Import from Octopus').click();
    await field(page, 'account').fill('fictional');
    await field(page, 'apiKey').fill('simulated');
    await field(page, 'remember').uncheck();
    await field(page, 'endMonth').fill('2026-01');
    await field(page, 'months').selectOption('1');
    await field(page, 'paymentMethod').selectOption('skip');
    await field(page, 'gasUnit').selectOption('kWh');
    await button(page, 'Preview usage').click();
    await expect(page.locator('#preview')).toBeVisible();
  }

  await preview();
  const electricity = field(page, '2026-01-01-electricity');
  await expect(electricity).not.toBeChecked();
  await expect(page.locator('#preview')).toContainText('Partial · 1487/1488');
  await expect(page.locator('.gaps summary')).toHaveText('1 missing');
  await electricity.check();
  await button(page, 'Save selected').click();
  await expect(page.locator('dialog')).toBeHidden();
  await page.reload();
  await expect(page.locator('.statement')).toContainText('Check coverage');
  await tab(page, 'Scenarios');
  await expect(page.locator('#results table')).toContainText('500 kWh');
  await expect(field(page, 'electricity')).toHaveCount(0);
  await expect(page.locator('#results table')).not.toContainText('Electricity');

  complete = true;
  await preview();
  await page.getByRole('button', { name: /Select complete replacements/ }).click();
  await expect(electricity).toBeChecked();
  await button(page, 'Save selected').click();
  await expect(page.locator('dialog')).toBeHidden();
  await tab(page, 'Scenarios');
  await expect(field(page, 'electricity')).toBeVisible();
  await expect(page.locator('#results table')).toContainText('200 kWh');
  await expect(page.locator('#results table')).toContainText('500 kWh');
  expect((await book(page)).entries[0].electricityCoverage).toBeUndefined();
});

async function saveMeasurement(page, replace = false) {
  await field(page, 'verified').check();
  await button(page, 'Preview measurement').click();
  await button(page, replace ? 'Replace measurement' : 'Save measurement').click();
  await expect(page.locator('dialog')).toBeHidden();
}

async function recordWindow(page, day, kwh, replace = false) {
  await button(page, 'Add measurement').click();
  await field(page, 'method').selectOption('total');
  await field(page, 'start').fill(day + 'T18:00');
  await field(page, 'end').fill(day + 'T21:00');
  await field(page, 'total').fill(String(kwh));
  await saveMeasurement(page, replace);
}

test('a free trial counts matched readings only and preserves the original prediction', async ({ page }) => {
  await usage(page, { electricity: 200, electricityPrice: .25,
    petrol: 480, miles: 3600, petrolPrice: 1.5 }, '2026-01');
  const original = await book(page);
  await tab(page, 'Ledger');
  await button(page, 'Add measurement').click();
  await field(page, 'method').selectOption('csv');
  await field(page, 'file').setInputFiles(fixture);
  await expect(page.locator('#file-info')).toContainText('Hourly');
  await field(page, 'end').fill('2026-01-05T21:00');
  await saveMeasurement(page);
  await expect(page.locator('.observation')).toContainText('Office screens · 0.3 kWh');
  expect(await book(page)).toEqual(original);

  await tab(page, 'Actions');
  await field(page, 'budget').fill('0');
  await field(page, 'device').selectOption('0');
  await field(page, 'electricityremaining').fill('.05');
  await field(page, 'electricitycount').fill('20');
  await field(page, 'trip').fill('Library');
  await field(page, 'drivingdistance').fill('6');
  await field(page, 'drivingcount').fill('5');
  await button(page, 'Compare actions').click();
  const first = page.locator('.best');
  await expect(first).toContainText('Walk or cycle');
  await expect(first).toContainText('30 miles · 4 litres');
  await expect(first).toContainText('8.3 kg CO₂e');
  await expect(first).toContainText('£6.00');
  await button(first, 'Dismiss').click();
  await field(page, 'reason').fill('No safe route');
  await button(page, 'Dismiss and compare again').click();
  await expect(first).toContainText('Put screens to sleep');
  await expect(first).toContainText('20 comparable days');
  await expect(first).toContainText('0.6548 kg CO₂e');
  await expect(first.locator('.impact')).toContainText('5 kWh');
  await expect(first).toContainText('£1.25');
  await button(first, 'Plan this change').click();
  await field(page, 'schedule').fill('Weekdays at 6 pm');
  await field(page, 'startDate').fill('2026-02-01');
  await button(page, 'Save action').click();
  const trial = page.locator('.commitment');
  await expect(trial).toContainText('Weekdays at 6 pm');
  const [saved] = (await book(page)).plans;

  await tab(page, 'Ledger');
  const days = [2, 3, 4, 5, 6].map(n => '2026-02-0' + n);
  for (const day of days) await recordWindow(page, day, .10);
  await recordWindow(page, '2026-01-05', .8, true);
  await expect(page.locator('.observation').last()).toContainText('0.8 kWh');
  await tab(page, 'Actions');
  await page.reload();
  await expect(trial).toContainText('0.3 kWh');
  await expect(field(page, 'drivingstatus')).toHaveValue('Dismissed');
  await expect(field(page, 'drivingreason')).toHaveValue('No safe route');
  expect((await book(page)).plans[0]).toEqual(saved);

  for (const day of [...days, '2026-02-09']) {
    await button(page, 'Log day').click();
    await field(page, 'day').fill(day);
    if (days.includes(day)) await field(page, 'reading').selectOption('0');
    else await expect(field(page, 'reading').locator('option')).toHaveCount(1);
    await button(page, 'Save day').click();
    if (day === days.at(-1)) await expect(trial).toContainText('15 days unreported');
  }
  await expect(trial).toContainText('5 matched windows · 1 missing reading');
  await expect(trial).toContainText('Observed 1 kWh less across matched windows.');
  await expect(trial).toContainText('Predicted 1.25 kWh less for those windows.');
  await button(page, 'Review action').click();
  await field(page, 'decision').selectOption('Keep');
  await button(page, 'Save review').click();
  await page.reload();
  await expect(field(page, 'electricitystatus')).toHaveValue('Already done');
  await expect(trial).toContainText('Keep');
  expect((await book(page)).plans[0].option).toEqual(saved.option);
});
