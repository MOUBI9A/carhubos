import type { ContractData } from './contract-data';
import { TEXT } from './contract-text';

export interface Signature {
  image: string;
  name: string;
  at: Date;
}

/** Names, plates and rules are typed by people: nothing of it may become code on the page. */
const esc = (value: string | number | null | undefined) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** The server reads at most 100 KB in one message. */
export const MAX_SIGNATURE = 95_000;

/** A drawn signature and nothing else: a small PNG written as text. */
export const isSignature = (value: string) => /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) && value.length > 400 && value.length < MAX_SIGNATURE;

/** The paper contract: one A4 page, black on white, easy to print. */
export function contractHtml(d: ContractData, signature?: Signature | null): string {
  const t = TEXT[d.locale];
  const rtl = d.locale === 'ar';
  const signed = signature
    ? new Intl.DateTimeFormat(rtl ? 'ar-MA' : d.locale === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Casablanca' }).format(signature.at)
    : '';
  const contact = [d.agency.address, d.agency.phone && `<bdi dir="ltr">${esc(d.agency.phone)}</bdi>`, d.agency.ice && `${t.iceLabel} ${esc(d.agency.ice)}`];
  return `<!doctype html><html lang="${d.locale}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>
@page{size:A4;margin:13mm 15mm}
*{box-sizing:border-box;margin:0;padding:0}
body{font:10.5pt/1.45 "Noto Sans Arabic","Noto Sans","Liberation Sans",Arial,sans-serif;color:#15141b}
header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;padding-bottom:12px;border-bottom:2.5px solid #15141b}
.name{font-size:16pt;font-weight:700;line-height:1.2}
.small{font-size:9pt;color:#55525f}
.doc{text-align:end;white-space:nowrap}.doc b{font-size:12pt}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 28px;margin-top:14px}
h2{font-size:10.5pt;font-weight:700;padding-bottom:4px;border-bottom:1px solid #15141b}
.row{display:flex;justify-content:space-between;gap:14px;padding:4px 0;border-bottom:1px solid #e3e1e8}
.row span:first-child{color:#55525f}.row span:last-child{text-align:end}.strong{font-weight:700}
ol{margin-top:5px;padding-inline-start:18px;font-size:9.3pt;line-height:1.42}li{padding:1px 0}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:16px;break-inside:avoid}
.box{height:104px;border:1px solid #a9a6b2;border-radius:6px;margin-top:5px;display:flex;align-items:center;justify-content:center;overflow:hidden}
.box img{max-width:92%;max-height:92%}
footer{margin-top:12px;font-size:8pt;color:#6d6a77;text-align:center}
</style></head><body>
<header><div><p class="name">${esc(d.agency.name)}</p><p class="small">${contact.filter(Boolean).map((c, i) => (i === 0 && d.agency.address ? esc(c) : c)).join('<br>')}</p></div>
<div class="doc"><b>${esc(t.title)}</b><p class="small">${esc(t.number)} <bdi dir="ltr">${esc(d.ref)}</bdi><br>${esc(t.made)} ${esc(d.madeOn)}</p></div></header>
<div class="grid">${d.sections
    .map((s) => `<section><h2>${esc(s.title)}</h2>${s.rows.map((r) => `<div class="row"><span>${esc(r.label)}</span><span${r.strong ? ' class="strong"' : ''}><bdi>${esc(r.value)}</bdi></span></div>`).join('')}</section>`)
    .join('')}</div>
<section style="margin-top:14px"><h2>${esc(t.rules)}</h2><ol>${d.terms.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>
<div class="sign"><div><b>${esc(t.agencySign)}</b><div class="box"></div><p class="small">${esc(d.agency.name)}</p></div>
<div><b>${esc(t.clientSign)}</b><div class="box">${signature && isSignature(signature.image) ? `<img alt="" src="${signature.image}">` : ''}</div>
<p class="small">${signature ? `${esc(t.agree)} ${esc(t.signedOn)} ${esc(signed)} ${esc(t.by)} ${esc(signature.name)}, ${esc(t.onPhone)}.` : esc(t.agree)}</p></div></div>
<footer>${esc(t.page)}</footer></body></html>`;
}
