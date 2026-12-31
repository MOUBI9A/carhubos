import { buildContract, closeLines, hideSecrets, readContract } from './contract-data';
import { contractHtml, isSignature } from './contract-html';

const drawing = `data:image/png;base64,${'iVBORw0KGgo'.repeat(60)}`;
const booking = (over: any = {}) =>
  ({
    id: '1b2c3d4e-0000', startDate: new Date('2026-12-26T00:00:00Z'), endDate: new Date('2027-01-02T00:00:00Z'), status: 'APPROVED',
    totalPrice: 2170, depositAmount: 5000, depositMethod: 'CASH', kmOut: null, fuelOut: 8,
    car: { brand: 'Dacia', model: 'Logan', year: 2024, licensePlate: '1234-A-6', mileage: 45200 },
    customer: { firstName: 'Salma', lastName: 'Idrissi', phone: '0661223344', identityType: 'CIN', identityNumber: 'BE778812' },
    agency: { name: 'Atlas Cars', address: 'Casablanca', businessPhone: '0600000100', taxId: '0012', logoUrl: null, emailLanguage: 'fr', prices: { kmPerDay: 200, kmPrice: 1.5 }, contractTerms: null },
    extras: [{ kind: 'CHILD_SEAT', label: null, amount: 280 }],
    ...over,
  });
const values = (d: ReturnType<typeof buildContract>) => d.sections.flatMap((s) => s.rows.map((r) => r.value)).join(' | ');

describe('the contract', () => {
  it('says who, which car, which days and every line of the price', () => {
    const d = buildContract(booking());
    expect(d.locale).toBe('fr');
    expect(values(d)).toContain('Salma Idrissi');
    expect(values(d)).toContain('samedi 26 décembre 2026');
    expect(d.sections[3].rows.slice(0, 3).map((r) => r.value.replace(/\s/g, ' '))).toEqual(['1 890 MAD', '280 MAD', '2 170 MAD']);
    expect(values(d).replace(/\s/g, ' ')).toContain('200 km par jour');
    expect(d.terms).toHaveLength(9);
  });

  it('uses the rules the agency wrote', () => {
    expect(buildContract(booking({ agency: { ...booking().agency, contractTerms: 'Règle 1\n\n Règle 2 ' } })).terms).toEqual(['Règle 1', 'Règle 2']);
  });

  it('never prints the temporary number of a website client', () => {
    const d = buildContract(booking({ customer: { ...booking().customer, lastName: '-', identityNumber: 'WEB-1234ABCD' } }));
    expect(values(d)).not.toContain('WEB-');
    expect(d.client).toBe('Salma');
  });

  it('shows only the end of the ID number on the page of the link', () => {
    const open = values(hideSecrets(buildContract(booking())));
    expect(open).toContain('••••812');
    expect(open).not.toContain('BE778812');
  });

  it('closes the empty lines when the client signs, so nobody fills them in later', () => {
    const open = buildContract(booking({ fuelOut: null, depositAmount: 0, customer: { ...booking().customer, address: null } }));
    expect(values(open)).toContain('____');
    const signed = values(closeLines(open));
    expect(signed).not.toContain('____');
    expect(signed).toContain('Aucune');
    expect(values(closeLines(buildContract(booking({ depositAmount: 3000, depositMethod: 'CHEQUE' }))))).toContain('MAD (chèque)');
  });

  it('keeps old contracts readable: an old text is not data', () => {
    expect(readContract('<div>old</div>')).toBeNull();
    expect(readContract(JSON.stringify(buildContract(booking())))?.ref).toBe('1B2C3D4E');
  });
});

describe('the paper', () => {
  it('never runs what a person typed', () => {
    const html = contractHtml(buildContract(booking({ customer: { ...booking().customer, firstName: '</div><script>alert(1)</script>' } })));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('accepts only a drawing as a signature', () => {
    expect(isSignature(drawing)).toBe(true);
    expect(isSignature('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSignature(`${drawing}"><script>`)).toBe(false);
    expect(isSignature('data:image/png;base64,AAAA')).toBe(false);
    const html = contractHtml(buildContract(booking()), { image: drawing, name: 'Salma <b>', at: new Date('2026-12-26T10:00:00Z') });
    expect(html).toContain(`src="${drawing}"`);
    expect(html).toContain('Salma &lt;b&gt;');
  });
});
