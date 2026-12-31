import { test, expect, type Page } from '@playwright/test';
import { API_URL } from '../playwright.config';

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
    // Folding the part in the middle of the writing does not leave the buttons closed.
    await part('Contract').getByRole('button', { name: 'Fill in the contract' }).click();
    const fold = part('Contract').getByRole('button', { name: /^Contract/ });
    await fold.click();
    await fold.click();
    await expect(part('Contract').getByRole('button', { name: 'Sign on this screen' })).toBeEnabled();
    await part('Contract').getByRole('button', { name: 'Fill in the contract' }).click();
    await part('Contract').getByLabel('Driving licence number').fill('12/345678');
    await part('Contract').getByLabel('Address of the client').fill('12 rue Atlas, Casablanca');
    // Not before it is saved: the contract would open without the address.
    await expect(part('Contract').getByRole('button', { name: 'Sign on this screen' })).toBeDisabled();
    await part('Contract').getByLabel('Kilometers now').fill('30100');
    await part('Contract').getByRole('button', { name: 'Save', exact: true }).click();
    // The fuel is still empty: it is said one time, before the client signs.
    await part('Contract').getByRole('button', { name: 'Sign on this screen' }).click();
    await expect(part('Contract').getByRole('alert')).toContainText('Fuel');
    await part('Contract').getByRole('button', { name: 'Fill them in now' }).click();
    await part('Contract').getByRole('button', { name: '¾' }).click();
    await part('Contract').getByRole('button', { name: 'Save', exact: true }).click();
    await part('Contract').getByRole('button', { name: 'Sign on this screen' }).click();
    const paper = page.getByRole('dialog', { name: 'Sign the contract' });
    await expect(paper.getByText(/3.000 MAD \((cash|espèces)\)/)).toBeVisible();
    await expect(paper.getByText('3/4')).toBeVisible();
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
    // The deposit is received only when somebody says so, with how it was given.
    await part('Deposit').getByRole('radio', { name: 'Cheque' }).click();
    await part('Deposit').getByRole('button', { name: 'I received the deposit' }).click();
    await expect(part('Deposit').getByText('You have 3,000 MAD (cheque)')).toBeVisible();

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
    // The client is still at the desk: first the deposit, then the rating when the window closes.
    await expect(booking.getByText('Give the deposit back: 3,000 MAD')).toBeVisible();
    await part('Deposit').getByRole('button', { name: 'Give the deposit back' }).click();
    await expect(booking.getByText('Before the client goes')).toBeHidden();
    await booking.getByRole('button', { name: 'Close' }).click();
    const rating = page.getByRole('dialog', { name: 'How was this client?' });
    await expect(rating.getByRole('button', { name: 'Send review' })).toBeDisabled();
    await rating.getByRole('radio', { name: '4/5' }).click();
    await expect(rating.getByRole('button', { name: 'Send review' })).toBeEnabled();
  });

  test('the car is given at the airport at an hour, and the team can change it later', async ({ page }) => {
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Choose a client' }).click();
    await dialog.getByRole('textbox', { name: 'Search', exact: true }).fill('Test Renter');
    await dialog.getByRole('option', { name: /Test Renter/ }).click();
    await days(dialog, 50, 52);
    const give = dialog.getByRole('group', { name: 'Where and when do you give the car?' });
    await give.getByRole('button', { name: 'Airport' }).click();
    await expect(give.getByLabel('Place')).toHaveValue('Airport');
    await give.getByLabel('Place').fill('Airport Mohammed V, terminal 1');
    await give.getByLabel('Hour').fill('14:30');
    await dialog.getByRole('radio').first().click();
    await dialog.getByRole('button', { name: 'Save the booking' }).click();
    await expect(dialog).toBeHidden();

    // It is on the booking, and the return can be somewhere else.
    const booking = page.getByRole('dialog', { name: 'Booking', exact: true });
    const part = booking.getByRole('region', { name: 'Place and hour' });
    await expect(part.getByRole('button', { name: /Place and hour/ })).toContainText('14:30, Airport Mohammed V, terminal 1');
    await part.getByRole('button', { name: /Place and hour/ }).click();
    await part.getByRole('button', { name: 'Change' }).click();
    const back = part.getByRole('group', { name: 'The car comes back' });
    await back.getByRole('button', { name: 'Hotel' }).click();
    await back.getByLabel('Hour').fill('09:00');
    await part.getByLabel(/A word for the team/).fill('Flight AT 201');
    await part.getByRole('button', { name: 'Save' }).click();
    await expect(part.getByText('09:00, Hotel')).toBeVisible();
    await expect(part.getByText('Flight AT 201')).toBeVisible();
    // An hour that is not an hour never reaches the database.
    const id = new URL(page.url()).searchParams.get('booking');
    const answer = await page.request.patch(`${API_URL}/bookings/${id}/handover`, { data: { giveTime: '25:00' } });
    expect(answer.status()).toBe(400);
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
