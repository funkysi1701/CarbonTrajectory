import { test, expect } from 'playwright/test';
import { readFile } from 'node:fs/promises';
import { book, button, field, startHousehold, tab, usage } from './household.js';

test.beforeEach(async ({ page, baseURL }) => startHousehold(page, baseURL));

async function openBackup(page) {
  await page.locator('#profile').click();
  await button(page, 'Back up or restore').click();
  await expect(page.locator('#restore')).toBeVisible();
}

async function download(page) {
  await openBackup(page);
  const event = page.waitForEvent('download', { timeout: 5000 });
  await button(page, 'Download backup').click();
  const file = await event;
  return { name: file.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await file.path()) };
}

const upload = (page, file) => page.locator('#restore input[type=file]').setInputFiles(file);
const stores = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));

test('a fresh profile restores totals, earlier plans, action history and evidence', async ({ page, browser, baseURL }, info) => {
  await usage(page, { electricity: 200, electricitySource: 'Bill', electricityPrice: .25,
    gas: 500, gasPrice: .06, petrol: 40, miles: 300, petrolPrice: 1.5 }, '2026-01');
  await page.locator('#other-gas').fill('2');
  await tab(page, 'Ledger');
  await button(page, 'Add measurement').click();
  await field(page, 'method').selectOption('total');
  await field(page, 'total').fill('.3');
  await field(page, 'verified').check();
  await button(page, 'Preview measurement').click();
  await button(page, 'Save measurement').click();

  await tab(page, 'Scenarios');
  await field(page, 'measurement').selectOption('0');
  await field(page, 'remaining').fill('.05');
  await field(page, 'windows').fill('20');
  await button(page, 'Compare options').click();
  await button(page, 'Save plan · Use less electricity').click();
  await expect(page.locator('.saved')).toContainText('Use less electricity');
  await tab(page, 'Actions');
  await field(page, 'trip').fill('Library');
  await field(page, 'drivingdistance').fill('6');
  await field(page, 'drivingcount').fill('5');
  await button(page, 'Compare actions').click();
  await button(page, 'Plan this change').click();
  await field(page, 'schedule').fill('Monday at noon');
  await button(page, 'Save action').click();
  await button(page, 'Log day').click();
  await field(page, 'trips').fill('1');
  await button(page, 'Save day').click();
  await button(page, 'Review action').click();
  await field(page, 'notes').fill('Walk again next week');
  await button(page, 'Save review').click();
  await tab(page, 'Overview');
  await usage(page, { electricity: 220 });
  await page.evaluate(() => localStorage.setItem('unrelated', 'private-test-value'));
  const original = await book(page);
  const file = await download(page);
  expect(file.buffer.toString()).not.toContain('private-test-value');
  expect(JSON.parse(file.buffer).book).toEqual(original);

  const fresh = await browser.newPage({ ...info.project.use, baseURL });
  try {
    await startHousehold(fresh, baseURL);
    const before = await stores(fresh);
    const requests = [];
    fresh.on('request', request => {
      if (request.method() === 'POST') requests.push(request.postDataJSON());
    });
    await openBackup(fresh);
    await upload(fresh, file);
    await expect(fresh.locator('#backup-preview')).toContainText('1 month · 2 plans · 1 measurement');
    const restore = button(fresh, 'Restore backup');
    await expect(restore).toBeDisabled();
    expect(await stores(fresh)).toEqual(before);
    expect(requests).toEqual([]);
    await fresh.locator('#restore input[type=checkbox]').check();
    await restore.click();
    await expect(fresh.locator('.statement tfoot')).toContainText('£145.00');
    await expect(fresh.locator('.statement tfoot')).toContainText('203.0 kg');
    expect(requests).toEqual([{ entries: original.entries }]);
    await fresh.reload();
    await expect(fresh.locator('#other-gas')).toHaveValue('2');
    expect(await book(fresh)).toEqual(original);
    expect((await stores(fresh))['ct.demo.v1']).toEqual(before['ct.demo.v1']);
    await tab(fresh, 'Ledger');
    await expect(fresh.locator('.observation')).toContainText('0.3 kWh');
    await tab(fresh, 'Actions');
    await expect(fresh.locator('.commitment')).toContainText('Walk again next week');
    await tab(fresh, 'Scenarios');
    await fresh.getByText('Earlier plans (1)').click();
    const earlier = fresh.locator('.saved').last();
    await expect(earlier).toContainText('Baseline 200 kWh');
    await earlier.getByText('Saved plan details').click();
    await expect(earlier).toContainText('0.05 kWh remaining per window over 20 comparable windows');
    expect(await fresh.pageErrors()).toEqual([]);
  } finally {
    await fresh.close();
  }
});

test('preview identifies conflicts and rejects bad files and stale restores without writing', async ({ page }) => {
  await usage(page, { electricity: 120 }, '2026-01');
  const file = await download(page);
  await button(page, 'Close').click();
  await usage(page, { electricity: 240 });
  await usage(page, { gas: 300 }, '2026-02');
  const before = await stores(page);
  await openBackup(page);
  await upload(page, file);
  await page.getByText('Months overwritten (1)').click();
  await page.getByText('Months removed (1)').click();
  const preview = page.locator('#backup-preview');
  await expect(preview).toContainText('January 2026');
  await expect(preview).toContainText('February 2026');
  await button(page, 'Cancel').click();
  expect(await stores(page)).toEqual(before);

  await openBackup(page);
  await upload(page, file);
  await expect(preview).toBeVisible();
  const invalid = JSON.parse(file.buffer);
  invalid.book.entries.push(invalid.book.entries[0]);
  await upload(page, { ...file, name: 'invalid.json', buffer: Buffer.from(JSON.stringify(invalid)) });
  await expect(page.locator('dialog [role=alert]')).toContainText('distinct months');
  await expect(button(page, 'Restore backup')).toHaveCount(0);
  expect(await stores(page)).toEqual(before);

  await upload(page, file);
  await page.locator('#restore input[type=checkbox]').check();
  await page.evaluate(() => localStorage.setItem('ct.home.v1.weather', '{"other":4}'));
  const changed = await stores(page);
  await button(page, 'Restore backup').click();
  await expect(page.locator('dialog [role=alert]')).toContainText('changed since the preview');
  expect(await stores(page)).toEqual(changed);

  await upload(page, file);
  await page.locator('#restore input[type=checkbox]').check();
  await page.route('**/api/ledger', route => route.fulfill({ status: 400, json: 'Invalid reading' }), { times: 1 });
  await button(page, 'Restore backup').click();
  await expect(page.locator('dialog [role=alert]')).toHaveText('Invalid reading');
  expect(await stores(page)).toEqual(changed);

  await upload(page, file);
  await page.locator('#restore input[type=checkbox]').check();
  await button(page, 'Restore backup').click();
  await expect(page.locator('dialog')).toBeHidden();
  expect(await book(page)).toEqual(JSON.parse(file.buffer).book);
  await expect(page.locator('.statement tbody')).toContainText('120 kWh');
});
