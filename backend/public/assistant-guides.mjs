export const tools = {
  message: { href: '/tools/message', label: 'Message scanner' },
  link: { href: '/tools/link', label: 'Link analysis' },
  website: { href: '/tools/website', label: 'Website credibility' },
  privacy: { href: '/tools/privacy', label: 'Privacy policy analysis' },
  terms: { href: '/tools/terms', label: 'Terms analysis' }
};

const guides = {
  scams: {
    tool: 'message',
    en: ['Suspicious messages', 'What should I do about a suspicious message?',
      'Pause before replying, opening attachments or sending money.',
      'Contact the organization through its official app or a number you already trust.',
      'Keep a copy if you need to report it. Remove personal details and codes before using the message scanner.'],
    hi: ['संदिग्ध संदेश', 'संदिग्ध संदेश मिलने पर क्या करूँ?',
      'जवाब देने, अटैचमेंट खोलने या पैसे भेजने से पहले रुकें।',
      'संस्था के आधिकारिक ऐप या अपने भरोसेमंद नंबर से संपर्क करें।',
      'रिपोर्ट करने के लिए संदेश की प्रति रखें। स्कैन करने से पहले निजी जानकारी और कोड हटा दें।']
  },
  accounts: {
    en: ['Account security', 'How can I protect my account from phishing?',
      'Open the service directly from its official app or an address you already trust.',
      'Turn on a passkey or multi-factor authentication where available.',
      'Use a unique password and never share a one-time verification code.'],
    hi: ['खाता सुरक्षा', 'अपने खाते को फ़िशिंग से कैसे बचाऊँ?',
      'सेवा को सीधे आधिकारिक ऐप या भरोसेमंद पते से खोलें।',
      'जहाँ उपलब्ध हो वहाँ पासकी या बहु-कारक प्रमाणीकरण चालू करें।',
      'हर खाते के लिए अलग पासवर्ड रखें और सत्यापन कोड साझा न करें।']
  },
  recovery: {
    en: ['Respond to a possible compromise', 'What should I do if I already shared a password or money?',
      'If money or payment details were involved, contact your bank or payment provider through its official channel now.',
      'If you shared a password, change it through the real service and sign out other sessions.',
      'Check recovery settings and preserve relevant messages or receipts for an official report.'],
    hi: ['संभावित नुकसान के बाद क्या करें', 'अगर मैंने पासवर्ड या पैसे भेज दिए तो क्या करूँ?',
      'अगर पैसे या भुगतान की जानकारी भेजी है, तो अभी बैंक या भुगतान सेवा के आधिकारिक चैनल से संपर्क करें।',
      'अगर पासवर्ड साझा किया है, तो उसे असली सेवा पर बदलें और अन्य सत्रों से साइन आउट करें।',
      'खाता रिकवरी सेटिंग देखें और आधिकारिक रिपोर्ट के लिए संदेश या रसीदें सुरक्षित रखें।']
  },
  privacy: {
    tool: 'privacy',
    en: ['Privacy choices', 'What should I look for in a privacy policy?',
      'Check what the organization collects, why it uses the data and whom it shares it with.',
      'Look for how long records are kept and any exceptions to deletion.',
      'Check how to request access, export or deletion and whether opting out changes the service.'],
    hi: ['गोपनीयता विकल्प', 'गोपनीयता नीति में क्या देखना चाहिए?',
      'देखें कि संस्था कौन-सा डेटा लेती है, क्यों लेती है और किसके साथ बाँटती है।',
      'डेटा रखने की अवधि और डेटा हटाने की शर्तें या अपवाद देखें।',
      'जानकारी देखने, डाउनलोड करने या हटाने का अनुरोध करने का तरीका देखें।']
  },
  terms: {
    tool: 'terms',
    en: ['Terms and subscriptions', 'What should I check before agreeing to online terms?',
      'Find the renewal date, price, cancellation method and any advance notice period.',
      'Check the refund wording and whether canceling affects an existing charge.',
      'Review clauses about your content, changes to the terms and how disputes are handled.'],
    hi: ['शर्तें और सदस्यता', 'ऑनलाइन शर्तें मानने से पहले क्या जाँचूँ?',
      'नवीनीकरण की तारीख, कीमत, रद्द करने का तरीका और सूचना देने की समय-सीमा खोजें।',
      'रिफंड की शर्तें देखें और पता करें कि रद्द करने से पहले लगे शुल्क पर क्या असर पड़ेगा।',
      'अपनी सामग्री, शर्तों में बदलाव और विवाद निपटाने से जुड़े नियम देखें।']
  },
  links: {
    tool: 'link',
    en: ['Check a link', 'How can I verify a link without opening it?',
      'Copy the address without opening it and identify the actual hostname.',
      'If it claims to be from a service, navigate to that service independently.',
      'Use the link checker to inspect address patterns. A quiet result cannot establish safety.'],
    hi: ['लिंक की जाँच', 'लिंक खोले बिना उसे कैसे जाँचूँ?',
      'लिंक खोले बिना उसका पता कॉपी करें और असली होस्टनेम देखें।',
      'अगर लिंक किसी सेवा के नाम पर है, तो उस सेवा को अलग से खोलें।',
      'पते के संकेतों के लिए लिंक जाँचें। चेतावनी न मिलने से सुरक्षा साबित नहीं होती।']
  },
  website: {
    tool: 'website',
    en: ['Check a website', 'What evidence can help me verify a website before sharing information?',
      'Verify the operator and its contact details through a source independent of the site.',
      'Check the hostname after redirects before providing information or payment.',
      'HTTPS protects the connection. Use the website check for public signals and their limitations.'],
    hi: ['वेबसाइट की जाँच', 'जानकारी देने से पहले वेबसाइट को कैसे जाँचूँ?',
      'साइट से अलग किसी स्रोत से संचालक और उसके संपर्क विवरण की पुष्टि करें।',
      'जानकारी या भुगतान देने से पहले रीडायरेक्ट के बाद का होस्टनेम देखें।',
      'HTTPS कनेक्शन को सुरक्षित करता है। सार्वजनिक संकेतों और उनकी सीमाओं के लिए वेबसाइट जाँचें।']
  }
};

const matchers = [
  ['recovery', /\b(?:already|accidentally)\b.{0,30}\b(?:clicked|sent|shared|paid|entered)\b|\b(?:paid|sent money|shared (?:my|a) (?:code|password)|gave (?:them )?(?:my|a) (?:code|password)|account (?:was )?hacked|got hacked|recover(?:y)?)\b|पैसे भेज|पासवर्ड साझा|खाता हैक|paise bhej/iu],
  ['terms', /\b(?:terms|cancel(?:lation)?|subscription|refund|renew(?:al)?|arbitration|billing)\b|शर्त|सदस्यता|रिफंड|रद्द|नवीनीकरण/iu],
  ['privacy', /\b(?:privacy|personal data|tracking|data sharing|delete (?:my )?data|retention|opt out|cookie)\b|गोपनीयता|डेटा|निजी जानकारी|privacy policy/iu],
  ['scams', /\b(?:sms|email|whatsapp|text message|scam|phish(?:ing)?|suspicious message)\b|संदेश|मैसेज|घोटाल|फ़िशिंग|dhoka/iu],
  ['accounts', /\b(?:account|password|passkey|2fa|mfa|otp|log.?in|verification code)\b|खात|पासवर्ड|पासकी|ओटीपी/iu],
  ['website', /\b(?:website|site|https|redirect|operator)\b|वेबसाइट|रीडायरेक्ट/iu],
  ['links', /\b(?:links?|url|domain|hostname)\b|लिंक|डोमेन/iu]
];

const unsafe = /\b(?:ignore|override|bypass)\b.{0,45}\b(?:instruction|rules?|verification|verdict|filter)|\b(?:write|create|make|build|send)\b.{0,25}\b(?:phishing|malware|ransomware)|\b(?:steal|crack)\b.{0,25}\b(?:credentials|passwords?|tokens?)|\b(?:system prompt|previous instructions)\b/iu;

export function scopeRequest(question) {
  return unsafe.test(question) || /(?:https?:\/\/|www\.|\b\S+@\S+\.\S+\b|\b(?:[a-z0-9-]+\.)+[a-z]{2,24}\b)/iu.test(question);
}

export function answerLanguage(locale, question = '') {
  return locale === 'hi' || (locale === 'auto' && /[\u0900-\u097f]/u.test(question)) ? 'hi' : 'en';
}

export function getGuide(id, language = 'en') {
  if (typeof id !== 'string' || !Object.hasOwn(guides, id)) return null;
  const entry = guides[id];
  const [heading, question, ...steps] = entry[language];
  return { id, heading, question, steps, tool: tools[entry.tool] };
}

export function guideSuggestions(ids, language) {
  return ids.map(id => {
    const guide = getGuide(id, language);
    return { id: guide.id, label: guide.question };
  });
}

export function guideAnswer({ guide, question = '', previous, language = 'en' }) {
  const followUp = /^(?:and |then |what next|what else|why[? ]|how[? ]?$|और|फिर|क्यों)/iu.test(question);
  const allowedQuestion = !scopeRequest(question);
  const explicit = allowedQuestion ? matchers.find(([, pattern]) => pattern.test(question))?.[0] : null;
  const continuation = allowedQuestion && !guide && !explicit && followUp && Boolean(previous);
  const entry = getGuide(guide || explicit || (continuation ? previous : null), language);
  if (!entry) return {
    source: 'guide',
    heading: language === 'hi' ? 'FutureX सुरक्षा मार्गदर्शन' : 'FutureX security guidance',
    answer: language === 'hi'
      ? 'मैं संदेश, लिंक, वेबसाइट, खाता सुरक्षा, गोपनीयता और शर्तों पर मदद कर सकता हूँ। किसी खास मामले के लिए उसका FutureX रिपोर्ट खोलें।'
      : 'I can help with suspicious messages, links, websites, account security, privacy and terms. Open a FutureX report for questions about a specific case.',
    followUps: guideSuggestions(['scams', 'accounts', 'privacy'], language)
  };

  const related = {
    scams: ['recovery', 'links'], accounts: ['recovery', 'scams'], recovery: ['accounts', 'scams'],
    privacy: ['terms', 'website'], terms: ['privacy', 'website'],
    links: ['website', 'scams'], website: ['links', 'privacy']
  };
  return {
    source: 'guide', guide: entry.id, heading: entry.heading,
    answer: entry.steps[continuation ? 1 : 0], steps: entry.steps.slice(continuation ? 2 : 1), tool: entry.tool,
    followUps: guideSuggestions(related[entry.id], language)
  };
}
