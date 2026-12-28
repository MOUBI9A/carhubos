import { describe, expect, it } from 'vitest';
import { checkDigit, countryCode, readZone } from './mrz';

const now = new Date('2026-12-26T12:00:00Z');
/** The specimen of ICAO 9303: nobody real. */
const PASSPORT = ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'];
const CARD = ['I<UTOD231458907<<<<<<<<<<<<<<<', '7408122F1204159UTO<<<<<<<<<<<6', 'ERIKSSON<<ANNA<MARIA<<<<<<<<<<'];
/** A made-up Moroccan card: the number of the card, and the number of the person beside it. */
const number = 'AB1234567';
const first = `I<MAR${number}${checkDigit(number)}${'BE812345'.padEnd(15, '<')}`;
const second = `9001158F3006209MAR${'<'.repeat(11)}`;
const MOROCCO = [first, second + checkDigit(first.slice(5) + second.slice(0, 7) + second.slice(8, 15) + second.slice(18)), 'EL<AMRANI<<SALMA<ZINEB<<<<<<<<'];

describe('the lines at the bottom of a passport or an identity card', () => {
  it('counts the check digit like the standard', () => {
    expect(checkDigit('L898902C3')).toBe('6');
    expect(checkDigit('740812')).toBe('2');
    expect(checkDigit('D23145890')).toBe('7');
  });

  it('reads a passport', () => {
    expect(readZone(PASSPORT.join('\n'), now)).toEqual({ kind: 'PASSPORT', number: 'L898902C3', firstName: 'Anna Maria', lastName: 'Eriksson', namesTwice: false, nationality: 'UTO', birth: '1974-08-12', expiry: '2012-04-15', sure: true });
  });

  it('reads an identity card, also with other words of the card around it', () => {
    const seen = ['ROYAUME DU MAROC', 'Adresse 12 RUE EXEMPLE', ...CARD, ''].join('\n');
    expect(readZone(seen, now)).toMatchObject({ kind: 'CIN', number: 'D23145890', firstName: 'Anna Maria', lastName: 'Eriksson', birth: '1974-08-12', sure: true });
  });

  it('takes the number of the person on a Moroccan card, and writes the names with small letters', () => {
    expect(readZone(MOROCCO.join('\n'), now)).toEqual({ kind: 'CIN', number: 'BE812345', otherNumber: 'AB1234567', firstName: 'Salma Zineb', lastName: 'El Amrani', namesTwice: false, nationality: 'MAR', birth: '1990-01-15', expiry: '2030-06-20', sure: true });
    expect(countryCode('MAR')).toBe('MA');
    expect(countryCode('UTO')).toBeNull();
  });

  it('puts right what a camera mixes up, when the check digits say which letter it was', () => {
    // "I" read as "1", "8" read as "B", "0" read as "O" in a date, the end of a line read as letters, spaces in a line.
    const seen = [MOROCCO[0].replace('I<MAR', '1<MAR').replace('BE812345', 'BEB12345'), MOROCCO[1].replace('900115', '9OO115').replace('<<<<<<<<<<<', '<<<<< <<<<<<'), 'EL<AMRANI<<SALMA<ZINEB<<<<LLLL'];
    expect(readZone(seen.join('\n'), now)).toMatchObject({ number: 'BE812345', firstName: 'Salma Zineb', lastName: 'El Amrani', birth: '1990-01-15', sure: true });
  });

  it('gives nothing when a number cannot be trusted', () => {
    const wrongDay = [PASSPORT[0], PASSPORT[1].replace('7408122', '7408132')];
    expect(readZone(wrongDay.join('\n'), now)).toBeNull();
    const wrongNumber = [CARD[0].replace('D23145890', 'D23145891'), CARD[1], CARD[2]];
    expect(readZone(wrongNumber.join('\n'), now)).toBeNull();
    expect(readZone('PERMIS DE CONDUIRE\n12/345678\nCASABLANCA', now)).toBeNull();
    expect(readZone('', now)).toBeNull();
  });

  it('puts several looks at the same card together: each number from the look where its check fits', () => {
    // What the reading program really gave for one made-up card, looked at three times.
    const looks = [
      ['A12RUE EXEMPLE CASABLANCA', 'I1<MARAB12345671BE812345<<<<<<<', '0001158F3006209MAR<<<<<<<<<<<6', 'EL<AMRANI<<SALMA<ZINEB<<<<<<<<'],
      ['T<MARAB12345671BE812345<<<<<<<', '0001158F3006209MAR<<<<<<<<<<<', 'EL<AMRANI<<SALMA<ZINEB<<<<<<<<'],
      ['I1<MARAB12345671BE812345<<<<<<<', '9001158F3006209MAR<<<<<<<<<<<', 'EL<AMRANI<<SALMA<ZINEB<<<<<<<<'],
    ].map((l) => l.join('\n'));
    // One look alone is not enough: the day of birth does not fit, or the last digit is missing.
    expect(readZone(looks[0], now)).toBeNull();
    expect(readZone(looks[2], now)).toMatchObject({ number: 'AB1234567', sure: false });
    expect(readZone(looks, now)).toEqual({ kind: 'CIN', number: 'BE812345', otherNumber: 'AB1234567', firstName: 'Salma Zineb', lastName: 'El Amrani', namesTwice: true, nationality: 'MAR', birth: '1990-01-15', expiry: '2030-06-20', sure: true });
  });

  it('reads lines that lost some of their "<" at the end, as a reading program gives them', () => {
    const card = ['A45AVENUEEXEMPLERABAT', 'I<MARCD76543219K456789<<<<<', '8507309M3101012MAR<<<<<<<<<', 'BENNANI<<YOUSSEF<<<<<<<'].join('\n');
    // One look, and the digit over the whole zone is lost: the number of the card has its own check, the second number waits.
    expect(readZone(card, now)).toEqual({ kind: 'CIN', number: 'CD7654321', firstName: 'Youssef', lastName: 'Bennani', namesTwice: false, nationality: 'MAR', birth: '1985-07-30', expiry: '2031-01-01', sure: false });
    // Two looks do not agree on a name: the one seen more often wins, and we say when no two looks agreed.
    expect(readZone([card, card.replace('BENNANI', 'BENNANT'), card], now)).toMatchObject({ lastName: 'Bennani', namesTwice: true });
    expect(readZone([card, card.replace('BENNANI', 'BENNANT')], now)).toMatchObject({ namesTwice: false });
    // Two looks that read the very same second number: it is taken, and the other one stays near.
    expect(readZone([card, card], now)).toMatchObject({ number: 'K456789', otherNumber: 'CD7654321', sure: false });
    // The last digit is there, but fewer "<" before it: the line is built again around it.
    expect(readZone(card.replace('MAR<<<<<<<<<', 'MAR<<<<<<<5'), now)).toMatchObject({ number: 'K456789', otherNumber: 'CD7654321', sure: true });

    const passport = ['P<FRAMARTIN<<CLAIRE<LOUISE<<<<<<<<<<<<<<', 'X1234567<7FRA7804056F3209181<<<<<<<<<08'].join('\n');
    expect(readZone(passport, now)).toEqual({ kind: 'PASSPORT', number: 'X1234567', firstName: 'Claire Louise', lastName: 'Martin', namesTwice: false, nationality: 'FRA', birth: '1978-04-05', expiry: '2032-09-18', sure: true });
    const dark = ['P<ESPGARCIA<LOPEZ<<DIEGO<<<<', 'PA98765437ESPO102030F3301018<<<<<<<<'].join('\n');
    expect(readZone(dark, now)).toMatchObject({ kind: 'PASSPORT', number: 'PA9876543', firstName: 'Diego', lastName: 'Garcia Lopez', birth: '2001-02-03', sure: false });
  });

  it('still gives the passport number when only the last check does not fit, and says it is less sure', () => {
    const seen = [PASSPORT[0], `${PASSPORT[1].slice(0, 43)}7`];
    expect(readZone(seen.join('\n'), now)).toMatchObject({ number: 'L898902C3', sure: false });
  });
});
