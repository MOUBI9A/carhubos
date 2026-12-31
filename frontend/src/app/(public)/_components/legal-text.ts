import type { Locale } from '@/i18n/config';

interface Section {
  title: string;
  body: string[];
}
export interface LegalText {
  title: string;
  intro: string;
  sections: Section[];
}

/** Date of the last change to the texts below. */
export const LEGAL_UPDATED = '2026-12-31';

export const PRIVACY: Record<Locale, LegalText> = {
  en: {
    title: 'Privacy',
    intro: 'What CarHub keeps about you, why, and how you stay in control. CarHub follows Moroccan law 09-08 on personal data.',
    sections: [
      { title: 'What we keep', body: ['Your account: name, email, phone number. Your password is kept only in a scrambled form that nobody can read.', 'For rentals: ID card or passport number, driving licence, address, and photos of these documents when you or the agency add them.', 'The place and the hour where you take the car and give it back, when you or the agency write them.', 'About the car: photos before and after the rental, kilometers and fuel.', 'About money: prices, deposits and how they were paid. CarHub never keeps a bank card number.', 'Your date of birth when you or the agency write it, your yes or no to wishes and offers, and the list of messages, calls and notes of the agency about you.', 'How often each kind of page is opened: a number for each day, without your name, your agency or your device.', 'What you write to us with "Tell us what is hard", with your name so that we can answer.', 'When you write to us on the first page: your name, phone, email and message, only to answer you.'] },
      { title: 'Why we need it', body: ['To make and follow the rental contract.', 'To check who takes the car, and to avoid fraud.', 'To show the condition of the car before and after, so both sides agree.', 'To send useful reminders, such as a car to bring back or a paper to renew.', 'To send birthday wishes, holiday wishes and offers of an agency, only if you said yes. A link in each message stops them.'] },
      { title: 'Who can see it', body: ['The agency you rent from sees what it needs for your rental.', 'When you ask for a car or join a waiting list without an account, only that agency receives your name, phone and message, and the place and hour you asked for.', 'With a client account, you write your phone and paper numbers one time. An agency gets them only when it says yes to your request. The rentals that agencies wrote with your email appear in your account after you confirm this email.', 'An agency can add its own contracts from the years before CarHub. Only that agency sees them.', 'Your documents are private. Another agency sees them only after you say yes, and you can stop sharing at any time.', 'After a rental, the agency gives you stars, sometimes with a few words or a warning. Another agency on CarHub sees this only when it writes your ID number itself. You can ask us to correct it.', 'If you write a review, everybody can read it with your first name and one letter of your family name.', 'We do not sell your data.'] },
      { title: 'How we protect it', body: ['The connection is encrypted. Documents are stored in a private, encrypted space.', 'Contracts and invoices are kept as long as Moroccan law asks. After that, the personal details are removed.'] },
      { title: 'Your rights', body: ['You can ask to see, correct or delete your data at any time. Write to support@carhub.codes.', 'You can also ask to delete your account on carhub.codes/account-deletion.'] },
    ],
  },
  fr: {
    title: 'Confidentialité',
    intro: 'Ce que CarHub garde sur vous, pourquoi, et comment vous gardez le contrôle. CarHub suit la loi marocaine 09-08 sur les données personnelles.',
    sections: [
      { title: 'Ce que nous gardons', body: ['Votre compte : nom, e-mail, téléphone. Votre mot de passe est gardé seulement sous une forme brouillée que personne ne peut lire.', 'Pour les locations : numéro de carte d’identité ou de passeport, permis de conduire, adresse, et les photos de ces documents quand vous ou l’agence les ajoutez.', 'Le lieu et l’heure où vous prenez et rendez la voiture, quand vous ou l’agence les écrivez.', 'Sur la voiture : photos avant et après la location, kilomètres et carburant.', 'Sur l’argent : prix, cautions et moyen de paiement. CarHub ne garde jamais un numéro de carte bancaire.', 'Votre date de naissance quand vous ou l’agence l’écrivez, votre oui ou non aux vœux et aux offres, et la liste des messages, appels et notes de l’agence à votre sujet.', 'Combien de fois chaque sorte de page est ouverte : un chiffre par jour, sans votre nom, votre agence ni votre appareil.', 'Ce que vous nous écrivez avec « Dites-nous ce qui gêne », avec votre nom pour pouvoir vous répondre.', 'Quand vous nous écrivez depuis la première page : votre nom, téléphone, e-mail et message, seulement pour vous répondre.'] },
      { title: 'Pourquoi nous en avons besoin', body: ['Pour faire et suivre le contrat de location.', 'Pour vérifier qui prend la voiture et éviter la fraude.', 'Pour montrer l’état de la voiture avant et après, afin que tout le monde soit d’accord.', 'Pour envoyer des rappels utiles, comme une voiture à rendre ou un papier à renouveler.', 'Pour envoyer les vœux et les offres d’une agence, seulement si vous avez dit oui. Un lien dans chaque message les arrête.'] },
      { title: 'Qui peut les voir', body: ['L’agence où vous louez voit ce qu’il faut pour votre location.', 'Quand vous demandez une voiture ou rejoignez une liste d’attente sans compte, seule cette agence reçoit votre nom, votre téléphone et votre message, ainsi que le lieu et l’heure demandés.', 'Avec un compte client, vous écrivez une seule fois votre téléphone et les numéros de vos papiers. Une agence les reçoit seulement quand elle accepte votre demande. Les locations enregistrées par des agences avec votre e-mail apparaissent dans votre compte après la confirmation de cet e-mail.', 'Une agence peut ajouter ses propres contrats des années avant CarHub. Seule cette agence les voit.', 'Vos documents sont privés. Une autre agence les voit seulement après votre accord, et vous pouvez arrêter le partage à tout moment.', 'Après une location, l’agence vous donne des étoiles, parfois avec quelques mots ou un avertissement. Une autre agence de CarHub les voit seulement si elle écrit elle-même votre numéro de pièce d’identité. Vous pouvez nous demander de corriger.', 'Si vous écrivez un avis, tout le monde peut le lire avec votre prénom et une lettre de votre nom.', 'Nous ne vendons pas vos données.'] },
      { title: 'Comment nous les protégeons', body: ['La connexion est chiffrée. Les documents sont gardés dans un espace privé et chiffré.', 'Les contrats et factures sont gardés le temps demandé par la loi marocaine. Ensuite, les informations personnelles sont effacées.'] },
      { title: 'Vos droits', body: ['Vous pouvez demander à voir, corriger ou effacer vos données à tout moment. Écrivez à support@carhub.codes.', 'Vous pouvez aussi demander la suppression de votre compte sur carhub.codes/account-deletion.'] },
    ],
  },
  ar: {
    title: 'الخصوصية',
    intro: 'ما يحتفظ به CarHub عنك، ولماذا، وكيف تبقى أنت المتحكم. يتبع CarHub القانون المغربي 09-08 لحماية المعطيات الشخصية.',
    sections: [
      { title: 'ما نحتفظ به', body: ['حسابك: الاسم والبريد ورقم الهاتف. كلمة السر محفوظة بشكل مشفر لا يمكن لأحد قراءته.', 'للكراء: رقم البطاقة الوطنية أو جواز السفر، رخصة السياقة، العنوان، وصور هذه الوثائق عندما تضيفها أنت أو الوكالة.', 'المكان والساعة اللذان تأخذ فيهما السيارة وتعيدها، عندما تكتبهما أنت أو الوكالة.', 'عن السيارة: صور قبل الكراء وبعده، والكيلومترات والوقود.', 'عن المال: الأسعار والضمانات وطريقة الدفع. لا يحتفظ CarHub أبدًا برقم بطاقة بنكية.', 'تاريخ ميلادك عندما تكتبه أنت أو الوكالة، وموافقتك أو رفضك للتهاني والعروض، وقائمة رسائل الوكالة ومكالماتها وملاحظاتها عنك.', 'عدد مرات فتح كل نوع من الصفحات: رقم لكل يوم، بلا اسمك ولا وكالتك ولا جهازك.', 'ما تكتبه لنا بزر «أخبرنا بما هو صعب»، مع اسمك حتى نجيبك.', 'عندما تكتب إلينا من الصفحة الأولى: اسمك وهاتفك وبريدك ورسالتك، للرد عليك فقط.'] },
      { title: 'لماذا نحتاجها', body: ['لإعداد عقد الكراء ومتابعته.', 'للتحقق ممن يأخذ السيارة وتجنب الاحتيال.', 'لإظهار حالة السيارة قبل الكراء وبعده حتى يتفق الطرفان.', 'لإرسال تذكيرات مفيدة، مثل سيارة يجب إرجاعها أو وثيقة يجب تجديدها.', 'لإرسال تهاني الوكالة وعروضها، فقط إذا وافقت. رابط في كل رسالة يوقفها.'] },
      { title: 'من يمكنه رؤيتها', body: ['الوكالة التي تكتري منها ترى ما تحتاجه لكرائك.', 'عندما تطلب سيارة أو تنضم إلى قائمة انتظار بدون حساب، تلك الوكالة وحدها تتوصل باسمك وهاتفك ورسالتك، وبالمكان والساعة اللذين طلبتهما.', 'بحساب الزبون تكتب هاتفك وأرقام أوراقك مرة واحدة. لا تتوصل بها الوكالة إلا عندما تقبل طلبك. وتظهر في حسابك الكراءات التي سجلتها الوكالات ببريدك بعد أن تؤكد هذا البريد.', 'يمكن للوكالة أن تضيف عقودها الخاصة من السنوات التي سبقت CarHub. تلك الوكالة وحدها تراها.', 'وثائقك خاصة. لا تراها وكالة أخرى إلا بعد موافقتك، ويمكنك إيقاف المشاركة في أي وقت.', 'بعد الكراء تعطيك الوكالة نجومًا، وأحيانًا بعض الكلمات أو تحذيرًا. لا تراها وكالة أخرى في CarHub إلا إذا كتبت هي نفسها رقم بطاقتك. يمكنك أن تطلب منا التصحيح.', 'إذا كتبت رأيًا فيمكن للجميع قراءته مع اسمك الشخصي وحرف واحد من اسمك العائلي.', 'نحن لا نبيع معطياتك.'] },
      { title: 'كيف نحميها', body: ['الاتصال مشفر، والوثائق محفوظة في مساحة خاصة ومشفرة.', 'نحتفظ بالعقود والفواتير المدة التي يطلبها القانون المغربي، ثم نحذف المعلومات الشخصية.'] },
      { title: 'حقوقك', body: ['يمكنك طلب الاطلاع على معطياتك أو تصحيحها أو حذفها في أي وقت. راسلنا على support@carhub.codes.', 'يمكنك أيضًا طلب حذف حسابك على carhub.codes/account-deletion.'] },
    ],
  },
};

export const TERMS: Record<Locale, LegalText> = {
  en: {
    title: 'Terms of use',
    intro: 'The simple rules for using CarHub.',
    sections: [
      { title: 'What CarHub is', body: ['CarHub is online software for car rental agencies: bookings, cars, clients, money and car papers. Clients use it to share documents, ask for a car and follow their rentals.'] },
      { title: 'Your account', body: ['Agencies must be legally registered to rent cars.', 'Keep your password secret. You answer for what is done with your account.', 'The owner of an agency decides what each member of the team can see and do.'] },
      { title: 'The rental contract', body: ['The contract is between the agency and the client. CarHub is not part of it and does not rent cars.', 'Photos and condition reports help both sides agree. They show what the agency and the client saved.'] },
      { title: 'The service', body: ['CarHub is free during the test period. We tell you before anything becomes paid.', 'We work to keep CarHub open day and night, but it can stop for a short time, for example during an update.'] },
      { title: 'Law', body: ['These rules follow Moroccan law. If we cannot find an agreement, the courts of Casablanca decide.'] },
    ],
  },
  fr: {
    title: 'Conditions d’utilisation',
    intro: 'Les règles simples pour utiliser CarHub.',
    sections: [
      { title: 'Ce qu’est CarHub', body: ['CarHub est un logiciel en ligne pour les agences de location : réservations, voitures, clients, argent et papiers des voitures. Les clients l’utilisent pour partager leurs documents, demander une voiture et suivre leurs locations.'] },
      { title: 'Votre compte', body: ['Les agences doivent être légalement enregistrées pour louer des voitures.', 'Gardez votre mot de passe secret. Vous êtes responsable de ce qui est fait avec votre compte.', 'Le propriétaire d’une agence décide ce que chaque membre de l’équipe peut voir et faire.'] },
      { title: 'Le contrat de location', body: ['Le contrat est entre l’agence et le client. CarHub n’en fait pas partie et ne loue pas de voitures.', 'Les photos et les états des lieux aident les deux côtés à être d’accord. Ils montrent ce que l’agence et le client ont enregistré.'] },
      { title: 'Le service', body: ['CarHub est gratuit pendant la période de test. Nous vous prévenons avant que quelque chose devienne payant.', 'Nous faisons tout pour que CarHub marche jour et nuit, mais il peut s’arrêter un court moment, par exemple pendant une mise à jour.'] },
      { title: 'Loi', body: ['Ces règles suivent la loi marocaine. Sans accord entre nous, les tribunaux de Casablanca décident.'] },
    ],
  },
  ar: {
    title: 'شروط الاستخدام',
    intro: 'القواعد البسيطة لاستخدام CarHub.',
    sections: [
      { title: 'ما هو CarHub', body: ['CarHub برنامج على الإنترنت لوكالات كراء السيارات: الحجوزات والسيارات والزبائن والمال ووثائق السيارات. ويستخدمه الزبائن لمشاركة وثائقهم وطلب سيارة ومتابعة عمليات كرائهم.'] },
      { title: 'حسابك', body: ['يجب أن تكون الوكالة مسجلة قانونيًا لكراء السيارات.', 'احتفظ بكلمة السر لنفسك. أنت مسؤول عما يتم بحسابك.', 'مالك الوكالة يقرر ما يمكن لكل فرد من الفريق رؤيته وفعله.'] },
      { title: 'عقد الكراء', body: ['العقد بين الوكالة والزبون. CarHub ليس طرفًا فيه ولا يكري السيارات.', 'الصور وتقارير الحالة تساعد الطرفين على الاتفاق. وهي تظهر ما سجلته الوكالة والزبون.'] },
      { title: 'الخدمة', body: ['CarHub مجاني خلال فترة التجربة. نخبرك قبل أن يصبح أي شيء مدفوعًا.', 'نعمل على أن يبقى CarHub متاحًا ليلًا ونهارًا، لكنه قد يتوقف لوقت قصير، مثلًا أثناء التحديث.'] },
      { title: 'القانون', body: ['تخضع هذه القواعد للقانون المغربي. وإذا لم نتفق، تقرر محاكم الدار البيضاء.'] },
    ],
  },
};
