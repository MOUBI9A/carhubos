import type { EmailLocale } from '../email/verification-email';

export interface Seller {
  name: string;
  address?: string | null;
  ice?: string | null;
  phone?: string | null;
  vatRate: number;
}
export interface Buyer {
  name: string;
  address?: string | null;
  ice?: string | null;
  email?: string | null;
}
export interface InvoicePaper {
  number: string;
  reference: string | null;
  paidAt: Date;
  plan: string;
  months: number;
  from: Date | null;
  to: Date | null;
  amount: number;
  seller: Seller;
  buyer: Buyer;
}

const T = {
  fr: { title: 'Facture', date: 'Date', ref: 'Référence', from: 'Vendeur', to: 'Client', what: 'Description', price: 'Prix', line: 'Abonnement CarHub, offre', month: '1 mois', year: '12 mois', period: 'Du {a} au {b}', net: 'Total HT', vat: 'TVA', total: 'Total', paid: 'Payé par virement bancaire le', ice: 'ICE' },
  en: { title: 'Invoice', date: 'Date', ref: 'Reference', from: 'Seller', to: 'Client', what: 'Description', price: 'Price', line: 'CarHub subscription, plan', month: '1 month', year: '12 months', period: 'From {a} to {b}', net: 'Total without VAT', vat: 'VAT', total: 'Total', paid: 'Paid by bank transfer on', ice: 'ICE' },
  ar: { title: 'فاتورة', date: 'التاريخ', ref: 'المرجع', from: 'البائع', to: 'الزبون', what: 'الوصف', price: 'السعر', line: 'اشتراك CarHub، باقة', month: 'شهر واحد', year: '12 شهرًا', period: 'من {a} إلى {b}', net: 'المجموع دون الضريبة', vat: 'الضريبة', total: 'المجموع', paid: 'دفع بتحويل بنكي يوم', ice: 'ICE' },
};

const esc = (value: string | number | null | undefined) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** One A4 page, black on white. */
export function invoiceHtml(d: InvoicePaper, locale: EmailLocale): string {
  const t = T[locale];
  const rtl = locale === 'ar';
  const tag = rtl ? 'ar-MA' : locale === 'fr' ? 'fr-FR' : 'en-GB';
  const day = (x: Date) => new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'Africa/Casablanca' }).format(x);
  const money = (n: number) => `<bdi dir="ltr">${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} MAD</bdi>`;
  const net = d.seller.vatRate ? Math.round((d.amount / (1 + d.seller.vatRate / 100)) * 100) / 100 : d.amount;
  const who = (p: Seller | Buyer) =>
    [`<b>${esc(p.name)}</b>`, p.address && esc(p.address), p.ice && `${t.ice} <bdi dir="ltr">${esc(p.ice)}</bdi>`, 'phone' in p && p.phone && `<bdi dir="ltr">${esc(p.phone)}</bdi>`, 'email' in p && p.email && `<bdi dir="ltr">${esc(p.email)}</bdi>`].filter(Boolean).join('<br>');
  const period = d.from && d.to ? t.period.replace('{a}', day(d.from)).replace('{b}', day(d.to)) : '';
  return `<!doctype html><html lang="${locale}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>
@page{size:A4;margin:18mm 18mm}*{box-sizing:border-box;margin:0;padding:0}
body{font:11pt/1.5 "Noto Sans Arabic","Noto Sans","Liberation Sans",Arial,sans-serif;color:#15141b}
header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:16px;border-bottom:2.5px solid #15141b}
.brand{font-size:20pt;font-weight:700}h1{font-size:20pt;font-weight:700;text-align:end}
.small{font-size:10pt;color:#55525f}.end{text-align:end}
.two{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:28px}h2{font-size:10pt;font-weight:600;color:#55525f;margin-bottom:4px}
table{width:100%;border-collapse:collapse;margin-top:36px}th{font-size:10pt;font-weight:600;color:#55525f;text-align:start;padding:8px 0;border-bottom:1px solid #15141b}
td{padding:14px 0;border-bottom:1px solid #e3e1e8;vertical-align:top}td:last-child,th:last-child{text-align:end;white-space:nowrap}
.sum{margin-top:18px;margin-inline-start:auto;width:52%}.sum div{display:flex;justify-content:space-between;padding:5px 0}.sum .all{font-size:14pt;font-weight:700;border-top:2px solid #15141b;margin-top:6px;padding-top:10px}
.paid{margin-top:40px;padding:12px 16px;border:1px solid #cfe5d6;background:#f1f9f3;border-radius:8px}
</style></head><body>
<header><p class="brand">CarHub</p><div><h1>${t.title}</h1><p class="small end"><bdi dir="ltr">${esc(d.number)}</bdi><br>${t.date} ${esc(day(d.paidAt))}${d.reference ? `<br>${t.ref} <bdi dir="ltr">${esc(d.reference)}</bdi>` : ''}</p></div></header>
<div class="two"><div><h2>${t.from}</h2><p>${who(d.seller)}</p></div><div><h2>${t.to}</h2><p>${who(d.buyer)}</p></div></div>
<table><thead><tr><th>${t.what}</th><th>${t.price}</th></tr></thead><tbody><tr><td><b>${t.line} <bdi>${esc(d.plan)}</bdi></b>, ${d.months === 12 ? t.year : t.month}<br><span class="small">${esc(period)}</span></td><td>${money(d.seller.vatRate ? net : d.amount)}</td></tr></tbody></table>
<div class="sum">${d.seller.vatRate ? `<div><span>${t.net}</span><span>${money(net)}</span></div><div><span>${t.vat} ${d.seller.vatRate}%</span><span>${money(d.amount - net)}</span></div>` : ''}<div class="all"><span>${t.total}</span><span>${money(d.amount)}</span></div></div>
<p class="paid">${t.paid} ${esc(day(d.paidAt))}.</p></body></html>`;
}
