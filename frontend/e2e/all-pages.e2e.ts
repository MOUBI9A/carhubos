import { test, expect } from '@playwright/test';

/**
 * Every page of the owner opens: a title is on the screen and nothing breaks.
 * It does not check what a page does; that is the work of the other tests.
 */
const PAGES = [
  '/dashboard', '/dashboard/bookings', '/dashboard/requests', '/dashboard/waitlist',
  '/dashboard/fleet', '/dashboard/vault', '/dashboard/guardian', '/dashboard/accidents', '/dashboard/fines',
  '/dashboard/customers', '/dashboard/old-rentals', '/dashboard/blacklist', '/dashboard/tasks',
  '/dashboard/erp', '/dashboard/finance', '/dashboard/invoices', '/dashboard/reports',
  '/dashboard/work-orders', '/dashboard/diagnostics', '/dashboard/hub',
  '/dashboard/website', '/dashboard/reviews',
  '/dashboard/settings', '/dashboard/prices', '/dashboard/staff', '/dashboard/automations', '/dashboard/vault-files', '/dashboard/billing', '/dashboard/connect',
  '/dashboard/help', '/dashboard/search',
];

test('every page of the owner opens without an error', async ({ page }) => {
  test.setTimeout(120_000);
  const broken: string[] = [];
  page.on('pageerror', (err) => broken.push(`${page.url()}: ${err.message}`));
  for (const path of PAGES) {
    const answers: string[] = [];
    const listen = (r: import('@playwright/test').Response) => {
      if (r.status() >= 500) answers.push(`${r.status()} ${r.url()}`);
    };
    page.on('response', listen);
    await page.goto(path);
    await expect(page.getByRole('main').getByRole('heading').first(), path).toBeVisible();
    await expect(page.getByText(/Something went wrong|Application error/i), path).toHaveCount(0);
    page.off('response', listen);
    expect(answers, path).toEqual([]);
  }
  expect(broken).toEqual([]);
});

/** The words come as one small file for each language. A page in French must not fall back to English. */
test('a page in French is in French, and stays so after a click', async ({ page, context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'fr', url: 'http://localhost:3002' }]);
  await page.goto('/dashboard/customers');
  await expect(page.getByRole('heading', { name: 'Clients', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ajouter un client' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add client' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajouter un client' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Nouveau client' })).toBeVisible();
});
