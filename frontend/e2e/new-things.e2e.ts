import { test, expect } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { loginAsRole } from './fixtures';

test('somebody tells us what is hard, and the person who runs CarHub reads it', async ({ page, browser }) => {
  await page.goto('/dashboard/bookings');
  await page.getByRole('button', { name: 'Tell us what is hard' }).click();
  const box = page.getByRole('dialog', { name: 'Tell us what is hard' });
  const words = `I cannot find the invoices ${Date.now()}`;
  await expect(box.getByRole('button', { name: 'Send' })).toBeDisabled();
  await box.getByLabel('Your message').fill(words);
  await box.getByRole('button', { name: 'Send' }).click();
  await expect(box.getByText('Thank you. Your message is with us.')).toBeVisible();

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const admin = await context.newPage();
  await loginAsRole(admin, 'ROOT_ADMIN', '/admin');
  await admin.goto('/admin/feedback');
  const message = admin.getByRole('listitem').filter({ hasText: words });
  await expect(message).toContainText('/dashboard/bookings');
  await message.getByRole('button', { name: 'I read it' }).click();
  await expect(message.getByText('Read', { exact: true })).toBeVisible();
  // The numbers of the first page are there too, without any name.
  await admin.goto('/admin');
  await expect(admin.getByRole('heading', { name: 'How CarHub is used, last 30 days' })).toBeVisible();
  await expect(admin.getByRole('list', { name: 'From the first page to the first booking' }).getByRole('listitem')).toHaveCount(8);
  await context.close();
});

test('the rentals go to the calendar of a phone, until the link is turned off', async ({ page, request }) => {
  await page.goto('/dashboard/bookings');
  await page.getByRole('button', { name: 'In my phone calendar' }).click();
  const box = page.getByRole('dialog', { name: 'Your rentals in the calendar of your phone' });
  await box.getByRole('button', { name: 'Turn the link on' }).click();
  const address = await box.getByText(/\/api\/public\/calendar\/[\w-]{32}\.ics/).innerText();
  const token = address.match(/calendar\/([\w-]{32})\.ics/)![1];
  const feed = await request.get(`${API_URL}/public/calendar/${token}.ics`);
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toContain('text/calendar');
  expect(await feed.text()).toContain('BEGIN:VCALENDAR');

  await box.getByRole('button', { name: 'Turn off' }).click();
  await expect(box.getByRole('button', { name: 'Turn the link on' })).toBeVisible();
  expect((await request.get(`${API_URL}/public/calendar/${token}.ics`)).status()).toBe(404);
});

test('a new agency sees its first week, until it says it does not need it', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Your first week' })).toBeVisible();
  // The cars came in during the set-up; nobody put a logo on the website yet.
  await expect(page.getByRole('link', { name: /Put your logo on your website/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Add your cars/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'I do not need this guide' }).click();
  await expect(page.getByRole('heading', { name: 'Your first week' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Money received this month' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your first week' })).toHaveCount(0);
});

test('a photo of an identity card fills the form of a new client, on the device itself', async ({ page }) => {
  test.setTimeout(90_000);
  const outside: string[] = [];
  page.on('request', (r) => {
    const { hostname } = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(hostname)) outside.push(r.url());
  });
  await page.goto('/dashboard/customers?add=1');
  const form = page.getByRole('dialog', { name: 'New client' });
  const photo = form.getByLabel('Photo of the passport or of the ID card');

  // A photo without the lines of letters: nothing is written, the person types as before.
  await photo.setInputFiles('e2e/files/no-lines.jpg');
  await expect(form.getByText(/The camera could not read it/)).toBeVisible({ timeout: 60_000 });
  await expect(form.getByLabel('Last name')).toHaveValue('');

  // A made-up card (e2e/files): the check digits fit, so the name and the number are written.
  await photo.setInputFiles('e2e/files/made-up-card.jpg');
  await expect(form.getByText('The number is written. Check it against the document.')).toBeVisible({ timeout: 60_000 });
  // The name has no check digit in a document: it is shown, and written only when the person says it is right.
  await expect(form.getByLabel('Last name')).toHaveValue('');
  await expect(form.getByText('Salma Zineb El Amrani')).toBeVisible();
  await form.getByRole('button', { name: 'It is right, write it' }).click();
  await expect(form.getByLabel('First name')).toHaveValue('Salma Zineb');
  await expect(form.getByLabel('Last name')).toHaveValue('El Amrani');
  await expect(form.getByLabel('Its number')).toHaveValue('BE812345');
  await expect(form.getByLabel('Identity document')).toHaveValue('CIN');
  await form.getByRole('button', { name: /Write .*AB1234567.* instead/ }).click();
  await expect(form.getByLabel('Its number')).toHaveValue('AB1234567');
  // The photo and the reading program stay here: nothing was asked from another website.
  expect(outside.filter((url) => !/fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([]);
});
