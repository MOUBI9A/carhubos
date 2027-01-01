import { test, expect, Page, Route } from '@playwright/test';

/**
 * Customer detail page's "Documents of the client" panel
 * (/dashboard/customers/[id]) — the consent-gated viewer for a renter's
 * RenterDocument vault. Every relevant network call (customer detail,
 * agency/consent/request, agency/consent/documents/**) is intercepted so
 * this never touches the real backend or Supabase, same approach as
 * vault-files.e2e.ts / fleet-car-documents.e2e.ts.
 */

const CUSTOMER_ID = 'customer-e2e-1';
const RENTER_USER_ID = 'renter-user-e2e-1';

function baseCustomer(userId: string | null) {
  return {
    id: CUSTOMER_ID,
    userId,
    firstName: 'Yasmine',
    lastName: 'Bennani',
    email: null,
    phone: '+212600000001',
    identityType: 'CIN',
    identityNumber: 'E2E12345',
    nationality: 'Moroccan',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    bookings: [],
    documents: [],
    oldRentals: [],
    lifetimeSpend: 0,
  };
}

async function mockCustomerApi(page: Page, userId: string | null = RENTER_USER_ID) {
  await page.route(`**/api/customers/${CUSTOMER_ID}`, async (route: Route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(baseCustomer(userId)) });
      return;
    }
    await route.fallback();
  });
}

test.describe('Customer detail — Digital vault access panel', () => {
  test('a client without an account has nothing to ask for', async ({ page }) => {
    await mockCustomerApi(page, null);
    await page.goto(`/dashboard/customers/${CUSTOMER_ID}`);
    await expect(page.getByText('This client has no CarHub account yet.')).toBeVisible();
  });

  test('the agency chooses a paper and asks; the client has not said yes yet', async ({ page }) => {
    await mockCustomerApi(page);

    let asked: unknown;
    await page.route('**/api/agency/consent/request', async (route: Route) => {
      asked = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'grant-1',
          grantorUserId: RENTER_USER_ID,
          agencyId: 'agency-1',
          scope: ['DRIVING_LICENSE'],
          status: 'PENDING',
        }),
      });
    });
    await page.route(`**/api/agency/consent/documents/${RENTER_USER_ID}`, async (route: Route) => {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'No active consent grant', statusCode: 403 }),
      });
    });

    await page.goto(`/dashboard/customers/${CUSTOMER_ID}`);
    await expect(page.getByText('No permission yet')).toBeVisible();
    await page.getByRole('button', { name: 'Ask for other documents' }).click();
    await page.getByRole('button', { name: 'Ask the client' }).click();
    await expect(page.getByText('Choose at least one paper.')).toBeVisible();
    await page.getByLabel('Driving licence', { exact: true }).click();
    await page.getByRole('button', { name: 'Ask the client' }).click();
    await expect.poll(() => asked).toEqual({ renterUserId: RENTER_USER_ID, scope: ['DRIVING_LICENSE'] });

    await expect(page.getByText('Question sent')).toBeVisible();
    await expect(page.getByText('No permission yet')).toBeVisible();
    await expect(
      page.getByText(/The client has not said yes yet/),
    ).toBeVisible();
  });

  test('an active grant lists the consented documents with a working "View" action', async ({ page }) => {
    await mockCustomerApi(page);

    let downloadUrlCalls = 0;
    await page.route(`**/api/agency/consent/documents/${RENTER_USER_ID}`, async (route: Route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          grantId: 'grant-1',
          scope: ['DRIVING_LICENSE'],
          expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          documents: [
            {
              id: 'doc-1',
              type: 'DRIVING_LICENSE',
              label: null,
              storagePath: 'renter-documents/renter-user-e2e-1/license.jpg',
              verified: true,
            },
          ],
        }),
      });
    });
    await page.route(`**/api/agency/consent/documents/${RENTER_USER_ID}/doc-1/download-url`, async (route: Route) => {
      downloadUrlCalls++;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://mock-project.supabase.co/storage/v1/object/sign/vault-files/fake?token=abc',
          expiresInSeconds: 300,
        }),
      });
    });
    await page.context().route('https://mock-project.supabase.co/**', async (route: Route) => {
      await route.fulfill({ status: 200, contentType: 'text/plain', body: 'mock signed file content' });
    });

    await page.goto(`/dashboard/customers/${CUSTOMER_ID}`);
    await expect(page.getByText('For 3 more days')).toBeVisible();
    await expect(page.getByText('Driving licence', { exact: true }).first()).toBeVisible();

    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: 'Open Driving licence' }).click(),
    ]);
    await popup.waitForURL(/mock-project\.supabase\.co/);
    expect(downloadUrlCalls).toBe(1);
  });
});
