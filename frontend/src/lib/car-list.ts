/** Fuel and gearbox codes the fleet uses, with the word shown to people. */
export const FUEL_WORD: Record<string, string> = {
  DIESEL: 'Diesel',
  PETROL: 'Petrol',
  HYBRID: 'Hybrid',
  ELECTRIC: 'Electric',
};
export const GEARBOX_WORD: Record<string, string> = {
  MANUAL: 'Manual',
  AUTOMATIC: 'Automatic',
};

const FUEL_CODE: Record<string, string> = {
  diesel: 'DIESEL',
  gasoil: 'DIESEL',
  petrol: 'PETROL',
  gasoline: 'PETROL',
  essence: 'PETROL',
  hybrid: 'HYBRID',
  hybride: 'HYBRID',
  electric: 'ELECTRIC',
  electrique: 'ELECTRIC',
};
const GEARBOX_CODE: Record<string, string> = {
  manual: 'MANUAL',
  manuelle: 'MANUAL',
  manuel: 'MANUAL',
  automatic: 'AUTOMATIC',
  automatique: 'AUTOMATIC',
  auto: 'AUTOMATIC',
};

export interface ListedCar {
  brand: string;
  model: string;
  year: number;
  licensePlate: string;
  pricePerDay: number;
  fuelType: string;
  gearbox: string;
}

const plain = (word = '') =>
  word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Reads a pasted list, one car per line:
 *   Dacia, Logan, 2024, 12345-A-6, 300, Diesel, Manual
 * Commas, semicolons or tabs (a copy from Excel) all work; fuel and gearbox may be left out.
 * `badLines` holds the 1-based numbers of the lines that cannot be used.
 */
export function parseCarList(text: string): { cars: ListedCar[]; badLines: number[] } {
  const cars: ListedCar[] = [];
  const badLines: number[] = [];
  const maxYear = new Date().getFullYear() + 1;

  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const separator = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cells = line.split(separator).map((cell) => cell.trim());

    // A title row copied together with the list ("Brand, Model, Year…").
    if (index === 0 && cells.length >= 5 && !/\d/.test(line)) return;

    const [brand, model, yearText, licensePlate, priceText, fuel, gearbox] = cells;
    const year = Number(yearText);
    const pricePerDay = Number((priceText || '').replace(/[^\d.]/g, ''));
    const fuelType = fuel ? FUEL_CODE[plain(fuel)] : 'DIESEL';
    const gearboxCode = gearbox ? GEARBOX_CODE[plain(gearbox)] : 'MANUAL';

    const usable =
      brand &&
      model &&
      licensePlate &&
      Number.isInteger(year) &&
      year >= 1900 &&
      year <= maxYear &&
      pricePerDay > 0 &&
      fuelType &&
      gearboxCode;

    if (!usable) {
      badLines.push(index + 1);
      return;
    }
    cars.push({ brand, model, year, licensePlate, pricePerDay, fuelType, gearbox: gearboxCode });
  });

  return { cars, badLines };
}
