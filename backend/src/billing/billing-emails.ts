import type { EmailContent } from '../email/layout';
import type { EmailLocale } from '../email/verification-email';

type Kind = 'ORDER' | 'PAID' | 'REFUSED' | 'RENEW' | 'LATE' | 'FREE' | 'TRIAL_SOON' | 'OPENED';
export interface BillingEmailData {
  plan: string;
  amount?: string;
  reference?: string;
  until?: Date | null;
  bank?: { holder: string; name: string; rib: string; iban: string };
  note?: string | null;
  link: string;
}

const WORDS: Record<EmailLocale, Record<Kind, { subject: string; lines: string[] }> & { facts: Record<'plan' | 'amount' | 'reference' | 'holder' | 'bank' | 'until' | 'note', string>; button: string; footer: string }> = {
  en: {
    ORDER: { subject: 'Your CarHub plan {plan}: how to pay', lines: ['Send the money by bank transfer with the details below.', 'Write the reference on the transfer, so we know it is yours. Then press “I sent the money” in CarHub.'] },
    PAID: { subject: 'We received your payment: {plan} is active', lines: ['Thank you. Your plan is active and the invoice is in CarHub.'] },
    REFUSED: { subject: 'We did not find your payment', lines: ['We looked at our bank account and did not find this transfer. Please check the reference and the amount, then send the proof again.', 'Nothing changes in your account for now.'] },
    RENEW: { subject: 'Your CarHub plan {plan} ends soon', lines: ['To keep it, send the next payment by bank transfer. Transfers can take 2 days.', 'If you do nothing, everything still works for one week after the last day. Then your agency moves to the free plan. Nothing is deleted.'] },
    LATE: { subject: 'Your CarHub plan {plan} has ended', lines: ['We did not receive the next payment. Everything still works for one week.', 'After that your agency moves to the free plan. Nothing is deleted.'] },
    FREE: { subject: 'Your agency is now on the free plan', lines: ['Your cars, clients and bookings are all still there. Nothing was deleted.', 'The free plan has smaller limits: you can add new cars and bookings only up to these limits. You can choose a bigger plan at any time.'] },
    TRIAL_SOON: { subject: 'Your free trial ends soon', lines: ['Choose a plan to keep everything as it is. If you do nothing, your agency moves to the free plan. Nothing is deleted.'] },
    OPENED: { subject: 'CarHub now has plans, and you have a free month', lines: ['The beta is over. Thank you for being one of the first agencies.', 'Until the date below you have the plan {plan} for free. After that, choose a plan, or stay on the free one. Nothing is deleted.'] },
    facts: { plan: 'Plan', amount: 'Amount', reference: 'Reference', holder: 'Account of', bank: 'Bank', until: 'Until', note: 'Our note' },
    button: 'Open my plan',
    footer: 'A question? Answer this email or write to support@carhub.codes.',
  },
  fr: {
    ORDER: { subject: 'Votre offre CarHub {plan} : comment payer', lines: ['Envoyez l’argent par virement bancaire avec les informations ci-dessous.', 'Écrivez la référence sur le virement, pour que nous sachions qu’il est à vous. Ensuite, appuyez sur « J’ai envoyé l’argent » dans CarHub.'] },
    PAID: { subject: 'Nous avons reçu votre paiement : {plan} est active', lines: ['Merci. Votre offre est active et la facture est dans CarHub.'] },
    REFUSED: { subject: 'Nous n’avons pas trouvé votre paiement', lines: ['Nous avons regardé notre compte bancaire et nous n’avons pas trouvé ce virement. Vérifiez la référence et le montant, puis envoyez encore la preuve.', 'Rien ne change dans votre compte pour le moment.'] },
    RENEW: { subject: 'Votre offre CarHub {plan} se termine bientôt', lines: ['Pour la garder, envoyez le prochain paiement par virement. Un virement peut prendre 2 jours.', 'Si vous ne faites rien, tout marche encore une semaine après le dernier jour. Ensuite votre agence passe à l’offre gratuite. Rien n’est supprimé.'] },
    LATE: { subject: 'Votre offre CarHub {plan} est terminée', lines: ['Nous n’avons pas reçu le prochain paiement. Tout marche encore pendant une semaine.', 'Après, votre agence passe à l’offre gratuite. Rien n’est supprimé.'] },
    FREE: { subject: 'Votre agence est maintenant sur l’offre gratuite', lines: ['Vos voitures, vos clients et vos réservations sont toujours là. Rien n’a été supprimé.', 'L’offre gratuite a des limites plus petites : vous pouvez ajouter des voitures et des réservations jusqu’à ces limites. Vous pouvez choisir une offre plus grande quand vous voulez.'] },
    TRIAL_SOON: { subject: 'Votre essai gratuit se termine bientôt', lines: ['Choisissez une offre pour tout garder. Si vous ne faites rien, votre agence passe à l’offre gratuite. Rien n’est supprimé.'] },
    OPENED: { subject: 'CarHub a maintenant des offres, et vous avez un mois gratuit', lines: ['La bêta est terminée. Merci d’être une des premières agences.', 'Jusqu’à la date ci-dessous, vous avez l’offre {plan} gratuitement. Après, choisissez une offre, ou restez sur l’offre gratuite. Rien n’est supprimé.'] },
    facts: { plan: 'Offre', amount: 'Montant', reference: 'Référence', holder: 'Compte de', bank: 'Banque', until: 'Jusqu’au', note: 'Notre message' },
    button: 'Ouvrir mon offre',
    footer: 'Une question ? Répondez à cet e-mail ou écrivez à support@carhub.codes.',
  },
  ar: {
    ORDER: { subject: 'باقة CarHub {plan}: كيف تدفع', lines: ['أرسل المال بتحويل بنكي بالمعلومات أسفله.', 'اكتب المرجع في التحويل لنعرف أنه لك. ثم اضغط «أرسلت المال» في CarHub.'] },
    PAID: { subject: 'توصلنا بدفعتك: {plan} مفعّلة', lines: ['شكرًا. باقتك مفعّلة والفاتورة في CarHub.'] },
    REFUSED: { subject: 'لم نجد دفعتك', lines: ['نظرنا في حسابنا البنكي ولم نجد هذا التحويل. تحقق من المرجع والمبلغ، ثم أرسل الإثبات من جديد.', 'لا شيء يتغير في حسابك الآن.'] },
    RENEW: { subject: 'تنتهي باقة CarHub {plan} قريبًا', lines: ['للاحتفاظ بها، أرسل الدفعة التالية بتحويل بنكي. قد يأخذ التحويل يومين.', 'إذا لم تفعل شيئًا، يبقى كل شيء يعمل أسبوعًا بعد آخر يوم. ثم تنتقل وكالتك إلى الباقة المجانية. لا يُحذف أي شيء.'] },
    LATE: { subject: 'انتهت باقة CarHub {plan}', lines: ['لم تصلنا الدفعة التالية. كل شيء يعمل لمدة أسبوع.', 'بعد ذلك تنتقل وكالتك إلى الباقة المجانية. لا يُحذف أي شيء.'] },
    FREE: { subject: 'وكالتك الآن في الباقة المجانية', lines: ['سياراتك وزبائنك وحجوزاتك كلها موجودة. لم يحذف أي شيء.', 'للباقة المجانية حدود أصغر: يمكنك إضافة سيارات وحجوزات جديدة حتى هذه الحدود فقط. يمكنك اختيار باقة أكبر في أي وقت.'] },
    TRIAL_SOON: { subject: 'تجربتك المجانية تنتهي قريبًا', lines: ['اختر باقة ليبقى كل شيء كما هو. إذا لم تفعل شيئًا، تنتقل وكالتك إلى الباقة المجانية. لا يُحذف أي شيء.'] },
    OPENED: { subject: 'لدى CarHub الآن باقات، ولك شهر مجاني', lines: ['انتهت المرحلة التجريبية. شكرًا لأنك من أولى الوكالات.', 'حتى التاريخ أسفله لديك باقة {plan} مجانًا. بعد ذلك اختر باقة، أو ابق في الباقة المجانية. لا يُحذف أي شيء.'] },
    facts: { plan: 'الباقة', amount: 'المبلغ', reference: 'المرجع', holder: 'حساب', bank: 'البنك', until: 'حتى', note: 'ملاحظتنا' },
    button: 'فتح باقتي',
    footer: 'سؤال؟ أجب على هذه الرسالة أو راسل support@carhub.codes.',
  },
};

export type BillingEmailKind = Kind;

export function billingEmail(kind: Kind, locale: EmailLocale, d: BillingEmailData): EmailContent {
  const w = WORDS[locale];
  const fill = (text: string) => text.replace('{plan}', d.plan);
  const day = d.until ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : locale === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'long', timeZone: 'Africa/Casablanca' }).format(d.until) : '';
  const facts: [string, string][] = [[w.facts.plan, d.plan]];
  if (d.amount) facts.push([w.facts.amount, d.amount]);
  if (d.reference) facts.push([w.facts.reference, d.reference]);
  if (d.bank) {
    facts.push([w.facts.holder, d.bank.holder]);
    if (d.bank.name) facts.push([w.facts.bank, d.bank.name]);
    if (d.bank.rib) facts.push(['RIB', d.bank.rib]);
    if (d.bank.iban) facts.push(['IBAN', d.bank.iban]);
  }
  if (day) facts.push([w.facts.until, day]);
  if (d.note) facts.push([w.facts.note, d.note]);
  const { subject, lines } = w[kind];
  return { subject: fill(subject), title: fill(subject), lines: lines.map(fill), facts, button: w.button, link: d.link, footer: w.footer };
}
