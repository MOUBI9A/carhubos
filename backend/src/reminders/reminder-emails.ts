import { renderEmail } from '../email/layout';
import { safeFirstName, type EmailLocale } from '../email/verification-email';

/** Official pages where a paper is renewed in Morocco. */
export const RENEW_AT: Record<string, { url: string; site: string }> = {
  TECHNICAL_INSPECTION: { url: 'https://www.narsa.ma', site: 'NARSA' },
  CARTE_GRISE: { url: 'https://www.narsa.ma', site: 'NARSA' },
  VIGNETTE: { url: 'https://www.tax.gov.ma', site: 'DGI' },
};

const PAPER: Record<EmailLocale, Record<string, string>> = {
  en: { INSURANCE: 'insurance', TECHNICAL_INSPECTION: 'technical inspection', CARTE_GRISE: 'registration card', VIGNETTE: 'road tax' },
  fr: { INSURANCE: 'l’assurance', TECHNICAL_INSPECTION: 'la visite technique', CARTE_GRISE: 'la carte grise', VIGNETTE: 'la vignette' },
  ar: { INSURANCE: 'التأمين', TECHNICAL_INSPECTION: 'الفحص التقني', CARTE_GRISE: 'البطاقة الرمادية', VIGNETTE: 'الضريبة السنوية' },
};
const OTHER_PAPER: Record<EmailLocale, string> = { en: 'car paper', fr: 'un papier', ar: 'وثيقة السيارة' };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function longDay(date: Date, locale: EmailLocale): string {
  const tag = locale === 'ar' ? 'ar-MA' : locale === 'fr' ? 'fr-FR' : 'en-GB';
  return new Intl.DateTimeFormat(tag, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date);
}

/**
 * Names are typed by people and these mails leave under our own domain: letters,
 * digits and simple signs only, never something that looks like a link.
 */
export function plainName(value: string | null | undefined, max = 60): string {
  return (value ?? '')
    .replace(/[^\p{L}\p{M}\p{N} &'’\-()]/gu, ' ')
    .replace(/\b(https?|www)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export interface PaperReminder {
  ownerName: string;
  car: string;
  plate: string;
  type: string;
  expiry: Date;
  daysLeft: number;
  insuranceUrl?: string | null;
  carhubUrl: string;
}

/** To the owner, before a paper ends. The button opens the website that renews it. */
export function buildPaperEmail(p: PaperReminder, locale: EmailLocale) {
  const official =
    p.type === 'INSURANCE' && p.insuranceUrl
      ? { url: p.insuranceUrl, site: '' }
      : RENEW_AT[p.type];
  const paper = PAPER[locale][p.type] ?? OTHER_PAPER[locale];
  const car = `${plainName(p.car)} (${plainName(p.plate, 20)})`;
  const date = longDay(p.expiry, locale);
  const name = safeFirstName(p.ownerName);
  const late = p.daysLeft <= 0;

  const c = {
    en: {
      subject: late ? `The ${paper} of ${car} has ended` : `Renew the ${paper} of ${car}`,
      title: late ? `The ${paper} has ended` : `The ${paper} ends in ${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'}`,
      hello: name ? `Hello ${name},` : 'Hello,',
      body: 'Renew it now, so this car can still be rented.',
      facts: ['Car', 'Paper', 'Last day'],
      button: official ? (official.site ? `Renew on the ${official.site} website` : 'Renew with my insurance') : 'Open the paper in CarHub',
      after: 'Done? Write the new date in CarHub:',
      footer: 'CarHub watches the papers of your cars and writes to you before they end.',
    },
    fr: {
      subject: late ? `${cap(paper)} de ${car} a expiré` : `Renouvelez ${paper} de ${car}`,
      title: late ? `${cap(paper)} a expiré` : `${cap(paper)} se termine dans ${p.daysLeft} ${p.daysLeft === 1 ? 'jour' : 'jours'}`,
      hello: name ? `Bonjour ${name},` : 'Bonjour,',
      body: 'Renouvelez ce papier maintenant pour pouvoir continuer à louer cette voiture.',
      facts: ['Voiture', 'Papier', 'Dernier jour'],
      button: official ? (official.site ? `Renouveler sur le site ${official.site}` : 'Renouveler chez mon assurance') : 'Ouvrir le papier dans CarHub',
      after: 'C’est fait ? Écrivez la nouvelle date dans CarHub :',
      footer: 'CarHub surveille les papiers de vos voitures et vous écrit avant la fin.',
    },
    ar: {
      subject: late ? `انتهت صلاحية ${paper}: ${car}` : `جدّد ${paper}: ${car}`,
      title: late ? `انتهت صلاحية ${paper}` : `تنتهي صلاحية ${paper} بعد ${p.daysLeft} ${p.daysLeft === 1 ? 'يوم' : p.daysLeft > 10 ? 'يومًا' : 'أيام'}`,
      hello: name ? `مرحبًا ${name}،` : 'مرحبًا،',
      body: 'جدّد هذه الوثيقة الآن لتستمر في كراء هذه السيارة.',
      facts: ['السيارة', 'الوثيقة', 'آخر يوم'],
      button: official ? (official.site ? `التجديد في موقع ${official.site}` : 'التجديد عند شركة التأمين') : 'فتح الوثيقة في CarHub',
      after: 'تم التجديد؟ اكتب التاريخ الجديد في CarHub:',
      footer: 'CarHub يراقب وثائق سياراتك ويراسلك قبل انتهائها.',
    },
  }[locale];

  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: [c.hello, c.body],
    facts: [
      [c.facts[0], car],
      [c.facts[1], cap(paper)],
      [c.facts[2], date],
    ],
    button: c.button,
    link: official?.url ?? p.carhubUrl,
    after: official ? { label: c.after, text: p.carhubUrl, link: p.carhubUrl } : undefined,
    footer: c.footer,
  });
}

export interface ReturnReminder {
  clientName: string;
  agencyName: string;
  agencyPhone?: string | null;
  car: string;
  plate: string;
  end: Date;
  daysLeft: number;
  /** Where the client can ask for more days, when they have an account. */
  portalUrl?: string | null;
  fallbackUrl: string;
}

/** To the client, two days before the car comes back. */
export function buildReturnEmail(r: ReturnReminder, locale: EmailLocale) {
  const agency = plainName(r.agencyName);
  const digits = (r.agencyPhone ?? '').replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '212');
  const whatsapp = digits.length >= 9 ? `https://wa.me/${digits}` : null;
  const name = safeFirstName(r.clientName);
  const soon = r.daysLeft === 1;

  const c = {
    en: {
      subject: `Your car goes back ${soon ? 'tomorrow' : 'in 2 days'}`,
      title: `Your rental ends ${soon ? 'tomorrow' : 'in 2 days'}`,
      hello: name ? `Hello ${name},` : 'Hello,',
      body: `Please bring the car back to ${agency} on time.`,
      facts: ['Car', 'Last day', 'Agency'],
      button: whatsapp ? 'Write to the agency on WhatsApp' : 'See the agency',
      after: 'Do you want to keep the car longer? Ask here:',
      footer: `You get this message because you rent a car from ${agency}. Have a safe trip.`,
    },
    fr: {
      subject: `Votre voiture est à rendre ${soon ? 'demain' : 'dans 2 jours'}`,
      title: `Votre location se termine ${soon ? 'demain' : 'dans 2 jours'}`,
      hello: name ? `Bonjour ${name},` : 'Bonjour,',
      body: `Merci de rendre la voiture à ${agency} à l’heure prévue.`,
      facts: ['Voiture', 'Dernier jour', 'Agence'],
      button: whatsapp ? 'Écrire à l’agence sur WhatsApp' : 'Voir l’agence',
      after: 'Vous voulez garder la voiture plus longtemps ? Demandez ici :',
      footer: `Vous recevez ce message car vous louez une voiture chez ${agency}. Bonne route.`,
    },
    ar: {
      subject: soon ? 'موعد إرجاع سيارتك غدًا' : 'موعد إرجاع سيارتك بعد يومين',
      title: soon ? 'ينتهي الكراء غدًا' : 'ينتهي الكراء بعد يومين',
      hello: name ? `مرحبًا ${name}،` : 'مرحبًا،',
      body: `المرجو إرجاع السيارة إلى ${agency} في الموعد المحدد.`,
      facts: ['السيارة', 'آخر يوم', 'الوكالة'],
      button: whatsapp ? 'مراسلة الوكالة على واتساب' : 'صفحة الوكالة',
      after: 'تريد الاحتفاظ بالسيارة مدة أطول؟ اطلب من هنا:',
      footer: `وصلتك هذه الرسالة لأنك تكتري سيارة من ${agency}. طريق السلامة.`,
    },
  }[locale];

  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: [c.hello, c.body],
    facts: [
      [c.facts[0], `${plainName(r.car)} (${plainName(r.plate, 20)})`],
      [c.facts[1], longDay(r.end, locale)],
      [c.facts[2], agency],
    ],
    button: c.button,
    link: whatsapp ?? r.fallbackUrl,
    after: r.portalUrl ? { label: c.after, text: r.portalUrl, link: r.portalUrl } : undefined,
    footer: c.footer,
  });
}

/** To a client an agency just wrote down: the link that opens their own page. */
export function buildPageEmail(r: { clientName: string; agencyName: string; car: string; from: Date; to: Date; link: string }, locale: EmailLocale) {
  const agency = plainName(r.agencyName);
  const name = safeFirstName(r.clientName);
  const c = {
    en: {
      subject: `Your rental with ${agency}`,
      title: 'Your rental has its own page',
      lines: [name ? `Hello ${name},` : 'Hello,', 'See your dates and your contract, or ask for more days. You only choose a password.'],
      facts: ['Car', 'From', 'To', 'Agency'],
      button: 'Open my page',
      footer: `You get this message because ${agency} wrote a rental with your email. If this is not you, do nothing.`,
    },
    fr: {
      subject: `Votre location chez ${agency}`,
      title: 'Votre location a sa propre page',
      lines: [name ? `Bonjour ${name},` : 'Bonjour,', 'Voyez vos dates et votre contrat, ou demandez plus de jours. Il suffit de choisir un mot de passe.'],
      facts: ['Voiture', 'Du', 'Au', 'Agence'],
      button: 'Ouvrir ma page',
      footer: `Vous recevez ce message car ${agency} a enregistré une location avec votre e-mail. Si ce n’est pas vous, ne faites rien.`,
    },
    ar: {
      subject: `كراؤك لدى ${agency}`,
      title: 'كراؤك له صفحته الخاصة',
      lines: [name ? `مرحبًا ${name}،` : 'مرحبًا،', 'شاهد التواريخ والعقد، أو اطلب أيامًا إضافية. يكفي أن تختار كلمة سر.'],
      facts: ['السيارة', 'من', 'إلى', 'الوكالة'],
      button: 'فتح صفحتي',
      footer: `وصلتك هذه الرسالة لأن ${agency} سجلت كراء ببريدك الإلكتروني. إذا لم تكن أنت، فلا تفعل شيئًا.`,
    },
  }[locale];
  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: c.lines,
    facts: [
      [c.facts[0], plainName(r.car)],
      [c.facts[1], longDay(r.from, locale)],
      [c.facts[2], longDay(r.to, locale)],
      [c.facts[3], agency],
    ],
    button: c.button,
    link: r.link,
    footer: c.footer,
  });
}

/** To the owner, when a car reaches the kilometers of its next service. */
export function buildServiceEmail(s: { ownerName: string; car: string; plate: string; km: number; at: number; link: string }, locale: EmailLocale) {
  const car = `${plainName(s.car)} (${plainName(s.plate, 20)})`;
  const name = safeFirstName(s.ownerName);
  const km = (n: number) => `${new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB').format(n)} km`;
  const c = {
    en: {
      subject: `${car} needs its service`,
      title: 'This car needs its service',
      hello: name ? `Hello ${name},` : 'Hello,',
      body: 'Take it to the workshop for the oil change and the checks, before the next long rental.',
      facts: ['Car', 'Kilometers now', 'Service planned at'],
      button: 'Open the car in CarHub',
      footer: 'CarHub counts the kilometers each time a car comes back.',
    },
    fr: {
      subject: `Entretien à faire : ${car}`,
      title: 'Cette voiture a besoin de son entretien',
      hello: name ? `Bonjour ${name},` : 'Bonjour,',
      body: 'Emmenez-la au garage pour la vidange et les contrôles, avant la prochaine longue location.',
      facts: ['Voiture', 'Kilométrage actuel', 'Entretien prévu à'],
      button: 'Ouvrir la voiture dans CarHub',
      footer: 'CarHub compte les kilomètres à chaque retour de voiture.',
    },
    ar: {
      subject: `${car} تحتاج إلى الصيانة`,
      title: 'هذه السيارة تحتاج إلى الصيانة',
      hello: name ? `مرحبًا ${name}،` : 'مرحبًا،',
      body: 'خذها إلى الورشة لتغيير الزيت والفحص، قبل الكراء الطويل القادم.',
      facts: ['السيارة', 'الكيلومترات الآن', 'الصيانة مبرمجة عند'],
      button: 'فتح السيارة في CarHub',
      footer: 'CarHub يحسب الكيلومترات كلما رجعت سيارة.',
    },
  }[locale];
  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: [c.hello, c.body],
    facts: [
      [c.facts[0], car],
      [c.facts[1], km(s.km)],
      [c.facts[2], km(s.at)],
    ],
    button: c.button,
    link: s.link,
    footer: c.footer,
  });
}
