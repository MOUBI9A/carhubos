import { escapeHtml, renderEmail } from './layout';

export { escapeHtml };

/**
 * The "confirm your email" message, in the language the visitor uses on the site.
 * Same rule as the website: French first, Arabic is right-to-left.
 */
export type EmailLocale = 'fr' | 'ar' | 'en';

export function toEmailLocale(value: unknown): EmailLocale {
  return value === 'ar' || value === 'en' ? value : 'fr';
}

interface LinkEmailCopy {
  subject: string;
  title: string;
  hello: (name: string) => string;
  body: string;
  button: string;
  linkHint: string;
  footer: string;
}

const COPY: Record<EmailLocale, LinkEmailCopy> = {
  fr: {
    subject: 'Confirmez votre e-mail pour CarHub',
    title: 'Confirmez votre e-mail',
    hello: (name) => (name ? `Bonjour ${name},` : 'Bonjour,'),
    body: 'Merci d’avoir créé votre agence sur CarHub. Cliquez sur le bouton pour confirmer votre e-mail et continuer.',
    button: 'Confirmer mon e-mail',
    linkHint: 'Le bouton ne marche pas ? Copiez ce lien dans votre navigateur :',
    footer:
      'Ce lien est valable 24 heures. Si vous n’avez pas créé de compte sur CarHub, ignorez cet e-mail.',
  },
  en: {
    subject: 'Confirm your email for CarHub',
    title: 'Confirm your email',
    hello: (name) => (name ? `Hello ${name},` : 'Hello,'),
    body: 'Thank you for creating your agency on CarHub. Click the button to confirm your email and continue.',
    button: 'Confirm my email',
    linkHint: 'The button does not work? Copy this link into your browser:',
    footer:
      'This link works for 24 hours. If you did not create an account on CarHub, you can ignore this email.',
  },
  ar: {
    subject: 'أكّد بريدك الإلكتروني في CarHub',
    title: 'أكّد بريدك الإلكتروني',
    hello: (name) => (name ? `مرحبًا ${name}،` : 'مرحبًا،'),
    body: 'شكرًا لإنشاء وكالتك على CarHub. اضغط على الزر لتأكيد بريدك الإلكتروني والمتابعة.',
    button: 'تأكيد بريدي الإلكتروني',
    linkHint: 'الزر لا يعمل؟ انسخ هذا الرابط في متصفحك:',
    footer:
      'هذا الرابط صالح لمدة 24 ساعة. إذا لم تنشئ حسابًا على CarHub، تجاهل هذه الرسالة.',
  },
};

const RESET_COPY: Record<EmailLocale, LinkEmailCopy> = {
  fr: {
    ...COPY.fr,
    subject: 'Choisissez un nouveau mot de passe CarHub',
    title: 'Nouveau mot de passe',
    body: 'Vous avez oublié votre mot de passe ? Cliquez sur le bouton pour en choisir un nouveau.',
    button: 'Choisir un mot de passe',
    footer:
      'Ce lien est valable 1 heure et marche une seule fois. Si vous n’avez rien demandé, ignorez cet e-mail : votre mot de passe ne change pas.',
  },
  en: {
    ...COPY.en,
    subject: 'Choose a new CarHub password',
    title: 'New password',
    body: 'Did you forget your password? Click the button to choose a new one.',
    button: 'Choose a password',
    footer:
      'This link works for 1 hour and only once. If you did not ask for it, ignore this email: your password stays the same.',
  },
  ar: {
    ...COPY.ar,
    subject: 'اختر كلمة سر جديدة في CarHub',
    title: 'كلمة سر جديدة',
    body: 'هل نسيت كلمة السر؟ اضغط على الزر لاختيار كلمة سر جديدة.',
    button: 'اختيار كلمة سر',
    footer:
      'هذا الرابط صالح لمدة ساعة ويعمل مرة واحدة فقط. إذا لم تطلبه، تجاهل هذه الرسالة: كلمة السر لن تتغير.',
  },
};

/**
 * The name is typed by a stranger and this mail goes out under our domain, so it
 * is one short word only: no links, no line breaks, no sentence of their own.
 */
export function safeFirstName(fullName: string): string {
  const first = (fullName || '').trim().split(/\s+/)[0] || '';
  return /^[\p{L}\p{M}'’-]{1,40}$/u.test(first) ? first : '';
}

/** The same message for somebody who rents cars: they have no agency. */
const CLIENT_BODY: Record<EmailLocale, string> = {
  fr: 'Merci d’avoir créé votre compte sur CarHub. Cliquez sur le bouton pour confirmer votre e-mail et ouvrir votre page.',
  en: 'Thank you for creating your account on CarHub. Click the button to confirm your email and open your page.',
  ar: 'شكرًا لإنشاء حسابك على CarHub. اضغط على الزر لتأكيد بريدك الإلكتروني وفتح صفحتك.',
};

export function buildVerificationEmail(fullName: string, url: string, locale: EmailLocale, forClient = false) {
  return buildLinkEmail(forClient ? { ...COPY[locale], body: CLIENT_BODY[locale] } : COPY[locale], fullName, url, locale);
}

export function buildResetEmail(fullName: string, url: string, locale: EmailLocale) {
  return buildLinkEmail(RESET_COPY[locale], fullName, url, locale);
}

function buildLinkEmail(
  c: LinkEmailCopy,
  fullName: string,
  link: string,
  locale: EmailLocale,
): { subject: string; text: string; html: string } {
  return renderEmail(locale, {
    subject: c.subject,
    title: c.title,
    lines: [c.hello(safeFirstName(fullName)), c.body],
    button: c.button,
    link,
    after: { label: c.linkHint, text: link, link },
    footer: c.footer,
  });
}
