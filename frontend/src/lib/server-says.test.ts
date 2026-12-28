import { describe, expect, it } from 'vitest';
import { rawMessage, sayServer } from './server-says';

describe('sentences of the server, in the language of the reader', () => {
  it('says a known sentence in French and in Arabic', () => {
    expect(sayServer('The car is not back yet.', 'fr')).toBe('La voiture n’est pas encore rentrée.');
    expect(sayServer(['This code is not right.'], 'ar')).toBe('هذا الرمز غير صحيح.');
  });
  it('keeps the number or the name', () => {
    expect(sayServer('The client owes 1250.00 MAD, not more.', 'fr')).toBe('Le client doit 1250.00 MAD, pas plus.');
    expect(sayServer('This ID number already belongs to Sara Amrani', 'fr')).toBe('Ce numéro appartient déjà à Sara Amrani.');
    expect(sayServer('License plate "123-A-6" already exists in your fleet.', 'fr')).toBe('La plaque 123-A-6 est déjà dans vos voitures.');
  });
  it('has one plain sentence for a family', () => {
    expect(sayServer('Booking not found', 'fr')).toBe('Ce n’est plus là.');
    expect(sayServer('Vehicle Hard-Locked: INSURANCE is expired.', 'fr')).toBe('Un papier de cette voiture a expiré. Renouvelez-le d’abord.');
  });
  it('says nothing when it does not know', () => {
    expect(sayServer('Something nobody wrote down', 'fr')).toBeNull();
    expect(sayServer(['one', 'two'], 'fr')).toBeNull();
    expect(sayServer(undefined, 'fr')).toBeNull();
  });
  it('lets the code read the first sentence', () => {
    expect(rawMessage({ response: { data: { message: 'Traduit', rawMessage: 'Car is already booked' } } })).toBe('Car is already booked');
    expect(rawMessage({ response: { data: { message: 'As it is' } } })).toBe('As it is');
  });
});
