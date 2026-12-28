import fs from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { API_URL } from '../playwright.config';
import { fixtureAccount, fixtureDatabase, loginAsRole } from './fixtures';

async function clickAction(page: Page, label: string, endpoint: string, method = 'POST') {
  const responsePromise = page.waitForResponse((response) =>
    response.url().endsWith(endpoint) && response.request().method() === method);
  await page.getByRole('button', { name: label, exact: true }).click();
  const response = await responsePromise;
  expect(response.ok(), `${label} returned ${response.status()}`).toBeTruthy();
  return response.json();
}

test('real diagnostic workflow preserves provenance, Decimal totals and authenticated reports on all screen sizes', async ({ page, browser }, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/dashboard/diagnostics');
  await expect(page.getByRole('heading', { name: 'Car diagnostics', exact: true })).toBeVisible();
  await expect(page.getByText('Practice mode', { exact: true })).toBeVisible();
  await page.getByText('Add a workshop car', { exact: true }).click();
  await page.getByLabel('Brand', { exact: true }).fill('QA Diagnostic');
  await page.getByLabel('Model', { exact: true }).fill('Simulator vehicle');
  const vehicle = await clickAction(page, 'Save the car', '/diagnostics/vehicles');
  await expect(page.getByLabel('Car', { exact: true })).toHaveValue(vehicle.id);
  await page.getByLabel('What is wrong? (optional)').fill('Simulated cylinder 1 misfire for workflow validation.');
  const created = await clickAction(page, 'Start', '/diagnostics/sessions');
  await page.getByLabel('Problem', { exact: true }).selectOption('p0301');
  await page.getByLabel('Example number', { exact: true }).fill('17');
  const simulated = await clickAction(page, 'Show the numbers', `/diagnostics/sessions/${created.id}/simulate`);
  expect(simulated.source).toBe('SIMULATOR');
  expect(simulated.events.length).toBeGreaterThan(0);
  expect(simulated.dtcs).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'P0301' })]));
  await expect(page.getByText('Example numbers, not from a real car', { exact: true })).toBeVisible();
  const measurements = page.getByRole('region', { name: 'Readings from the car, scroll to see more' });
  const packets = measurements.getByRole('table').locator('tbody tr');
  await expect(packets).toHaveCount(20);
  await page.getByRole('button', { name: `Show all (${simulated.events.length})`, exact: true }).click();
  await expect(packets).toHaveCount(simulated.events.length);
  await page.getByRole('button', { name: 'Show the last 20', exact: true }).click();
  await expect(packets).toHaveCount(20);
  const evidenceDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the numbers', exact: true }).click();
  const evidenceDownload = await evidenceDownloadPromise;
  expect(await evidenceDownload.failure()).toBeNull();
  const evidencePath = await evidenceDownload.path();
  expect(evidencePath).toBeTruthy();
  const evidence = JSON.parse(await fs.readFile(evidencePath!, 'utf8'));
  expect(evidence.artifact).toBe('DIAGNOSTIC_SESSION_EVIDENCE');
  expect(evidence.source).toBe('SIMULATOR');
  expect(evidence.provenance).toContain('SIMULATED');
  expect(evidence.revision).toBe(simulated.revision);
  expect(evidence.events).toEqual(simulated.events);
  expect(evidence.dtcs).toEqual(simulated.dtcs);
  expect(evidence.aiProvider).toEqual(expect.objectContaining({ configured: expect.any(Boolean), name: expect.any(String) }));
  const analyzed = await clickAction(page, 'Find possible reasons', `/diagnostics/sessions/${created.id}/analyze`);
  expect(analyzed.analysis.provider).toBe('DETERMINISTIC');
  const finding = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Cylinder 1 misfire recorded' }) });
  await finding.getByLabel('Test result', { exact: true }).selectOption('FAIL');
  await finding.getByLabel('What you did and what you saw').fill('Simulation only: cylinder 1 response differed in the reproducible scenario; no physical vehicle was tested.');
  await clickAction(page, 'Save the result', `/diagnostics/sessions/${created.id}/tests`);
  await page.getByLabel('Cylinder 1 misfire recorded', { exact: true }).check();
  await page.getByLabel('Your words: what is broken, and what is still not sure').fill('Simulation-only finding reviewed against recorded evidence. Root cause and vehicle roadworthiness remain unconfirmed.');
  await page.getByLabel(/^I looked at the numbers/).check();
  const confirmed = await clickAction(page, 'Confirm', `/diagnostics/sessions/${created.id}/confirm`);
  const me = await page.request.get(`${API_URL}/auth/me`);
  expect(me.ok()).toBeTruthy();
  const actorId = (await me.json()).user.id;
  expect(confirmed.confirmation.actorId).toBe(actorId);

  await page.getByLabel('What', { exact: true }).fill('Manual simulated diagnostic labor');
  await page.getByLabel('How many, or hours', { exact: true }).fill('2');
  await page.getByLabel('Price for one, without VAT (MAD)', { exact: true }).fill('150.50');
  const estimated = await clickAction(page, 'Save the price', `/diagnostics/sessions/${created.id}/estimate`, 'PUT');
  expect(String(estimated.estimate.subtotal)).toBe('301.00');
  expect(String(estimated.estimate.tax)).toBe('60.20');
  expect(String(estimated.estimate.total)).toBe('361.20');
  expect(estimated.estimate.source).toBe('MANUAL');
  expect(estimated.estimate.fitmentVerified).toBe(false);

  const reported = await clickAction(page, 'Make the report', `/diagnostics/sessions/${created.id}/report`);
  expect(reported.status).toBe('REPORTED');
  expect(reported.report.source).toBe('SIMULATOR');
  expect(reported.report.provenance).toContain('SIMULATED');
  expect(reported.report.contentHash).toMatch(/^[a-f0-9]{64}$/);
  await expect(page.getByText('The report is ready.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Find possible reasons', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save the price', exact: true })).toBeDisabled();
  for (const [extension, button] of [['JSON', 'Download the data file'], ['PDF', 'Download the PDF']]) {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: button, exact: true }).click();
    const download = await downloadPromise;
    expect(await download.failure()).toBeNull();
    const localPath = await download.path();
    expect(localPath).toBeTruthy();
    const content = await fs.readFile(localPath!);
    if (extension === 'JSON') expect(JSON.parse(content.toString()).reportId).toBe(reported.report.reportId);
    else expect(content.subarray(0, 5).toString()).toBe('%PDF-');
  }
  const anonymous = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    expect((await anonymous.request.get(`${API_URL}/diagnostics/sessions/${created.id}/report`)).status()).toBe(401);
    expect((await anonymous.request.get(`${API_URL}/diagnostics/sessions/${created.id}/report.pdf`)).status()).toBe(401);
  } finally { await anonymous.close(); }

  // Capture the saved workspace after transient notifications have dismissed.
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
  for (const [name, width, height] of [['desktop', 1440, 1000], ['tablet', 768, 1024], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('heading', { name: 'Car diagnostics', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`diagnostics-${name}.png`), fullPage: true });
  }
});

test('an agent needs explicit grants and cannot confirm or generate a report with only view/perform', async ({ page }) => {
  await page.context().clearCookies();
  await loginAsRole(page, 'AGENT', '/agent');
  await page.goto('/agent/diagnostics');
  // Without the right, CarHub brings the agent back to the first page.
  await page.waitForURL('**/agent');
  expect((await page.request.get(`${API_URL}/diagnostics/vehicles`)).status()).toBe(403);
  const { prisma } = fixtureDatabase();
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: fixtureAccount('AGENT').email } });
    const membership = await prisma.agencyMembership.findUniqueOrThrow({ where: { userId_agencyId: { userId: user.id, agencyId: user.agencyId } } });
    await prisma.agencyMembership.update({ where: { id: membership.id }, data: {
      capabilities: [...membership.capabilities, 'diagnostics.view', 'diagnostics.perform'],
    } });
  } finally { await prisma.$disconnect(); }
  await page.goto('/agent/diagnostics');
  await expect(page.getByLabel('Car', { exact: true })).toBeVisible();
  await page.getByText('Add a workshop car', { exact: true }).click();
  await page.getByLabel('Brand', { exact: true }).fill('QA Technician');
  await page.getByLabel('Model', { exact: true }).fill('Permissions vehicle');
  const vehicle = await clickAction(page, 'Save the car', '/diagnostics/vehicles');
  await expect(page.getByLabel('Car', { exact: true })).toHaveValue(vehicle.id);
  const created = await clickAction(page, 'Start', '/diagnostics/sessions');
  await page.getByLabel('Problem', { exact: true }).selectOption('normal_idle');
  await clickAction(page, 'Show the numbers', `/diagnostics/sessions/${created.id}/simulate`);
  const analyzed = await clickAction(page, 'Find possible reasons', `/diagnostics/sessions/${created.id}/analyze`);
  await expect(page.getByText('The owner has not given you the right to confirm.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Make the report', exact: true })).toBeDisabled();
  const confirm = await page.request.post(`${API_URL}/diagnostics/sessions/${created.id}/confirm`, { data: {
    expectedRevision: analyzed.revision, findingIds: [analyzed.analysis.findings[0].id], notes: 'No confirm permission was granted to this fixture.',
  } });
  expect(confirm.status()).toBe(403);
  const report = await page.request.post(`${API_URL}/diagnostics/sessions/${created.id}/report`, { data: { expectedRevision: analyzed.revision } });
  expect(report.status()).toBe(403);
});
