import type { EmailLocale } from '../email/verification-email';

/** The names of the car papers, in the language of the agency. */
const PAPER: Record<string, Record<EmailLocale, string>> = {
  INSURANCE: { en: 'insurance', fr: 'l’assurance', ar: 'التأمين' },
  TECHNICAL_INSPECTION: { en: 'technical inspection', fr: 'la visite technique', ar: 'الفحص التقني' },
  VISITE_TECHNIQUE: { en: 'technical inspection', fr: 'la visite technique', ar: 'الفحص التقني' },
  VIGNETTE: { en: 'road tax', fr: 'la vignette', ar: 'الضريبة السنوية' },
  CARTE_GRISE: { en: 'registration card', fr: 'la carte grise', ar: 'البطاقة الرمادية' },
  AUTHORIZATION: { en: 'authorisation', fr: 'l’autorisation', ar: 'الرخصة' },
};
export const paperName = (type: string, locale: EmailLocale) => PAPER[type]?.[locale] ?? type.toLowerCase().replace(/_/g, ' ');

export const taskDay = (date: Date, locale: EmailLocale) =>
  new Intl.DateTimeFormat({ fr: 'fr-FR', ar: 'ar-MA-u-nu-latn', en: 'en-GB' }[locale], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);

export const renewTitle = (locale: EmailLocale, paper: string, plate: string) =>
  ({ en: `Renew the ${paper}: ${plate}`, fr: `Renouveler ${paper} : ${plate}`, ar: `تجديد ${paper}: ${plate}` })[locale];

export const lateTitle = (locale: EmailLocale, plate: string) =>
  ({ en: `Late car, call the client: ${plate}`, fr: `Voiture en retard, appelez le client : ${plate}`, ar: `سيارة متأخرة، اتصل بالزبون: ${plate}` })[locale];

/** "Hajar Lahlou, +212…, Range Rover Velar. It had to come back on 29 December 2026." */
export const lateDetail = (locale: EmailLocale, who: string, car: string, end: Date) =>
  ({
    en: `${who}, ${car}. It had to come back on ${taskDay(end, 'en')}.`,
    fr: `${who}, ${car}. Retour prévu le ${taskDay(end, 'fr')}.`,
    ar: `${who}، ${car}. كان يجب أن تعود يوم ${taskDay(end, 'ar')}.`,
  })[locale];
