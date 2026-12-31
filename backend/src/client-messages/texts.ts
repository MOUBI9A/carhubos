export const KINDS = ['LATE', 'RETURN', 'PICKUP', 'CONFIRM', 'THANKS'] as const;
export type MessageKind = (typeof KINDS)[number];
export type MessageLocale = 'fr' | 'ar' | 'en';

export interface MessageFacts {
  firstName: string;
  agency: string;
  car: string;
  from: Date;
  to: Date;
  /** The car is given or comes back today (if not, tomorrow). */
  today: boolean;
  time?: string | null;
  place?: string | null;
  /** The link that opens the page of the client. */
  page?: string | null;
}

const day = (date: Date, locale: MessageLocale) =>
  new Intl.DateTimeFormat({ fr: 'fr-FR', ar: 'ar-MA-u-nu-latn', en: 'en-GB' }[locale], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date);

/** The words a person would write themselves: short, polite, one question at most. */
export function messageText(kind: MessageKind, locale: MessageLocale, f: MessageFacts): string {
  const { firstName: name, agency, car } = f;
  if (locale === 'ar') {
    const at = `${f.time ? ` على الساعة ${f.time}` : ''}${f.place ? `، المكان: ${f.place}` : ''}`;
    const when = f.today ? 'اليوم' : 'غدًا';
    return {
      CONFIRM: `مرحبًا ${name}، حجزك مؤكد لدى ${agency}: ${car}، من ${day(f.from, 'ar')} إلى ${day(f.to, 'ar')}. المرجو إحضار البطاقة الوطنية أو جواز السفر ورخصة السياقة. شكرًا!${f.page ? `\nتابع كراءك هنا: ${f.page}` : ''}`,
      PICKUP: `مرحبًا ${name}، سيارتك ${car} ستكون جاهزة ${when}${at}. المرجو إحضار البطاقة الوطنية أو جواز السفر ورخصة السياقة. ${agency}`,
      RETURN: `مرحبًا ${name}، نذكرك أن السيارة ${car} تعود ${when}${at}. إذا أردت تمديد الكراء، أجبنا هنا. ${agency}`,
      LATE: `مرحبًا ${name}، كان من المقرر أن تعود السيارة ${car} يوم ${day(f.to, 'ar')}. متى يمكنك إرجاعها؟ شكرًا. ${agency}`,
      THANKS: `مرحبًا ${name}، شكرًا على ثقتك في ${agency}. نتمنى أن تكون رحلتك مع ${car} قد أعجبتك. إلى اللقاء!`,
    }[kind];
  }
  if (locale === 'en') {
    const at = `${f.time ? ` at ${f.time}` : ''}${f.place ? `, place: ${f.place}` : ''}`;
    const when = f.today ? 'today' : 'tomorrow';
    return {
      CONFIRM: `Hello ${name}, your booking with ${agency} is confirmed: ${car}, from ${day(f.from, 'en')} to ${day(f.to, 'en')}. Please bring your ID card or passport and your driving licence. Thank you!${f.page ? `\nFollow your rental here: ${f.page}` : ''}`,
      PICKUP: `Hello ${name}, your ${car} will be ready ${when}${at}. Please bring your ID card or passport and your driving licence. ${agency}`,
      RETURN: `Hello ${name}, a reminder: the ${car} comes back ${when}${at}. If you want to keep it longer, answer here. ${agency}`,
      LATE: `Hello ${name}, the ${car} was due back on ${day(f.to, 'en')}. When can you bring it back? Thank you. ${agency}`,
      THANKS: `Hello ${name}, thank you for choosing ${agency}. We hope you enjoyed the ${car}. See you soon!`,
    }[kind];
  }
  const at = `${f.time ? ` à ${f.time}` : ''}${f.place ? `, lieu : ${f.place}` : ''}`;
  const when = f.today ? 'aujourd’hui' : 'demain';
  return {
    CONFIRM: `Bonjour ${name}, votre réservation chez ${agency} est confirmée : ${car}, du ${day(f.from, 'fr')} au ${day(f.to, 'fr')}. Merci d’apporter votre carte d’identité ou passeport et votre permis de conduire. Merci !${f.page ? `\nSuivez votre location ici : ${f.page}` : ''}`,
    PICKUP: `Bonjour ${name}, votre ${car} sera prête ${when}${at}. Merci d’apporter votre carte d’identité ou passeport et votre permis de conduire. ${agency}`,
    RETURN: `Bonjour ${name}, un petit rappel : la ${car} revient ${when}${at}. Si vous voulez la garder plus longtemps, répondez ici. ${agency}`,
    LATE: `Bonjour ${name}, le retour de la ${car} était prévu le ${day(f.to, 'fr')}. Quand pouvez-vous la ramener ? Merci. ${agency}`,
    THANKS: `Bonjour ${name}, merci d’avoir choisi ${agency}. Nous espérons que la ${car} vous a plu. À bientôt !`,
  }[kind];
}

/** A Moroccan number reads the language of the agency; a number from abroad reads English, or French where it is spoken. */
export function localeFor(phone: string, agency: string | null | undefined): MessageLocale {
  const home: MessageLocale = agency === 'ar' || agency === 'en' ? agency : 'fr';
  if (phone.startsWith('212')) return home;
  return /^(33|32|41|352|377|213|216|221|225)/.test(phone) ? 'fr' : 'en';
}
