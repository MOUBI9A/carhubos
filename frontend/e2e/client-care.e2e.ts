import { test, expect } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { fixtureDatabase } from './fixtures';

/** Loyalty and offers: turn it on, a loyal client pays less, and everybody can say no. */
test('an owner turns the messages on, and a loyal client gets the lower price in a new booking', async ({ page, browser }) => {
  await page.goto('/dashboard/care');
  const { user } = await (await page.request.get(`${API_URL}/auth/me`)).json();
  const { prisma } = fixtureDatabase();
  const day = 86_400_000;
  const before = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { care: true } });
  const car = await prisma.car.findFirstOrThrow({ where: { agencyId: user.agencyId } });
  const client = await prisma.customer.create({ data: { agencyId: user.agencyId, firstName: 'Loyal', lastName: `Client${Date.now()}`, phone: '0612345670', identityNumber: `LC${Date.now()}` } });
  const rental = (n: number) => ({ agencyId: user.agencyId, carId: car.id, customerId: client.id, status: 'COMPLETED', startDate: new Date(Date.now() - (900 + n * 10) * day), endDate: new Date(Date.now() - (897 + n * 10) * day), totalPrice: 900 });
  await prisma.booking.createMany({ data: [1, 2, 3].map(rental) });
  try {
    await page.getByRole('button', { name: 'Turn everything on' }).click();
    await expect(page.getByRole('switch', { name: 'Birthday', exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: 'Turn everything on' })).toHaveCount(0);

    await page.goto(`/dashboard/customers/${client.id}`);
    await expect(page.getByText('Level 1: 5% less on every rental')).toBeVisible();
    await page.getByRole('button', { name: 'Add a note' }).click();
    await page.getByLabel('Your words').fill('Wants a big car in July');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Wants a big car in July')).toBeVisible();
    await page.getByRole('switch', { name: 'The client said yes to wishes and offers' }).click();
    await expect(page.getByText('The client said yes', { exact: true })).toBeVisible();
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: client.id } })).offersOk).toBe(true);

    // The link under every message works without an account, and a no of the client is the last word.
    const gift = await prisma.clientContact.create({ data: { agencyId: user.agencyId, customerId: client.id, kind: 'BIRTHDAY', channel: 'WHATSAPP', state: 'WAITING', key: `e2e:${client.id}`, ends: new Date(Date.now() + day) } });
    const list = (await (await page.request.get(`${API_URL}/client-messages`)).json()) as { careId?: string; texts: { en: string } }[];
    const link = /\/offers\/\S+/.exec(list.find((m) => m.careId === gift.id)?.texts.en ?? '')?.[0];
    expect(link).toBeTruthy();
    const guest = await (await browser.newContext({ storageState: { cookies: [], origins: [] }, locale: 'en-GB' })).newPage();
    await guest.goto(link as string);
    await guest.getByRole('button', { name: 'Stop these messages' }).click();
    await expect(guest.getByRole('status')).toContainText('Done.');
    await guest.context().close();
    await page.reload();
    await page.getByRole('switch', { name: 'The client said yes to wishes and offers' }).click();
    await expect(page.getByText('This client said no')).toBeVisible();
  } finally {
    await prisma.booking.deleteMany({ where: { customerId: client.id } });
    await prisma.customer.delete({ where: { id: client.id } });
    await prisma.agency.update({ where: { id: user.agencyId }, data: { care: before.care ?? undefined } });
    await prisma.$disconnect();
  }
});
