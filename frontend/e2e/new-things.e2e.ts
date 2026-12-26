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
