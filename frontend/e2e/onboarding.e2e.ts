import { test, expect } from '@playwright/test';
import { API_URL } from '../playwright.config';

test.describe('A new agency', () => {
  // Nobody is logged in at the start (not the shared owner of the setup).
  test.use({ storageState: { cookies: [], origins: [] } });

  const password = 'Password123!';
  const newAgency = (kind: string) => {
    const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    return { email: `${kind}+${stamp}@test.ma`, password, name: 'New Owner', role: 'OWNER', agencyName: `Atlas Rentals ${stamp}` };
  };

  test('must confirm the email before anything else', async ({ page, request }) => {
    const data = newAgency('unverified');
    expect((await request.post(`${API_URL}/auth/register`, { data })).ok()).toBeTruthy();

    await page.goto('/login');
    await page.getByPlaceholder('name@agency.com').fill(data.email);
    await page.locator('input[type="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL('**/verify-email**');

    await page.goto('/dashboard');
    await page.waitForURL('**/verify-email**');
  });

  test('email, four short steps, then the first page', async ({ page, request }) => {
    test.setTimeout(60_000);
    const data = newAgency('flow');
    const answer = await request.post(`${API_URL}/auth/register`, { data });
    expect(answer.ok()).toBeTruthy();
    const token = (await answer.json()).debugVerificationToken;
    expect(token).toBeTruthy();

    await page.goto(`/verify-email?token=${token}`);
    await page.waitForURL('**/onboarding**', { timeout: 15_000 });
    const next = page.locator('[data-next]');

    // 1. The agency.
    await expect(page.getByRole('heading', { name: 'Your agency', exact: true })).toBeVisible();
    await page.getByLabel(/^Phone/).fill('+212522123456');
    await next.click();
    // 2. The usual choices are already made.
    await expect(page.getByRole('heading', { name: 'Your agency', exact: true })).toBeHidden();
    await next.click();
    // 3. One car.
    await page.locator('[data-add-car]').click();
    await page.locator('main form input').nth(3).fill(`1234-A-${String(Date.now()).slice(-2)}`);
    await page.locator('main form button[type="submit"]').click();
    await expect(page.locator('main form')).toBeHidden();
    await next.click();
    // 4. Look once more, and open.
    await expect(page.getByText(data.agencyName).first()).toBeVisible();
    await next.click();

    await page.waitForURL('**/dashboard**', { timeout: 15_000 });
    // The first page shows the guide of the first week: the car of the set-up is done, the first booking is next.
    await expect(page.getByRole('heading', { name: 'Your first week' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Add your cars/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Make your first booking/ })).toBeVisible();
  });
});
