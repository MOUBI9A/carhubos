import { hasIdNumber } from './id-number';

/** Turns the columns of somebody's Excel file into clients, cars or old rentals of CarHub. */

export interface Field {
  key: string;
  label: string;
  /** Words people write at the top of this column, in French, English and Arabic. */
  names: RegExp;
}
export type Kind = 'customers' | 'cars' | 'rentals';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f\u0653-\u0655]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const PERSON: Field[] = [
    { key: 'firstName', label: 'First name', names: /^(prenoms?|first ?name|given name|الاسم الشخصي)$/ },
    { key: 'lastName', label: 'Last name', names: /^(noms? de famille|last ?name|surname|family name|الاسم العائلي|النسب)$/ },
    { key: 'fullName', label: 'First and last name', names: /^(noms?( et prenoms?| complet)?|prenoms? et noms?|full ?name|name|clients?|customers?|locataires?|الاسم( الكامل)?|الزبون|اسم الزبون)$/ },
    { key: 'phone', label: 'Phone', names: /^(tel(ephone)?s?|telephone.*|gsm|mobile|portable|phones?( number)?|whats ?app|numero( de)? (tel(ephone)?|gsm)|الهاتف|رقم الهاتف)$/ },
    { key: 'email', label: 'Email', names: /^(e ?mails?|courriel|mail|adresse (e ?)?mail|البريد.*)$/ },
    { key: 'identityNumber', label: 'ID card or passport number', names: /^(cin|cni|cnie|n cin|numero cin|carte.*|passe?port.*|id( number| card)?|identite|piece.*|n piece.*|البطاقة.*|رقم البطاقة.*|جواز.*)$/ },
    { key: 'licenceNumber', label: 'Driving licence number', names: /^(n |numero |num )?(du |de )?permis.*$|^(driv(ing|er s?) )?licen[cs]e.*$|^رخصة.*$|^رقم الرخصة$/ },
    { key: 'address', label: 'Address of the client', names: /^(adresses?|domicile|address|العنوان)$/ },
];

export const FIELDS: Record<Kind, Field[]> = {
  customers: PERSON,
  rentals: [
    ...PERSON,
    { key: 'car', label: 'Car', names: /^(voitures?|vehicules?|cars?|vehicle|marques?.*|modeles?|designation|السيارة|السيارات|الماركة)$/ },
    { key: 'plate', label: 'License plate', names: /^(matricules?|immatriculation|plaques?|license plate|plate|registration|n matricule|لوحة.*|رقم اللوحة|الترقيم)$/ },
    { key: 'from', label: 'Day the car left', names: /^((date|jour) )?(de |du |d )?(departs?|debut|sorties?|location|livraison|prise en charge|contrat)( (de|du) .*)?$|^(date|du|from|start|start date|date from|pick ?up( date)?|rental date|من|التاريخ|تاريخ (الخروج|البداية|الكراء|العقد))$/ },
    { key: 'to', label: 'Day the car came back', names: /^((date|jour) )?(de |du |d )?(retours?|fin|restitution|rentree|reprise)( (de|du) .*)?$|^(au|to|end|end date|date to|return( date)?|drop ?off( date)?|الى|حتى|تاريخ (الرجوع|العودة|النهاية))$/ },
    { key: 'days', label: 'Number of days', names: /^(nb |nbr |nbre |nombre )?(de |d )?(jours?|jrs?)$|^durees?.*$|^(number of )?days$|^(عدد )?الايام$|^المدة$/ },
    { key: 'price', label: 'Total price (MAD)', names: /^(?!.*(jour|day|يوم))(prix|montant|total|price|amount|المبلغ|الثمن|السعر|المجموع).*$/ },
    { key: 'contractNumber', label: 'Contract number', names: /^(n |no |num |numero |ref |reference )(du |de )?contrats?$|^contracts? (n|no|number)$|^(رقم )?العقد$/ },
    { key: 'note', label: 'Note', names: /^(notes?|remarques?|observations?|commentaires?|comments?|ملاحظ.*)$/ },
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
const number = (s: string) => Number(s.replace(/[^\d.,-]/g, '').replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));

const MONTHS: RegExp[] = [/^(jan|ينا)/, /^(fe[bv]|فبر)/, /^(mar|مار)/, /^(a[pv]r|ابر)/, /^(mai|may|ماي)/, /^(juin|jun|يوني)/, /^(juil|jul|يول)/, /^(ao|aug|غشت|اغس)/, /^(sep|شت|سبت)/, /^(oct|اكت)/, /^(nov|نو)/, /^(dec|دج|ديس)/];

const iso = (y: number, m: number, d: number) => {
  const year = y < 100 ? y + (y > 70 ? 1900 : 2000) : y;
  const date = new Date(Date.UTC(year, m - 1, d));
  return year >= 1970 && year <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : '';
};

/** A day as people write it: 05/03/2022, 5-3-22, 2022-03-05, "5 mars 2022", or 44625, which is how Excel keeps it. Empty when it is not a day. */
export function dayText(raw: string): string {
  const text = raw.trim();
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const n = Math.floor(Number(text));
    return n > 25568 && n < 73050 ? new Date(Date.UTC(1899, 11, 30 + n)).toISOString().slice(0, 10) : '';
  }
  const first = text.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})(?!\d)/);
  if (first) return iso(+first[1], +first[2], +first[3]);
  const usual = text.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/);
  // 03/25/2022 can only be the American way.
  if (usual) return iso(+usual[3], +usual[1], +usual[2]) && +usual[2] > 12 ? iso(+usual[3], +usual[1], +usual[2]) : iso(+usual[3], +usual[2], +usual[1]);
  const words = norm(text).match(/(\d{1,2})(?:er)? (\p{L}+) (\d{4}|\d{2})(?!\d)/u);
  const month = words ? MONTHS.findIndex((m) => m.test(words[2])) + 1 : 0;
  return words && month ? iso(+words[3], month, +words[1]) : '';
}

const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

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

function person(v: Record<string, string>) {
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
  const hasId = !!id && hasIdNumber({ identityNumber: id });
  return {
    hasId,
    phone,
    id,
    title: `${first} ${last}`.trim(),
    data: { firstName: (first || last).slice(0, 80), lastName: (first ? last : '').slice(0, 80) || '-', ...(digits(phone).length >= 8 ? { phone } : {}), ...(email ? { email } : {}), ...(hasId ? { identityNumber: id, identityType: /^[A-Z]{1,2}\d{3,7}$/.test(id) ? 'CIN' : 'PASSPORT' } : {}), ...(v.licenceNumber ? { licenceNumber: v.licenceNumber.slice(0, 40) } : {}), ...(v.address ? { address: v.address.slice(0, 200) } : {}) } as Record<string, string | number>,
  };
}

function customer(v: Record<string, string>): Omit<Row, 'line'> {
  const { title, phone, id, data } = person(v);
  return { problem: !title ? 'No name' : !data.phone ? 'No phone number' : null, title, detail: [phone, id].filter(Boolean).join(', '), data };
}

/** One old contract: who, which car, from when to when. */
function rental(v: Record<string, string>): Omit<Row, 'line'> {
  const { title, hasId, data } = person(v);
  const car = [v.car, v.plate?.toUpperCase()].filter(Boolean).join(' ').slice(0, 80);
  const from = dayText(v.from ?? '');
  const days = Math.round(number(v.days ?? ''));
  const to = dayText(v.to ?? '') || (from && days > 0 && days < 1000 ? plusDays(from, days) : '');
  const price = number(v.price ?? '');
  const problem = !title ? 'No name' : !data.phone && !hasId ? 'No phone and no ID number' : !car ? 'No car' : !from ? 'No day, or a day we cannot read' : from > new Date().toISOString().slice(0, 10) ? 'This day is in the future' : to && to < from ? 'The car came back before it left' : null;
  return {
    problem,
    title,
    detail: [car, from.split('-').reverse().join('/')].filter(Boolean).join(', '),
    data: {
      ...data,
      car,
      from,
      ...(to ? { to } : {}),
      ...(price >= 0 && price <= 10_000_000 ? { price: Math.round(price * 100) / 100 } : {}),
      ...(v.contractNumber ? { contractNumber: v.contractNumber.replace(/\.0$/, '').slice(0, 40) } : {}),
      ...(v.note ? { note: v.note.slice(0, 300) } : {}),
    },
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
    const row = kind === 'cars' ? car(values) : kind === 'rentals' ? rental(values) : customer(values);
    const phone = digits(String(row.data.phone ?? '')).slice(-9);
    // The same client can come back ten times: only the same car on the same day is a double.
    const key = kind === 'cars' ? String(row.data.licensePlate) : kind === 'rentals' ? [phone || row.data.identityNumber, row.data.from, String(row.data.car).toLowerCase()].join('|') : phone;
    const twice = !row.problem && seen.has(key);
    seen.add(key);
    return { ...row, line: i + (skipFirst ? 2 : 1), problem: row.problem ?? (twice ? 'Two times in the file' : null) };
  });
}
