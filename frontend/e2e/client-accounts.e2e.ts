import { test, expect, type Browser, type Page } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { fixtureDatabase } from './fixtures';

/** Two ways to an account for somebody who rents cars: alone, or with the link of an agency. */
const stranger = async (browser: Browser) => (await browser.newContext({ storageState: { cookies: [], origins: [] }, locale: 'en-GB' })).newPage();

/** Presses the button of the form and opens the link of the email (the test server gives the key back). */
async function signUp(page: Page) {
  const [answer] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/auth/register')), page.getByRole('button', { name: 'Create my account' }).click()]);
  expect(answer.status()).toBe(201);
  const { debugVerificationToken } = await answer.json();
  await page.waitForURL('**/verify-email');
  await expect(page.getByText('Then your page opens.')).toBeVisible();
  await page.goto(`/verify-email?token=${debugVerificationToken}`);
  await page.waitForURL('**/portal');
}

test('a client makes an account alone, writes the papers one time, and the form is filled next time', async ({ browser }) => {
  const page = await stranger(browser);
  const email = `alone-${Date.now()}@e2e.test`;
  await page.goto('/login');
  await page.getByRole('link', { name: 'Create a client account' }).click();
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Write your name.' })).toBeVisible();
  await page.getByLabel('Your name').fill('Salma Alone');
  await page.getByLabel('Your phone').fill('06 12 34 56 78');
  await page.getByLabel('Your email').fill(email);
  await page.getByLabel('Choose a password').fill('a-long-password');
  await signUp(page);

  const mine = page.getByRole('region', { name: 'My information' });
  await expect(mine).toContainText('Rent faster');
  await mine.getByRole('button', { name: 'Write my information' }).click();
  const form = page.getByRole('dialog', { name: 'My information' });
  await expect(form.getByLabel('Your phone')).toHaveValue('06 12 34 56 78');
  await form.getByLabel('Its number').fill(`e2e${Date.now()}`);
  await form.getByLabel('Driving licence number').fill('12/345678');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(mine).toContainText('My information is ready');

  const { items } = await (await page.request.get(`${API_URL}/public/market`)).json();
  if (items.length) {
    await page.goto(`/cars/${items[0].id}`);
    await expect(page.locator('#ask-name')).toHaveValue('Salma Alone');
    await expect(page.locator('#ask-phone')).toHaveValue('06 12 34 56 78');
    await expect(page.getByText(`You are logged in as ${email}.`)).toBeVisible();
  }
  // Nothing of an agency opens.
  expect([401, 403]).toContain((await page.request.get(`${API_URL}/customers`)).status());
  await page.context().close();
});

test('the link of the agency opens the page of its client, one time, and shows the rental', async ({ page, browser }) => {
  await page.goto('/dashboard');
  const { user } = await (await page.request.get(`${API_URL}/auth/me`)).json();
  const { prisma } = fixtureDatabase();
  const day = 86_400_000;
  const car = await prisma.car.findFirstOrThrow({ where: { agencyId: user.agencyId } });
  const client = await prisma.customer.create({ data: { agencyId: user.agencyId, firstName: 'Karim', lastName: `Linked${Date.now()}`, phone: '0612345679', identityNumber: `LK${Date.now()}` } });
  const booking = await prisma.booking.create({ data: { agencyId: user.agencyId, carId: car.id, customerId: client.id, status: 'APPROVED', startDate: new Date(Date.now() + 500 * day), endDate: new Date(Date.now() + 503 * day), totalPrice: 900 } });
  let account: string | undefined;
  try {
    await page.goto(`/dashboard/bookings?booking=${booking.id}`);
    await page.getByRole('button', { name: /^Page of the client/ }).click();
    await expect(page.getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/212612345679\?text=.*%2Fmy%2F/);
    const { link } = await (await page.request.get(`${API_URL}/client-space/${client.id}`)).json();
    const path = new URL(link).pathname;

    const guest = await stranger(browser);
    await guest.goto(path);
    await expect(guest.getByRole('heading', { name: 'Hello Karim' })).toBeVisible();
    await expect(guest.getByText(`${car.brand} ${car.model}`)).toBeVisible();
    await expect(guest.getByLabel('Your phone')).toHaveCount(0);
    await guest.getByLabel('Your email').fill(`linked-${Date.now()}@e2e.test`);
    await guest.getByLabel('Choose a password').fill('a-long-password');
    await signUp(guest);
    await expect(guest.getByRole('region', { name: 'Your next car' })).toContainText(`${car.brand} ${car.model}`);
    account = (await prisma.customer.findUniqueOrThrow({ where: { id: client.id } })).userId ?? undefined;
    expect(account).toBeTruthy();
    await guest.context().close();

    // Somebody else with the same link only finds the door to log in.
    const second = await stranger(browser);
    await second.goto(path);
    await expect(second.getByText('This page is open already. Log in.')).toBeVisible();
    await expect(second.getByRole('button', { name: 'Create my account' })).toHaveCount(0);
    await second.goto(`${path.slice(0, -1)}${path.endsWith('0') ? '1' : '0'}`);
    await expect(second.getByText('This link does not work any more')).toBeVisible();
    await second.context().close();
  } finally {
    await prisma.booking.delete({ where: { id: booking.id } });
    await prisma.customer.delete({ where: { id: client.id } });
    if (account) await prisma.user.delete({ where: { id: account } });
    await prisma.$disconnect();
  }
});
