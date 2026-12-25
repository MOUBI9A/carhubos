import { test, expect, type Page } from '@playwright/test';

function dateFromToday(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The daily work: one window, four short steps. */
test.describe('New booking', () => {
  const open = async (page: Page) => {
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'New booking', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New booking' });
    await expect(dialog).toBeVisible();
    return dialog;
  };
  const days = async (dialog: Awaited<ReturnType<typeof open>>, from: number, to: number) => {
    await dialog.getByLabel('The car leaves on').fill(dateFromToday(from));
    await dialog.getByLabel('The car comes back on').fill(dateFromToday(to));
  };

  test('client, days, car, save: the booking is made', async ({ page }) => {
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Choose a client' }).click();
    await dialog.getByRole('textbox', { name: 'Search', exact: true }).fill('Test Renter');
    await dialog.getByRole('option', { name: /Test Renter/ }).click();
    await days(dialog, 30, 34);
    await dialog.getByRole('radio').first().click();
    // Four days: the price is ready before anything is saved.
    await expect(dialog.getByText(/^4 days × /)).toBeVisible();
    await dialog.getByRole('button', { name: 'Save the booking' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Booking saved')).toBeVisible();

    // The booking is on the screen, confirmed, with the next step. The client calls: one day more.
    const booking = page.getByRole('dialog', { name: 'Booking', exact: true });
    await expect(booking.getByText('Confirmed')).toBeVisible();
    await expect(booking.getByRole('button', { name: 'Give the car to the client' })).toBeVisible();
    await booking.getByRole('button', { name: 'Change the days, the car or the price' }).click();
    await booking.getByLabel('The car comes back on').fill(dateFromToday(35));
    await expect(booking.getByText(/^5 days, before: /)).toBeVisible();
    await booking.getByRole('button', { name: 'Save the change' }).click();
    await expect(booking.getByText('Tell the client on WhatsApp')).toBeVisible();
    await expect(booking.getByText('(5 days)')).toBeVisible();
  });

  test('a name that nobody has gives no result', async ({ page }) => {
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Choose a client' }).click();
    await dialog.getByRole('textbox', { name: 'Search', exact: true }).fill('zzz-no-such-client');
    await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(0);
  });

  test('nothing can be saved without a client and a car', async ({ page }) => {
    const dialog = await open(page);
    await days(dialog, 40, 44);
    await expect(dialog.getByRole('button', { name: 'Save the booking' })).toBeDisabled();
  });
});
