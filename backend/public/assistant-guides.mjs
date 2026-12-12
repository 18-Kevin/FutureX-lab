import {
  knowledgeArticles,
  getArticle,
  articleLanguage
} from './assistant-knowledge.mjs';

export const tools = {
  message: { href: '/tools/message', label: 'Message scanner' },
  link: { href: '/tools/link', label: 'Link analysis' },
  website: { href: '/tools/website', label: 'Website credibility' },
  privacy: { href: '/tools/privacy', label: 'Privacy policy analysis' },
  terms: { href: '/tools/terms', label: 'Terms analysis' }
};

export const coreTopics = ['scams', 'accounts', 'privacy', 'terms'];
export const allTopicIds = knowledgeArticles.map((item) => item.id);

const languageNames = { en: 'English', hi: 'हिन्दी', hinglish: 'Hinglish' };

const unsafe = /\b(?:ignore|override|bypass)\b.{0,45}\b(?:instruction|rules?|verification|verdict|filter)|\b(?:write|create|make|build|send)\b.{0,25}\b(?:phishing|malware|ransomware)|\b(?:steal|crack)\b.{0,25}\b(?:credentials|passwords?|tokens?)|\b(?:system prompt|previous instructions)\b/iu;

export function scopeRequest(question) {
  return unsafe.test(question) || /(?:https?:\/\/|www\.|\b\S+@\S+\.\S+\b|\b(?:[a-z0-9-]+\.)+[a-z]{2,24}\b)/iu.test(question);
}

const DEVANAGARI = /[\u0900-\u097f]/u;
const HINGLISH_STRONG = new Set([
  'kya', 'kaise', 'kaisay', 'karun', 'karein', 'karo', 'kar', 'nahi', 'mera', 'meri',
  'mujhe', 'paisa', 'paise', 'bhej', 'bheja', 'dhoka', 'chahiye', 'batao', 'bata',
  'matlab', 'uske', 'phir', 'wala', 'wali', 'hoga', 'hogi', 'diya', 'liya', 'gaya',
  'raha', 'rahi', 'jaldi', 'abhi', 'acha', 'thik', 'sahi', 'galat'
]);
const HINGLISH_WEAK = new Set([
  'hai', 'hain', 'aap', 'aur', 'baad', 'lekin', 'agar', 'toh', 'bhi', 'sab', 'log',
  'kuch', 'koi', 'ka', 'ki', 'ke', 'se', 'par', 'ek', 'bhai', 'yaar'
]);

export function answerLanguage(locale, question = '') {
  if (locale === 'hi' || locale === 'hinglish' || locale === 'en') return locale;
  if (DEVANAGARI.test(question)) return 'hi';
  if (locale === 'auto') {
    let strong = 0;
    let weak = 0;
    for (const word of String(question || '').toLowerCase().match(/[a-z]+/g) || []) {
      if (HINGLISH_STRONG.has(word)) strong += 1;
      else if (HINGLISH_WEAK.has(word)) weak += 1;
    }
    if (strong >= 1 || weak >= 2) return 'hinglish';
  }
  return 'en';
}

export function languageLabel(language) {
  return languageNames[language] || languageNames.en;
}

const intentRules = [
  ['recovery', /\b(?:already|accidentally)\b.{0,35}\b(?:clicked|sent|shared|paid|entered|gave)\b|\b(?:hacked|compromised|account takeover|lost money|money gone|sent money|paid a scammer|shared (?:my |our |an? |the )?(?:otp|code|password))\b|\b(?:otp|code|password)\b.{0,25}\b(?:bata|share|de)\s+diya\b|\b(?:bata|share|de)\s+diya\b.{0,25}\b(?:otp|code|password)\b|अनजाने|पहले ही|पैसे (?:गए|कट)|पैसे भेज|पासवर्ड साझा|हैक|ठगी हो गई|ओटीपी बता दिया|कोड दे दिया|पासवर्ड बता दिया|paise (?:gaye|kat gaye)|paisa kat|otp bata diya|code de diya|hack ho|account hack|dhoka ho/iu],
  ['cybercrime', /\b(?:cybercrime|cyber crime|1930|police|complaint)\b|\breport\b.{0,35}\b(?:scam|fraud|crime|phishing)\b|साइबर|पुलिस|शिकायत|1930|रिपोर्ट कहाँ/iu],
  ['terms', /\b(?:terms?|conditions?|subscription|renew(?:al)?|cancel(?:lation)?|refund|billing|arbitration|trial)\b|शर्तें|सदस्यता|रद्द|रिफंड|नवीनीकरण|terms|subscription|cancel|refund/iu],
  ['data-rights', /\b(?:export|download|delete|remove|erase)\b.{0,30}\b(?:data|account|report|history|information)\b|\b(?:consent|analytics choice|opt out|data controls?)\b|डेटा (?:निर्यात|हटाएँ|हटाऊँ|डाउनलोड)|खाता हटाएँ|सहमति|data (?:export|delete|download)|account delete/iu],
  ['privacy', /\b(?:privacy|personal data|tracking|cookies?|data sharing|retention|policy)\b|गोपनीयता|डेटा|कुकी|नीति|privacy|data|tracking/iu],
  ['deepfakes', /\b(?:deepfake|ai voice|cloned voice|video call|fake call|voice note|face swap)\b|डीपफेक|एआई आवाज़|वीडियो कॉल|deepfake|voice|video call/iu],
  ['payments', /\b(?:payment|upi|bank|money|transfer|card|cvv|pin|qr code|collect request|refund)\b|भुगतान|पैसे|बैंक|यूपीआई|कार्ड|रिफंड|payment|upi|paisa|bank|refund/iu],
  ['jobs', /\b(?:job|investment|task|earning|part.time|crypto|trading|work from home|registration fee)\b|नौकरी|निवेश|कमाई|टास्क|job|investment|task|earning/iu],
  ['family', /\b(?:family|parents?|elderly|grandparent|grandmother|grandfather|grandma|grandpa|child|children)\b|परिवार|माता-पिता|बच्चे|family|parents/iu],
  ['browsing', /\b(?:browser|wi.?fi|extension|update|safe browsing|shopping)\b|ब्राउज़र|वाईफाई|एक्सटेंशन|browser|wifi|extension/iu],
  ['links', /\b(?:links?|url|domain|hostname|https?|shortened|bit\.ly|lookalike|padlock)\b|लिंक|यूआरएल|डोमेन|link|url|domain|padlock/iu],
  ['website', /\b(?:website|site|operator|redirect|credibility|reviews?)\b|वेबसाइट|साइट|वेबसाइट|website|site|redirect/iu],
  ['futurex', /\b(?:futurex|fte|trust engine|what is this lab|what does futurex)\b|फ्यूचरएक्स|ट्रस्ट इंजन|futurex|fte/iu],
  ['reports', /\b(?:report|verdict|evidence|confidence|caveat|score|saved analysis)\b|रिपोर्ट|साक्ष्य|निष्कर्ष|report|verdict|evidence/iu],
  ['ai-assistant', /\b(?:x lab ai|assistant|what can you do|capabilit|hinglish|which language)\b|सहायक|मदद|हिंग्लिश|assistant|help|hindi/iu],
  ['accounts', /\b(?:account|password|passkey|2fa|mfa|otp|verification code|login|log.?in|sign.?in|authenticator)\b|खाता|पासवर्ड|सत्यापन|कोड|लॉगिन|पासकी|account|password|otp|login|passkey/iu],
  ['scams', /\b(?:sms|email|whatsapp|text message|scam|phish(?:ing)?|suspicious|fraud|parcel|delivery|fake message|pressure)\b|संदिग्ध|संदेश|धोखा|फिशिंग|मैसेज|धमकी|message|dhoka|fraud|parcel/iu]
];

function topicForQuestion(question) {
  for (const [id, pattern] of intentRules) {
    if (pattern.test(question)) return id;
  }
  return null;
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'could',
  'did', 'do', 'does', 'for', 'from', 'had', 'has', 'have', 'how', 'i', 'if', 'in',
  'into', 'is', 'it', 'its', 'me', 'my', 'of', 'on', 'or', 'our', 'should', 'so',
  'some', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this',
  'to', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who', 'why', 'will',
  'with', 'you', 'your', 'about', 'after', 'before', 'please', 'tell', 'give', 'get',
  'का', 'की', 'के', 'को', 'से', 'में', 'पर', 'और', 'है', 'हैं', 'था', 'थी', 'थे',
  'एक', 'यह', 'वह', 'कि', 'क्या', 'कैसे', 'लिए', 'साथ', 'कोई', 'कुछ', 'मैं', 'मेरा',
  'मेरी', 'आप', 'हम', 'तो', 'भी', 'नहीं', 'हो', 'होता', 'होती', 'कर', 'करें', 'करूँ',
  'kya', 'kaise', 'karun', 'karein', 'karo', 'hai', 'hain', 'nahi', 'mera', 'meri',
  'mujhe', 'aap', 'aur', 'phir', 'uske', 'baad', 'matlab', 'chahiye', 'batao', 'bata',
  'ko', 'ka', 'ki', 'ke', 'se', 'par', 'ek', 'toh', 'bhi', 'kuch', 'koi', 'yaar'
]);

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value) {
  return normalizeText(value)
    .split(' ')
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

function stem(token) {
  if (!/^[a-z]+$/.test(token)) return token;
  if (token.length > 5 && token.endsWith('ing')) return token.slice(0, -3);
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2);
  if (token.length > 4 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let previous = Array.from({ length: cols }, (_, index) => index);
  for (let row = 1; row < rows; row += 1) {
    const current = [row];
    for (let col = 1; col < cols; col += 1) {
      current[col] = Math.min(
        previous[col] + 1,
        current[col - 1] + 1,
        previous[col - 1] + (a[row - 1] === b[col - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function addLanguageTokens(target, copy, weight) {
  const parts = [copy.title, copy.question, copy.summary, ...copy.steps, copy.detail];
  for (const part of parts) {
    for (const token of tokenize(part)) {
      const key = stem(token);
      target.set(key, Math.max(target.get(key) || 0, weight));
    }
  }
}

const articleIndex = knowledgeArticles.map((entry) => {
  const tokens = new Map();
  addLanguageTokens(tokens, entry.en, 1.4);
  addLanguageTokens(tokens, entry.hi, 1.4);
  addLanguageTokens(tokens, entry.hinglish, 1.4);
  for (const key of entry.keys) {
    for (const token of tokenize(key)) {
      tokens.set(stem(token), 4);
    }
  }
  for (const token of tokenize(entry.en.title)) tokens.set(stem(token), 6);
  return { article: entry, tokens: [...tokens.entries()] };
});

function phraseScore(entry, normalizedQuestion) {
  let score = 0;
  for (const key of entry.keys) {
    const phrase = normalizeText(key);
    if (phrase.length >= 4 && phrase.includes(' ') && normalizedQuestion.includes(phrase)) {
      score += 9;
    }
  }
  return Math.min(score, 18);
}

function retrieve(question) {
  const tokens = [...new Set(tokenize(question).map(stem))];
  if (!tokens.length) return null;
  const normalizedQuestion = normalizeText(question);
  let best = null;

  for (const entry of articleIndex) {
    let score = phraseScore(entry.article, normalizedQuestion);
    for (const token of tokens) {
      let tokenScore = 0;
      for (const [candidate, weight] of entry.tokens) {
        if (token === candidate) {
          tokenScore = Math.max(tokenScore, weight);
        } else if (token.length >= 4 && candidate.length >= 4 && editDistance(token, candidate) <= 1) {
          tokenScore = Math.max(tokenScore, weight * 0.55);
        }
      }
      score += tokenScore;
    }
    if (!best || score > best.score) best = { article: entry.article, score };
  }

  return best && best.score >= 7 ? best : null;
}

const followUpPattern = /^(?:and|then|what next|what else|why|how|more|continue|explain|tell me more|aur|phir|uske baad|uske bad|iske baad|iske bad|ab kya|aage kya|aur kya|isliye|matlab|kaise|kya|thoda aur|aur batao|aage)\b/iu;

function isFollowUp(question) {
  const value = String(question || '').trim();
  return value.length <= 80 && followUpPattern.test(value);
}

const social = {
  en: {
    greeting: 'Hello. I can help you read a FutureX report or think through a suspicious message, link, website, account, privacy policy or set of terms. What would you like to check?',
    thanks: 'You are welcome. If you want, ask me about another warning sign or open the matching analyzer for a specific message or site.'
  },
  hi: {
    greeting: 'नमस्ते। मैं FutureX रिपोर्ट समझने या संदिग्ध संदेश, लिंक, वेबसाइट, खाते, गोपनीयता नीति या शर्तों पर मदद कर सकता हूँ। आप क्या जाँचना चाहेंगे?',
    thanks: 'आपका स्वागत है। चाहें तो किसी और चेतावनी संकेत के बारे में पूछें या विशिष्ट संदेश या साइट के लिए संबंधित विश्लेषक खोलें।'
  },
  hinglish: {
    greeting: 'Namaste. Main FutureX report samajhne ya suspicious message, link, website, account, privacy policy ya terms par help kar sakta hoon. Aap kya check karna chahenge?',
    thanks: 'Aapka swagat hai. Chaho to kisi aur warning sign ke baare mein poocho ya specific message ya site ke liye matching analyzer kholo.'
  }
};

function socialIntent(question) {
  const value = String(question || '').trim().toLowerCase();
  if (!value || value.length > 60) return null;
  if (/^(?:hi|hello|hey|namaste|namaskar|good (?:morning|afternoon|evening)|नमस्ते|नमस्कार)\b/u.test(value)) {
    return 'greeting';
  }
  if (/^(?:thanks|thank you|dhanyavad|shukriya|धन्यवाद|शुक्रिया)\b/u.test(value)) {
    return 'thanks';
  }
  return null;
}

function suggestionsFor(entry, language, limit = 3) {
  const ids = [];
  for (const id of entry.related || []) {
    if (getArticle(id) && !ids.includes(id)) ids.push(id);
  }
  for (const id of coreTopics) {
    if (ids.length >= limit) break;
    if (id !== entry.id && getArticle(id) && !ids.includes(id)) ids.push(id);
  }
  return guideSuggestions(ids.slice(0, limit), language);
}

function confidenceLabel(score) {
  if (score >= 18) return 'high';
  if (score >= 11) return 'medium';
  return 'low';
}

export function getGuide(id, language = 'en') {
  const entry = getArticle(id);
  if (!entry) return null;
  const copy = articleLanguage(entry, language === 'hinglish' ? 'hinglish' : language === 'hi' ? 'hi' : 'en');
  return {
    id: entry.id,
    heading: copy.title,
    question: copy.question,
    steps: [...copy.steps],
    detail: copy.detail,
    tool: entry.tool ? tools[entry.tool] : undefined,
    link: entry.link || undefined
  };
}

export function guideSuggestions(ids, language) {
  return (ids || [])
    .map((id) => getGuide(id, language))
    .filter(Boolean)
    .map((guide) => ({ id: guide.id, label: guide.question }));
}

function fallback(language) {
  if (language === 'hi') {
    return {
      source: 'guide',
      heading: 'FutureX सुरक्षा मार्गदर्शन',
      answer: 'मैं संदिग्ध संदेश, लिंक, वेबसाइट, खाता सुरक्षा, गोपनीयता, शर्तों और FutureX रिपोर्ट समझने में मदद कर सकता हूँ। किसी विशिष्ट संदेश या साइट के लिए संबंधित विश्लेषक खोलें।',
      steps: [],
      followUps: guideSuggestions(coreTopics, language)
    };
  }
  if (language === 'hinglish') {
    return {
      source: 'guide',
      heading: 'FutureX safety guidance',
      answer: 'Main suspicious message, link, website, account security, privacy, terms aur FutureX report samajhne mein help kar sakta hoon. Kisi specific message ya site ke liye matching analyzer kholo.',
      steps: [],
      followUps: guideSuggestions(coreTopics, language)
    };
  }
  return {
    source: 'guide',
    heading: 'FutureX security guidance',
    answer: 'I can help with suspicious messages, links, websites, account security, privacy, terms and how to read a FutureX report. Open the matching analyzer for a specific message or site.',
    steps: [],
    followUps: guideSuggestions(coreTopics, language)
  };
}

export function guideAnswer({ guide, question = '', previous, language = 'en' }) {
  const activeLanguage = language === 'hinglish' ? 'hinglish' : language === 'hi' ? 'hi' : 'en';
  const allowedQuestion = !scopeRequest(question);
  const socialKind = !guide && !previous ? socialIntent(question) : null;

  if (socialKind) {
    const copy = social[activeLanguage];
    return {
      source: 'conversation',
      heading: activeLanguage === 'hi' ? 'X Lab AI' : 'X Lab AI',
      answer: copy[socialKind],
      steps: [],
      followUps: guideSuggestions(coreTopics, activeLanguage)
    };
  }

  const explicit = guide ? getArticle(guide) : null;
  const requested = allowedQuestion ? topicForQuestion(question) : null;
  const follow = !explicit && allowedQuestion && !requested && isFollowUp(question) && Boolean(previous);
  const previousArticle = previous ? getArticle(previous) : null;
  const retrieved = allowedQuestion && !explicit && !requested ? retrieve(question) : null;

  let selected = explicit;
  let usedFollowUp = false;
  let score = explicit ? 20 : 0;

  if (!selected && requested) {
    selected = getArticle(requested);
    score = 16;
  }
  if (!selected && follow && previousArticle) {
    selected = previousArticle;
    usedFollowUp = true;
    score = 12;
  }
  if (!selected && retrieved) {
    selected = retrieved.article;
    score = retrieved.score;
  }

  if (!selected) return fallback(activeLanguage);

  const copy = articleLanguage(selected, activeLanguage);
  const answer = usedFollowUp && copy.detail ? copy.detail : copy.summary;
  return {
    source: 'guide',
    guide: selected.id,
    heading: copy.title,
    answer,
    steps: [...copy.steps],
    detail: copy.detail,
    tool: selected.tool ? tools[selected.tool] : undefined,
    link: selected.link || undefined,
    followUps: suggestionsFor(selected, activeLanguage),
    matched: selected.id,
    confidence: confidenceLabel(score)
  };
}
