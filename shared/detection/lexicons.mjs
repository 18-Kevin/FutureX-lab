/*
 * Multilingual manipulation lexicons. These are phrase patterns, not a
 * translation layer: they are intentionally conservative and are combined
 * with the statistical model, URL analysis and sender checks.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

export const CATEGORY_WEIGHTS = {
  urgency: 11,
  authority: 10,
  threat: 18,
  reward: 16,
  credential: 22,
  payment: 18,
  secrecy: 20,
  impersonation: 13,
  remote_access: 24,
  scarcity: 9,
  investment: 16,
  delivery: 13,
  job: 11,
  romance: 11,
  charity: 10,
  malware: 18
};

export const CATEGORY_ACTIONS = {
  urgency: ['verify_official', 'do_not_click'],
  authority: ['verify_official', 'do_not_click'],
  threat: ['verify_official', 'report'],
  reward: ['do_not_click', 'dont_send_money'],
  credential: ['never_share_codes', 'verify_official'],
  payment: ['dont_send_money', 'contact_bank'],
  secrecy: ['verify_official', 'report'],
  impersonation: ['official_app', 'check_domain'],
  remote_access: ['do_not_click', 'antivirus', 'seek_help'],
  scarcity: ['verify_official'],
  investment: ['dont_send_money', 'seek_help'],
  delivery: ['check_domain', 'official_app'],
  job: ['verify_official', 'dont_send_money'],
  romance: ['dont_send_money', 'report'],
  charity: ['verify_official', 'dont_send_money'],
  malware: ['do_not_click', 'antivirus']
};

const en = {
  urgency: [
    'act now',
    'act immediately',
    'urgent action required',
    'immediately',
    'within 24 hours',
    'within 48 hours',
    'last warning',
    'final notice',
    'expires today',
    'expires in 24 hours',
    'time is running out',
    "don't delay",
    'respond now',
    'call now',
    'verify now',
    'immediate attention'
  ],
  authority: [
    'irs',
    'hmrc',
    'social security',
    'government',
    'police',
    'customs',
    'tax authority',
    'federal',
    'ministry',
    'official department',
    'law enforcement',
    'court order'
  ],
  threat: [
    'account will be suspended',
    'account will be closed',
    'legal action',
    'arrest',
    'fine',
    'penalty',
    'permanently blocked',
    'unauthorized login',
    'suspicious activity',
    'account has been compromised',
    'failure to respond',
    'avoid suspension',
    'account is locked',
    'you will lose access'
  ],
  reward: [
    'you have won',
    "you've won",
    'winner',
    'prize',
    'lottery',
    'claim your reward',
    'free gift',
    'cash prize',
    'jackpot',
    'unclaimed funds',
    'inheritance',
    'beneficiary'
  ],
  credential: [
    'send your password',
    'enter your password',
    'confirm your password',
    'verify your password',
    'one-time code',
    'verification code',
    'login code',
    'security code',
    'pin number',
    'card number',
    'cvv',
    'social security number',
    'aadhaar',
    'pan card',
    'seed phrase',
    'recovery phrase',
    'wallet phrase',
    'login credentials',
    'username and password'
  ],
  payment: [
    'send money',
    'wire transfer',
    'bank transfer',
    'gift card',
    'itunes card',
    'google play card',
    'amazon card',
    'bitcoin',
    'crypto',
    'usdt',
    'payment required',
    'processing fee',
    'clearance fee',
    'customs fee',
    'redelivery fee',
    'pay now',
    'invoice attached',
    'overdue payment',
    'western union',
    'moneygram',
    'zelle',
    'paypal friends and family'
  ],
  secrecy: [
    'keep this confidential',
    'do not tell anyone',
    "don't tell anyone",
    'between us',
    'do not discuss',
    'keep it secret',
    'delete this message',
    'this is confidential'
  ],
  impersonation: [
    'microsoft support',
    'apple support',
    'amazon security',
    'paypal security',
    'google security',
    'netflix',
    'dhl',
    'fedex',
    'ups',
    'bank of america',
    'chase',
    'wells fargo',
    'hsbc',
    'whatsapp support',
    'instagram support',
    'facebook security',
    'managing director',
    'hr department'
  ],
  remote_access: [
    'teamviewer',
    'anydesk',
    'remote desktop',
    'screen sharing',
    'allow remote access',
    'logmein',
    'quick support',
    'install this app',
    'download this software'
  ],
  scarcity: [
    'limited time',
    'only 3 left',
    'last chance',
    'exclusive offer',
    'while supplies last',
    'today only'
  ],
  investment: [
    'guaranteed returns',
    'risk-free investment',
    'double your money',
    'profit guaranteed',
    'forex signals',
    'crypto investment',
    'mining pool',
    'trading bot',
    'financial freedom',
    'passive income',
    'guaranteed profit'
  ],
  delivery: [
    'parcel',
    'package',
    'shipment',
    'delivery failed',
    'redelivery',
    'customs clearance',
    'tracking number',
    'courier',
    'postal service',
    'could not be delivered'
  ],
  job: [
    'work from home',
    'daily payout',
    'no experience required',
    'part-time job',
    'recruitment',
    'hiring manager',
    'paid training',
    'telegram',
    'earn $',
    'easy money'
  ],
  romance: [
    'i love you',
    'my darling',
    'meet me',
    'relationship',
    'widow',
    'soldier',
    'oil rig',
    'peacekeeping',
    'lonely',
    'soulmate'
  ],
  charity: [
    'donate',
    'donation',
    'charity',
    'disaster relief',
    'orphanage',
    'medical bills',
    'help the children',
    'fundraiser'
  ],
  malware: [
    'enable macros',
    'enable content',
    'password-protected attachment',
    'zip attachment',
    'download the attachment',
    'install the update',
    'apk',
    'exe file',
    'security update attached'
  ]
};

const hi = {
  urgency: ['तुरंत', 'तत्काल', 'आज ही', '24 घंटे', '48 घंटे', 'अंतिम चेतावनी', 'समय समाप्त', 'अभी कार्रवाई करें', 'देरी न करें'],
  authority: ['सरकार', 'पुलिस', 'सीमा शुल्क', 'आयकर विभाग', 'अदालत', 'प्रशासन', 'अधिकारी', 'मंत्रालय'],
  threat: ['खाता बंद', 'खाता निलंबित', 'कानूनी कार्रवाई', 'गिरफ्तार', 'जुर्माना', 'पेनल्टी', 'साइबर अपराध', 'अनधिकृत लॉगिन', 'संदिग्ध गतिविधि', 'पहुँच समाप्त'],
  reward: ['इनाम', 'लॉटरी', 'विजेता', 'मुफ्त उपहार', 'नकद पुरस्कार', 'बिना दावा धन', 'विरासत', 'लाभार्थी', 'जैकपॉट'],
  credential: ['पासवर्ड भेजें', 'पासवर्ड दर्ज करें', 'ओटीपी', 'वन टाइम कोड', 'सत्यापन कोड', 'एटीएम पिन', 'कार्ड नंबर', 'सीवीवी', 'आधार', 'पैन कार्ड', 'लॉगिन जानकारी', 'सीड फ्रेज'],
  payment: ['पैसे भेजें', 'बैंक ट्रांसफर', 'गिफ्ट कार्ड', 'बिटकॉइन', 'क्रिप्टो', 'भुगतान करें', 'प्रोसेसिंग शुल्क', 'सीमा शुल्क', 'डिलीवरी शुल्क', 'वेस्टर्न यूनियन', 'पेपैल'],
  secrecy: ['गोपनीय रखें', 'किसी को न बताएं', 'किसी को मत बताना', 'गुप्त', 'यह संदेश हटाएं', 'चुप रहें'],
  impersonation: ['माइक्रोसॉफ्ट सपोर्ट', 'एप्पल सपोर्ट', 'अमेज़न सुरक्षा', 'पेपैल सुरक्षा', 'गूगल सुरक्षा', 'नेटफ्लिक्स', 'डीएचएल', 'फेडेक्स', 'व्हाट्सएप सपोर्ट', 'फेसबुक सुरक्षा'],
  remote_access: ['टीमव्यूअर', 'एनीडेस्क', 'रिमोट डेस्कटॉप', 'स्क्रीन शेयरिंग', 'रिमोट एक्सेस', 'यह ऐप इंस्टॉल करें', 'सॉफ्टवेयर डाउनलोड करें'],
  scarcity: ['सीमित समय', 'सिर्फ 3 बचे', 'आखिरी मौका', 'आज ही', 'खास ऑफर'],
  investment: ['गारंटीड रिटर्न', 'जोखिम मुक्त निवेश', 'पैसा दोगुना', 'गारंटीड मुनाफा', 'फॉरेक्स सिग्नल', 'क्रिप्टो निवेश', 'ट्रेडिंग बॉट', 'पैसिव इनकम'],
  delivery: ['पार्सल', 'पैकेज', 'शिपमेंट', 'डिलीवरी विफल', 'पुनः डिलीवरी', 'कस्टम क्लीयरेंस', 'ट्रैकिंग नंबर', 'कूरियर', 'डाक विभाग'],
  job: ['घर से काम', 'डेली पेमेंट', 'अनुभव की जरूरत नहीं', 'पार्ट टाइम नौकरी', 'भर्ती', 'पेड ट्रेनिंग', 'टेलीग्राम', 'आसान पैसा'],
  romance: ['मैं तुमसे प्यार करता हूँ', 'मेरी जान', 'मिलना', 'रिश्ता', 'विधवा', 'सैनिक', 'तेल रिग', 'अकेला', 'सoulmate'],
  charity: ['दान', 'चैरिटी', 'आपदा राहत', 'अनाथालय', 'मेडिकल बिल', 'बच्चों की मदद', 'फंडरेज़र'],
  malware: ['मैक्रो चालू करें', 'कंटेंट चालू करें', 'पासवर्ड वाला अटैचमेंट', 'जिप अटैचमेंट', 'अटैचमेंट डाउनलोड करें', 'अपडेट इंस्टॉल करें', 'एपीके', 'ईएक्सई फाइल']
};

const de = {
  urgency: ['sofort', 'dringend', 'innerhalb von 24 stunden', 'innerhalb von 48 stunden', 'letzte warnung', 'letzte mahnung', 'läuft heute ab', 'jetzt handeln', 'keine zeit verlieren', 'umgehend prüfen'],
  authority: ['finanzamt', 'zoll', 'polizei', 'staatsanwaltschaft', 'gericht', 'behörde', 'ministerium', 'sozialversicherung', 'bundesamt'],
  threat: ['konto wird gesperrt', 'konto wird geschlossen', 'rechtliche schritte', 'verhaftung', 'strafe', 'bußgeld', 'unbefugte anmeldung', 'verdächtige aktivität', 'konto wurde kompromittiert', 'zugang verlieren'],
  reward: ['sie haben gewonnen', 'gewinner', 'preis', 'lotterie', 'gewinnspiel', 'gratisgeschenk', 'barpreis', 'jackpot', 'nicht beanspruchte gelder', 'erbschaft'],
  credential: ['passwort senden', 'passwort eingeben', 'passwort bestätigen', 'einmalcode', 'bestätigungscode', 'sicherheitscode', 'pin', 'kartennummer', 'cvv', 'sozialversicherungsnummer', 'seed-phrase', 'wiederherstellungsphrase', 'zugangsdaten'],
  payment: ['geld senden', 'überweisung', 'banküberweisung', 'geschenkkarte', 'bitcoin', 'krypto', 'usdt', 'zahlung erforderlich', 'bearbeitungsgebühr', 'zollgebühr', 'nachnahmegebühr', 'jetzt bezahlen', 'rechnung im anhang', 'western union', 'paypal'],
  secrecy: ['vertraulich', 'niemandem sagen', 'sag es niemandem', 'unter uns', 'geheim halten', 'diese nachricht löschen', 'nicht darüber sprechen'],
  impersonation: ['microsoft support', 'apple support', 'amazon sicherheit', 'paypal sicherheit', 'google sicherheit', 'netflix', 'dhl', 'fedex', 'ups', 'whatsapp support', 'instagram support', 'facebook sicherheit', 'geschäftsführer'],
  remote_access: ['teamviewer', 'anydesk', 'remote desktop', 'bildschirmfreigabe', 'fernzugriff', 'logmein', 'quick support', 'app installieren', 'software herunterladen'],
  scarcity: ['begrenzte zeit', 'nur noch 3', 'letzte chance', 'exklusives angebot', 'solange der vorrat reicht', 'nur heute'],
  investment: ['garantierte rendite', 'risikofreie anlage', 'geld verdoppeln', 'garantierter gewinn', 'forex-signale', 'krypto-investment', 'mining-pool', 'trading-bot', 'finanzielle freiheit', 'passives einkommen'],
  delivery: ['paket', 'sendung', 'lieferung fehlgeschlagen', 'erneute zustellung', 'zollabfertigung', 'sendungsnummer', 'kurier', 'postdienst', 'konnte nicht zugestellt werden'],
  job: ['heimarbeit', 'tägliche auszahlung', 'keine erfahrung nötig', 'teilzeitjob', 'rekrutierung', 'einstellungsmanager', 'bezahlte ausbildung', 'telegram', 'einfach geld verdienen'],
  romance: ['ich liebe dich', 'mein schatz', 'triff mich', 'beziehung', 'witwe', 'soldat', 'ölplattform', 'friedenstruppe', 'einsam', 'seelenverwandter'],
  charity: ['spenden', 'spende', 'wohltätigkeit', 'katastrophenhilfe', 'waisenhaus', 'arztrechnungen', 'kindern helfen', 'fundraiser'],
  malware: ['makros aktivieren', 'inhalte aktivieren', 'passwortgeschützter anhang', 'zip-anhang', 'anhang herunterladen', 'update installieren', 'apk', 'exe-datei']
};

const ar = {
  urgency: ['عاجل', 'فوري', 'خلال 24 ساعة', 'خلال 48 ساعة', 'تحذير أخير', 'إشعار نهائي', 'ينتهي اليوم', 'تصرف الآن', 'لا تتأخر', 'تحقق الآن'],
  authority: ['الضرائب', 'الجمارك', 'الشرطة', 'المحكمة', 'وزارة', 'جهة رسمية', 'إنفاذ القانون', 'الضمان الاجتماعي', 'الأحوال المدنية'],
  threat: ['سيتم تعليق الحساب', 'سيتم إغلاق الحساب', 'إجراء قانوني', 'اعتقال', 'غرامة', 'عقوبة', 'تسجيل دخول غير مصرح', 'نشاط مشبوه', 'تم اختراق حسابك', 'ستفقد الوصول'],
  reward: ['لقد فزت', 'الفائز', 'جائزة', 'يانصيب', 'سحب الجائزة', 'هدية مجانية', 'جائزة نقدية', 'جاكبوت', 'أموال غير مطالبة', 'ميراث'],
  credential: ['أرسل كلمة المرور', 'أدخل كلمة المرور', 'أكد كلمة المرور', 'رمز لمرة واحدة', 'رمز التحقق', 'رمز الأمان', 'رقم البطاقة', 'رمز cvv', 'رقم الهوية', 'عبارة الاسترداد', 'بيانات الدخول'],
  payment: ['أرسل المال', 'تحويل بنكي', 'بطاقة هدايا', 'بيتكوين', 'عملة رقمية', 'الدفع مطلوب', 'رسوم معالجة', 'رسوم جمركية', 'رسوم إعادة التوصيل', 'ادفع الآن', 'فاتورة مرفقة', 'ويسترن يونيون', 'باي بال'],
  secrecy: ['سري للغاية', 'لا تخبر أحداً', 'بيننا فقط', 'احتفظ بالسر', 'احذف هذه الرسالة', 'لا تناقش الأمر'],
  impersonation: ['دعم مايكروسوفت', 'دعم آبل', 'أمان أمازون', 'أمان باي بال', 'أمان جوجل', 'نتفليكس', 'دي إتش إل', 'فيديكس', 'دعم واتساب', 'دعم إنستغرام', 'أمان فيسبوك', 'المدير التنفيذي'],
  remote_access: ['تيم فيور', 'أنيديسك', 'سطح المكتب البعيد', 'مشاركة الشاشة', 'وصول عن بعد', 'لوجمين', 'ثبّت هذا التطبيق', 'حمّل هذا البرنامج'],
  scarcity: ['وقت محدود', 'بقي 3 فقط', 'فرصة أخيرة', 'عرض حصري', 'حتى نفاد الكمية', 'اليوم فقط'],
  investment: ['عوائد مضمونة', 'استثمار بلا مخاطر', 'ضاعف أموالك', 'ربح مضمون', 'إشارات فوركس', 'استثمار العملات الرقمية', 'تعدين', 'روبوت تداول', 'حرية مالية', 'دخل سلبي'],
  delivery: ['شحنة', 'طرد', 'فشل التوصيل', 'إعادة التوصيل', 'تخليص جمركي', 'رقم التتبع', 'شركة شحن', 'البريد', 'تعذر التوصيل'],
  job: ['العمل من المنزل', 'دفع يومي', 'لا تحتاج خبرة', 'وظيفة بدوام جزئي', 'توظيف', 'مدير التوظيف', 'تدريب مدفوع', 'تيليجرام', 'مال سهل'],
  romance: ['أحبك', 'حبيبي', 'قابلني', 'علاقة', 'أرملة', 'جندي', 'منصة نفط', 'قوات حفظ السلام', 'وحيد', 'توأم الروح'],
  charity: ['تبرع', 'تبرعات', 'جمعية خيرية', 'إغاثة', 'دار أيتام', 'فواتير طبية', 'مساعدة الأطفال', 'حملة تبرع'],
  malware: ['فعّل الماكرو', 'فعّل المحتوى', 'مرفق محمي بكلمة مرور', 'ملف مضغوط مرفق', 'حمّل المرفق', 'ثبّت التحديث', 'ملف apk', 'ملف exe']
};

export const LEXICONS = { en, hi, de, ar };

export const PROTECTIVE_PHRASES = {
  en: [
    'we will never ask for your password',
    'never share your password',
    'do not click links in unexpected messages',
    'report suspicious messages',
    'use the official app',
    'check our official website'
  ],
  hi: [
    'हम कभी पासवर्ड नहीं मांगते',
    'पासवर्ड कभी साझा न करें',
    'संदिग्ध संदेश की रिपोर्ट करें',
    'आधिकारिक ऐप का उपयोग करें'
  ],
  de: [
    'wir fragen niemals nach ihrem passwort',
    'geben sie ihr passwort niemals weiter',
    'verdächtige nachrichten melden',
    'verwenden sie die offizielle app'
  ],
  ar: [
    'لن نطلب كلمة المرور أبداً',
    'لا تشارك كلمة المرور',
    'أبلغ عن الرسائل المشبوهة',
    'استخدم التطبيق الرسمي'
  ]
};

/* Patterns that are meaningful regardless of interface language. */
export const UNIVERSAL_PATTERNS = [
  { category: 'payment', regex: /(?:₹|rs\.?|inr)\s?[\d,]{3,}/gi, weight: 4 },
  { category: 'payment', regex: /\$\s?[\d,]{3,}|\d[\d,]{2,}\s?(?:usd|eur|gbp)/gi, weight: 4 },
  { category: 'malware', regex: /\.(?:exe|scr|bat|cmd|apk|iso|img|hta|js|vbs)(?:\b|$)/gi, weight: 14 },
  { category: 'url', regex: /\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly)\//gi, weight: 8 },
  { category: 'urgency', regex: /\b(?:24|48)\s?(?:h|hrs?|hours?)\b/gi, weight: 4 }
];
