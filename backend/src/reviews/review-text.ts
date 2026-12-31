import { renderEmail } from '../email/layout';
import { safeFirstName, type EmailLocale } from '../email/verification-email';
import { plainName } from '../reminders/reminder-emails';

/** Links, email addresses and phone numbers do not belong in a public review. */
export function cleanComment(text: string | null | undefined): string | null {
  const clean = (text ?? '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    // eslint-disable-next-line no-control-regex -- control signs have no place in a text
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, ' ')
    .replace(/\S+@\S+\.\S+/g, '…')
    .replace(/(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|net|org|ma|fr|info|io|co)\b(?:\/\S*)?/gi, '…')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '…')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 600);
  return clean || null;
}

/** "Salma Tazi" → "Salma T.": enough to be a person, too little to be found. */
export function publicName(first: string, last: string): string {
  const f = plainName(first, 30);
  const l = plainName(last, 30).replace(/^-$/, '');
  return [f, l && `${[...l][0].toUpperCase()}.`].filter(Boolean).join(' ') || '—';
}

export function buildReviewEmail(r: { clientName: string; agency: string; car: string; link: string }, locale: EmailLocale) {
  const name = safeFirstName(r.clientName);
  const agency = plainName(r.agency);
  const car = plainName(r.car);
  const c = {
    fr: { subject: `Comment était votre location chez ${agency} ?`, title: 'Comment ça s’est passé ?', hello: name ? `Bonjour ${name},` : 'Bonjour,', body: `Vous avez rendu la ${car} à ${agency}. Donnez votre avis : quelques étoiles et une phrase suffisent.`, button: 'Donner mon avis', footer: `Vous recevez ce message une seule fois, car vous avez loué une voiture chez ${agency}.` },
    en: { subject: `How was your rental with ${agency}?`, title: 'How did it go?', hello: name ? `Hello ${name},` : 'Hello,', body: `You brought the ${car} back to ${agency}. Tell others how it was: some stars and one sentence are enough.`, button: 'Give my opinion', footer: `You get this message one time only, because you rented a car from ${agency}.` },
    ar: { subject: `كيف كانت تجربتك مع ${agency}؟`, title: 'كيف مرّ الكراء؟', hello: name ? `مرحبًا ${name}،` : 'مرحبًا،', body: `أرجعت السيارة ${car} إلى ${agency}. أعط رأيك: بعض النجوم وجملة واحدة تكفي.`, button: 'إعطاء رأيي', footer: `تصلك هذه الرسالة مرة واحدة فقط لأنك اكتريت سيارة من ${agency}.` },
  }[locale];
  return renderEmail(locale, { subject: c.subject, title: c.title, lines: [c.hello, c.body], button: c.button, link: r.link, footer: c.footer });
}
