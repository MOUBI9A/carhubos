import { test, expect } from '@playwright/test';
import { fixtureDatabase } from './fixtures';

/** "Try the demo": no account, everything is open, and nothing is saved. */
test.describe('The public demo', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  let made: string | null = null;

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
    await prisma.$disconnect();
  });

  test.afterAll(async () => {
    if (!made) return;
    const { prisma } = fixtureDatabase();
    await prisma.siteVisit.deleteMany({ where: { agencyId: made } });
    await prisma.agency.delete({ where: { id: made } });
    await prisma.$disconnect();
  });

  test('opens from the first page, and a press on "Save" explains instead of saving', async ({ page }) => {
    await page.goto('/landing');
    await page.getByRole('link', { name: 'Try the demo' }).first().click();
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
});
