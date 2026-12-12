/*
 * X Lab AI local knowledge base.
 *
 * Every article is reviewed product guidance, not a model-generated answer.
 * Retrieval is local and deterministic so the assistant remains useful with no
 * paid provider. Report-specific answers still come only from an owned report.
 */

const pack = ([title, question, summary, steps, detail]) => ({
  title,
  question,
  summary,
  steps: steps.slice(0, 4),
  detail
});

const article = (id, options) => ({
  id,
  tool: options.tool || null,
  link: options.link || null,
  related: options.related || [],
  keys: options.keys || [],
  en: pack(options.en),
  hi: pack(options.hi),
  hinglish: pack(options.hinglish)
});

export const knowledgeArticles = [
  article('scams', {
    tool: 'message',
    related: ['links', 'recovery', 'payments'],
    keys: [
      'sms', 'email', 'whatsapp', 'text message', 'scam', 'phishing', 'suspicious message',
      'fraud', 'fake message', 'otp', 'sender', 'urgent', 'parcel', 'delivery', 'pressure',
      'संदिग्ध', 'संदेश', 'धोखा', 'फिशिंग', 'मैसेज', 'धमकी', 'ओटीपी', 'डिलीवरी',
      'message', 'dhoka', 'fraud', 'paisa', 'otp', 'link', 'parcel', 'delivery'
    ],
    en: [
      'Suspicious messages',
      'What should I do about a suspicious message?',
      'Pause before replying, opening attachments or sending money.',
      [
        'Verify the sender through the official app, website or a number you already trust.',
        'Do not use contact details or links from the message itself.',
        'Keep a copy for reporting, remove personal details and codes, then run it through the message scanner.'
      ],
      'A familiar logo or correct spelling does not prove a message is genuine. Urgency, payment demands and requests for codes are common pressure tactics.'
    ],
    hi: [
      'संदिग्ध संदेश',
      'संदिग्ध संदेश मिलने पर क्या करूँ?',
      'जवाब देने, अटैचमेंट खोलने या पैसे भेजने से पहले रुकें।',
      [
        'प्रेषक की पुष्टि आधिकारिक ऐप, वेबसाइट या अपने भरोसेमंद नंबर से करें।',
        'संदेश में दिए लिंक या संपर्क विवरण पर भरोसा न करें।',
        'रिपोर्टिंग के लिए प्रति रखें, निजी जानकारी और कोड हटाएँ, फिर संदेश स्कैनर से जाँचें।'
      ],
      'पहचाना हुआ लोगो या सही वर्तनी संदेश को असली साबित नहीं करती। तुरंत कार्रवाई, भुगतान और कोड माँगना दबाव के आम तरीके हैं।'
    ],
    hinglish: [
      'Shaky messages',
      'Suspicious message aaye to kya karun?',
      'Reply karne, attachment kholne ya paise bhejne se pehle ruk jao.',
      [
        'Sender ko official app, website ya apne purane trusted number se verify karo.',
        'Message ke andar diye link ya contact details use mat karo.',
        'Report ke liye copy rakho, personal details aur codes hatao, phir message scanner chalao.'
      ],
      'Logo ya sahi spelling dekh kar message genuine nahi hota. Jaldi karne ka pressure, payment aur code maangna common trap hai.'
    ]
  }),

  article('accounts', {
    related: ['recovery', 'scams', 'browsing'],
    keys: [
      'account', 'password', 'passkey', '2fa', 'mfa', 'otp', 'verification code', 'login',
      'sign in', 'hacked', 'secure', 'authenticator', 'credential', 'खाता', 'पासवर्ड',
      'सत्यापन', 'कोड', 'लॉगिन', 'सुरक्षा', 'पासकी',
      'account', 'password', 'otp', 'code', 'login', 'hack', 'security'
    ],
    en: [
      'Account security',
      'How can I protect my account from phishing?',
      'Use a unique password, turn on multi-factor authentication and never share a one-time code.',
      [
        'Open the service from its official app or a saved address, not from a message link.',
        'Use a password manager and a different password for every important account.',
        'Prefer a passkey; otherwise use an authenticator app for codes. Never read a code to someone who calls you.'
      ],
      'A bank, delivery company or government office will not ask for your password or a code by phone, email or chat. If someone does, end the contact and call the official number.'
    ],
    hi: [
      'खाता सुरक्षा',
      'अपने खाते को फ़िशिंग से कैसे बचाऊँ?',
      'हर खाते के लिए अलग पासवर्ड रखें, बहु-कारक प्रमाणीकरण चालू करें और सत्यापन कोड किसी को न बताएँ।',
      [
        'सेवा को आधिकारिक ऐप या सहेजे हुए पते से खोलें, संदेश के लिंक से नहीं।',
        'पासवर्ड मैनेजर का उपयोग करें और हर महत्वपूर्ण खाते के लिए अलग पासवर्ड रखें।',
        'पासकी को प्राथमिकता दें; अन्यथा कोड के लिए प्रमाणक ऐप रखें। फोन पर कोड कभी न बताएँ।'
      ],
      'बैंक, डिलीवरी कंपनी या सरकारी दफ़्तर फोन, ईमेल या चैट पर पासवर्ड या कोड नहीं माँगते। ऐसा हो तो बात रोकें और आधिकारिक नंबर पर कॉल करें।'
    ],
    hinglish: [
      'Account security',
      'Account ko phishing se kaise bachayein?',
      'Har account ke liye alag password rakho, multi-factor authentication on karo aur OTP kisi ko mat batao.',
      [
        'Service ko official app ya saved address se kholo, message ke link se nahi.',
        'Password manager use karo aur har important account ka password alag rakho.',
        'Passkey ko prefer karo; warna authenticator app se code lo. Call par code kabhi mat batao.'
      ],
      'Bank, delivery company ya government office phone, email ya chat par password ya code nahi maangte. Aisa ho to contact band karo aur official number par call karo.'
    ]
  }),

  article('recovery', {
    related: ['accounts', 'payments', 'cybercrime'],
    keys: [
      'already shared', 'clicked', 'paid', 'sent money', 'hacked', 'compromised', 'recovery',
      'bank', 'fraud', 'password changed', 'lost money', 'पैसे', 'पासवर्ड', 'धोखा', 'बैंक',
      'रिकवरी', 'खाता हैक', 'पैसे गए',
      'paise', 'password', 'bank', 'fraud', 'hack', 'recovery', 'paisa gaya'
    ],
    en: [
      'Respond to a possible compromise',
      'What should I do if I already shared a password or money?',
      'Act now through official channels: secure the account, contact your bank and preserve evidence.',
      [
        'If money or card details were shared, contact your bank or payment provider through its official app or number immediately.',
        'Change the password from a device you trust, sign out other sessions and check recovery email and phone settings.',
        'Preserve messages, receipts and transaction references for an official report; do not send codes to anyone who contacts you.'
      ],
      'Speed matters, but use a channel you initiate. A caller offering to reverse the transaction can be a second scam.'
    ],
    hi: [
      'संभावित नुकसान के बाद',
      'अगर मैंने पासवर्ड या पैसे भेज दिए तो क्या करूँ?',
      'आधिकारिक माध्यम से तुरंत कार्रवाई करें: खाता सुरक्षित करें, बैंक से संपर्क करें और सबूत रखें।',
      [
        'अगर पैसे या कार्ड की जानकारी साझा की है, तो तुरंत बैंक या भुगतान सेवा के आधिकारिक ऐप या नंबर से संपर्क करें।',
        'भरोसेमंद डिवाइस से पासवर्ड बदलें, अन्य सत्रों से साइन आउट करें और रिकवरी ईमेल व फोन सेटिंग देखें।',
        'आधिकारिक रिपोर्ट के लिए संदेश, रसीदें और लेन-देन संदर्भ सुरक्षित रखें; किसी को भी कोड न भेजें।'
      ],
      'तेज़ी ज़रूरी है, लेकिन ऐसा माध्यम चुनें जो आपने शुरू किया हो। पैसे वापस दिलाने का दावा करने वाला कॉलर दूसरा घोटाला हो सकता है।'
    ],
    hinglish: [
      'Compromise ke baad kya karein',
      'Agar password ya paise share kar diye to kya karun?',
      'Official channel se turant action lo: account secure karo, bank se baat karo aur evidence rakho.',
      [
        'Agar paise ya card details share kiye hain to turant bank ya payment app ke official number par contact karo.',
        'Trusted device se password change karo, dusre sessions se sign out karo aur recovery email/phone check karo.',
        'Official report ke liye messages, receipts aur transaction reference rakho; kisi ko code mat bhejo.'
      ],
      'Speed important hai, lekin channel wahi use karo jo aapne start kiya. Paise wapas dene ka bolne wala caller dusra scam ho sakta hai.'
    ]
  }),

  article('links', {
    tool: 'link',
    related: ['website', 'scams', 'browsing'],
    keys: [
      'link', 'url', 'domain', 'hostname', 'https', 'shortened', 'bit.ly', 'lookalike',
      'redirect', 'address', 'padlock', 'लिंक', 'यूआरएल', 'वेबसाइट', 'पता', 'डोमेन',
      'link', 'url', 'domain', 'https', 'address', 'padlock'
    ],
    en: [
      'Check a link',
      'How can I verify a link without opening it?',
      'Inspect the address, compare the real hostname and reach the organization independently.',
      [
        'Copy the address without opening it and identify the hostname immediately before the first slash.',
        'Watch for look-alike spellings, unusual subdomains, shortened links and unexpected ports.',
        'Open the official app or type the known address yourself. A quiet scanner result cannot prove a link is safe.'
      ],
      'HTTPS encrypts the connection but does not prove who controls the site. The hostname and the way you reached it matter more.'
    ],
    hi: [
      'लिंक की जाँच',
      'लिंक को खोले बिना कैसे सत्यापित करूँ?',
      'पते की जाँच करें, असली होस्टनाम की तुलना करें और संस्था तक स्वयं पहुँचें।',
      [
        'लिंक खोले बिना पता कॉपी करें और पहले स्लैश से ठीक पहले वाला होस्टनाम देखें।',
        'मिलते-जुलते नाम, असामान्य सबडोमेन, छोटे लिंक और अनपेक्षित पोर्ट पर ध्यान दें।',
        'आधिकारिक ऐप खोलें या जाना-पहचाना पता स्वयं लिखें। शांत स्कैनर परिणाम लिंक को सुरक्षित साबित नहीं करता।'
      ],
      'HTTPS कनेक्शन को एन्क्रिप्ट करता है, लेकिन साइट कौन चला रहा है यह साबित नहीं करता। होस्टनाम और आप वहाँ कैसे पहुँचे, अधिक महत्वपूर्ण है।'
    ],
    hinglish: [
      'Link check karo',
      'Link ko open kiye bina kaise verify karun?',
      'Address dekho, asli hostname compare karo aur organization tak khud pahuncho.',
      [
        'Link open kiye bina address copy karo aur pehle slash se thoda pehle wala hostname dekho.',
        'Milte-julte spelling, extra subdomain, short link aur unexpected port par dhyan do.',
        'Official app kholo ya known address khud type karo. Scanner ka quiet result link ko safe prove nahi karta.'
      ],
      'HTTPS connection encrypt karta hai, lekin site kaun chala raha hai ye prove nahi karta. Hostname aur aap wahan kaise pahunche, zyada important hai.'
    ]
  }),

  article('website', {
    tool: 'website',
    related: ['links', 'privacy', 'terms'],
    keys: [
      'website', 'site', 'operator', 'redirect', 'trust', 'credibility', 'reviews', 'shop',
      'company', 'contact', 'वेबसाइट', 'साइट', 'भरोसा', 'कंपनी', 'समीक्षा',
      'website', 'site', 'redirect', 'review', 'company'
    ],
    en: [
      'Check a website',
      'What evidence can help me verify a website before sharing information?',
      'Confirm the operator, the final hostname and independent contact details before you share data or pay.',
      [
        'Find the legal operator and a contact address that does not depend only on the website itself.',
        'Check the hostname after redirects and look for a privacy policy, refund terms and clear pricing.',
        'Search for independent reviews and regulatory registrations. Use the website check for public signals, not a safety guarantee.'
      ],
      'A professional design, padlock or fake review section is cheap to copy. Independent records and a clear business identity carry more weight.'
    ],
    hi: [
      'वेबसाइट की जाँच',
      'जानकारी साझा करने से पहले वेबसाइट कैसे सत्यापित करूँ?',
      'डेटा या भुगतान से पहले संचालक, अंतिम होस्टनाम और स्वतंत्र संपर्क विवरण की पुष्टि करें।',
      [
        'कानूनी संचालक और ऐसा संपर्क पता खोजें जो केवल वेबसाइट पर निर्भर न हो।',
        'रीडायरेक्ट के बाद होस्टनाम देखें और गोपनीयता नीति, रिफंड शर्तें व स्पष्ट कीमत खोजें।',
        'स्वतंत्र समीक्षाएँ और नियामक पंजीकरण खोजें। वेबसाइट जाँच सार्वजनिक संकेत देती है, सुरक्षा की गारंटी नहीं।'
      ],
      'पेशेवर डिज़ाइन, ताले का निशान या नकली समीक्षा आसानी से कॉपी की जा सकती है। स्वतंत्र रिकॉर्ड और स्पष्ट व्यावसायिक पहचान अधिक भरोसेमंद हैं।'
    ],
    hinglish: [
      'Website check karo',
      'Information share karne se pehle website kaise verify karun?',
      'Data ya payment se pehle operator, final hostname aur independent contact details confirm karo.',
      [
        'Legal operator aur aisa contact address dhoondo jo sirf website par depend na ho.',
        'Redirect ke baad hostname check karo aur privacy policy, refund terms aur clear pricing dekho.',
        'Independent reviews aur regulatory registration search karo. Website check public signals deta hai, safety guarantee nahi.'
      ],
      'Professional design, padlock ya fake reviews copy karna easy hai. Independent records aur clear business identity zyada trustable hain.'
    ]
  }),

  article('privacy', {
    tool: 'privacy',
    related: ['terms', 'data-rights', 'website'],
    keys: [
      'privacy', 'personal data', 'tracking', 'cookies', 'data sharing', 'retention',
      'delete', 'opt out', 'policy', 'collect', 'गोपनीयता', 'डेटा', 'कुकी', 'नीति',
      'जानकारी', 'साझा', 'privacy', 'data', 'cookie', 'delete', 'tracking'
    ],
    en: [
      'Privacy choices',
      'What should I look for in a privacy policy?',
      'Check what is collected, why, who receives it, how long it is kept and how you can exercise your choices.',
      [
        'Look for the categories of data, the purposes and whether providing it is required or optional.',
        'Find sharing recipients, international transfers, retention periods and exceptions.',
        'Check access, export, deletion and opt-out steps, including whether refusing affects the service.'
      ],
      'A policy can be long and still be vague. Write down the specific clause you need clarified and ask the organization directly.'
    ],
    hi: [
      'गोपनीयता विकल्प',
      'गोपनीयता नीति में क्या देखना चाहिए?',
      'देखें कि कौन-सा डेटा लिया जाता है, क्यों, किसे दिया जाता है, कितने समय तक रखा जाता है और आपके विकल्प क्या हैं।',
      [
        'डेटा की श्रेणियाँ, उद्देश्य और यह देखें कि जानकारी देना अनिवार्य है या वैकल्पिक।',
        'साझा किए जाने वाले पक्ष, अंतरराष्ट्रीय स्थानांतरण, रखने की अवधि और अपवाद खोजें।',
        'जानकारी देखने, निर्यात, हटाने और ऑप्ट-आउट के तरीके देखें, और क्या मना करने से सेवा प्रभावित होती है।'
      ],
      'नीति लंबी होकर भी अस्पष्ट हो सकती है। जिस विशेष धारा पर स्पष्टता चाहिए उसे लिखें और संस्था से सीधे पूछें।'
    ],
    hinglish: [
      'Privacy choices',
      'Privacy policy mein kya dekhna chahiye?',
      'Dekho kaunsa data liya jata hai, kyun, kisko diya jata hai, kitne time tak rakha jata hai aur aapke options kya hain.',
      [
        'Data categories, purpose aur ye dekho ki information dena required hai ya optional.',
        'Sharing recipients, international transfer, retention period aur exceptions dhoondo.',
        'Access, export, delete aur opt-out steps dekho, aur kya mana karne se service impact hoti hai.'
      ],
      'Policy lambi hone ke baad bhi vague ho sakti hai. Jis clause par clarity chahiye use likho aur organization se direct poocho.'
    ]
  }),

  article('terms', {
    tool: 'terms',
    related: ['privacy', 'payments', 'data-rights'],
    keys: [
      'terms', 'conditions', 'subscription', 'renewal', 'cancel', 'refund', 'billing',
      'arbitration', 'trial', 'price', 'शर्तें', 'सदस्यता', 'रद्द', 'रिफंड', 'नवीनीकरण',
      'terms', 'subscription', 'cancel', 'refund', 'renewal', 'billing'
    ],
    en: [
      'Terms and subscriptions',
      'What should I check before agreeing to online terms?',
      'Find the price, renewal, cancellation, refund and dispute rules before you agree.',
      [
        'Check the total price, billing date, trial conversion and how much notice you need to cancel.',
        'Read refund eligibility, automatic renewal and what happens to content you upload.',
        'Look at dispute and arbitration clauses, and keep a copy of the terms you accepted.'
      ],
      'A low introductory price can hide a higher renewal. The cancellation method and deadline matter as much as the price.'
    ],
    hi: [
      'शर्तें और सदस्यता',
      'ऑनलाइन शर्तें मानने से पहले क्या जाँचूँ?',
      'सहमति से पहले कीमत, नवीनीकरण, रद्द करने, रिफंड और विवाद के नियम खोजें।',
      [
        'कुल कीमत, बिलिंग तिथि, परीक्षण के बाद की दर और रद्द करने के लिए आवश्यक सूचना अवधि देखें।',
        'रिफंड की पात्रता, स्वचालित नवीनीकरण और अपलोड की गई सामग्री का क्या होता है, पढ़ें।',
        'विवाद और मध्यस्थता की शर्तें देखें, और स्वीकार की गई शर्तों की प्रति रखें।'
      ],
      'कम शुरुआती कीमत के बाद अधिक नवीनीकरण शुल्क छिपा हो सकता है। रद्द करने का तरीका और समय-सीमा कीमत जितने ही महत्वपूर्ण हैं।'
    ],
    hinglish: [
      'Terms aur subscription',
      'Online terms accept karne se pehle kya check karun?',
      'Agree karne se pehle price, renewal, cancel, refund aur dispute rules dhoondo.',
      [
        'Total price, billing date, trial ke baad rate aur cancel karne ke liye notice period check karo.',
        'Refund eligibility, auto-renewal aur upload kiye content ka kya hota hai, padho.',
        'Dispute aur arbitration clauses dekho, aur accept kiye terms ki copy rakho.'
      ],
      'Low introductory price ke baad higher renewal chhupa ho sakta hai. Cancel karne ka method aur deadline price jitne hi important hain.'
    ]
  }),

  article('futurex', {
    link: { href: '/about', label: 'About FutureX Lab' },
    related: ['reports', 'ai-assistant', 'data-rights'],
    keys: [
      'futurex', 'futurex lab', 'fte', 'trust engine', 'about', 'verdict',
      'evidence', 'analyzer', 'platform', 'फ्यूचरएक्स', 'इंजन', 'रिपोर्ट', 'निष्कर्ष',
      'futurex', 'fte', 'engine', 'verdict', 'analyzer'
    ],
    en: [
      'What FutureX Lab does',
      'What is FutureX Lab and what does the Trust Engine do?',
      'FutureX Lab organizes evidence for messages, links, websites, privacy policies and terms; it does not replace official verification.',
      [
        'Choose the analyzer that matches the material you have.',
        'Read the verdict together with the evidence, confidence and caveats.',
        'Use the next steps to verify independently; an uncertain result means more checking is needed.'
      ],
      'FTE 3.1.1 is the current local trust engine. It produces bounded, evidence-based results from the material it receives and does not certify that something is safe.'
    ],
    hi: [
      'FutureX Lab क्या करता है',
      'FutureX Lab क्या है और ट्रस्ट इंजन क्या करता है?',
      'FutureX Lab संदेश, लिंक, वेबसाइट, गोपनीयता नीति और शर्तों के साक्ष्य व्यवस्थित करता है; यह आधिकारिक सत्यापन का विकल्प नहीं है।',
      [
        'अपनी सामग्री के अनुसार सही विश्लेषक चुनें।',
        'निष्कर्ष को साक्ष्य, विश्वास स्तर और सीमाओं के साथ पढ़ें।',
        'स्वतंत्र सत्यापन के लिए अगले कदम अपनाएँ; अनिश्चित परिणाम का अर्थ है अधिक जाँच।'
      ],
      'FTE 3.1.1 वर्तमान स्थानीय ट्रस्ट इंजन है। यह प्राप्त सामग्री से सीमित, साक्ष्य-आधारित परिणाम देता है और किसी चीज़ को सुरक्षित प्रमाणित नहीं करता।'
    ],
    hinglish: [
      'FutureX Lab kya karta hai',
      'FutureX Lab kya hai aur Trust Engine kya karta hai?',
      'FutureX Lab messages, links, websites, privacy policies aur terms ke evidence organize karta hai; official verification ka replacement nahi hai.',
      [
        'Apne material ke hisaab se sahi analyzer chuno.',
        'Verdict ko evidence, confidence aur caveats ke saath padho.',
        'Independent verify karne ke liye next steps follow karo; uncertain result ka matlab aur checking chahiye.'
      ],
      'FTE 3.1.1 current local trust engine hai. Ye received material se bounded, evidence-based result deta hai aur kisi cheez ko safe certify nahi karta.'
    ]
  }),

  article('reports', {
    link: { href: '/dashboard', label: 'Open your dashboard' },
    related: ['futurex', 'ai-assistant', 'data-rights'],
    keys: [
      'report', 'saved report', 'verdict', 'evidence', 'confidence', 'caveat', 'score',
      'explain', 'dashboard', 'history', 'रिपोर्ट', 'साक्ष्य', 'निष्कर्ष', 'इतिहास',
      'report', 'evidence', 'verdict', 'explain', 'dashboard', 'confidence'
    ],
    en: [
      'Read a saved report',
      'How do I understand the evidence in a FutureX report?',
      'Start with the verdict, then read the evidence, confidence and limitations before acting.',
      [
        'Open the saved report and compare each finding with the quoted evidence.',
        'Check the confidence and caveat; a missing signal does not prove a message or clause is safe.',
        'Use the suggested next step and verify with the organization or a qualified adviser when stakes are high.'
      ],
      'You can ask X Lab AI to explain an owned report. It will only discuss the saved evidence and cannot change the verdict.'
    ],
    hi: [
      'सहेजी गई रिपोर्ट पढ़ें',
      'FutureX रिपोर्ट के साक्ष्य कैसे समझूँ?',
      'पहले निष्कर्ष पढ़ें, फिर कार्रवाई से पहले साक्ष्य, विश्वास स्तर और सीमाएँ देखें।',
      [
        'सहेजी गई रिपोर्ट खोलें और हर निष्कर्ष की तुलना उद्धृत साक्ष्य से करें।',
        'विश्वास स्तर और चेतावनी देखें; किसी संकेत का न मिलना संदेश या शर्त को सुरक्षित साबित नहीं करता।',
        'सुझाए गए अगले कदम अपनाएँ और अधिक जोखिम हो तो संस्था या योग्य सलाहकार से पुष्टि करें।'
      ],
      'आप अपनी रिपोर्ट समझाने के लिए X Lab AI से पूछ सकते हैं। यह केवल सहेजे गए साक्ष्य पर चर्चा करेगा और निष्कर्ष नहीं बदल सकता।'
    ],
    hinglish: [
      'Saved report samjho',
      'FutureX report ka evidence kaise samjhun?',
      'Pehle verdict padho, phir action se pehle evidence, confidence aur limitations dekho.',
      [
        'Saved report kholo aur har finding ko quoted evidence se compare karo.',
        'Confidence aur caveat check karo; signal na milna message ya clause ko safe prove nahi karta.',
        'Suggested next step use karo aur stakes high ho to organization ya qualified adviser se verify karo.'
      ],
      'Aap apni report explain karne ke liye X Lab AI se pooch sakte hain. Ye sirf saved evidence discuss karega aur verdict change nahi kar sakta.'
    ]
  }),

  article('data-rights', {
    link: { href: '/data-controls', label: 'Open data controls' },
    related: ['privacy', 'reports', 'futurex'],
    keys: [
      'export', 'delete', 'data', 'privacy', 'consent', 'analytics', 'download', 'account',
      'cookie', 'एक्सपोर्ट', 'डेटा', 'हटाएँ', 'सहमति', 'खाता',
      'export', 'delete', 'data', 'consent', 'analytics', 'download', 'account'
    ],
    en: [
      'Your data choices',
      'How can I export or delete my FutureX data?',
      'Use account settings to export or delete saved reports, activity and profile data.',
      [
        'Open your dashboard to review saved reports and account activity.',
        'Use Export my data for a JSON copy, or the history export for a CSV list of reports.',
        'Delete individual reports or the whole account; some security logs may persist for a limited period as described in the privacy policy.'
      ],
      'Optional analytics is consent-based. You can change cookie and analytics choices without losing access to the analyzers.'
    ],
    hi: [
      'आपके डेटा के विकल्प',
      'अपना FutureX डेटा कैसे निर्यात या हटाऊँ?',
      'सहेजी गई रिपोर्ट, गतिविधि और प्रोफ़ाइल डेटा निर्यात या हटाने के लिए खाता सेटिंग का उपयोग करें।',
      [
        'सहेजी गई रिपोर्ट और खाता गतिविधि देखने के लिए डैशबोर्ड खोलें।',
        'JSON प्रति के लिए “मेरा डेटा निर्यात करें” और रिपोर्ट सूची के CSV के लिए इतिहास निर्यात का उपयोग करें।',
        'अलग रिपोर्ट या पूरा खाता हटाएँ; सुरक्षा लॉग सीमित अवधि तक रह सकते हैं जैसा गोपनीयता नीति में बताया गया है।'
      ],
      'वैकल्पिक एनालिटिक्स सहमति पर आधारित है। आप विश्लेषकों तक पहुँच खोए बिना कुकी और एनालिटिक्स विकल्प बदल सकते हैं।'
    ],
    hinglish: [
      'Aapke data choices',
      'Apna FutureX data export ya delete kaise karun?',
      'Saved reports, activity aur profile data export ya delete karne ke liye account settings use karo.',
      [
        'Saved reports aur account activity dekhne ke liye dashboard kholo.',
        'JSON copy ke liye “Export my data” aur report list CSV ke liye history export use karo.',
        'Alag report ya poora account delete karo; kuch security logs limited period tak reh sakte hain jaise privacy policy mein likha hai.'
      ],
      'Optional analytics consent-based hai. Aap analyzers access khoye bina cookie aur analytics choices change kar sakte hain.'
    ]
  }),

  article('payments', {
    related: ['recovery', 'cybercrime', 'scams'],
    keys: [
      'payment', 'upi', 'bank', 'money', 'transfer', 'card', 'cvv', 'pin', 'refund',
      'qr code', 'collect request', 'भुगतान', 'पैसे', 'बैंक', 'यूपीआई', 'कार्ड', 'रिफंड',
      'payment', 'upi', 'paisa', 'bank', 'refund', 'card', 'qr'
    ],
    en: [
      'Payments and money requests',
      'How can I check a payment request before sending money?',
      'Verify the person and the request through a channel you initiate before transferring money.',
      [
        'Confirm the recipient identity using an official app, saved number or in-person contact.',
        'Check the exact amount, reference and whether the request came from the expected account.',
        'Never share a PIN, OTP, CVV or screen during a call. Contact your bank immediately if money leaves unexpectedly.'
      ],
      'Payment apps are designed to move money quickly. A screenshot, caller ID or urgent story is not proof that the request is genuine.'
    ],
    hi: [
      'भुगतान और पैसे के अनुरोध',
      'पैसे भेजने से पहले भुगतान अनुरोध कैसे जाँचूँ?',
      'पैसे भेजने से पहले व्यक्ति और अनुरोध की पुष्टि ऐसे माध्यम से करें जो आपने शुरू किया हो।',
      [
        'आधिकारिक ऐप, सहेजे नंबर या व्यक्तिगत संपर्क से प्राप्तकर्ता की पहचान पुष्टि करें।',
        'सटीक राशि, संदर्भ और यह देखें कि अनुरोध अपेक्षित खाते से आया है या नहीं।',
        'कॉल के दौरान पिन, ओटीपी, सीवीवी या स्क्रीन कभी साझा न करें। पैसे अनपेक्षित रूप से जाएँ तो तुरंत बैंक से संपर्क करें।'
      ],
      'भुगतान ऐप पैसे तेज़ी से भेजने के लिए बने हैं। स्क्रीनशॉट, कॉलर आईडी या आपातकालीन कहानी अनुरोध के असली होने का सबूत नहीं है।'
    ],
    hinglish: [
      'Payment aur money request',
      'Paise bhejne se pehle payment request kaise check karun?',
      'Paise transfer karne se pehle person aur request ko apne start kiye channel se verify karo.',
      [
        'Official app, saved number ya in-person contact se recipient identity confirm karo.',
        'Exact amount, reference aur request expected account se aaya hai ya nahi, check karo.',
        'Call ke dauran PIN, OTP, CVV ya screen kabhi share mat karo. Paise unexpected jaayein to turant bank se contact karo.'
      ],
      'Payment apps paise fast bhejne ke liye bane hain. Screenshot, caller ID ya urgent story request ke genuine hone ka proof nahi hai.'
    ]
  }),

  article('cybercrime', {
    link: { href: '/contact', label: 'Contact the lab' },
    related: ['recovery', 'payments', 'family'],
    keys: [
      'report', 'cybercrime', '1930', 'police', 'fraud', 'complaint', 'bank', 'india',
      'official report', 'रिपोर्ट', 'साइबर', 'पुलिस', 'शिकायत', 'धोखा',
      'report', 'cybercrime', 'complaint', 'police', '1930', 'fraud'
    ],
    en: [
      'Report a cyber scam',
      'Where can I report a scam or cyber fraud?',
      'Report quickly to your bank and the official cybercrime channel, and keep the evidence.',
      [
        'In India, call 1930 or use the National Cyber Crime Reporting Portal at cybercrime.gov.in for financial and online fraud.',
        'Tell your bank or payment provider immediately and ask them to freeze or trace the transaction.',
        'Keep screenshots, transaction IDs, phone numbers and the original message; follow the official case reference.'
      ],
      'Do not pay a recovery agent who contacts you first. Official agencies do not ask for a fee to file a report or recover money.'
    ],
    hi: [
      'साइबर धोखाधड़ी की रिपोर्ट',
      'घोटाले या साइबर धोखाधड़ी की रिपोर्ट कहाँ करूँ?',
      'बैंक और आधिकारिक साइबर चैनल को तुरंत सूचित करें और सबूत रखें।',
      [
        'भारत में वित्तीय और ऑनलाइन धोखाधड़ी के लिए 1930 पर कॉल करें या cybercrime.gov.in पर राष्ट्रीय साइबर अपराध रिपोर्टिंग पोर्टल का उपयोग करें।',
        'बैंक या भुगतान सेवा को तुरंत बताएं और लेन-देन रोकने या ट्रेस करने का अनुरोध करें।',
        'स्क्रीनशॉट, लेन-देन आईडी, फोन नंबर और मूल संदेश रखें; आधिकारिक केस संदर्भ का पालन करें।'
      ],
      'जो रिकवरी एजेंट पहले आपसे संपर्क करे उसे पैसे न दें। आधिकारिक एजेंसियाँ रिपोर्ट या पैसे वसूली के लिए शुल्क नहीं माँगतीं।'
    ],
    hinglish: [
      'Cyber scam report karo',
      'Scam ya cyber fraud report kahan karun?',
      'Bank aur official cybercrime channel ko jaldi report karo aur evidence rakho.',
      [
        'India mein financial aur online fraud ke liye 1930 par call karo ya cybercrime.gov.in par National Cyber Crime Reporting Portal use karo.',
        'Bank ya payment provider ko turant batao aur transaction freeze ya trace karne ko kaho.',
        'Screenshots, transaction ID, phone number aur original message rakho; official case reference follow karo.'
      ],
      'Jo recovery agent pehle aapse contact kare use paise mat do. Official agencies report ya recovery ke liye fee nahi maangti.'
    ]
  }),

  article('deepfakes', {
    related: ['scams', 'family', 'payments'],
    keys: [
      'deepfake', 'ai voice', 'cloned voice', 'video call', 'family emergency', 'fake call',
      'voice note', 'face swap', 'एआई', 'आवाज़', 'वीडियो', 'कॉल', 'डीपफेक',
      'deepfake', 'voice', 'video', 'call', 'family', 'ai'
    ],
    en: [
      'AI voice and video scams',
      'How can I spot a deepfake or AI voice scam?',
      'Verify unexpected requests through a separate channel, even if the voice or video looks familiar.',
      [
        'Hang up or pause, then call the person back on a number you already know.',
        'Ask a question only the real person could answer, but do not rely on voice or face alone.',
        'Treat urgent requests for money, codes or secrecy as a warning, and tell another trusted person.'
      ],
      'AI can copy a voice from a short recording. A family emergency or executive request is exactly the kind of story that deepfake scammers use.'
    ],
    hi: [
      'एआई आवाज़ और वीडियो घोटाले',
      'डीपफेक या एआई आवाज़ वाला घोटाला कैसे पहचानूँ?',
      'अचानक आए अनुरोध की पुष्टि दूसरे माध्यम से करें, चाहे आवाज़ या वीडियो जाना-पहचाना लगे।',
      [
        'कॉल काटें या रुकें, फिर जाने-पहचाने नंबर पर वापस कॉल करके पुष्टि करें।',
        'ऐसा प्रश्न पूछें जिसका उत्तर केवल असली व्यक्ति दे सके, लेकिन केवल आवाज़ या चेहरे पर निर्भर न रहें।',
        'पैसे, कोड या गोपनीयता की तुरंत माँग को चेतावनी मानें और किसी भरोसेमंद व्यक्ति को बताएँ।'
      ],
      'एआई छोटी रिकॉर्डिंग से आवाज़ कॉपी कर सकता है। परिवार की आपातकालीन या अधिकारी की माँग ठीक वही कहानी है जो डीपफेक घोटालेबाज़ इस्तेमाल करते हैं।'
    ],
    hinglish: [
      'AI voice aur video scam',
      'Deepfake ya AI voice scam kaise pehchanun?',
      'Unexpected request ko alag channel se verify karo, chahe voice ya video familiar lage.',
      [
        'Call kaat do ya ruk jao, phir known number par wapas call karke confirm karo.',
        'Aisa sawal poocho jiska jawab sirf real person de sakta ho, lekin sirf voice ya face par depend mat karo.',
        'Paise, code ya secrecy ki urgent demand ko warning maano aur kisi trusted person ko batao.'
      ],
      'AI chhoti recording se voice copy kar sakta hai. Family emergency ya executive request wahi story hai jo deepfake scammers use karte hain.'
    ]
  }),

  article('jobs', {
    related: ['payments', 'scams', 'cybercrime'],
    keys: [
      'job', 'investment', 'task', 'earning', 'part time', 'crypto', 'trading',
      'work from home', 'registration fee', 'returns', 'नौकरी', 'निवेश', 'कमाई', 'टास्क',
      'job', 'investment', 'task', 'earning', 'crypto', 'part time'
    ],
    en: [
      'Job and investment scams',
      'How can I tell if a job or investment offer is a scam?',
      'Be cautious when an offer promises easy money, asks you to pay first or moves entirely to chat.',
      [
        'Verify the employer or platform through its official website and independent records.',
        'Never pay a registration, training or “task completion” fee to receive work.',
        'Check whether returns are guaranteed and whether the scheme is registered; guaranteed high returns are a major warning sign.'
      ],
      'Task-based “like and earn” jobs often start with small payouts to build trust, then ask for a larger deposit that is never returned.'
    ],
    hi: [
      'नौकरी और निवेश घोटाले',
      'नौकरी या निवेश का प्रस्ताव घोटाला है या नहीं, कैसे पहचानूँ?',
      'सावधान रहें जब प्रस्ताव आसान कमाई का वादा करे, पहले पैसे माँगे या पूरी बातचीत चैट तक सीमित रखे।',
      [
        'नियोक्ता या प्लेटफ़ॉर्म को उसकी आधिकारिक वेबसाइट और स्वतंत्र रिकॉर्ड से सत्यापित करें।',
        'काम पाने के लिए पंजीकरण, प्रशिक्षण या “टास्क पूरा करने” का शुल्क कभी न दें।',
        'देखें कि रिटर्न की गारंटी दी जा रही है या नहीं और योजना पंजीकृत है या नहीं; गारंटीशुदा ऊँचा रिटर्न बड़ा खतरा है।'
      ],
      '“लाइक करो और कमाओ” जैसे टास्क काम अक्सर भरोसा बनाने के लिए छोटे भुगतान से शुरू होते हैं, फिर बड़ी जमा राशि माँगते हैं जो वापस नहीं आती।'
    ],
    hinglish: [
      'Job aur investment scam',
      'Job ya investment offer scam hai ya nahi kaise pata karein?',
      'Dhyan rakho jab offer easy money ka wada kare, pehle paise maange ya poori baat chat tak seemit rakhe.',
      [
        'Employer ya platform ko official website aur independent records se verify karo.',
        'Kaam paane ke liye registration, training ya “task completion” fee kabhi mat do.',
        'Check karo returns guaranteed hain ya nahi aur scheme registered hai ya nahi; guaranteed high return bada warning sign hai.'
      ],
      '“Like karo aur earn karo” jaise task jobs pehle chhote payout se trust banate hain, phir bada deposit maangte hain jo wapas nahi aata.'
    ]
  }),

  article('browsing', {
    related: ['links', 'accounts', 'website'],
    keys: [
      'browser', 'wifi', 'public wifi', 'extension', 'update', 'safe browsing', 'shop',
      'software', 'permissions', 'ब्राउज़र', 'वाईफाई', 'अपडेट', 'एक्सटेंशन',
      'browser', 'wifi', 'extension', 'update', 'shop'
    ],
    en: [
      'Safer browsing',
      'How can I browse and shop more safely?',
      'Keep software updated, use a password manager and check the address before you sign in or pay.',
      [
        'Install updates and use a reputable browser with phishing protection.',
        'Avoid entering credentials on public Wi-Fi without HTTPS; use your mobile hotspot if unsure.',
        'Review extension permissions and remove tools you no longer use.'
      ],
      'A padlock means the connection is encrypted, not that the site is honest. Look at the hostname and how you arrived at the page.'
    ],
    hi: [
      'सुरक्षित ब्राउज़िंग',
      'अधिक सुरक्षित तरीके से कैसे ब्राउज़ और खरीदारी करूँ?',
      'सॉफ़्टवेयर अपडेट रखें, पासवर्ड मैनेजर उपयोग करें और साइन इन या भुगतान से पहले पता जाँचें।',
      [
        'अपडेट इंस्टॉल करें और फ़िशिंग सुरक्षा वाला भरोसेमंद ब्राउज़र उपयोग करें।',
        'सार्वजनिक वाईफाई पर HTTPS के बिना लॉगिन जानकारी न डालें; संदेह हो तो मोबाइल हॉटस्पॉट उपयोग करें।',
        'एक्सटेंशन की अनुमतियाँ देखें और जिनकी आवश्यकता न हो उन्हें हटाएँ।'
      ],
      'ताले का निशान कनेक्शन के एन्क्रिप्शन का अर्थ है, साइट के ईमानदार होने का नहीं। होस्टनाम और पेज तक पहुँचने का तरीका देखें।'
    ],
    hinglish: [
      'Safer browsing',
      'Zyada safe tarike se browse aur shopping kaise karun?',
      'Software updated rakho, password manager use karo aur sign in ya pay karne se pehle address check karo.',
      [
        'Updates install karo aur phishing protection wala trusted browser use karo.',
        'Public Wi-Fi par HTTPS ke bina credentials mat daalo; doubt ho to mobile hotspot use karo.',
        'Extension permissions check karo aur jo use nahi karte unhe remove karo.'
      ],
      'Padlock ka matlab connection encrypted hai, site honest hai nahi. Hostname aur page tak kaise pahunche, dekho.'
    ]
  }),

  article('family', {
    link: { href: '/help', label: 'Help centre' },
    related: ['scams', 'accounts', 'deepfakes'],
    keys: [
      'family', 'parents', 'elderly', 'child', 'safety', 'help', 'grandparent',
      'परिवार', 'माता-पिता', 'सुरक्षा', 'बच्चे', 'family', 'parents', 'help'
    ],
    en: [
      'Family digital safety',
      'How can I help family members avoid online scams?',
      'Agree on a simple verification rule and make it easy to ask before paying or sharing a code.',
      [
        'Ask them to call a known family number before any urgent money transfer.',
        'Set up password managers, passkeys and recovery contacts together.',
        'Practice a suspicious-message example and agree that no one will be judged for asking for help.'
      ],
      'Scammers isolate people and create urgency. A shared rule to pause and check with someone else is one of the strongest protections.'
    ],
    hi: [
      'परिवार की डिजिटल सुरक्षा',
      'परिवार के सदस्यों को ऑनलाइन घोटालों से बचाने में कैसे मदद करूँ?',
      'सत्यापन का सरल नियम तय करें और पैसे या कोड साझा करने से पहले पूछना आसान बनाएँ।',
      [
        'किसी भी तुरंत पैसे भेजने से पहले परिवार के जाने-पहचाने नंबर पर कॉल करने को कहें।',
        'साथ मिलकर पासवर्ड मैनेजर, पासकी और रिकवरी संपर्क सेट करें।',
        'संदिग्ध संदेश का उदाहरण अभ्यास करें और तय करें कि मदद माँगने पर कोई शर्मिंदा नहीं होगा।'
      ],
      'घोटालेबाज़ लोगों को अलग करते हैं और तुरंत कार्रवाई का दबाव बनाते हैं। रुककर किसी और से जाँच करने का साझा नियम सबसे मजबूत सुरक्षा में से एक है।'
    ],
    hinglish: [
      'Family digital safety',
      'Family members ko online scam se bachane mein kaise help karun?',
      'Verification ka simple rule banao aur paise ya code share karne se pehle poochhna easy banao.',
      [
        'Kisi bhi urgent money transfer se pehle family ke known number par call karne ko kaho.',
        'Saath milkar password manager, passkey aur recovery contacts set karo.',
        'Suspicious message ka example practice karo aur tay karo ki help maangne par koi judge nahi hoga.'
      ],
      'Scammers logon ko isolate karte hain aur urgency create karte hain. Ruk kar kisi aur se check karne ka shared rule sabse strong protection mein se ek hai.'
    ]
  }),

  article('ai-assistant', {
    link: { href: '/help', label: 'Help centre' },
    related: ['futurex', 'reports', 'data-rights'],
    keys: [
      'x lab ai', 'assistant', 'help', 'what can you do', 'capability', 'hindi', 'hinglish',
      'provider', 'ai', 'सहायक', 'मदद', 'हिंदी', 'एआई',
      'assistant', 'help', 'hindi', 'hinglish', 'provider', 'ai'
    ],
    en: [
      'X Lab AI',
      'What can X Lab AI help me with?',
      'X Lab AI gives private, local guidance on scams, links, websites, accounts, privacy, terms and how to read a FutureX report.',
      [
        'Ask a general question, or open a specific analyzer for new material.',
        'Attach an owned report to ask about its evidence; the assistant cannot change its verdict.',
        'Keep passwords and codes out of questions. Optional provider ordering is off unless you consent.'
      ],
      'The assistant uses a local knowledge base first, so it remains useful without a paid AI provider. It can answer in English, Hindi or Hinglish.'
    ],
    hi: [
      'X Lab AI',
      'X Lab AI मेरी किस बात में मदद कर सकता है?',
      'X Lab AI घोटाले, लिंक, वेबसाइट, खाते, गोपनीयता, शर्तों और FutureX रिपोर्ट पढ़ने पर निजी, स्थानीय मार्गदर्शन देता है।',
      [
        'सामान्य प्रश्न पूछें, या नई सामग्री के लिए संबंधित विश्लेषक खोलें।',
        'अपनी रिपोर्ट जोड़कर उसके साक्ष्य के बारे में पूछें; सहायक निष्कर्ष नहीं बदल सकता।',
        'प्रश्नों में पासवर्ड और कोड न रखें। सहमति के बिना वैकल्पिक प्रदाता क्रम बंद रहता है।'
      ],
      'सहायक पहले स्थानीय ज्ञान आधार का उपयोग करता है, इसलिए बिना भुगतान वाले एआई प्रदाता के भी उपयोगी रहता है। यह अंग्रेज़ी, हिंदी या हिंग्लिश में उत्तर दे सकता है।'
    ],
    hinglish: [
      'X Lab AI',
      'X Lab AI meri kis cheez mein help kar sakta hai?',
      'X Lab AI scams, links, websites, accounts, privacy, terms aur FutureX report padhne par private, local guidance deta hai.',
      [
        'General question poocho, ya naye material ke liye specific analyzer kholo.',
        'Apni report attach karke uske evidence ke baare mein poocho; assistant verdict change nahi kar sakta.',
        'Questions mein password aur code mat rakho. Consent ke bina optional provider ordering off rehti hai.'
      ],
      'Assistant pehle local knowledge base use karta hai, isliye paid AI provider ke bina bhi useful rehta hai. Ye English, Hindi ya Hinglish mein answer de sakta hai.'
    ]
  })
];

export const articleById = new Map(knowledgeArticles.map((item) => [item.id, item]));

export function getArticle(id) {
  return typeof id === 'string' ? articleById.get(id) || null : null;
}

export function articleLanguage(article, language = 'en') {
  if (!article) return null;
  return article[language] || article.en;
}
