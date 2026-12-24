export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailContent {
  subject: string;
  title: string;
  /** Plain sentences, one paragraph each. */
  lines: string[];
  /** Short facts in a box, for example the car and the date. */
  facts?: [string, string][];
  button: string;
  link: string;
  /** A second, quieter link under the button. */
  after?: { label: string; text: string; link: string };
  footer: string;
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** One short message with one button: the look of every CarHub email. */
export function renderEmail(
  locale: 'fr' | 'ar' | 'en',
  c: EmailContent,
): { subject: string; text: string; html: string } {
  const rtl = locale === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const start = rtl ? 'right' : 'left';
  const end = rtl ? 'left' : 'right';
  const url = escapeHtml(c.link);

  const text = [
    ...c.lines.flatMap((line) => [line, '']),
    ...(c.facts ?? []).map(([k, v]) => `${k}: ${v}`),
    ...(c.facts?.length ? [''] : []),
    `${c.button}:`,
    c.link,
    '',
    ...(c.after && c.after.link !== c.link ? [`${c.after.label} ${c.after.link}`, ''] : []),
    c.footer,
    '',
    'CarHub',
  ].join('\n');

  const lines = c.lines
    .map(
      (line, i) =>
        `<p style="margin:0 0 ${i === c.lines.length - 1 ? 24 : 8}px 0;font-size:16px;line-height:1.6;color:#3b3733;">${escapeHtml(line)}</p>`,
    )
    .join('\n              ');
  const facts = c.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px 0;background-color:#f6f3fb;border-radius:12px;">
                ${c.facts
                  .map(
                    ([k, v]) =>
                      `<tr><td align="${start}" style="padding:10px 16px;font-size:14px;color:#6d675f;">${escapeHtml(k)}</td><td align="${end}" style="padding:10px 16px;font-size:15px;font-weight:600;color:#171513;">${escapeHtml(v)}</td></tr>`,
                  )
                  .join('\n                ')}
              </table>`
    : '';
  const after = c.after
    ? `<p style="margin:28px 0 0 0;font-size:13px;line-height:1.6;color:#6d675f;">${escapeHtml(c.after.label)}</p>
              <p dir="ltr" style="margin:4px 0 0 0;font-size:13px;line-height:1.6;word-break:break-all;text-align:${start};"><a href="${escapeHtml(c.after.link)}" style="color:#6d3fc4;">${escapeHtml(c.after.text)}</a></p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="${locale}" dir="${dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f2ee;font-family:${FONT};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f2ee;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="${dir}" style="max-width:520px;background-color:#ffffff;border:1px solid #e6e1d8;border-radius:16px;">
          <tr>
            <td align="${start}" style="padding:28px 32px 0 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="ltr">
                <tr>
                  <td align="center" valign="middle" width="36" height="36" style="width:36px;height:36px;background-color:#6d3fc4;border-radius:9px;color:#ffffff;font-size:20px;font-weight:700;line-height:36px;">C</td>
                  <td style="padding-left:10px;font-size:18px;font-weight:700;color:#171513;">CarHub</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="${start}" style="padding:24px 32px 0 32px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;font-weight:700;color:#171513;">${escapeHtml(c.title)}</h1>
              ${lines}
              ${facts}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="background-color:#6d3fc4;border-radius:10px;">
                    <a href="${url}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(c.button)}</a>
                  </td>
                </tr>
              </table>
              ${after}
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
