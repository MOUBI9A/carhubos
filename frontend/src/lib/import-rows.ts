import { hasIdNumber } from './id-number';

/** Turns the columns of somebody's Excel file into clients or cars of CarHub. */

export interface Field {
  key: string;
  label: string;
  /** Words people write at the top of this column, in French, English and Arabic. */
  names: RegExp;
}
export type Kind = 'customers' | 'cars';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const FIELDS: Record<Kind, Field[]> = {
  customers: [
    { key: 'firstName', label: 'First name', names: /^(prenoms?|first ?name|given name|الاسم الشخصي)$/ },
    { key: 'lastName', label: 'Last name', names: /^(noms? de famille|last ?name|surname|family name|الاسم العائلي|النسب)$/ },
    { key: 'fullName', label: 'First and last name', names: /^(noms?( et prenoms?| complet)?|prenoms? et noms?|full ?name|name|clients?|customers?|locataires?|الاسم( الكامل)?|الزبون|اسم الزبون)$/ },
    { key: 'phone', label: 'Phone', names: /^(tel(ephone)?s?|telephone.*|gsm|mobile|portable|phones?( number)?|whats ?app|numero( de)? (tel(ephone)?|gsm)|الهاتف|رقم الهاتف)$/ },
    { key: 'email', label: 'Email', names: /^(e ?mails?|courriel|mail|adresse (e ?)?mail|البريد.*)$/ },
    { key: 'identityNumber', label: 'ID card or passport number', names: /^(cin|cni|cnie|n cin|numero cin|carte.*|passe?port.*|id( number| card)?|identite|piece.*|n piece.*|البطاقة.*|رقم البطاقة.*|جواز.*)$/ },
    { key: 'licenceNumber', label: 'Driving licence number', names: /^(n |numero |num )?(du |de )?permis.*$|^(driv(ing|er s?) )?licen[cs]e.*$|^رخصة.*$|^رقم الرخصة$/ },
    { key: 'address', label: 'Address of the client', names: /^(adresses?|domicile|address|العنوان)$/ },
  ],
  cars: [
    { key: 'brand', label: 'Brand', names: /^(marques?|brand|make|الماركة|العلامة)$/ },
    { key: 'model', label: 'Model', names: /^(modeles?|model|type|الطراز|النوع)$/ },
    { key: 'carName', label: 'Brand and model', names: /^(voitures?|vehicules?|cars?|vehicle|designation|marque( et)? modele|السيارة|السيارات)$/ },
    { key: 'licensePlate', label: 'License plate', names: /^(matricules?|immatriculation|plaques?|license plate|plate|registration|n matricule|لوحة.*|رقم اللوحة|الترقيم)$/ },
    { key: 'pricePerDay', label: 'Price for one day (MAD)', names: /^(prix.*|tarif.*|price.*|daily (rate|price)|الثمن.*|السعر.*)$/ },
    { key: 'year', label: 'Year', names: /^(annees?|year|mise en circulation|السنة)$/ },
    { key: 'mileage', label: 'Kilometers now', names: /^(km|kms|kilometrages?|kilometres?|mileage|odometer|الكيلومترات|العداد)$/ },
    { key: 'fuelType', label: 'Fuel', names: /^(carburants?|fuel|energie|الوقود)$/ },
    { key: 'gearbox', label: 'Gearbox', names: /^(boites?.*|gearbox|transmission|علبة.*)$/ },
    { key: 'seats', label: 'Seats', names: /^(places?|nb places|nombre de places|seats|المقاعد)$/ },
  ],
};

/** Which column is what? One field per column, or '' when nobody knows. */
export function guessColumns(kind: Kind, header: string[]): string[] {
  const used = new Set<string>();
  return header.map((h) => {
    const text = norm(h);
    const found = FIELDS[kind].find((f) => !used.has(f.key) && f.names.test(text));
    if (found) used.add(found.key);
    return found?.key ?? '';
  });
}

/** A first line with known words is a header; a line with data is not. */
export const hasHeader = (kind: Kind, rows: string[][]) => !!rows[0] && guessColumns(kind, rows[0]).filter(Boolean).length >= Math.min(2, rows[0].length);

const digits = (s: string) => s.replace(/\D/g, '');
const number = (s: string) => Number(s.replace(/[^\d.,-]/g, '').replace(/[\s.](?=\d{3}(\D|$))/g, '').replace(',', '.'));

/** Excel eats the first zero of a phone number: 612345678 is 0612345678. */
export function phoneText(raw: string): string {
  const text = raw.replace(/\.0$/, '').trim();
  return /^[5-8]\d{8}$/.test(digits(text)) && !text.startsWith('+') ? `0${digits(text)}` : text.slice(0, 30);
}

export interface Row {
  /** The line in the file, as people count it. */
  line: number;
  problem: string | null;
  title: string;
  detail: string;
  data: Record<string, string | number>;
}

function customer(v: Record<string, string>): Omit<Row, 'line'> {
  let [first, last] = [v.firstName ?? '', v.lastName ?? ''];
  if (v.fullName && (!first || !last)) {
    // "Nom" next to "Prénom" is the family name; alone it is the whole name.
    if (first) last = v.fullName;
    else if (last) first = v.fullName;
    else [first, last] = [v.fullName.split(' ')[0], v.fullName.split(' ').slice(1).join(' ')];
  }
  const phone = phoneText(v.phone ?? '');
  const id = (v.identityNumber ?? '').replace(/\.0$/, '').replace(/\s+/g, '').toUpperCase().slice(0, 40);
  const email = /^\S+@\S+\.\S+$/.test(v.email ?? '') ? v.email : '';
  const problem = !first && !last ? 'No name' : digits(phone).length < 8 ? 'No phone number' : null;
  return {
    problem,
    title: `${first} ${last}`.trim(),
    detail: [phone, id].filter(Boolean).join(', '),
    data: { firstName: (first || last).slice(0, 80), lastName: (first ? last : '').slice(0, 80) || '-', phone, ...(email ? { email } : {}), ...(id && hasIdNumber({ identityNumber: id }) ? { identityNumber: id, identityType: /^[A-Z]{1,2}\d{3,7}$/.test(id) ? 'CIN' : 'PASSPORT' } : {}), ...(v.licenceNumber ? { licenceNumber: v.licenceNumber.slice(0, 40) } : {}), ...(v.address ? { address: v.address.slice(0, 200) } : {}) },
  };
}

const FUEL: [RegExp, string][] = [[/elec|كهرب/, 'ELECTRIC'], [/hybr|هجين/, 'HYBRID'], [/essence|petrol|gasoline|بنزين/, 'PETROL'], [/diesel|gasoil|mazout|ديزل|غازوال/, 'DIESEL']];

function car(v: Record<string, string>): Omit<Row, 'line'> {
  let [brand, model] = [v.brand ?? '', v.model ?? ''];
  if (v.carName && (!brand || !model)) [brand, model] = [brand || v.carName.split(' ')[0], model || v.carName.split(' ').slice(1).join(' ')];
  const plate = (v.licensePlate ?? '').toUpperCase().slice(0, 20);
  const price = number(v.pricePerDay ?? '');
  const now = new Date().getFullYear();
  const year = Number((v.year ?? '').match(/(19|20)\d{2}/)?.[0] ?? now);
  const mileage = Math.round(number(v.mileage ?? ''));
  const seats = Math.round(number(v.seats ?? ''));
  const problem = !brand ? 'No brand' : !plate ? 'No license plate' : !(price > 0) ? 'No price for one day' : null;
  return {
    problem,
    title: `${brand} ${model}`.trim(),
    detail: [plate, price > 0 ? `${price} MAD` : ''].filter(Boolean).join(', '),
    data: {
      brand: brand.slice(0, 40),
      model: (model || '-').slice(0, 60),
      licensePlate: plate,
      pricePerDay: price > 0 ? Math.round(price * 100) / 100 : 0,
      year: Math.min(now + 1, Math.max(1950, year)),
      fuelType: FUEL.find(([r]) => r.test(norm(v.fuelType ?? '')))?.[1] ?? 'DIESEL',
      gearbox: /auto|اوتوماتيك|أوتوماتيك/.test(norm(v.gearbox ?? '')) ? 'AUTOMATIC' : 'MANUAL',
      ...(mileage > 0 && mileage < 2_000_000 ? { mileage } : {}),
      ...(seats > 0 && seats <= 60 ? { seats } : {}),
    },
  };
}

export function buildRows(kind: Kind, rows: string[][], columns: string[], skipFirst: boolean): Row[] {
  const seen = new Set<string>();
  return rows.slice(skipFirst ? 1 : 0).map((cells, i) => {
    const values: Record<string, string> = {};
    columns.forEach((key, c) => {
      if (key && cells[c]) values[key] = cells[c];
    });
    const row = kind === 'cars' ? car(values) : customer(values);
    const key = kind === 'cars' ? String(row.data.licensePlate) : digits(String(row.data.phone)).slice(-9);
    const twice = !row.problem && seen.has(key);
    seen.add(key);
    return { ...row, line: i + (skipFirst ? 2 : 1), problem: row.problem ?? (twice ? 'Two times in the file' : null) };
  });
}
