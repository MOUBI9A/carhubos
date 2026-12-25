import { test, expect } from '@playwright/test';

test.describe('The first page of the owner', () => {
  test('shows the day: what to do, the money and the cars', async ({ page }) => {
    await page.goto('/dashboard');
    const todo = page.getByRole('region', { name: 'To do' });
    for (const box of ['Bookings to accept', 'Cars leave today', 'Cars come back today', 'Cars are late', 'Payments to check', 'Papers to renew'])
      await expect(todo.getByRole('link', { name: new RegExp(box) })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Money received this month' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your cars now' })).toBeVisible();
  });

  test('counts the cars of this agency only', async ({ page }) => {
    await page.goto('/dashboard');
    // Two cars were added by the setup; whether one is on rent depends on the other tests.
    await expect(page.getByRole('listitem').filter({ hasText: 'All cars' })).toContainText('2');
  });

  test('the history uses plain words, never codes', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
    await expect(page.getByRole('main').getByText(/\b[A-Z]{3,}[ _][A-Z]{3,}\b/)).toHaveCount(0);
  });
});
