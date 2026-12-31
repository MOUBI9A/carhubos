import type { EmailLocale } from '../email/verification-email';
import { splitVat, type BillData } from './bill-data';

type Words = Record<'invoice' | 'credit' | 'day' | 'seller' | 'client' | 'what' | 'price' | 'car' | 'days' | 'oneDay' | 'net' | 'vat' | 'noVat' | 'total' | 'back' | 'paid' | 'left' | 'allPaid' | 'of' | 'ice' | 'ofDay' | 'no', string>;
const T: Record<EmailLocale, Words> = {
  fr: { no: 'N°', invoice: 'Facture', credit: 'Facture d’avoir', day: 'Date', seller: 'Agence', client: 'Client', what: 'Description', price: 'Prix TTC', car: 'Voiture', days: 'jours', oneDay: 'jour', net: 'Total HT', vat: 'TVA', noVat: 'Sans TVA', total: 'Total TTC', back: 'Total annulé', paid: 'Déjà payé', left: 'Reste à payer', allPaid: 'Facture payée. Merci.', of: 'Annule la facture', ofDay: 'du', ice: 'ICE' },
  en: { no: 'No.', invoice: 'Invoice', credit: 'Credit note', day: 'Date', seller: 'Agency', client: 'Client', what: 'Description', price: 'Price with VAT', car: 'Car', days: 'days', oneDay: 'day', net: 'Total without VAT', vat: 'VAT', noVat: 'No VAT', total: 'Total', back: 'Total taken back', paid: 'Already paid', left: 'Still to pay', allPaid: 'Paid in full. Thank you.', of: 'Takes back invoice', ofDay: 'of', ice: 'ICE' },
  ar: { no: 'رقم', invoice: 'فاتورة', credit: 'إشعار دائن', day: 'التاريخ', seller: 'الوكالة', client: 'الزبون', what: 'الوصف', price: 'السعر مع الضريبة', car: 'السيارة', days: 'أيام', oneDay: 'يوم', net: 'المجموع دون الضريبة', vat: 'الضريبة', noVat: 'دون ضريبة', total: 'المجموع', back: 'المجموع الملغى', paid: 'المدفوع', left: 'الباقي', allPaid: 'الفاتورة مدفوعة. شكرًا.', of: 'يلغي الفاتورة', ofDay: 'بتاريخ', ice: 'ICE' },
};

/** Names and addresses are typed by people: nothing of it may become code on the page. */
const esc = (value: string | number | null | undefined) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const ltr = (value: string | null | undefined) => (value ? `<bdi dir="ltr">${esc(value)}</bdi>` : '');

export interface BillHead {
  number: string;
  kind: string;
  issuedAt: Date;
  /** What the client paid until now; null on a credit note. */
  paid: number | null;
}

/** One A4 page, black on white. */
export function billHtml(d: BillData, head: BillHead): string {
  const t = T[d.locale];
  const rtl = d.locale === 'ar';
  const tag = rtl ? 'ar-MA' : d.locale === 'fr' ? 'fr-FR' : 'en-GB';
  const day = (x: Date, timeZone: string) => new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone }).format(x);
  const plain = (x: string) => esc(day(new Date(`${x}T12:00:00Z`), 'UTC'));
  const credit = head.kind === 'CREDIT';
  const sign = credit ? -1 : 1;
  const money = (n: number) => `<bdi dir="ltr">${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n * sign)} MAD</bdi>`;
  const { total, vat, net } = splitVat(d.lines, d.vatRate);
  const left = head.paid === null ? null : Math.max(0, Math.round((total - head.paid) * 100) / 100);
  const seller = [d.seller.address && esc(d.seller.address), ltr(d.seller.phone), ltr(d.seller.email), d.seller.ice && `${t.ice} ${ltr(d.seller.ice)}`].filter(Boolean).join('<br>');
  const buyer = [`<b>${esc(d.buyer.name)}</b>`, d.buyer.address && esc(d.buyer.address).replace(/\n/g, '<br>'), d.buyer.ice && `${t.ice} ${ltr(d.buyer.ice)}`, ltr(d.buyer.phone)].filter(Boolean).join('<br>');
  // Only a picture from our own storage; the print engine must not open other addresses.
  const logo = d.seller.logoUrl && /^https:\/\/[\w.-]+\.supabase\.co\/storage\//.test(d.seller.logoUrl) ? `<img class="logo" alt="" src="${esc(d.seller.logoUrl)}">` : '';
  return `<!doctype html><html lang="${d.locale}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>
@page{size:A4;margin:16mm 17mm 14mm}*{box-sizing:border-box;margin:0;padding:0}
body{font:10.5pt/1.5 "Noto Sans Arabic","Noto Sans","Liberation Sans",Arial,sans-serif;color:#15141b;min-height:262mm;display:flex;flex-direction:column}
header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;padding-bottom:16px;border-bottom:2.5px solid #15141b}
.logo{display:block;max-height:52px;max-width:180px;margin-bottom:8px}.brand{font-size:16pt;font-weight:700;line-height:1.2}h1{font-size:19pt;font-weight:700;text-align:end;white-space:nowrap}
.small{font-size:9.5pt;color:#55525f}.end{text-align:end}
.two{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:24px}h2{font-size:9.5pt;font-weight:600;color:#55525f;margin-bottom:4px}
table{width:100%;border-collapse:collapse;margin-top:30px}th{font-size:9.5pt;font-weight:600;color:#55525f;text-align:start;padding:8px 0;border-bottom:1px solid #15141b}
td{padding:10px 0;border-bottom:1px solid #e3e1e8;vertical-align:top}td:last-child,th:last-child{text-align:end;white-space:nowrap}tr{break-inside:avoid}
.sum{margin-top:16px;margin-inline-start:auto;width:52%;break-inside:avoid}.sum div{display:flex;justify-content:space-between;gap:16px;padding:4px 0}.sum .all{font-size:13.5pt;font-weight:700;border-top:2px solid #15141b;margin-top:6px;padding-top:9px}
.paid{margin-top:28px;padding:11px 16px;border:1px solid #cfe5d6;background:#f1f9f3;border-radius:8px}
footer{margin-top:auto;padding-top:20px;font-size:8.5pt;color:#55525f;text-align:center;white-space:pre-line}
</style></head><body>
<header><div>${logo}<p class="brand">${esc(d.seller.name)}</p><p class="small">${seller}</p></div><div><h1>${credit ? t.credit : t.invoice}</h1><p class="small end">${t.no} ${ltr(head.number)}<br>${t.day} ${esc(day(head.issuedAt, 'Africa/Casablanca'))}${credit && d.creditOf ? `<br>${t.of} ${ltr(d.creditOf.number)} ${t.ofDay} ${plain(d.creditOf.day)}` : ''}</p></div></header>
<div class="two"><div><h2>${t.client}</h2><p>${buyer}</p></div><div><h2>${t.car}</h2><p><b>${esc(d.car)}</b><br>${ltr(d.plate)}<br>${plain(d.from)} – ${plain(d.to)} (${d.days} ${d.days === 1 ? t.oneDay : t.days})</p></div></div>
<table><thead><tr><th>${t.what}</th><th>${d.vatRate ? t.price : t.price.split(' ')[0]}</th></tr></thead><tbody>${d.lines.map((l, i) => `<tr><td>${esc(l.text)}${i === 0 ? `, ${d.days} ${d.days === 1 ? t.oneDay : t.days}` : ''}${d.vatRate && !l.vat ? ` <span class="small">(${t.noVat})</span>` : ''}</td><td>${money(l.amount)}</td></tr>`).join('')}</tbody></table>
<div class="sum">${d.vatRate ? `<div><span>${t.net}</span><span>${money(net)}</span></div><div><span>${t.vat} ${d.vatRate}%</span><span>${money(vat)}</span></div>` : ''}<div class="all"><span>${credit ? t.back : d.vatRate ? t.total : t.total.replace(' TTC', '')}</span><span>${money(total)}</span></div>${left !== null && left > 0 && head.paid ? `<div><span>${t.paid}</span><span>${money(head.paid)}</span></div>` : ''}${left !== null && left > 0 ? `<div><b>${t.left}</b><b>${money(left)}</b></div>` : ''}</div>
${left === 0 && total > 0 ? `<p class="paid">${t.allPaid}</p>` : ''}
${d.seller.line ? `<footer>${esc(d.seller.line)}</footer>` : ''}</body></html>`;
}
