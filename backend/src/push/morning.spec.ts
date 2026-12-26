import { dayText } from './morning.service';

describe('the morning alert', () => {
  const day = { leaving: 3, back: 1, late: 0, requests: 0, unpaid: 2 };
  it('says only what there is, in the language of the phone', () => {
    expect(dayText(day, 'en')).toBe('3 cars leave, 1 car comes back, 2 clients have to pay');
    expect(dayText(day, 'fr')).toBe('3 départs, 1 retour, 2 clients doivent payer');
    expect(dayText(day, 'ar')).toBe('سيارات تخرج: 3، سيارات تعود: 1، زبناء لم يدفعوا: 2');
    expect(dayText({ ...day, leaving: 0, back: 0, unpaid: 0, waiting: 1 }, 'fr')).toBe('1 client en attente peut avoir une voiture');
    expect(dayText({ leaving: 0, back: 0, late: 0, requests: 0, unpaid: 0 }, 'fr')).toBe('');
  });
});
