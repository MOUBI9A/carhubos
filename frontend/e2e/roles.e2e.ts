import { test, expect } from '@playwright/test';

/**
 * Every user type must be able to log in and land on its own area.
 * These accounts come from `node prisma/seed-roles.js` (password admin123).
 */
test.describe('Role-based login routing', () => {
  // Start each test unauthenticated (override the shared owner storageState).
  test.use({ storageState: { cookies: [], origins: [] } });

  const cases = [
    { role: 'ROOT_ADMIN', email: 'root@carhub.os', landing: '/admin', marker: 'Overview' },
    { role: 'OWNER', email: 'owner@carhub.os', landing: '/dashboard', marker: 'Money received this month' },
    { role: 'MANAGER', email: 'manager@carhub.os', landing: '/dashboard', marker: 'Money received this month' },
    { role: 'AGENT', email: 'agent@carhub.os', landing: '/agent', marker: 'Bookings to accept' },
    { role: 'RENTER', email: 'renter@carhub.os', landing: '/portal', marker: 'My documents' },
  ];

  for (const c of cases) {
    test(`${c.role} logs in and lands on ${c.landing}`, async ({ page }) => {
      await page.goto('/login');
      await page.getByPlaceholder('name@agency.com').fill(c.email);
      await page.locator('input[type="password"]').fill('admin123');
      await page.locator('form button[type="submit"]').click();

      await page.waitForURL(`**${c.landing}`);
      await expect(page.getByText(c.marker, { exact: false }).first()).toBeVisible();
    });
  }

  test('agent navigation never offers owner-only Work Orders', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('name@agency.com').fill('agent@carhub.os');
    await page.locator('input[type="password"]').fill('admin123');
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL('**/agent');
    await expect(page.locator('a[href="/dashboard/work-orders"]')).toHaveCount(0);
  });

  test('manager navigation keeps its permitted Work Orders route', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('name@agency.com').fill('manager@carhub.os');
    await page.locator('input[type="password"]').fill('admin123');
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL('**/dashboard');
    await expect(page.locator('a[href="/dashboard/work-orders"]')).toBeVisible();
  });

  test('a renter cannot reach the owner dashboard (role gate)', async ({ page }) => {
    // Log in as renter, then try to open /dashboard directly.
    await page.goto('/login');
    await page.getByPlaceholder('name@agency.com').fill('renter@carhub.os');
    await page.locator('input[type="password"]').fill('admin123');
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL('**/portal');

    await page.goto('/dashboard');
    // The gate bounces a renter back to their portal.
    await page.waitForURL('**/portal');
  });
});
