import { test, expect, type Page } from '@playwright/test';

/**
 * What other agencies say about a client, inside the booking window. The setup adds a client
 * nobody knows ("Test Renter") and one that was blocked for false papers ("Flagged Renter").
 */
test.describe('The check of a client', () => {
  async function choose(page: Page, name: string) {
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'New booking', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New booking' });
    await dialog.getByRole('button', { name: 'Choose a client' }).click();
    await dialog.getByRole('textbox', { name: 'Search', exact: true }).fill(name);
    await dialog.getByRole('option', { name: new RegExp(name) }).click();
    return { dialog, check: dialog.getByRole('region', { name: 'What other agencies say' }) };
  }

  test('says when no other agency wrote about the client', async ({ page }) => {
    const { check } = await choose(page, 'Test Renter');
    // After the booking test this client has one finished rental here, and is not a stranger any more.
    await expect(check.getByRole('heading', { name: /^(New client|You know this client)$/ })).toBeVisible();
  });

  test('a blocked client needs a written reason', async ({ page }) => {
    const { dialog, check } = await choose(page, 'Flagged Renter');
    await expect(check.getByRole('heading', { name: 'Blocked client' })).toBeVisible();
    await expect(check.getByRole('alert')).toContainText('False papers');

    await dialog.getByRole('radio').first().click();
    const save = dialog.getByRole('button', { name: 'Save the booking' });
    await expect(save).toBeDisabled();
    await check.getByLabel(/A manager must decide/).fill('The owner knows him and took a double deposit.');
    await expect(save).toBeEnabled();
  });
});
