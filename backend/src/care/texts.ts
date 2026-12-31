import { renderEmail } from '../email/layout';
import { safeFirstName, type EmailLocale } from '../email/verification-email';
import { longDay, plainName } from '../reminders/reminder-emails';

export interface CareFacts {
  kind: string;
  firstName: string;
  agency: string;
  car?: string | null;
  /** SPECIAL_DAY: which one, or the name the agency gave to its own day. OFFER: the words of the agency. */
  text?: string | null;
  gift?: { percent: number; until: Date } | null;
  /** LEVEL: what this client now pays less. */
  off?: number;
}

const WISH: Record<string, Record<EmailLocale, string>> = {
  NEW_YEAR: { fr: 'Bonne année ! Toute l’équipe vous souhaite santé et belles routes.', en: 'Happy new year! The whole team wishes you health and good roads.', ar: 'سنة سعيدة! يتمنى لك كل الفريق الصحة وطريق السلامة.' },
  AMAZIGH_YEAR: { fr: 'Asseggas ameggaz ! Bonne année amazighe.', en: 'Asseggas ameggaz! Happy Amazigh new year.', ar: 'أسكاس أمباركي! سنة أمازيغية سعيدة.' },
  RAMADAN: { fr: 'Ramadan Moubarak à vous et à votre famille.', en: 'Ramadan Mubarak to you and your family.', ar: 'رمضان مبارك لك ولعائلتك.' },
  EID_FITR: { fr: 'Aïd Moubarak Saïd à vous et à votre famille.', en: 'Eid Mubarak to you and your family.', ar: 'عيد مبارك سعيد لك ولعائلتك.' },
  EID_ADHA: { fr: 'Aïd al-Adha Moubarak à vous et à votre famille.', en: 'Eid al-Adha Mubarak to you and your family.', ar: 'عيد أضحى مبارك لك ولعائلتك.' },
  SUMMER: { fr: 'L’été arrive et les voitures partent vite. Pensez à réserver la vôtre.', en: 'Summer is coming and the cars go fast. Think of booking yours.', ar: 'الصيف قادم والسيارات تُحجز بسرعة. فكر في حجز سيارتك.' },
};

/** One or two short sentences, the same for WhatsApp and for the email. */
export function careSentence(f: CareFacts, l: EmailLocale): string {
  const agency = plainName(f.agency);
  const car = f.car ? plainName(f.car) : '';
  switch (f.kind) {
    case 'CHECK_IN':
      return {
        fr: `Tout va bien avec la ${car || 'voiture'} ? Si vous avez une question ou un problème, répondez ici, nous sommes là.`,
        en: `Is everything OK with the ${car || 'car'}? If you have a question or a problem, answer here, we are with you.`,
        ar: `هل كل شيء على ما يرام مع ${car || 'السيارة'}؟ إذا كان لديك سؤال أو مشكل، أجبنا هنا، نحن معك.`,
      }[l];
    case 'BIRTHDAY':
      return { fr: `Toute l’équipe de ${agency} vous souhaite un joyeux anniversaire !`, en: `The whole team of ${agency} wishes you a happy birthday!`, ar: `فريق ${agency} يتمنى لك عيد ميلاد سعيد!` }[l];
    case 'SPECIAL_DAY':
      return WISH[f.text ?? '']?.[l] ?? { fr: `${f.text} : toute l’équipe de ${agency} pense à vous.`, en: `${f.text}: the whole team of ${agency} is thinking of you.`, ar: `${f.text}: فريق ${agency} يفكر فيك.` }[l];
    case 'COME_BACK':
      return { fr: `Cela fait un moment ! Nous serions heureux de vous revoir chez ${agency}.`, en: `It has been a while! We would be happy to see you again at ${agency}.`, ar: `مر وقت طويل! يسعدنا أن نراك من جديد لدى ${agency}.` }[l];
    case 'LEVEL':
      return {
        fr: `Merci pour votre fidélité ! À partir de maintenant, vous payez ${f.off} % de moins sur chaque location chez ${agency}.`,
        en: `Thank you for being a loyal client! From now on you pay ${f.off}% less on every rental with ${agency}.`,
        ar: `شكرًا على وفائك! من الآن تدفع أقل بنسبة ${f.off}% في كل كراء لدى ${agency}.`,
      }[l];
    default:
      return f.text ?? '';
  }
}

export function giftSentence(gift: CareFacts['gift'], l: EmailLocale): string {
  if (!gift?.percent) return '';
  const day = longDay(gift.until, l);
  return {
    fr: `Notre cadeau : ${gift.percent} % de moins sur votre prochaine location, jusqu’au ${day}. Rien à écrire, la remise est à votre nom.`,
    en: `Our gift: ${gift.percent}% less on your next rental, until ${day}. Nothing to write, the discount is on your name.`,
    ar: `هديتنا: تخفيض ${gift.percent}% على كرائك القادم، حتى ${day}. لا تكتب شيئًا، التخفيض باسمك.`,
  }[l];
}

export function careWhatsapp(f: CareFacts, l: EmailLocale, stop: string | null): string {
  const name = safeFirstName(f.firstName);
  const hello = { fr: name ? `Bonjour ${name},\n` : 'Bonjour,\n', en: name ? `Hello ${name},\n` : 'Hello,\n', ar: name ? `مرحبًا ${name}،\n` : 'مرحبًا،\n' }[l];
  const end = stop ? { fr: `\nNe plus recevoir nos messages : ${stop}`, en: `\nNo more messages from us: ${stop}`, ar: `\nلعدم استقبال رسائلنا: ${stop}` }[l] : '';
  return `${hello}${[careSentence(f, l), giftSentence(f.gift, l)].filter(Boolean).join('\n')}\n${plainName(f.agency)}${end}`;
}

export function careEmail(f: CareFacts, l: EmailLocale, links: { button: string; whatsapp: boolean; stop: string | null }) {
  const agency = plainName(f.agency);
  const name = safeFirstName(f.firstName);
  const title = {
    CHECK_IN: { fr: 'Tout va bien avec la voiture ?', en: 'Is everything OK with the car?', ar: 'هل كل شيء على ما يرام مع السيارة؟' },
    BIRTHDAY: { fr: 'Joyeux anniversaire !', en: 'Happy birthday!', ar: 'عيد ميلاد سعيد!' },
    SPECIAL_DAY: { fr: `Un mot de ${agency}`, en: `A word from ${agency}`, ar: `كلمة من ${agency}` },
    COME_BACK: { fr: 'Vous nous manquez', en: 'We miss you', ar: 'اشتقنا إليك' },
    LEVEL: { fr: 'Merci pour votre fidélité', en: 'Thank you for your loyalty', ar: 'شكرًا على وفائك' },
    OFFER: { fr: `Une offre de ${agency}`, en: `An offer from ${agency}`, ar: `عرض من ${agency}` },
  }[f.kind] ?? { fr: agency, en: agency, ar: agency };
  const c = {
    fr: { hello: name ? `Bonjour ${name},` : 'Bonjour,', button: links.whatsapp ? 'Écrire à l’agence' : 'Voir les voitures', stop: 'Vous ne voulez plus ces messages ? Appuyez ici :', why: links.stop ? `Vous recevez ce message car vous avez dit oui aux messages de ${agency}.` : `Vous recevez ce message car vous louez une voiture chez ${agency}.` },
    en: { hello: name ? `Hello ${name},` : 'Hello,', button: links.whatsapp ? 'Write to the agency' : 'See the cars', stop: 'You do not want these messages any more? Press here:', why: links.stop ? `You get this message because you said yes to messages from ${agency}.` : `You get this message because you rent a car from ${agency}.` },
    ar: { hello: name ? `مرحبًا ${name}،` : 'مرحبًا،', button: links.whatsapp ? 'مراسلة الوكالة' : 'مشاهدة السيارات', stop: 'لا تريد هذه الرسائل؟ اضغط هنا:', why: links.stop ? `وصلتك هذه الرسالة لأنك وافقت على رسائل ${agency}.` : `وصلتك هذه الرسالة لأنك تكتري سيارة من ${agency}.` },
  }[l];
  return renderEmail(l, {
    subject: f.kind === 'SPECIAL_DAY' || f.kind === 'OFFER' ? title[l] : `${agency}${l === 'fr' ? '\u00a0' : ''}: ${title[l]}`,
    title: title[l],
    lines: [c.hello, ...careSentence(f, l).split('\n'), giftSentence(f.gift, l)].filter(Boolean),
    button: c.button,
    link: links.button,
    after: links.stop ? { label: c.stop, text: links.stop, link: links.stop } : undefined,
    footer: c.why,
  });
}
