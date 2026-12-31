import { renderEmail } from '../email/layout';
import { safeFirstName, type EmailLocale } from '../email/verification-email';
import { longDay, plainName } from '../reminders/reminder-emails';

export interface RequestMail {
  ownerName: string;
  client: string;
  phone: string;
  car: string;
  from: Date;
  to: Date;
  price: string;
  link: string;
}

/** To the agency: somebody wants one of its cars. */
export function buildNewRequestEmail(r: RequestMail, locale: EmailLocale) {
  const client = plainName(r.client) || '-';
  const phone = r.phone.replace(/[^\d+ ]/g, '');
  const car = plainName(r.car);
  const name = safeFirstName(r.ownerName);
  const c = {
    en: {
      subject: `${client} wants to rent your ${car}`,
      title: 'A new client from your website',
      lines: [name ? `Hello ${name},` : 'Hello,', 'Answer fast: the first agency that calls often gets the client.'],
      facts: ['Client', 'Phone', 'Car', 'From', 'To', 'Price'],
      button: 'Answer the request',
      footer: 'The car is not blocked yet. It is yours to accept or refuse in CarHub.',
    },
    fr: {
      subject: `${client} veut louer votre ${car}`,
      title: 'Un nouveau client depuis votre site',
      lines: [name ? `Bonjour ${name},` : 'Bonjour,', 'Répondez vite : la première agence qui appelle gagne souvent le client.'],
      facts: ['Client', 'Téléphone', 'Voiture', 'Du', 'Au', 'Prix'],
      button: 'Répondre à la demande',
      footer: 'La voiture n’est pas encore bloquée. Vous acceptez ou refusez dans CarHub.',
    },
    ar: {
      subject: `${client} يريد كراء ${car}`,
      title: 'زبون جديد من موقعك',
      lines: [name ? `مرحبًا ${name}،` : 'مرحبًا،', 'أجب بسرعة: الوكالة التي تتصل أولًا تربح الزبون غالبًا.'],
      facts: ['الزبون', 'الهاتف', 'السيارة', 'من', 'إلى', 'السعر'],
      button: 'الرد على الطلب',
      footer: 'السيارة غير محجوزة بعد. يمكنك القبول أو الرفض في CarHub.',
    },
  }[locale];
  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: c.lines,
    facts: [
      [c.facts[0], client],
      [c.facts[1], phone],
      [c.facts[2], car],
      [c.facts[3], longDay(r.from, locale)],
      [c.facts[4], longDay(r.to, locale)],
      [c.facts[5], r.price],
    ],
    button: c.button,
    link: r.link,
    footer: c.footer,
  });
}

export interface AcceptedMail {
  client: string;
  agency: string;
  car: string;
  from: Date;
  to: Date;
  price: string;
  whatsapp: string | null;
  site: string;
  /** Where the client follows the rental: their page, or the link that opens it. */
  page?: string | null;
}

/** To the visitor, only after the agency said yes. */
export function buildAcceptedEmail(r: AcceptedMail, locale: EmailLocale) {
  const agency = plainName(r.agency) || 'CarHub';
  const car = plainName(r.car);
  const name = safeFirstName(r.client);
  const c = {
    en: {
      subject: `Your ${car} is booked`,
      title: 'Good news, the agency said yes',
      lines: [name ? `Hello ${name},` : 'Hello,', `${agency} keeps this car for you. Bring your ID and your driving licence.`],
      facts: ['Car', 'From', 'To', 'Price', 'Agency'],
      button: r.whatsapp ? 'Write to the agency' : 'Open the agency’s website',
      after: 'See your rental, sign the contract or ask for more days:',
      footer: `You asked for this car on the website of ${agency}.`,
    },
    fr: {
      subject: `Votre ${car} est réservée`,
      title: 'Bonne nouvelle, l’agence a dit oui',
      lines: [name ? `Bonjour ${name},` : 'Bonjour,', `${agency} garde cette voiture pour vous. Apportez votre pièce d’identité et votre permis.`],
      facts: ['Voiture', 'Du', 'Au', 'Prix', 'Agence'],
      button: r.whatsapp ? 'Écrire à l’agence' : 'Ouvrir le site de l’agence',
      after: 'Voir votre location, signer le contrat ou demander plus de jours :',
      footer: `Vous avez demandé cette voiture sur le site de ${agency}.`,
    },
    ar: {
      subject: `تم حجز ${car}`,
      title: 'خبر سار، الوكالة وافقت',
      lines: [name ? `مرحبًا ${name}،` : 'مرحبًا،', `${agency} تحجز لك هذه السيارة. أحضر بطاقة هويتك ورخصة السياقة.`],
      facts: ['السيارة', 'من', 'إلى', 'السعر', 'الوكالة'],
      button: r.whatsapp ? 'مراسلة الوكالة' : 'فتح موقع الوكالة',
      after: 'شاهد كراءك، وقّع العقد أو اطلب أيامًا إضافية:',
      footer: `لقد طلبت هذه السيارة على موقع ${agency}.`,
    },
  }[locale];
  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: c.lines,
    facts: [
      [c.facts[0], car],
      [c.facts[1], longDay(r.from, locale)],
      [c.facts[2], longDay(r.to, locale)],
      [c.facts[3], r.price],
      [c.facts[4], agency],
    ],
    button: c.button,
    link: r.whatsapp ?? r.site,
    after: r.page ? { label: c.after, text: r.page, link: r.page } : undefined,
    footer: c.footer,
  });
}
