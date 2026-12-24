/**
 * The "confirm your email" message, in the language the visitor uses on the site.
 * Same rule as the website: French first, Arabic is right-to-left.
 */
export type EmailLocale = 'fr' | 'ar' | 'en';

export function toEmailLocale(value: unknown): EmailLocale {
  return value === 'ar' || value === 'en' ? value : 'fr';
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
function safeFirstName(fullName: string): string {
  const first = (fullName || '').trim().split(/\s+/)[0] || '';
  return /^[\p{L}\p{M}'’-]{1,40}$/u.test(first) ? first : '';
}

export function buildVerificationEmail(fullName: string, url: string, locale: EmailLocale) {
  return buildLinkEmail(COPY[locale], fullName, url, locale);
}

export function buildResetEmail(fullName: string, url: string, locale: EmailLocale) {
  return buildLinkEmail(RESET_COPY[locale], fullName, url, locale);
}

/** One short message with one button: the look of every CarHub email. */
function buildLinkEmail(
  c: LinkEmailCopy,
  fullName: string,
  link: string,
  locale: EmailLocale,
): { subject: string; text: string; html: string } {
  const hello = c.hello(safeFirstName(fullName));
  const url = escapeHtml(link);
  const rtl = locale === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const start = rtl ? 'right' : 'left';
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

  const text = [
    hello,
    '',
    c.body,
    '',
    link,
    '',
    c.footer,
    '',
    'CarHub',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="${locale}" dir="${dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f2ee;font-family:${font};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f2ee;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="${dir}" style="max-width:520px;background-color:#ffffff;border:1px solid #e6e1d8;border-radius:16px;">
          <tr>
            <td align="${start}" style="padding:28px 32px 0 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="ltr">
                <tr>
                  <td align="center" valign="middle" width="36" height="36" style="width:36px;height:36px;background-color:#171513;border-radius:9px;color:#e3bd57;font-size:20px;font-weight:700;line-height:36px;">C</td>
                  <td style="padding-left:10px;font-size:18px;font-weight:700;color:#171513;">CarHub</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="${start}" style="padding:24px 32px 0 32px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;font-weight:700;color:#171513;">${escapeHtml(c.title)}</h1>
              <p style="margin:0 0 8px 0;font-size:16px;line-height:1.6;color:#3b3733;">${escapeHtml(hello)}</p>
              <p style="margin:0 0 24px 0;font-size:16px;line-height:1.6;color:#3b3733;">${escapeHtml(c.body)}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="background-color:#6d3fc4;border-radius:10px;">
                    <a href="${url}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(c.button)}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:28px 0 0 0;font-size:13px;line-height:1.6;color:#6d675f;">${escapeHtml(c.linkHint)}</p>
              <p dir="ltr" style="margin:4px 0 0 0;font-size:13px;line-height:1.6;word-break:break-all;text-align:${start};"><a href="${url}" style="color:#6d3fc4;">${url}</a></p>
            </td>
          </tr>
          <tr>
            <td align="${start}" style="padding:24px 32px 28px 32px;">
              <p style="margin:0;padding-top:16px;border-top:1px solid #e6e1d8;font-size:13px;line-height:1.6;color:#6d675f;">${escapeHtml(c.footer)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: c.subject, text, html };
}
