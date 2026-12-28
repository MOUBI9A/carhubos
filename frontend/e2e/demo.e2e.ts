import { test, expect } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { fixtureDatabase } from './fixtures';

/** "Try the demo": no account, everything is open, and nothing is saved. */
test.describe('The public demo', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  let made: string | null = null;
  let madeClient = false;
  const CLIENT = 'client@demo.carhub.codes';

  test.beforeAll(async () => {
    const { prisma } = fixtureDatabase();
    if (!(await prisma.agency.findFirst({ where: { subdomain: 'demo' } }))) {
      const agency = await prisma.agency.create({
        data: {
          name: 'Demo Agency', subdomain: 'demo', isDemo: true, contactEmail: 'demo@demo.carhub.codes', onboardingStatus: 'COMPLETED',
          users: { create: { name: 'Nadia Berrada', email: 'owner@demo.carhub.codes', password: '!', role: 'OWNER', isVerified: true } },
          customers: { create: { firstName: 'Example', lastName: 'Client', phone: '+212600000100', identityType: 'CIN', identityNumber: 'ZZ900100' } },
        },
        include: { users: true },
      });
      made = agency.id;
      await prisma.agencyMembership.create({ data: { userId: agency.users[0].id, agencyId: agency.id, rolePreset: 'OWNER', capabilities: ['booking.view', 'customer.view', 'customer.manage', 'fleet.view', 'finance.view'] } });
    }
    if (!(await prisma.user.findUnique({ where: { email: CLIENT } }))) {
      await prisma.user.create({ data: { name: 'Example Client', email: CLIENT, password: '!', role: 'RENTER', isVerified: true } });
      madeClient = true;
    }
    await prisma.$disconnect();
  });

  test.afterAll(async () => {
    const { prisma } = fixtureDatabase();
    if (madeClient) await prisma.user.delete({ where: { email: CLIENT } });
    if (!made) return void (await prisma.$disconnect());
    await prisma.siteVisit.deleteMany({ where: { agencyId: made } });
    await prisma.agency.delete({ where: { id: made } });
    await prisma.$disconnect();
  });

  test('opens from the first page, and a press on "Save" explains instead of saving', async ({ page }) => {
    await page.goto('/landing');
    await page.getByRole('link', { name: 'Try the demo' }).first().click();
    await page.waitForURL('**/demo');
    await page.getByRole('button', { name: /^Owner/ }).click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByRole('region', { name: 'This is the demo' })).toBeVisible();

    await page.goto('/dashboard/customers');
    await page.getByRole('button', { name: 'Add client' }).first().click();
    const form = page.getByRole('dialog', { name: 'New client' });
    await form.getByLabel('First name').fill('Real');
    await form.getByLabel('Last name').fill('Visitor');
    await form.getByLabel('Phone').fill('0612345678');
    await form.getByLabel('Its number').fill('AB1234');
    await form.getByRole('button', { name: 'Save the client' }).click();
    const window = page.getByRole('dialog', { name: 'This works in your own agency' });
    await expect(window).toBeVisible();
    await window.getByRole('button', { name: 'Keep looking' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const { prisma } = fixtureDatabase();
    expect(await prisma.customer.count({ where: { firstName: 'Real', lastName: 'Visitor' } })).toBe(0);
    await prisma.$disconnect();

    await page.getByRole('button', { name: 'Leave the demo' }).click();
    await page.waitForURL('**/landing');
  });

  test('a visitor chooses the account: the client sees only the client pages and saves nothing', async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('button', { name: /^Client/ }).click();
    await page.waitForURL('**/portal');
    const box = page.getByRole('region', { name: 'This is the demo' });
    await expect(box).toBeVisible();
    expect((await page.request.get(`${API_URL}/portal/bookings`)).status()).toBe(200);
    // The door of an agency stays shut, and nothing is written.
    expect([401, 403]).toContain((await page.request.get(`${API_URL}/customers`)).status());
    expect((await page.request.post(`${API_URL}/portal/trust-qr`)).status()).toBe(403);
    // A client is never asked to open an agency, and no red error waits behind the window.
    await expect(page.getByRole('button', { name: /Create my agency/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Upload' }).first().click();
    const form = page.getByRole('dialog').first();
    await form.locator('input[type=file]').setInputFiles({ name: 'paper.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
    await form.getByRole('button', { name: /^(Add|Upload)$/ }).click();
    const window = page.getByRole('dialog', { name: 'Nothing is saved in the demo' });
    await expect(window.getByRole('button', { name: 'See the cars to rent' })).toBeVisible();
    await expect(page.getByText('The file was not saved. Try again.')).toHaveCount(0);
    await page.screenshot({ path: '/tmp/demo_client.png' });
    await window.getByRole('button', { name: 'Keep looking' }).click();
    await box.getByRole('button', { name: 'Owner' }).click();
    await page.waitForURL('**/dashboard');
  });
});
