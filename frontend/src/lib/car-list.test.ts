import { describe, expect, it } from 'vitest';
import { parseCarList } from './car-list';

describe('parseCarList', () => {
  it('reads one car per line, in French or English words', () => {
    const { cars, badLines } = parseCarList(
      'Dacia, Logan, 2024, 12345-A-6, 300, Diesel, Manual\nRenault,Clio 5,2023,67890-B-1,350,Essence,Automatique\n',
    );
    expect(badLines).toEqual([]);
    expect(cars).toEqual([
      { brand: 'Dacia', model: 'Logan', year: 2024, licensePlate: '12345-A-6', pricePerDay: 300, fuelType: 'DIESEL', gearbox: 'MANUAL' },
      { brand: 'Renault', model: 'Clio 5', year: 2023, licensePlate: '67890-B-1', pricePerDay: 350, fuelType: 'PETROL', gearbox: 'AUTOMATIC' },
    ]);
  });

  it('accepts a copy from Excel with a title row, and missing fuel and gearbox', () => {
    const { cars, badLines } = parseCarList(
      'Marque\tModèle\tAnnée\tPlaque\tPrix\nKia\tPicanto\t2022\t555-A-1\t250 MAD',
    );
    expect(badLines).toEqual([]);
    expect(cars[0]).toMatchObject({ brand: 'Kia', pricePerDay: 250, fuelType: 'DIESEL', gearbox: 'MANUAL' });
  });

  it('gives the number of each line that cannot be used', () => {
    const { cars, badLines } = parseCarList('Dacia, Logan, 2024, 1-A-1, 300\n\nKia, Rio, abc, 2-A-1, 200\nFiat, 500, 2020, 3-A-1, free');
    expect(cars).toHaveLength(1);
    expect(badLines).toEqual([3, 4]);
  });
});
