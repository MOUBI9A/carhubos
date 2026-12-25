import { test, expect, type Page } from '@playwright/test';

const plus = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The daily work: one window, four short steps. */
test.describe('New booking', () => {
  const open = async (page: Page) => {
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'New booking', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New booking' });
    await expect(dialog).toBeVisible();
    return dialog;
  };
  /** Counted from the first day the window offers: today in Morocco, as the app sees it. */
  const days = async (dialog: Awaited<ReturnType<typeof open>>, from: number, to: number) => {
    const leaves = dialog.getByLabel('The car leaves on');
    await expect(leaves).not.toHaveValue('');
    const today = await leaves.inputValue();
    await leaves.fill(plus(today, from));
    await dialog.getByLabel('The car comes back on').fill(plus(today, to));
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
    const back = booking.getByLabel('The car comes back on');
    await back.fill(plus(await back.inputValue(), 1));
    await expect(booking.getByText(/^5 days, before: /)).toBeVisible();
    await booking.getByRole('button', { name: 'Save the change' }).click();
    await expect(booking.getByText('Tell the client on WhatsApp')).toBeVisible();
    await expect(booking.getByText('(5 days)')).toBeVisible();
  });

  test('the whole rental at the desk: contract, money, deposit, car out, car back', async ({ page }) => {
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Choose a client' }).click();
    await dialog.getByRole('textbox', { name: 'Search', exact: true }).fill('Test Renter');
    await dialog.getByRole('option', { name: /Test Renter/ }).click();
    await days(dialog, 0, 2);
    await dialog.getByRole('radio').first().click();
    await dialog.getByLabel('Deposit in dirhams (you can leave it empty)').fill('3000');
    await dialog.getByRole('button', { name: 'Save the booking' }).click();

    // One thing after the other: the window opens the part that is not done yet.
    const booking = page.getByRole('dialog', { name: 'Booking', exact: true });
    const part = (name: string) => booking.getByRole('region', { name });
    await part('Contract').getByRole('button', { name: 'Add the driving licence and the address' }).click();
    await part('Contract').getByLabel('Driving licence number').fill('12/345678');
    await part('Contract').getByLabel('Address of the client').fill('12 rue Atlas, Casablanca');
    await part('Contract').getByRole('button', { name: 'Save', exact: true }).click();
    await part('Contract').getByRole('button', { name: 'Sign on this screen' }).click();
    const paper = page.getByRole('dialog', { name: 'Sign the contract' });
    await expect(paper.getByText('12 rue Atlas, Casablanca')).toBeVisible();
    const pad = paper.locator('canvas');
    await pad.scrollIntoViewIfNeeded();
    const box = (await pad.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 30, { steps: 6 });
    await page.mouse.move(box.x + 200, box.y + 80, { steps: 6 });
    await page.mouse.up();
    await paper.getByRole('button', { name: 'I agree and I sign' }).click();
    await expect(part('Contract').getByText('Signed', { exact: true })).toBeVisible();

    await part('Payment').getByRole('button', { name: 'The client pays' }).click();
    await part('Payment').getByRole('button', { name: 'Save the payment' }).click();
    await expect(part('Payment').getByText('Everything is paid')).toBeVisible();
    await part('Deposit').getByRole('button', { name: 'I received the deposit' }).click();
    await expect(part('Deposit').getByText('You have 3,000 MAD')).toBeVisible();

    await booking.getByRole('button', { name: 'Give the car to the client' }).click();
    // Only the photos are missing: the paper and the money are done.
    await expect(booking.getByText('Not done yet:')).toBeVisible();
    await expect(booking.locator('form').getByRole('listitem')).toHaveText(['There are no photos of the car']);
    await booking.getByLabel('Kilometers').fill('30100');
    await booking.getByRole('button', { name: 'Give the car to the client' }).click();
    await expect(page.getByText('The car is with the client')).toBeVisible();

    await page.getByRole('button', { name: /Test Renter/ }).filter({ hasText: 'On rent' }).first().click();
    await booking.getByRole('button', { name: 'The car is back' }).click();
    await booking.getByLabel('Kilometers').fill('30250');
    await booking.getByRole('button', { name: 'The car is back' }).click();
    await expect(page.getByRole('dialog', { name: 'How was this client?' })).toBeVisible();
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
