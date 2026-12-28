import { test, expect } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { fixtureDatabase } from './fixtures';

/** The WhatsApp messages of the day: CarHub writes them, a person sends them, and nobody gets one twice. */
test('a car that is late gives a ready message, and it leaves the list once WhatsApp was opened', async ({ page, context }) => {
  await context.route(/wa\.me/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'WhatsApp' }));
  await page.goto('/dashboard');
  const { user } = await (await page.request.get(`${API_URL}/auth/me`)).json();
  const { prisma } = fixtureDatabase();
  const car = await prisma.car.findFirstOrThrow({ where: { agencyId: user.agencyId } });
  const day = 86_400_000;
  const client = await prisma.customer.create({ data: { agencyId: user.agencyId, firstName: 'Late', lastName: `Client${Date.now()}`, phone: '0612345678', identityNumber: `LT${Date.now()}` } });
  const booking = await prisma.booking.create({ data: { agencyId: user.agencyId, carId: car.id, customerId: client.id, status: 'ACTIVE', startDate: new Date(Date.now() - 400 * day), endDate: new Date(Date.now() - 3 * day), totalPrice: 900 } });
  try {
    await page.goto('/dashboard/messages');
    const row = page.getByRole('listitem').filter({ hasText: client.lastName });
    await expect(row).toContainText(/retour|due back/);
    await row.getByRole('button', { name: 'en' }).click();
    const link = row.getByRole('link', { name: 'Open in WhatsApp' });
    await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/212612345678\?text=Hello%20Late/);
    const [popup] = await Promise.all([context.waitForEvent('page'), link.click()]);
    await popup.close();
    await expect(row.getByRole('button', { name: 'Not sent' })).toBeVisible();
    await page.reload();
    await expect(row.getByRole('link', { name: 'Open in WhatsApp' })).toHaveCount(0);
    expect(await prisma.clientMessage.count({ where: { bookingId: booking.id, kind: 'LATE' } })).toBe(1);
    await row.getByRole('button', { name: 'Not sent' }).click();
    await expect(row.getByRole('link', { name: 'Open in WhatsApp' })).toBeVisible();
  } finally {
    await prisma.booking.delete({ where: { id: booking.id } });
    await prisma.customer.delete({ where: { id: client.id } });
    await prisma.$disconnect();
  }
});
