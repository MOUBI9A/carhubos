export type Lang = 'fr' | 'ar' | 'en';
export const toLang = (v: unknown): Lang => {
  const l = String(v ?? '').slice(0, 2).toLowerCase();
  return l === 'ar' || l === 'en' ? l : 'fr';
};

const T = {
  offline: {
    fr: ['Pas de connexion', 'CarHub a besoin d’internet. Vérifiez le Wi-Fi ou les données mobiles.', 'Réessayer'],
    ar: ['لا يوجد اتصال', 'يحتاج CarHub إلى الإنترنت. تحقق من الواي فاي أو بيانات الهاتف.', 'حاول مرة أخرى'],
    en: ['No connection', 'CarHub needs the internet. Check your Wi-Fi or mobile data.', 'Try again'],
  },
  locked: {
    fr: ['CarHub est verrouillé', 'Ouvrez avec votre visage, votre empreinte ou le code du téléphone.', 'Ouvrir'],
    ar: ['CarHub مقفل', 'افتح بوجهك أو بصمتك أو رمز الهاتف.', 'فتح'],
    en: ['CarHub is locked', 'Open it with your face, your fingerprint or the code of the phone.', 'Open'],
  },
  file: {
    fr: ['Le fichier ne s’ouvre pas', 'Réessayez, ou ouvrez CarHub sur un ordinateur.', 'OK'],
    ar: ['تعذر فتح الملف', 'حاول مرة أخرى، أو افتح CarHub على حاسوب.', 'حسنًا'],
    en: ['The file does not open', 'Try again, or open CarHub on a computer.', 'OK'],
  },
  link: {
    fr: ['Ce lien ne s’ouvre pas', 'L’application qu’il demande n’est peut-être pas sur ce téléphone.', 'OK'],
    ar: ['هذا الرابط لا يُفتح', 'قد لا يكون التطبيق المطلوب موجودًا على هذا الهاتف.', 'حسنًا'],
    en: ['This link does not open', 'The app it needs may not be on this phone.', 'OK'],
  },
} as const;

export function words(what: keyof typeof T, lang: Lang) {
  const [title, text, button] = T[what][lang];
  return { title, text, button };
}
