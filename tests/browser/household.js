import { expect } from 'playwright/test';

export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const field = (page, name) => page.locator(`[name="${name}"]`);
export const book = page => page.evaluate(() => JSON.parse(localStorage.getItem('ct.home.v1')));
export const tab = (page, name) => page.locator('nav').getByRole('link', { name }).click();

export async function startHousehold(page, baseURL) {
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
}

export async function switchTo(page, household) {
  await page.locator('#profile').click();
  await button(page.locator('dialog'), household).click();
  await expect(page.locator('#profile')).toHaveText(household);
}

export async function usage(page, values, month) {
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
