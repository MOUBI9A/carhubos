/**
 * The help inside CarHub: short questions with short steps.
 * {{Text}} is the name of a button. It is a key of the short-text dictionary, so the
 * help always shows the same word as the button on the screen (help.test.ts checks this).
 */
export type HelpTopic = 'Start' | 'Bookings' | 'Money' | 'Cars' | 'Clients' | 'My website' | 'Team and safety' | 'My rentals';
type Words = [en: string, fr: string, ar: string];

export interface HelpItem {
  id: string;
  topic: HelpTopic;
  /** The page where it is done. */
  href: string;
  /** Same names as in nav.ts. */
  needs?: string;
  /** For clients only. */
  renter?: boolean;
  q: Words;
  steps: Words[];
}

export const HELP: HelpItem[] = [
  {
    id: 'first-steps', topic: 'Start', href: '/dashboard/fleet', needs: 'settings.manage',
    q: ['Where do I start?', 'Par où commencer ?', 'من أين أبدأ؟'],
    steps: [
      ['Add your cars, with the price of one day and a photo.', 'Ajoutez vos voitures, avec le prix d’un jour et une photo.', 'أضف سياراتك مع سعر اليوم وصورة.'],
      ['Write the address, the phone and the logo of your agency in {{My website}}.', 'Écrivez l’adresse, le téléphone et le logo de votre agence dans {{My website}}.', 'اكتب عنوان وكالتك وهاتفها وشعارها في {{My website}}.'],
      ['Make your first booking. That is all.', 'Faites votre première réservation. C’est tout.', 'أنشئ أول حجز. هذا كل شيء.'],
    ],
  },
  {
    id: 'add-car', topic: 'Start', href: '/dashboard/fleet', needs: 'fleet.manage',
    q: ['How do I add a car?', 'Comment ajouter une voiture ?', 'كيف أضيف سيارة؟'],
    steps: [
      ['Press {{Add car}}.', 'Appuyez sur {{Add car}}.', 'اضغط على {{Add car}}.'],
      ['Write the brand, the model, the plate and the price of one day.', 'Écrivez la marque, le modèle, l’immatriculation et le prix d’un jour.', 'اكتب الماركة والطراز ورقم اللوحة وسعر اليوم.'],
      ['Add photos. The first one is the one clients see.', 'Ajoutez des photos. Les clients voient d’abord la première.', 'أضف الصور. الأولى هي التي يراها الزبائن.'],
    ],
  },
  {
    id: 'from-excel', topic: 'Start', href: '/dashboard/fleet', needs: 'fleet.manage',
    q: ['My cars and clients are in Excel. Can I bring them here?', 'Mes voitures et mes clients sont dans Excel. Puis-je les importer ?', 'سياراتي وزبائني في Excel. هل يمكنني نقلهم إلى هنا؟'],
    steps: [
      ['Open {{Cars}} or {{Clients}} and press {{From Excel}}.', 'Ouvrez {{Cars}} ou {{Clients}} et appuyez sur {{From Excel}}.', 'افتح {{Cars}} أو {{Clients}} واضغط على {{From Excel}}.'],
      ['Choose your file. The order of the columns is not important.', 'Choisissez votre fichier. L’ordre des colonnes n’a pas d’importance.', 'اختر ملفك. ترتيب الأعمدة غير مهم.'],
      ['Look at the list, then add everything with one press.', 'Regardez la liste, puis ajoutez tout en une fois.', 'راجع القائمة ثم أضف كل شيء بضغطة واحدة.'],
    ],
  },
  {
    id: 'old-rentals', topic: 'Clients', href: '/dashboard/old-rentals', needs: 'customer.manage',
    q: ['How do I add my contracts from before CarHub?', 'Comment ajouter mes contrats d’avant CarHub ?', 'كيف أضيف عقودي من قبل CarHub؟'],
    steps: [
      ['Open {{Old rentals}}. With an Excel file, press {{From Excel}}: one line for each contract.', 'Ouvrez {{Old rentals}}. Avec un fichier Excel, appuyez sur {{From Excel}} : une ligne par contrat.', 'افتح {{Old rentals}}. إذا كان لديك ملف Excel فاضغط على {{From Excel}}: سطر لكل عقد.'],
      ['With paper contracts, press {{From paper}}. Write the client, the car and the days. You can add a photo.', 'Avec des contrats papier, appuyez sur {{From paper}}. Écrivez le client, la voiture et les jours. Vous pouvez ajouter une photo.', 'إذا كانت العقود ورقية فاضغط على {{From paper}}. اكتب الزبون والسيارة والأيام. يمكنك إضافة صورة.'],
      ['The page of each client then shows {{Before CarHub}}. Only your agency can see it.', 'La page de chaque client montre ensuite {{Before CarHub}}. Seule votre agence peut le voir.', 'بعد ذلك تعرض صفحة كل زبون {{Before CarHub}}. وكالتك وحدها تراه.'],
    ],
  },
  {
    id: 'phone-app', topic: 'Start', href: '/dashboard/settings',
    q: ['How do I put CarHub on my phone?', 'Comment mettre CarHub sur mon téléphone ?', 'كيف أضع CarHub على هاتفي؟'],
    steps: [
      ['Open carhub.codes on the phone and log in.', 'Ouvrez carhub.codes sur le téléphone et connectez-vous.', 'افتح carhub.codes على الهاتف وسجل الدخول.'],
      ['Press the bell at the top, then {{Get these alerts when CarHub is closed}}.', 'Appuyez sur la cloche en haut, puis {{Get these alerts when CarHub is closed}}.', 'اضغط على الجرس في الأعلى ثم {{Get these alerts when CarHub is closed}}.'],
      ['Press {{Install the app}} and {{Turn on the alerts}}.', 'Appuyez sur {{Install the app}} et {{Turn on the alerts}}.', 'اضغط على {{Install the app}} و{{Turn on the alerts}}.'],
    ],
  },
  {
    id: 'new-booking', topic: 'Bookings', href: '/dashboard/bookings?new=1', needs: 'booking.create',
    q: ['How do I make a booking?', 'Comment faire une réservation ?', 'كيف أنشئ حجزًا؟'],
    steps: [
      ['Press {{New booking}}.', 'Appuyez sur {{New booking}}.', 'اضغط على {{New booking}}.'],
      ['Choose the client, or press {{New client}}. Then choose the days and the car.', 'Choisissez le client, ou appuyez sur {{New client}}. Puis choisissez les jours et la voiture.', 'اختر الزبون أو اضغط على {{New client}}. ثم اختر الأيام والسيارة.'],
      ['CarHub counts the price. Press {{Save the booking}}.', 'CarHub calcule le prix. Appuyez sur {{Save the booking}}.', 'يحسب CarHub السعر. اضغط على {{Save the booking}}.'],
    ],
  },
  {
    id: 'car-leaves', topic: 'Bookings', href: '/dashboard/bookings', needs: 'booking.manage',
    q: ['The client is here to take the car. What do I do?', 'Le client vient chercher la voiture. Que faire ?', 'الزبون هنا ليأخذ السيارة. ماذا أفعل؟'],
    steps: [
      ['Open the booking and press {{Contract}}, then {{Sign on this screen}} or {{Send to sign}}.', 'Ouvrez la réservation et appuyez sur {{Contract}}, puis sur {{Sign on this screen}} ou {{Send to sign}}.', 'افتح الحجز واضغط على {{Contract}}، ثم {{Sign on this screen}} أو {{Send to sign}}.'],
      ['Press {{Photos of the car}} and film it. Then you can compare when it comes back.', 'Appuyez sur {{Photos of the car}} et filmez-la. Vous pourrez comparer au retour.', 'اضغط على {{Photos of the car}} وصورها. هكذا تقارن عند عودتها.'],
      ['Press {{Give the car to the client}}. Write the kilometers and the fuel.', 'Appuyez sur {{Give the car to the client}}. Écrivez les kilomètres et le carburant.', 'اضغط على {{Give the car to the client}}. اكتب الكيلومترات والوقود.'],
    ],
  },
  {
    id: 'car-back', topic: 'Bookings', href: '/dashboard/bookings', needs: 'booking.return',
    q: ['The car is back. What do I do?', 'La voiture est revenue. Que faire ?', 'عادت السيارة. ماذا أفعل؟'],
    steps: [
      ['Open the booking and press {{The car is back}}.', 'Ouvrez la réservation et appuyez sur {{The car is back}}.', 'افتح الحجز واضغط على {{The car is back}}.'],
      ['Write the kilometers and the fuel. CarHub tells you if there is something to pay.', 'Écrivez les kilomètres et le carburant. CarHub vous dit s’il y a un supplément.', 'اكتب الكيلومترات والوقود. يخبرك CarHub إن كان هناك مبلغ إضافي.'],
      ['Give the deposit back, then send the client the link for a review.', 'Rendez la caution, puis envoyez au client le lien pour son avis.', 'أرجع الضمان ثم أرسل إلى الزبون رابط إعطاء الرأي.'],
    ],
  },
  {
    id: 'more-days', topic: 'Bookings', href: '/dashboard/bookings', needs: 'booking.manage',
    q: ['A client wants to keep the car longer', 'Un client veut garder la voiture plus longtemps', 'زبون يريد الاحتفاظ بالسيارة مدة أطول'],
    steps: [
      ['The client asks from their account, with {{Keep the car longer}}.', 'Le client le demande depuis son compte, avec {{Keep the car longer}}.', 'يطلب الزبون ذلك من حسابه عبر {{Keep the car longer}}.'],
      ['You get an alert. Open the booking: CarHub shows the new price and if the car is free.', 'Vous recevez une alerte. Ouvrez la réservation : CarHub montre le nouveau prix et si la voiture est libre.', 'يصلك تنبيه. افتح الحجز: يعرض CarHub السعر الجديد وهل السيارة متاحة.'],
      ['Press {{Yes, give more days}} or {{No}}.', 'Appuyez sur {{Yes, give more days}} ou {{No}}.', 'اضغط على {{Yes, give more days}} أو {{No}}.'],
      ['The client calls you instead? Open the booking and press {{Change the last day or the price}}.', 'Le client vous appelle ? Ouvrez la réservation et appuyez sur {{Change the last day or the price}}.', 'اتصل بك الزبون؟ افتح الحجز واضغط على {{Change the last day or the price}}.'],
    ],
  },
  {
    id: 'change-booking', topic: 'Bookings', href: '/dashboard/bookings', needs: 'booking.manage',
    q: ['The client wants other days, another car or another price', 'Le client veut d’autres jours, une autre voiture ou un autre prix', 'يريد الزبون أيامًا أخرى أو سيارة أخرى أو سعرًا آخر'],
    steps: [
      ['Open the booking and press {{Change the days, the car or the price}}.', 'Ouvrez la réservation et appuyez sur {{Change the days, the car or the price}}.', 'افتح الحجز واضغط على {{Change the days, the car or the price}}.'],
      ['Choose what changes. CarHub shows the new price before you save, and only the cars that are free.', 'Choisissez ce qui change. CarHub montre le nouveau prix avant d’enregistrer, et seulement les voitures libres.', 'اختر ما يتغير. يعرض CarHub السعر الجديد قبل الحفظ، والسيارات المتاحة فقط.'],
      ['Press {{Save the change}}, then {{Tell the client on WhatsApp}}.', 'Appuyez sur {{Save the change}}, puis sur {{Tell the client on WhatsApp}}.', 'اضغط على {{Save the change}}، ثم {{Tell the client on WhatsApp}}.'],
      ['If the client paid more than the new price, CarHub tells you how much to give back. A signed contract must be signed again.', 'Si le client a payé plus que le nouveau prix, CarHub vous dit combien rendre. Un contrat déjà signé doit être signé de nouveau.', 'إذا دفع الزبون أكثر من السعر الجديد، يخبرك CarHub كم تعيد. العقد الموقع يجب توقيعه من جديد.'],
    ],
  },
  {
    id: 'no-car-free', topic: 'Bookings', href: '/dashboard/waitlist', needs: 'customer.view',
    q: ['No car is free for a client. What do I do?', 'Aucune voiture n’est libre pour un client. Que faire ?', 'لا توجد سيارة متاحة لزبون. ماذا أفعل؟'],
    steps: [
      ['In a new booking, press {{Put the client on the waiting list}}. Or press {{Add a client}} in the waiting list.', 'Dans une nouvelle réservation, appuyez sur {{Put the client on the waiting list}}. Ou sur {{Add a client}} dans la liste d’attente.', 'في حجز جديد، اضغط على {{Put the client on the waiting list}}. أو على {{Add a client}} في قائمة الانتظار.'],
      ['Visitors of your website can put themselves on this list when no car is free.', 'Les visiteurs de votre site peuvent s’y inscrire quand aucune voiture n’est libre.', 'يمكن لزوار موقعك التسجيل في هذه القائمة عندما لا تتوفر أي سيارة.'],
      ['When a car is free on these days, the line is green. The morning alert says it too.', 'Quand une voiture est libre ces jours-là, la ligne est verte. L’alerte du matin le dit aussi.', 'عندما تتوفر سيارة في هذه الأيام يصبح السطر أخضر. وينبهك أيضًا إشعار الصباح.'],
      ['Call the client, then press {{New booking}}. The client and the days are already there.', 'Appelez le client, puis appuyez sur {{New booking}}. Le client et les jours sont déjà là.', 'اتصل بالزبون ثم اضغط على {{New booking}}. الزبون والأيام مكتوبة مسبقًا.'],
    ],
  },
  {
    id: 'web-request', topic: 'Bookings', href: '/dashboard/requests', needs: 'booking.view',
    q: ['Someone asked for a car on my website. What now?', 'Quelqu’un a demandé une voiture sur mon site. Et maintenant ?', 'شخص طلب سيارة من موقعي. ماذا الآن؟'],
    steps: [
      ['Open {{Website requests}} and call the client.', 'Ouvrez {{Website requests}} et appelez le client.', 'افتح {{Website requests}} واتصل بالزبون.'],
      ['Press {{Accept}}. The car goes into the calendar.', 'Appuyez sur {{Accept}}. La voiture entre dans le calendrier.', 'اضغط على {{Accept}}. تدخل السيارة إلى التقويم.'],
      ['If it is not possible, press {{Refuse}} and tell the client.', 'Si ce n’est pas possible, appuyez sur {{Refuse}} et prévenez le client.', 'إن لم يكن ممكنًا اضغط على {{Refuse}} وأخبر الزبون.'],
    ],
  },
  {
    id: 'write-payment', topic: 'Money', href: '/dashboard/finance', needs: 'finance.view',
    q: ['A client paid. Where do I write it?', 'Un client a payé. Où l’écrire ?', 'دفع زبون. أين أكتب ذلك؟'],
    steps: [
      ['Open the booking and press {{Payment}}, then {{The client pays}}.', 'Ouvrez la réservation et appuyez sur {{Payment}}, puis sur {{The client pays}}.', 'افتح الحجز واضغط على {{Payment}}، ثم {{The client pays}}.'],
      ['Write how much, and how: cash, card, transfer or cheque.', 'Écrivez combien, et comment : espèces, carte, virement ou chèque.', 'اكتب المبلغ وطريقة الدفع: نقدًا أو بطاقة أو تحويل أو شيك.'],
      ['On the page of the money, {{Not paid}} shows the clients who still have to pay. When an agent takes money, you find it under {{To check}}.', 'Sur la page de l’argent, {{Not paid}} montre les clients qui doivent encore payer. Quand un agent reçoit de l’argent, vous le trouvez dans {{To check}}.', 'في صفحة المال، {{Not paid}} تعرض الزبائن الذين لم يدفعوا بعد. عندما يستلم موظف مالًا تجده في {{To check}}.'],
    ],
  },
  {
    id: 'write-cost', topic: 'Money', href: '/dashboard/finance', needs: 'finance.view',
    q: ['How do I write a cost, like fuel or tires?', 'Comment écrire une dépense, comme le carburant ou des pneus ?', 'كيف أكتب مصروفًا مثل الوقود أو العجلات؟'],
    steps: [
      ['Press {{Add cost}}.', 'Appuyez sur {{Add cost}}.', 'اضغط على {{Add cost}}.'],
      ['Write how much, what kind and which day. Then press {{Save cost}}.', 'Écrivez combien, quel type et quel jour. Puis appuyez sur {{Save cost}}.', 'اكتب المبلغ والنوع واليوم. ثم اضغط على {{Save cost}}.'],
      ['Write repairs on the page of the car, so you see what each car really earns.', 'Écrivez les réparations sur la page de la voiture : vous voyez ce que chaque voiture rapporte vraiment.', 'اكتب الإصلاحات في صفحة السيارة لتعرف كم تربح كل سيارة فعلًا.'],
    ],
  },
  {
    id: 'make-invoice', topic: 'Money', href: '/dashboard/bookings', needs: 'payment.record',
    q: ['How do I make an invoice?', 'Comment faire une facture ?', 'كيف أنشئ فاتورة؟'],
    steps: [
      ['Open the booking and press {{Invoice}}, then {{Make the invoice}}.', 'Ouvrez la réservation et appuyez sur {{Invoice}}, puis sur {{Make the invoice}}.', 'افتح الحجز واضغط على {{Invoice}}، ثم {{Make the invoice}}.'],
      ['For a company, write its name, its address and its ICE number.', 'Pour une société, écrivez son nom, son adresse et son numéro ICE.', 'إذا كان الزبون شركة فاكتب اسمها وعنوانها ورقم ICE.'],
      ['Send it by WhatsApp or email, or download the PDF.', 'Envoyez-la par WhatsApp ou email, ou téléchargez le PDF.', 'أرسلها عبر واتساب أو البريد، أو نزل ملف PDF.'],
    ],
  },
  {
    id: 'wrong-invoice', topic: 'Money', href: '/dashboard/invoices', needs: 'finance.view',
    q: ['There is a mistake on an invoice', 'Il y a une erreur sur une facture', 'هناك خطأ في فاتورة'],
    steps: [
      ['An invoice is never deleted: the numbers must follow each other.', 'Une facture n’est jamais supprimée : les numéros doivent se suivre.', 'لا تحذف الفاتورة أبدًا: يجب أن تتوالى الأرقام.'],
      ['Open {{Invoices}} and press {{Cancel the invoice}}. CarHub makes a credit note by itself.', 'Ouvrez {{Invoices}} et appuyez sur {{Cancel the invoice}}. CarHub fait l’avoir tout seul.', 'افتح {{Invoices}} واضغط على {{Cancel the invoice}}. ينشئ CarHub إشعارًا دائنًا تلقائيًا.'],
      ['Then make a new invoice from the booking.', 'Puis faites une nouvelle facture depuis la réservation.', 'ثم أنشئ فاتورة جديدة من الحجز.'],
    ],
  },
  {
    id: 'accountant', topic: 'Money', href: '/dashboard/finance', needs: 'finance.view',
    q: ['What do I send to my accountant?', 'Que dois-je envoyer à mon comptable ?', 'ماذا أرسل إلى المحاسب؟'],
    steps: [
      ['Choose the month at the top of the page.', 'Choisissez le mois en haut de la page.', 'اختر الشهر في أعلى الصفحة.'],
      ['Press {{Excel for the accountant}}. The file has every payment and every cost.', 'Appuyez sur {{Excel for the accountant}}. Le fichier contient chaque paiement et chaque dépense.', 'اضغط على {{Excel for the accountant}}. يحتوي الملف على كل دفعة وكل مصروف.'],
      ['Do the same in {{Invoices}} for the list of invoices with VAT.', 'Faites pareil dans {{Invoices}} pour la liste des factures avec la TVA.', 'افعل الشيء نفسه في {{Invoices}} للحصول على لائحة الفواتير مع الضريبة.'],
    ],
  },
  {
    id: 'prices', topic: 'Money', href: '/dashboard/prices', needs: 'settings.manage',
    q: ['How do I change prices for a week, the summer or the weekend?', 'Comment changer les prix pour une semaine, l’été ou le week-end ?', 'كيف أغير الأسعار للأسبوع أو الصيف أو نهاية الأسبوع؟'],
    steps: [
      ['The price of one day is on each car.', 'Le prix d’un jour est sur chaque voiture.', 'سعر اليوم موجود في صفحة كل سيارة.'],
      ['In {{Prices and extras}} you write how much less for a week or a month, and how much more in summer.', 'Dans {{Prices and extras}}, vous écrivez combien en moins pour une semaine ou un mois, et combien en plus l’été.', 'في {{Prices and extras}} اكتب كم ينقص السعر للأسبوع أو الشهر وكم يزيد في الصيف.'],
      ['Press {{Save the prices}}. New bookings and your website use them at once.', 'Appuyez sur {{Save the prices}}. Les nouvelles réservations et votre site les utilisent tout de suite.', 'اضغط على {{Save the prices}}. تستعملها الحجوزات الجديدة وموقعك فورًا.'],
    ],
  },
  {
    id: 'papers', topic: 'Cars', href: '/dashboard/vault', needs: 'fleet.view',
    q: ['How does CarHub remind me of the insurance and the inspection?', 'Comment CarHub me rappelle l’assurance et la visite technique ?', 'كيف يذكرني CarHub بالتأمين والفحص التقني؟'],
    steps: [
      ['Add each paper once, with its last valid day.', 'Ajoutez chaque papier une fois, avec son dernier jour valable.', 'أضف كل وثيقة مرة واحدة مع آخر يوم لصلاحيتها.'],
      ['You get an email before it ends, and the car shows it.', 'Vous recevez un email avant la fin, et la voiture le montre.', 'يصلك بريد قبل انتهائها، ويظهر ذلك على السيارة.'],
      ['A car with an expired paper cannot be booked.', 'Une voiture avec un papier périmé ne peut pas être réservée.', 'لا يمكن حجز سيارة انتهت صلاحية إحدى وثائقها.'],
    ],
  },
  {
    id: 'car-repair', topic: 'Cars', href: '/dashboard/fleet', needs: 'fleet.manage',
    q: ['A car goes to the garage. How do I block it?', 'Une voiture va au garage. Comment la bloquer ?', 'سيارة ذاهبة إلى الورشة. كيف أوقفها؟'],
    steps: [
      ['Open the car and press {{Change status}}.', 'Ouvrez la voiture et appuyez sur {{Change status}}.', 'افتح السيارة واضغط على {{Change status}}.'],
      ['Nobody can book it until you make it free again.', 'Personne ne peut la réserver tant que vous ne la remettez pas libre.', 'لا يمكن لأحد حجزها حتى تجعلها متاحة من جديد.'],
      ['Press {{New repair}} to write what it cost.', 'Appuyez sur {{New repair}} pour écrire le prix de la réparation.', 'اضغط على {{New repair}} لكتابة سعر الإصلاح.'],
    ],
  },
  {
    id: 'car-photos', topic: 'Cars', href: '/dashboard/guardian', needs: 'inspection.perform',
    q: ['There is a new scratch. How do I show who did it?', 'Il y a une nouvelle rayure. Comment montrer qui l’a faite ?', 'هناك خدش جديد. كيف أثبت من فعله؟'],
    steps: [
      ['Before each rental, open the booking, press {{Photos of the car}}, then {{Film the car before the rental}}.', 'Avant chaque location, ouvrez la réservation, appuyez sur {{Photos of the car}}, puis sur {{Film the car before the rental}}.', 'قبل كل كراء، افتح الحجز واضغط على {{Photos of the car}} ثم {{Film the car before the rental}}.'],
      ['When the car is back, press {{Film the car after the rental}}.', 'Au retour, appuyez sur {{Film the car after the rental}}.', 'عند العودة، اضغط على {{Film the car after the rental}}.'],
      ['Press {{Compare before and after}}. The client sees the same photos on the phone.', 'Appuyez sur {{Compare before and after}}. Le client voit les mêmes photos sur son téléphone.', 'اضغط على {{Compare before and after}}. يرى الزبون نفس الصور على هاتفه.'],
    ],
  },
  {
    id: 'accident', topic: 'Cars', href: '/dashboard/accidents', needs: 'fleet.manage',
    q: ['A car had an accident. What do I do?', 'Une voiture a eu un accident. Que faire ?', 'وقع حادث لسيارة. ماذا أفعل؟'],
    steps: [
      ['Press {{Add an accident}}. Write the car, the day, and what happened.', 'Appuyez sur {{Add an accident}}. Écrivez la voiture, le jour et ce qui s’est passé.', 'اضغط على {{Add an accident}}. اكتب السيارة واليوم وما وقع.'],
      ['CarHub shows the client who had the car.', 'CarHub montre le client qui avait la voiture.', 'يعرض CarHub الزبون الذي كانت معه السيارة.'],
      ['Press {{New repair}} for the garage. Then press each stage, until {{Closed}}.', 'Appuyez sur {{New repair}} pour le garage. Puis appuyez sur chaque étape, jusqu’à {{Closed}}.', 'اضغط على {{New repair}} من أجل الورشة. ثم اضغط على كل مرحلة حتى {{Closed}}.'],
    ],
  },
  {
    id: 'fine', topic: 'Cars', href: '/dashboard/fines', needs: 'booking.view',
    q: ['I got a traffic fine by post. Who was driving?', 'J’ai reçu une amende. Qui conduisait ?', 'توصلت بمخالفة سير. من كان يقود؟'],
    steps: [
      ['Press {{Add a fine}}. Write the car, the day and the hour.', 'Appuyez sur {{Add a fine}}. Écrivez la voiture, le jour et l’heure.', 'اضغط على {{Add a fine}}. اكتب السيارة واليوم والساعة.'],
      ['CarHub shows the client who had the car.', 'CarHub montre le client qui avait la voiture.', 'يعرض CarHub الزبون الذي كانت معه السيارة.'],
      ['Press {{Put it on the bill}}, or {{Copy the driver}} for the police.', 'Appuyez sur {{Put it on the bill}}, ou {{Copy the driver}} pour la police.', 'اضغط على {{Put it on the bill}} أو {{Copy the driver}} للشرطة.'],
    ],
  },
  {
    id: 'good-client', topic: 'Clients', href: '/dashboard/customers', needs: 'customer.view',
    q: ['How do I know if a client is good?', 'Comment savoir si un client est sérieux ?', 'كيف أعرف إن كان الزبون موثوقًا؟'],
    steps: [
      ['Write the ID number of the client.', 'Écrivez le numéro de la pièce d’identité du client.', 'اكتب رقم بطاقة تعريف الزبون.'],
      ['Open the client: you see a score, from real rentals in all agencies.', 'Ouvrez le client : vous voyez une note, issue de vraies locations dans toutes les agences.', 'افتح صفحة الزبون: ترى تقييمًا من عمليات كراء حقيقية في كل الوكالات.'],
      ['After each rental, give your stars too. It helps the other agencies.', 'Après chaque location, donnez aussi vos étoiles. Cela aide les autres agences.', 'بعد كل كراء أعط نجومك أيضًا. هذا يساعد الوكالات الأخرى.'],
    ],
  },
  {
    id: 'block-client', topic: 'Clients', href: '/dashboard/blacklist', needs: 'customer.view',
    q: ['How do I block a client?', 'Comment bloquer un client ?', 'كيف أمنع زبونًا؟'],
    steps: [
      ['Open the client, then press the button to block.', 'Ouvrez le client, puis appuyez sur le bouton pour bloquer.', 'افتح صفحة الزبون ثم اضغط على زر المنع.'],
      ['Write the reason. The client can no longer be booked.', 'Écrivez la raison. Le client ne peut plus être réservé.', 'اكتب السبب. لا يمكن الحجز له بعد ذلك.'],
      ['Everybody who is blocked is in {{Blacklist}}. There you can also undo it.', 'Toutes les personnes bloquées sont dans {{Blacklist}}. Vous pouvez aussi y annuler.', 'كل الممنوعين في {{Blacklist}}. يمكنك التراجع من هناك أيضًا.'],
    ],
  },
  {
    id: 'reviews', topic: 'Clients', href: '/dashboard/reviews', needs: 'customer.view',
    q: ['How do I get stars from my clients?', 'Comment avoir des étoiles de mes clients ?', 'كيف أحصل على نجوم من زبائني؟'],
    steps: [
      ['When the car is back, open the booking and press {{Ask on WhatsApp}}. CarHub also sends an email the next day.', 'Quand la voiture est revenue, ouvrez la réservation et appuyez sur {{Ask on WhatsApp}}. CarHub envoie aussi un email le lendemain.', 'عندما تعود السيارة افتح الحجز واضغط على {{Ask on WhatsApp}}. يرسل CarHub أيضًا بريدًا في اليوم التالي.'],
      ['The stars appear on your website and on the marketplace.', 'Les étoiles apparaissent sur votre site et sur la place de marché.', 'تظهر النجوم على موقعك وفي السوق.'],
      ['You can answer each review. You cannot delete it.', 'Vous pouvez répondre à chaque avis. Vous ne pouvez pas le supprimer.', 'يمكنك الرد على كل رأي. لا يمكنك حذفه.'],
    ],
  },
  {
    id: 'share-website', topic: 'My website', href: '/dashboard/website', needs: 'settings.manage',
    q: ['How do I share my website?', 'Comment partager mon site ?', 'كيف أشارك موقعي؟'],
    steps: [
      ['Open {{My website}} and press {{Copy the link}}.', 'Ouvrez {{My website}} et appuyez sur {{Copy the link}}.', 'افتح {{My website}} واضغط على {{Copy the link}}.'],
      ['Put it on Instagram, Facebook, WhatsApp and Google Maps.', 'Mettez-le sur Instagram, Facebook, WhatsApp et Google Maps.', 'ضعه على إنستغرام وفيسبوك وواتساب وخرائط جوجل.'],
      ['Lower on the page, CarHub makes ready pictures for your posts.', 'Plus bas sur la page, CarHub prépare des images pour vos publications.', 'أسفل الصفحة يجهز CarHub صورًا لمنشوراتك.'],
    ],
  },
  {
    id: 'hide-car', topic: 'My website', href: '/dashboard/fleet', needs: 'fleet.manage',
    q: ['Can I hide a car from my website?', 'Puis-je cacher une voiture de mon site ?', 'هل يمكنني إخفاء سيارة من موقعي؟'],
    steps: [
      ['Yes. Open the car and press {{Change this car}}.', 'Oui. Ouvrez la voiture et appuyez sur {{Change this car}}.', 'نعم. افتح السيارة واضغط على {{Change this car}}.'],
      ['Turn off “{{Show this car on my website}}”, then save.', 'Désactivez « {{Show this car on my website}} », puis enregistrez.', 'أوقف «{{Show this car on my website}}» ثم احفظ.'],
    ],
  },
  {
    id: 'own-domain', topic: 'My website', href: '/dashboard/website', needs: 'settings.manage',
    q: ['I have my own domain. Can I use it?', 'J’ai mon propre domaine. Puis-je l’utiliser ?', 'لدي نطاق خاص. هل يمكنني استعماله؟'],
    steps: [
      ['In {{My website}}, look for {{Your own domain}}. Write your domain and press {{Connect}}.', 'Dans {{My website}}, cherchez {{Your own domain}}. Écrivez votre domaine et appuyez sur {{Connect}}.', 'في {{My website}} ابحث عن {{Your own domain}}. اكتب نطاقك واضغط على {{Connect}}.'],
      ['CarHub shows the lines to add where you bought the domain.', 'CarHub montre les lignes à ajouter là où vous avez acheté le domaine.', 'يعرض CarHub الأسطر التي تضيفها حيث اشتريت النطاق.'],
      ['We look every morning and tell you when it works.', 'Nous regardons chaque matin et vous prévenons quand ça marche.', 'نتحقق كل صباح ونخبرك عندما يعمل.'],
    ],
  },
  {
    id: 'add-person', topic: 'Team and safety', href: '/dashboard/staff', needs: 'staff.manage',
    q: ['Someone new works with me. What do I do?', 'Quelqu’un de nouveau travaille avec moi. Que faire ?', 'شخص جديد يعمل معي. ماذا أفعل؟'],
    steps: [
      ['Open {{Team}} and press {{Add a person}}.', 'Ouvrez {{Team}} et appuyez sur {{Add a person}}.', 'افتح {{Team}} واضغط على {{Add a person}}.'],
      ['Choose the role. It decides which pages the person sees.', 'Choisissez le rôle. Il décide des pages que la personne voit.', 'اختر الدور. هو الذي يحدد الصفحات التي يراها الشخص.'],
      ['When someone leaves, remove the person: the login stops at once.', 'Quand quelqu’un part, retirez la personne : la connexion s’arrête tout de suite.', 'عندما يغادر شخص احذفه: يتوقف دخوله فورًا.'],
    ],
  },
  {
    id: 'read-id', topic: 'Clients', href: '/dashboard/customers', needs: 'customer.manage',
    q: ['Can the camera read a passport or an ID card?', 'L’appareil photo peut-il lire un passeport ou une carte d’identité ?', 'هل تقرأ الكاميرا جواز السفر أو البطاقة الوطنية؟'],
    steps: [
      ['Press {{Add client}}, then {{Read the passport or the ID card with the camera}}.', 'Appuyez sur {{Add client}}, puis sur {{Read the passport or the ID card with the camera}}.', 'اضغط على {{Add client}} ثم على {{Read the passport or the ID card with the camera}}.'],
      ['Take a photo of the lines of letters: at the bottom of the passport, or on the back of the card. From straight above, in good light.', 'Prenez en photo les lignes de lettres : en bas du passeport, ou au dos de la carte. Bien au-dessus, avec une bonne lumière.', 'صوّر سطور الحروف: أسفل جواز السفر، أو خلف البطاقة. من فوق مباشرة، في ضوء جيد.'],
      ['The number is written for you. The name is shown: press {{It is right, write it}} when each letter is right.', 'Le numéro est écrit pour vous. Le nom est affiché : appuyez sur {{It is right, write it}} quand chaque lettre est juste.', 'يُكتب الرقم لك. يُعرض الاسم: اضغط على {{It is right, write it}} عندما يكون كل حرف صحيحًا.'],
      ['The photo stays on your device. A driving licence has no such lines: type its number.', 'La photo reste sur votre appareil. Un permis de conduire n’a pas ces lignes : tapez son numéro.', 'الصورة تبقى على جهازك. رخصة السياقة ليس فيها هذه السطور: اكتب رقمها.'],
    ],
  },
  {
    id: 'phone-calendar', topic: 'Bookings', href: '/dashboard/bookings', needs: 'settings.manage',
    q: ['How do I see my rentals in the calendar of my phone?', 'Comment voir mes locations dans le calendrier de mon téléphone ?', 'كيف أرى كراءاتي في تقويم هاتفي؟'],
    steps: [
      ['In {{Calendar}}, press {{In my phone calendar}}, then {{Turn the link on}}.', 'Dans {{Calendar}}, appuyez sur {{In my phone calendar}}, puis sur {{Turn the link on}}.', 'في {{Calendar}} اضغط على {{In my phone calendar}} ثم على {{Turn the link on}}.'],
      ['iPhone: scan the code with the camera. Google Calendar: press {{Copy the link}} and add it with "From URL".', 'iPhone : scannez le code avec l’appareil photo. Google Agenda : appuyez sur {{Copy the link}} et ajoutez-le avec « À partir de l’URL ».', 'آيفون: امسح الرمز بالكاميرا. تقويم Google: اضغط على {{Copy the link}} وأضفه بـ«من عنوان URL».'],
      ['Who has the link sees your calendar. {{New link}} stops the old one at once.', 'Qui a le lien voit votre calendrier. {{New link}} arrête l’ancien tout de suite.', 'من لديه الرابط يرى تقويمك. {{New link}} يوقف القديم فورًا.'],
    ],
  },
  {
    id: 'client-messages', topic: 'Bookings', href: '/dashboard/messages', needs: 'booking.manage',
    q: ['How do I send WhatsApp messages to my clients?', 'Comment envoyer des messages WhatsApp à mes clients ?', 'كيف أرسل رسائل واتساب إلى زبنائي؟'],
    steps: [
      ['Open {{Bookings}}, then {{Messages for clients}}. The messages of today are written already.', 'Ouvrez {{Bookings}}, puis {{Messages for clients}}. Les messages du jour sont déjà écrits.', 'افتح {{Bookings}} ثم {{Messages for clients}}. رسائل اليوم مكتوبة.'],
      ['Choose French, Arabic or English, and press {{Open in WhatsApp}}.', 'Choisissez français, arabe ou anglais, et appuyez sur {{Open in WhatsApp}}.', 'اختر الفرنسية أو العربية أو الإنجليزية، واضغط على {{Open in WhatsApp}}.'],
      ['WhatsApp opens with the text. You press send yourself, from your own number.', 'WhatsApp s’ouvre avec le texte. Vous l’envoyez vous-même, de votre numéro.', 'يفتح واتساب مع النص. ترسله بنفسك من رقمك.'],
    ],
  },
  {
    id: 'care', topic: 'Clients', href: '/dashboard/care', needs: 'customer.view',
    q: ['How do I send birthday wishes and offers to my clients?', 'Comment envoyer des vœux d’anniversaire et des offres à mes clients ?', 'كيف أرسل تهاني عيد الميلاد والعروض إلى زبنائي؟'],
    steps: [
      ['Open {{Clients}}, then {{Loyalty and offers}}, and press {{Turn everything on}}.', 'Ouvrez {{Clients}}, puis {{Loyalty and offers}}, et appuyez sur {{Turn everything on}}.', 'افتح {{Clients}} ثم {{Loyalty and offers}} واضغط على {{Turn everything on}}.'],
      ['Only clients who said yes get wishes and offers. They say yes when they sign the contract, in their page, or to you.', 'Seuls les clients qui ont dit oui reçoivent vœux et offres. Ils disent oui en signant le contrat, dans leur page, ou à vous.', 'تصل التهاني والعروض فقط لمن وافق، عند توقيع العقد أو في صفحته أو لديك.'],
      ['Emails go out by themselves. WhatsApp messages wait in {{Messages for clients}}, and you press send.', 'Les e-mails partent tout seuls. Les messages WhatsApp attendent dans {{Messages for clients}}, et vous appuyez sur envoyer.', 'البريد يُرسل وحده. رسائل واتساب تنتظر في {{Messages for clients}} وأنت تضغط إرسال.'],
      ['For an offer, press {{New offer}}, choose who gets it, and write one sentence.', 'Pour une offre, appuyez sur {{New offer}}, choisissez qui la reçoit, et écrivez une phrase.', 'للعرض اضغط على {{New offer}}، اختر لمن، واكتب جملة واحدة.'],
    ],
  },
  {
    id: 'loyalty', topic: 'Clients', href: '/dashboard/care', needs: 'customer.view',
    q: ['How do I give a discount to a loyal client?', 'Comment faire une remise à un client fidèle ?', 'كيف أمنح تخفيضًا لزبون وفي؟'],
    steps: [
      ['In {{Loyalty and offers}}, turn on {{Loyalty levels}} and choose the number of rentals and the discount.', 'Dans {{Loyalty and offers}}, activez {{Loyalty levels}}, puis choisissez le nombre de locations et la remise.', 'في {{Loyalty and offers}} فعّل {{Loyalty levels}} واختر عدد الكراءات والتخفيض.'],
      ['The price of a new booking changes by itself. The best discount counts, never two together.', 'Le prix d’une nouvelle réservation change tout seul. La meilleure remise compte, jamais deux ensemble.', 'يتغير سعر الحجز الجديد وحده. يُحسب أفضل تخفيض، وليس اثنان معًا.'],
      ['For one client only, open the client and press {{Give a gift}}.', 'Pour un seul client, ouvrez sa fiche et appuyez sur {{Give a gift}}.', 'لزبون واحد فقط، افتح صفحته واضغط على {{Give a gift}}.'],
    ],
  },
  {
    id: 'client-page', topic: 'Clients', href: '/dashboard/bookings', needs: 'customer.view',
    q: ['How does my client get an account?', 'Comment mon client obtient-il un compte ?', 'كيف يحصل زبوني على حساب؟'],
    steps: [
      ['It is ready when you write a booking. Open the booking and press {{Page of the client}}.', 'Il est prêt dès que vous créez une réservation. Ouvrez-la et appuyez sur {{Page of the client}}.', 'يكون جاهزًا عندما تكتب حجزًا. افتح الحجز واضغط على {{Page of the client}}.'],
      ['Press {{Send on WhatsApp}}. The client opens the link and chooses a password.', 'Appuyez sur {{Send on WhatsApp}}. Le client ouvre le lien et choisit un mot de passe.', 'اضغط على {{Send on WhatsApp}}. يفتح الزبون الرابط ويختار كلمة سر.'],
      ['A client with an email also gets the link by email, one time.', 'Un client avec un e-mail reçoit aussi le lien par e-mail, une seule fois.', 'الزبون الذي له بريد إلكتروني يتوصل بالرابط أيضًا في بريده، مرة واحدة.'],
      ['The client sees only their own rentals, contracts and invoices.', 'Le client voit seulement ses propres locations, contrats et factures.', 'يرى الزبون كراءاته وعقوده وفواتيره فقط.'],
    ],
  },
  {
    id: 'where-car', topic: 'Bookings', href: '/dashboard/bookings', needs: 'booking.manage',
    q: ['How do I write that I give the car at the airport, and at what hour?', 'Comment écrire que je remets la voiture à l’aéroport, et à quelle heure ?', 'كيف أكتب أنني أسلّم السيارة في المطار، وفي أي ساعة؟'],
    steps: [
      ['In a new booking, under the days, write the hour and the place. Empty means: at the agency.', 'Dans une nouvelle réservation, sous les jours, écrivez l’heure et le lieu. Vide veut dire : à l’agence.', 'في حجز جديد، تحت الأيام، اكتب الساعة والمكان. فارغ يعني: في الوكالة.'],
      ['Later: open the booking, press {{Place and hour}}, and write where the car is given and where it comes back.', 'Plus tard : ouvrez la réservation, appuyez sur {{Place and hour}}, et écrivez où la voiture est remise et où elle rentre.', 'لاحقًا: افتح الحجز، اضغط على {{Place and hour}}، واكتب أين تُسلَّم السيارة وأين تعود.'],
      ['The team sees it on the first page the day the car leaves, in the phone calendar and on the contract.', 'L’équipe le voit sur la première page le jour du départ, dans le calendrier du téléphone et sur le contrat.', 'يراه الفريق في الصفحة الأولى يوم خروج السيارة، وفي تقويم الهاتف وعلى العقد.'],
    ],
  },
  {
    id: 'tell-us', topic: 'Start', href: '/dashboard',
    q: ['Something is hard or missing. How do I tell you?', 'Quelque chose est difficile ou manque. Comment vous le dire ?', 'شيء صعب أو ناقص. كيف أخبركم؟'],
    steps: [
      ['Press {{Tell us what is hard}} in the menu and write a few words.', 'Appuyez sur {{Tell us what is hard}} dans le menu et écrivez quelques mots.', 'اضغط على {{Tell us what is hard}} في القائمة واكتب بضع كلمات.'],
      ['We read every message and answer by email.', 'Nous lisons chaque message et répondons par e-mail.', 'نقرأ كل رسالة ونجيب بالبريد.'],
    ],
  },
  {
    id: 'two-steps', topic: 'Team and safety', href: '/dashboard/settings',
    q: ['How do I protect my account better?', 'Comment mieux protéger mon compte ?', 'كيف أحمي حسابي أكثر؟'],
    steps: [
      ['Press your name in the menu.', 'Appuyez sur votre nom dans le menu.', 'اضغط على اسمك في القائمة.'],
      ['Under {{A second step at login}}, press {{Turn it on}} and follow the steps.', 'Sous {{A second step at login}}, appuyez sur {{Turn it on}} et suivez les étapes.', 'تحت {{A second step at login}} اضغط على {{Turn it on}} واتبع الخطوات.'],
      ['You lost a phone or used another computer? Press {{Log out everywhere else}}.', 'Vous avez perdu un téléphone ou utilisé un autre ordinateur ? Appuyez sur {{Log out everywhere else}}.', 'فقدت هاتفًا أو استعملت حاسوبًا آخر؟ اضغط على {{Log out everywhere else}}.'],
    ],
  },
  {
    id: 'plan', topic: 'Team and safety', href: '/dashboard/billing', needs: 'billing.manage',
    q: ['How much do I pay for CarHub?', 'Combien coûte CarHub ?', 'كم أدفع مقابل CarHub؟'],
    steps: [
      ['Nothing during the beta. {{Plan and billing}} shows what you use.', 'Rien pendant la bêta. {{Plan and billing}} montre ce que vous utilisez.', 'لا شيء خلال المرحلة التجريبية. تعرض صفحة {{Plan and billing}} ما تستعمله.'],
      ['We tell you before it changes, and there is always a free plan.', 'Nous vous prévenons avant tout changement, et il y a toujours une offre gratuite.', 'نخبرك قبل أي تغيير، وهناك دائمًا عرض مجاني.'],
    ],
  },
  {
    id: 'r-book', topic: 'My rentals', href: '/portal/book', renter: true,
    q: ['How do I rent a car?', 'Comment louer une voiture ?', 'كيف أكتري سيارة؟'],
    steps: [
      ['Choose your days, then a car.', 'Choisissez vos jours, puis une voiture.', 'اختر أيامك ثم السيارة.'],
      ['Press {{Send request}}. The first time with an agency, it calls you to confirm.', 'Appuyez sur {{Send request}}. La première fois avec une agence, elle vous appelle pour confirmer.', 'اضغط على {{Send request}}. في المرة الأولى مع وكالة ستتصل بك للتأكيد.'],
      ['You pay at the agency, when you take the car.', 'Vous payez à l’agence, quand vous prenez la voiture.', 'تدفع في الوكالة عندما تأخذ السيارة.'],
    ],
  },
  {
    id: 'r-info', topic: 'My rentals', href: '/portal', renter: true,
    q: ['How do I stop writing my information every time?', 'Comment ne plus écrire mes informations à chaque fois ?', 'كيف أتوقف عن كتابة معلوماتي كل مرة؟'],
    steps: [
      ['On the first page, press {{Write my information}}.', 'Sur la première page, appuyez sur {{Write my information}}.', 'في الصفحة الأولى اضغط على {{Write my information}}.'],
      ['Write your phone, your ID number and your driving licence number, then {{Save}}.', 'Écrivez votre téléphone, le numéro de votre pièce d’identité et de votre permis, puis {{Save}}.', 'اكتب هاتفك ورقم بطاقتك ورقم رخصتك، ثم {{Save}}.'],
      ['An agency gets it only when it says yes to your request.', 'Une agence les reçoit seulement quand elle accepte votre demande.', 'لا تتوصل بها الوكالة إلا عندما تقبل طلبك.'],
    ],
  },
  {
    id: 'r-longer', topic: 'My rentals', href: '/portal/history', renter: true,
    q: ['Can I keep the car longer?', 'Puis-je garder la voiture plus longtemps ?', 'هل يمكنني الاحتفاظ بالسيارة مدة أطول؟'],
    steps: [
      ['Open {{My rentals}} and press {{Keep the car longer}}.', 'Ouvrez {{My rentals}} et appuyez sur {{Keep the car longer}}.', 'افتح {{My rentals}} واضغط على {{Keep the car longer}}.'],
      ['Choose how many days. You see the price before you ask.', 'Choisissez le nombre de jours. Vous voyez le prix avant de demander.', 'اختر عدد الأيام. ترى السعر قبل أن تطلب.'],
      ['Nothing changes until the agency says yes.', 'Rien ne change tant que l’agence n’a pas dit oui.', 'لا يتغير شيء حتى توافق الوكالة.'],
    ],
  },
  {
    id: 'r-papers', topic: 'My rentals', href: '/portal/history', renter: true,
    q: ['Where are my contract and my invoice?', 'Où sont mon contrat et ma facture ?', 'أين عقدي وفاتورتي؟'],
    steps: [
      ['Open {{My rentals}}. The invoice is under the rental.', 'Ouvrez {{My rentals}}. La facture est sous la location.', 'افتح {{My rentals}}. الفاتورة تحت الكراء.'],
      ['The agency sends the contract with a private link. Ask the agency if you lost it.', 'L’agence envoie le contrat avec un lien privé. Demandez-le à l’agence si vous l’avez perdu.', 'ترسل الوكالة العقد برابط خاص. اطلبه منها إن فقدته.'],
    ],
  },
  {
    id: 'r-privacy', topic: 'My rentals', href: '/portal', renter: true,
    q: ['Who can see my ID card and my licence?', 'Qui peut voir ma carte d’identité et mon permis ?', 'من يمكنه رؤية بطاقتي ورخصتي؟'],
    steps: [
      ['Nobody, until you say yes. An agency must ask first.', 'Personne, tant que vous n’avez pas dit oui. L’agence doit d’abord demander.', 'لا أحد حتى توافق. يجب على الوكالة أن تطلب أولًا.'],
      ['You can stop sharing at any time, on your first page.', 'Vous pouvez arrêter le partage à tout moment, sur votre première page.', 'يمكنك إيقاف المشاركة في أي وقت من صفحتك الأولى.'],
    ],
  },
];

const place = (locale: string) => (locale === 'fr' ? 1 : locale === 'ar' ? 2 : 0);
export const inWords = (words: Words, locale: string) => words[place(locale)];

/** "Press {{Accept}}." → ["Press ", { button: "Accept" }, "."] */
export function parts(text: string): (string | { button: string })[] {
  return text.split(/(\{\{[^}]+\}\})/).filter(Boolean).map((p) => (p.startsWith('{{') ? { button: p.slice(2, -2) } : p));
}
