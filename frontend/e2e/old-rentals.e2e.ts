import { test, expect } from '@playwright/test';

/** The years before CarHub: from Excel, from paper, and what the desk sees when the client comes back. */
test('old contracts come in, and the client is known at the next booking', async ({ page }) => {
  const run = Date.now().toString().slice(-6);
  await page.goto('/dashboard/old-rentals');
  await page.getByRole('button', { name: 'From Excel' }).first().click();
  const excel = page.getByRole('dialog', { name: 'Old rentals from Excel' });
  // Cells copied in Excel: one rental twice, and one line without a day.
  const cells = [
    ['Client', 'GSM', 'Voiture', 'Date de départ', 'Date de retour', 'Montant'],
    [`Zineb Old${run}`, `6${run}11`, 'Dacia Logan', '05/07/2022', '12/07/2022', '1 960,00'],
    [`Zineb Old${run}`, `06${run}11`, 'Dacia Logan', '05/07/2022', '12/07/2022', '1 960,00'],
    [`Omar Old${run}`, `06${run}22`, 'Clio', '', '', ''],
  ].map((r) => r.join('\t')).join('\n');
  await excel.getByRole('textbox').evaluate((box, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, cells);
  await expect(excel.getByText('2 lines are not added')).toBeVisible();
  await excel.getByRole('button', { name: 'Add all 1' }).click();
  await expect(excel.getByText('1 added')).toBeVisible();
  await excel.getByRole('button', { name: 'Close' }).last().click();

  // The next one is on paper, for the same client.
  await page.getByRole('button', { name: 'From paper' }).click();
  const paper = page.getByRole('dialog', { name: 'An old rental' });
  await paper.getByLabel('First and last name').fill(`Zineb Old${run}`);
  await paper.getByLabel('Phone').fill(`+212 6${run}11`);
  await paper.getByLabel('Car', { exact: true }).fill('Fiat 500');
  await paper.getByLabel('The car left on').fill('2023-08-01');
  await paper.getByRole('button', { name: 'Save' }).click();
  await expect(paper.getByRole('status')).toContainText('Saved');
  await paper.getByRole('button', { name: 'I am done' }).click();

  await page.getByRole('textbox', { name: 'Search', exact: true }).fill(`old${run}`);
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2);

  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'New booking', exact: true }).first().click();
  const booking = page.getByRole('dialog', { name: 'New booking' });
  await booking.getByRole('button', { name: 'Choose a client' }).click();
  await booking.getByRole('textbox', { name: 'Search', exact: true }).fill(`Old${run}`);
  await booking.getByRole('option', { name: new RegExp(`Old${run}`) }).click();
  const check = booking.getByRole('region', { name: 'What other agencies say' });
  await expect(check.getByRole('heading', { name: 'You know this client' })).toBeVisible();
  await expect(check).toContainText('2 rentals with you, the last one in August 2023.');
});
