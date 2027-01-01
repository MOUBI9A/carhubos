import type { EmailLocale } from '../email/verification-email';

/** What the phone shows, in the language of its owner. Rules an owner wrote keep their own words. */
const TITLE: Record<string, Record<EmailLocale, string>> = {
  WEB_REQUEST: { fr: 'Nouvelle demande depuis votre site', ar: 'طلب جديد من موقعك', en: 'New request from your website' },
  WAITING: { fr: 'Un client attend une voiture', ar: 'زبون ينتظر سيارة', en: 'A client waits for a car' },
  BOOKING_REQUEST: { fr: 'Nouvelle demande de réservation', ar: 'طلب حجز جديد', en: 'New booking request' },
  EXTENSION_REQUEST: { fr: 'Un client demande plus de jours', ar: 'زبون يطلب أيامًا إضافية', en: 'A client asks for more days' },
  EXTENSION_ACCEPTED: { fr: 'Vous pouvez garder la voiture plus longtemps', ar: 'يمكنك الاحتفاظ بالسيارة مدة أطول', en: 'You can keep the car longer' },
  EXTENSION_REFUSED: { fr: 'L’agence ne peut pas donner plus de jours', ar: 'لا يمكن للوكالة منحك أيامًا إضافية', en: 'The agency cannot give you more days' },
  BOOKING_CHANGED: { fr: 'L’agence a modifié votre réservation', ar: 'غيرت الوكالة حجزك', en: 'The agency changed your booking' },
  BOOKING_APPROVED: { fr: 'Votre réservation est confirmée', ar: 'تم تأكيد حجزك', en: 'Your booking is confirmed' },
  BOOKING_CANCELLED: { fr: 'Votre réservation est annulée', ar: 'تم إلغاء حجزك', en: 'Your booking is cancelled' },
  REQUEST_DECLINED: { fr: 'L’agence ne peut pas vous donner cette voiture', ar: 'لا يمكن للوكالة أن تعطيك هذه السيارة', en: 'The agency cannot give you this car' },
  REQUEST_WITHDRAWN: { fr: 'Un client a annulé sa demande', ar: 'زبون ألغى طلبه', en: 'A client cancelled a request' },
  CONTRACT_SIGNED: { fr: 'Un client a signé le contrat', ar: 'زبون وقع العقد', en: 'A client signed the contract' },
  SERVICE_DUE: { fr: 'Une voiture a besoin de son entretien', ar: 'سيارة تحتاج إلى الصيانة', en: 'A car needs its service' },
  REPAIR_ACCEPTED: { fr: 'Un client a accepté une réparation', ar: 'زبون قبل إصلاحًا', en: 'A client accepted a repair price' },
  CONSENT_REQUESTED: { fr: 'Une agence demande vos documents', ar: 'وكالة تطلب وثائقك', en: 'An agency asks for your documents' },
  CONSENT_APPROVED: { fr: 'Un client a partagé ses documents', ar: 'زبون شارك وثائقه', en: 'A client shared documents with you' },
  CONSENT_REVOKED: { fr: 'Un client a arrêté le partage', ar: 'زبون أوقف المشاركة', en: 'A client stopped sharing documents' },
  PLAN_PAID: { fr: 'Paiement reçu : votre offre est active', ar: 'توصلنا بدفعتك: باقتك مفعّلة', en: 'Payment received: your plan is active' },
  PLAN_REFUSED: { fr: 'Nous n’avons pas trouvé votre paiement', ar: 'لم نجد دفعتك', en: 'We did not find your payment' },
  PLAN_RENEW: { fr: 'Votre offre se termine bientôt', ar: 'تنتهي باقتك قريبًا', en: 'Your plan ends soon' },
  PLAN_LATE: { fr: 'Votre offre est terminée. Il reste une semaine pour payer', ar: 'انتهت باقتك. بقي أسبوع للدفع', en: 'Your plan has ended. One week is left to pay' },
  PLAN_FREE: { fr: 'Votre agence est maintenant sur l’offre gratuite', ar: 'وكالتك الآن في الباقة المجانية', en: 'Your agency is now on the free plan' },
  PLAN_TRIAL_SOON: { fr: 'Votre essai gratuit se termine bientôt', ar: 'تجربتك المجانية تنتهي قريبًا', en: 'Your free trial ends soon' },
  PLAN_OPENED: { fr: 'CarHub a des offres, et vous avez un mois gratuit', ar: 'لدى CarHub باقات، ولك شهر مجاني', en: 'CarHub has plans now, and you have a free month' },
  MONEY_TAKEN: { fr: 'Un agent a reçu de l’argent. Vérifiez-le', ar: 'استلم موظف مالًا. تحقق منه', en: 'An agent received money. Please check it' },
  PAYMENT_TO_CHECK: { fr: 'Un paiement à vérifier', ar: 'دفعة يجب التحقق منها', en: 'A payment to check' },
  DOMAIN_READY: { fr: 'Votre propre adresse marche', ar: 'عنوانك الخاص يعمل', en: 'Your own address works' },
  NEW_REVIEW: { fr: 'Un client a donné son avis', ar: 'زبون أعطى رأيه', en: 'A client wrote a review' },
  MORNING: { fr: 'Votre journée', ar: 'يومك', en: 'Your day' },
  TEST: { fr: 'Les alertes marchent sur cet appareil', ar: 'التنبيهات تعمل على هذا الجهاز', en: 'Alerts work on this device' },
};

export interface PushMessage {
  type: string;
  title: string;
  body?: string | null;
  /** Words that change with the language of the phone. */
  bodyIn?: (locale: EmailLocale) => string;
  relatedType?: string | null;
  relatedId?: string | null;
}

/** The page that opens when the person presses the alert. */
export function pageOf(m: PushMessage): string {
  if (m.type === 'WEB_REQUEST') return '/dashboard/requests';
  if (m.type === 'WAITING') return '/dashboard/waitlist';
  if (['BOOKING_APPROVED', 'BOOKING_CANCELLED', 'REQUEST_DECLINED'].includes(m.type)) return '/portal/history';
  if (m.type.startsWith('EXTENSION_') && m.type !== 'EXTENSION_REQUEST') return '/portal/history';
  if (m.type === 'CONSENT_REQUESTED' || m.type === 'BOOKING_CHANGED') return '/portal';
  if (m.type.startsWith('CONSENT_')) return '/dashboard/customers';
  if (m.type.startsWith('PLAN_')) return '/dashboard/billing';
  if (m.type === 'PAYMENT_TO_CHECK') return '/admin/payments';
  if (m.type === 'DOMAIN_READY') return '/dashboard/website';
  if (m.type === 'NEW_REVIEW') return '/dashboard/reviews';
  if (m.type === 'REPAIR_ACCEPTED') return '/dashboard/work-orders';
  if (m.relatedType === 'Booking' && m.relatedId) return `/dashboard/bookings?booking=${m.relatedId}`;
  if (m.relatedType === 'Car' && m.relatedId) return `/dashboard/fleet/${m.relatedId}`;
  return '/';
}

export function phoneText(m: PushMessage, locale: EmailLocale) {
  return JSON.stringify({
    title: TITLE[m.type]?.[locale] ?? m.title,
    body: (m.bodyIn?.(locale) ?? m.body ?? '').slice(0, 180),
    url: pageOf(m),
    // The same news twice replaces the first one on the screen.
    tag: `${m.type}:${m.relatedId ?? ''}`,
    dir: locale === 'ar' ? 'rtl' : 'ltr',
  });
}
