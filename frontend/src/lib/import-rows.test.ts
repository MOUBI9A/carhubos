import { describe, expect, it } from 'vitest';
import { buildRows, dayText, guessColumns, hasHeader, phoneText } from './import-rows';
import { readCsv } from './sheet';

describe('reading a table', () => {
  it('understands ; , and tabs, quotes and empty lines', () => {
    expect(readCsv('\ufeffNom;Tel\r\n"El Amrani; Sara";0612345678\r\n\r\n')).toEqual([['Nom', 'Tel'], ['El Amrani; Sara', '0612345678']]);
    expect(readCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(readCsv('a,b\n"x ""y""",2')).toEqual([['a', 'b'], ['x "y"', '2']]);
  });
});

describe('finding the columns', () => {
  it('in French, English and Arabic', () => {
    expect(guessColumns('customers', ['Nom', 'Prénom', 'Téléphone', 'N° CIN', 'Remarque'])).toEqual(['fullName', 'firstName', 'phone', 'identityNumber', '']);
    expect(guessColumns('customers', ['الاسم الكامل', 'رقم الهاتف'])).toEqual(['fullName', 'phone']);
    expect(guessColumns('cars', ['Marque', 'Modèle', 'Matricule', 'Prix / jour', 'KM', 'Année'])).toEqual(['brand', 'model', 'licensePlate', 'pricePerDay', 'mileage', 'year']);
  });
  it('knows a header from data', () => {
    expect(hasHeader('customers', [['Nom', 'Tel']])).toBe(true);
    expect(hasHeader('customers', [['Sara Amrani', '0612345678']])).toBe(false);
  });
});

describe('clients', () => {
  const rows = [['Nom', 'Prénom', 'Tel', 'CIN'], ['Amrani', 'Sara', '612345678', 'be 778812'], ['Tazi', 'Omar', '', ''], ['AMRANI', 'Sara', '+212612345678', '']];
  const out = buildRows('customers', rows, guessColumns('customers', rows[0]), true);
  it('puts the names in the right place and gives the zero back', () => {
    expect(out[0]).toMatchObject({ line: 2, problem: null, title: 'Sara Amrani', data: { firstName: 'Sara', lastName: 'Amrani', phone: '0612345678' } });
  });
  it('says what is wrong, line by line', () => {
    expect(out[1].problem).toBe('No phone number');
    expect(out[2].problem).toBe('Two times in the file');
  });
  it('cuts one full name in two, and keeps a client without an ID number', () => {
    const one = buildRows('customers', [['Yassine El Idrissi', '0661 22 33 44']], ['fullName', 'phone'], false)[0];
    expect(one.data).toEqual({ firstName: 'Yassine', lastName: 'El Idrissi', phone: '0661 22 33 44' });
  });
  it('phone numbers', () => {
    expect(phoneText('661223344.0')).toBe('0661223344');
    expect(phoneText('+33 6 12 34 56 78')).toBe('+33 6 12 34 56 78');
  });
});

describe('cars', () => {
  it('reads prices, fuel and gearbox as people write them', () => {
    const out = buildRows('cars', [['Dacia Logan', '12345-a-6', '1 250,50 DH', 'Essence', 'Boîte auto', '45 200', '2023']], ['carName', 'licensePlate', 'pricePerDay', 'fuelType', 'gearbox', 'mileage', 'year'], false)[0];
    expect(out).toMatchObject({ problem: null, data: { brand: 'Dacia', model: 'Logan', licensePlate: '12345-A-6', pricePerDay: 1250.5, fuelType: 'PETROL', gearbox: 'AUTOMATIC', mileage: 45200, year: 2023 } });
  });
});

describe('papers of a client', () => {
  it('finds the licence and the address in the file of an agency', () => {
    const header = ['Nom et prénom', 'GSM', 'CIN', 'N° Permis', 'Adresse', 'E-mail'];
    expect(guessColumns('customers', header)).toEqual(['fullName', 'phone', 'identityNumber', 'licenceNumber', 'address', 'email']);
    const [row] = buildRows('customers', [header, ['Omar Tazi', '612345678', 'BK1234', '12/3456', '4 rue Atlas, Fès', 'omar@example.com']], guessColumns('customers', header), true);
    expect(row.data).toMatchObject({ licenceNumber: '12/3456', address: '4 rue Atlas, Fès', email: 'omar@example.com' });
  });
});

describe('old rentals', () => {
  const header = ['Client', 'Tél', 'CIN', 'Voiture', 'Matricule', 'Date de départ', 'Date de retour', 'Nombre de jours', 'Montant total', 'N° Contrat', 'Observation'];
  it('finds the columns in French, English and Arabic', () => {
    expect(guessColumns('rentals', header)).toEqual(['fullName', 'phone', 'identityNumber', 'car', 'plate', 'from', 'to', 'days', 'price', 'contractNumber', 'note']);
    expect(guessColumns('rentals', ['Name', 'Phone', 'Car', 'From', 'To', 'Amount'])).toEqual(['fullName', 'phone', 'car', 'from', 'to', 'price']);
    expect(guessColumns('rentals', ['الاسم الكامل', 'الهاتف', 'السيارة', 'من', 'إلى', 'عدد الأيام', 'المبلغ'])).toEqual(['fullName', 'phone', 'car', 'from', 'to', 'days', 'price']);
    // A price for one day is not what the client paid.
    expect(guessColumns('rentals', ['Prix par jour', 'Date'])).toEqual(['', 'from']);
  });
  it('reads a day in every way people write it', () => {
    for (const text of ['05/03/2022', '5-3-22', '2022-03-05', '5 mars 2022', '05.03.2022 10:30', '44625', '44625.5', 'le 5 Mars 2022', '5 مارس 2022']) expect(dayText(text), text).toBe('2022-03-05');
    expect(dayText('03/25/2022')).toBe('2022-03-25');
    expect(dayText('1er août 2021')).toBe('2021-08-01');
    expect(dayText('5 أبريل 2023')).toBe('2023-04-05');
    expect(dayText('20/11/98')).toBe('1998-11-20');
    for (const text of ['', 'demain', '31/02/2022', '99999', '12', '2022']) expect(dayText(text), text).toBe('');
  });
  const rows = [
    header,
    ['Sara Amrani', '612345678', 'be 778812', 'Dacia Logan', '12345-a-6', '44747', '', '7', '1 960,00 DH', '118.0', 'Payé'],
    ['Sara Amrani', '0612345678', '', 'Dacia Logan', '12345-A-6', '05/07/2022', '12/07/2022', '', '', '', ''],
    ['Sara Amrani', '0612345678', '', 'Clio', '', '05/07/2023', '04/07/2023', '', '', '', ''],
    ['Omar', '', '', 'Clio', '', '05/07/2023', '', '', '', '', ''],
    ['Omar', '', 'AB1234', 'Clio', '', 'juillet', '', '', '', '', ''],
    ['Omar', '', 'AB1234', '', '', '05/07/2023', '', '', '', '', ''],
    ['Omar', '', 'AB1234', 'Clio', '', '05/07/2023', '', '', '1,200.50', '', ''],
    ['Omar', '', 'AB1234', 'Clio', '', '05/07/2090', '', '', '', '', ''],
  ];
  const out = buildRows('rentals', rows, guessColumns('rentals', header), true);
  it('makes one rental from one line, and finds the last day from the number of days', () => {
    expect(out[0]).toMatchObject({ problem: null, title: 'Sara Amrani', detail: 'Dacia Logan 12345-A-6, 05/07/2022' });
    expect(out[0].data).toMatchObject({ firstName: 'Sara', lastName: 'Amrani', phone: '0612345678', identityNumber: 'BE778812', car: 'Dacia Logan 12345-A-6', from: '2022-07-05', to: '2022-07-12', price: 1960, contractNumber: '118', note: 'Payé' });
    expect(out[6].data).toEqual({ firstName: 'Omar', lastName: '-', identityNumber: 'AB1234', identityType: 'CIN', car: 'Clio', from: '2023-07-05', price: 1200.5 });
  });
  it('says what is wrong, line by line', () => {
    expect(out.map((r) => r.problem)).toEqual([null, 'Two times in the file', 'The car came back before it left', 'No phone and no ID number', 'No day, or a day we cannot read', 'No car', null, 'This day is in the future']);
  });
});
