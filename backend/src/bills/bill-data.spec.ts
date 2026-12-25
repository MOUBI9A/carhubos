import { splitVat, totalOf } from './bill-data';
import { billHtml } from './bill-html';

describe('client invoices', () => {
  const lines = [
    { text: 'Location', amount: 1000, vat: true },
    { text: 'Siège enfant', amount: 200, vat: true },
    { text: 'Amende', amount: 300, vat: false },
  ];
  const data = {
    v: 1 as const, locale: 'fr' as const,
    seller: { name: 'Riad <b>Cars</b>', address: 'Rabat', phone: '+212600000000', email: null, ice: '001', line: 'RC 12', logoUrl: 'http://169.254.169.254/x' },
    buyer: { name: 'Société "A" & fils', address: null, ice: '002', phone: null },
    car: 'Dacia Logan', plate: '1-A-6', from: '2026-12-01', to: '2026-12-05', days: 4, lines, vatRate: 20,
  };
  const head = { number: '2026-0001', kind: 'INVOICE', issuedAt: new Date('2026-12-05T10:00:00Z'), paid: 500 };

  it('takes the VAT out of the price, but not of a fine', () => {
    expect(splitVat(lines, 20)).toEqual({ total: 1500, vat: 200, net: 1300 });
    expect(splitVat(lines, 0)).toEqual({ total: 1500, vat: 0, net: 1500 });
    expect(totalOf([{ text: '', amount: 0.1, vat: true }, { text: '', amount: 0.2, vat: true }])).toBe(0.3);
  });
  it('writes typed text as text, and opens no address that is not our storage', () => {
    const html = billHtml(data, head);
    expect(html).toContain('Riad &lt;b&gt;Cars&lt;/b&gt;');
    expect(html).toContain('Société &quot;A&quot; &amp; fils');
    expect(html).not.toContain('169.254');
    expect(html).toContain('Reste à payer');
  });
  it('says paid when it is paid, and shows a credit note with a minus', () => {
    expect(billHtml(data, { ...head, paid: 1500 })).toContain('Facture payée');
    const credit = billHtml({ ...data, creditOf: { number: '2026-0001', day: '2026-12-05' } }, { ...head, number: '2026-0002', kind: 'CREDIT', paid: null });
    expect(credit).toContain('Facture d’avoir');
    expect(credit).toMatch(/-1.500,00 MAD/);
    expect(credit).not.toContain('Reste à payer');
  });
});
