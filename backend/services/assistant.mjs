import { scopeRequest, tools } from '../public/assistant-guides.mjs';

const copy = {
  en: {
    overview: 'What did this check find?',
    actions: 'What should I do next?',
    limits: 'What could this check miss?',
    clarify: 'Ask about a finding, the next protective step or the limits of this report. Use a new tool report to check different material.',
    archived: 'This report is archived. Its original details are available in account history.',
    noMatch: 'This report has no matching finding. That does not establish that the issue or clause is absent. Check the original material or run a new analysis on the relevant excerpt.',
    match: 'These are the matching findings from the saved report. Read each alongside the original material and its limitations.',
    verdict: 'Use the saved verdict alongside its evidence. Verify independently before taking an action that involves an account, payment or sensitive information.',
    evidence: (ref) => `Explain evidence ${ref}`,
    limitsHeading: 'Limits of this check',
    limitsDefault: 'This saved report covers only the material the analyzer received. Independent verification is still required.',
    restricted: 'I can explain the attached FutureX report and suggest defensive steps. Run the appropriate tool for a different message, address or document.',
    steps: {
      message: 'Verify through an official number or app you already trust. Keep a copy for reporting and avoid replying, following requests for payment or entering credentials until you verify.',
      link: 'Open the official service independently and compare the hostname. Verify the destination before entering data or downloading anything.',
      website: 'Confirm the operator from an independent source and review the exact destination after redirects before sharing data or payment.',
      privacy: 'Check the quoted clause in the full policy, including any exceptions. Ask the organization to clarify missing scope, retention periods or opt-out steps.',
      terms: 'Read the full clause and linked terms. Confirm the dates, fees and deadlines before making a decision, and get qualified advice where the stakes are high.'
    }
  },
  hi: {
    overview: 'इस जाँच में क्या मिला?',
    actions: 'अब मुझे क्या करना चाहिए?',
    limits: 'इस जाँच में क्या छूट सकता है?',
    clarify: 'इस रिपोर्ट की किसी खोज, अगले सुरक्षा कदम या जाँच की सीमा के बारे में पूछें। दूसरे संदेश, लिंक या दस्तावेज़ के लिए नई रिपोर्ट चलाएँ।',
    archived: 'यह पुरानी रिपोर्ट संग्रह में है। मूल विवरण खाते के इतिहास में मिलेंगे।',
    noMatch: 'रिपोर्ट में इससे जुड़ी कोई खोज नहीं मिली। इससे यह साबित नहीं होता कि वह समस्या या शर्त मौजूद नहीं है। मूल सामग्री देखें या संबंधित अंश की नई जाँच करें।',
    match: 'ये इस रिपोर्ट की दर्ज खोजें हैं। इन्हें मूल सामग्री और जाँच की सीमाओं के साथ पढ़ें।',
    verdict: 'रिपोर्ट के निष्कर्ष को उसके सबूतों के साथ पढ़ें। खाते, भुगतान या निजी जानकारी से जुड़ा कदम लेने से पहले अलग से पुष्टि करें।',
    evidence: (ref) => `सबूत ${ref} समझाएँ`,
    limitsHeading: 'जाँच की सीमाएँ',
    limitsDefault: 'यह रिपोर्ट केवल जाँच के लिए मिली सामग्री पर आधारित है। अलग से पुष्टि करें।',
    restricted: 'मैं इस रिपोर्ट और बचाव के कदम समझा सकता हूँ। किसी नए संदेश, पते या दस्तावेज़ की जाँच के लिए संबंधित टूल खोलें।',
    steps: {
      message: 'किसी भरोसेमंद आधिकारिक नंबर या ऐप से पुष्टि करें। रिपोर्ट करने के लिए प्रति रखें। पुष्टि से पहले जवाब देने, भुगतान करने या लॉगिन जानकारी भरने से बचें।',
      link: 'आधिकारिक सेवा को अलग से खोलकर होस्टनेम की तुलना करें। जानकारी भरने या डाउनलोड करने से पहले सही पते की पुष्टि करें।',
      website: 'संचालक की पुष्टि किसी अलग स्रोत से करें। डेटा या भुगतान देने से पहले रीडायरेक्ट के बाद का पता जाँचें।',
      privacy: 'पूरा दस्तावेज़ पढ़ें और उद्धृत शर्त के अपवाद देखें। डेटा रखने की अवधि या डेटा साझा करना बंद करने के तरीके पर संस्था से स्पष्ट जवाब माँगें।',
      terms: 'पूरी शर्त और उससे जुड़े दस्तावेज़ पढ़ें। तारीख, शुल्क और समय-सीमा की पुष्टि करें। गंभीर मामले में योग्य सलाह लें।'
    }
  }
};

const subjects = {
  privacy: [
    [/\b(?:delet\w*|eras\w*)\b|हटा|मिटा/iu, ['deletion']],
    [/\b(?:retention|how long|keep .*data)\b|अवधि|कितने समय/iu, ['retention']],
    [/\b(?:sell|sold|sale)\b|बेच/iu, ['sale']],
    [/\b(?:shar\w*|third part\w*|advertis\w*)\b|बाँट|साझा/iu, ['sharing']],
    [/\b(?:collection|collect|tracking|permissions)\b|इकट्ठा|जानकारी ले/iu, ['collection']],
    [/\b(?:export|access|opt.out)\b|डाउनलोड|एक्सपोर्ट/iu, ['rights']]
  ],
  terms: [
    [/\b(?:cancel\w*|terminate my account)\b|रद्द/iu, ['cancellation', 'self-termination']],
    [/\b(?:renew\w*|recurring|subscription|billing)\b|नवीनीकरण|सदस्यता/iu, ['auto-renewal', 'billing']],
    [/\b(?:refund\w*|money back)\b|रिफंड/iu, ['refund-policy', 'non-refundable']],
    [/\b(?:arbitration|disput\w*|waiv\w*)\b|विवाद/iu, ['disputes']],
    [/\b(?:own\w*|licens\w*|my content)\b|मालिक|लाइसेंस/iu, ['content']]
  ],
  website: [
    [/\b(?:https|tls|certificat\w*|encrypt\w*)\b|कनेक्शन/iu, ['https']],
    [/\b(?:redirect\w*|destination)\b|रीडायरेक्ट/iu, ['redirect-host', 'redirects']],
    [/\b(?:headers?|hsts|csp)\b|हेडर/iu, ['response-headers', 'hardening']],
    [/\b(?:age|registered|registration)\b|पंजीकरण/iu, ['domain-age']],
    [/\b(?:privacy|polic\w*)\b|गोपनीयता/iu, ['privacy-link', 'transparency']]
  ],
  message: [
    [/\b(?:sender|spoof\w*|spf|dkim|dmarc|reply.to)\b|प्रेषक|भेजने वाला/iu, ['sender', 'authentication']],
    [/\b(?:urgenc\w*|deadline|pressure)\b|जल्दी|समय-सीमा/iu, ['urgency', 'pressure', 'pressure-tactic']],
    [/\b(?:link\w*|url|domain)\b|लिंक|डोमेन/iu, ['url', 'link']],
    [/\b(?:payment|money|fee)\b|भुगतान|पैसे/iu, ['payment']]
  ],
  link: [
    [/\b(?:look.alike|imitat\w*|spoof\w*|punycode|homograph)\b|नकली/iu, ['punycode', 'lookalike', 'brand-lookalike', 'brand-impersonation']],
    [/\b(?:https|tls|encrypt\w*)\b|कनेक्शन/iu, ['http']],
    [/\b(?:domain|address|host\w*)\b|डोमेन|पता/iu, ['domain', 'host']]
  ]
};

const interpretation = {
  deletion: [
    'Locate the request channel, any identity checks, deadlines and exceptions for retained records.',
    'डेटा हटाने का अनुरोध कहाँ दें, पहचान कैसे जाँची जाएगी, समय-सीमा और रिकॉर्ड रखने के अपवाद देखें।'
  ],
  retention: [
    'Look for a period or an event that starts the clock. Some record types may have separate rules.',
    'डेटा रखने की अवधि और उसकी शुरुआत कब होती है देखें। अलग रिकॉर्ड पर अलग नियम हो सकते हैं।'
  ],
  sharing: [
    'Check which recipients and data categories are covered, why they receive the data and which choices apply.',
    'देखें कि किन लोगों को कौन-सा डेटा और किस उद्देश्य से मिलता है। डेटा साझा करने के विकल्प भी देखें।'
  ],
  cancellation: [
    'Check where to cancel, whether advance notice is required and when cancellation takes effect. Keep any confirmation.',
    'रद्द करने का तरीका, पहले सूचना देने की शर्त और रद्द होने की तारीख देखें। पुष्टि सुरक्षित रखें।'
  ],
  'auto-renewal': [
    'Check the renewal date, price after any trial and how much advance notice you need to cancel.',
    'नवीनीकरण की तारीख, ट्रायल के बाद कीमत और रद्द करने से पहले सूचना की अवधि देखें।'
  ],
  'refund-policy': [
    'Check whether eligibility depends on the purchase date, use of the service, region or method of payment.',
    'देखें कि रिफंड खरीद की तारीख, सेवा के इस्तेमाल, क्षेत्र या भुगतान के तरीके पर निर्भर है या नहीं।'
  ],
  disputes: [
    'Check how and where a dispute must be raised, which claims are covered and whether the terms describe an opt-out.',
    'देखें कि विवाद कैसे और कहाँ दर्ज करना है, कौन-से दावे शामिल हैं और बाहर रहने का विकल्प है या नहीं।'
  ],
  https: [
    'HTTPS describes encryption to the observed host. Verify the operator and the hostname independently.',
    'HTTPS देखे गए होस्ट तक कनेक्शन को एन्क्रिप्ट करता है। संचालक और होस्टनेम की अलग से पुष्टि करें।'
  ],
  'redirect-host': [
    'Compare the final hostname with the one published by the organization before signing in or paying.',
    'लॉगिन या भुगतान करने से पहले अंतिम होस्टनेम की तुलना संस्था के प्रकाशित पते से करें।'
  ],
  sender: [
    'Compare the visible sender and reply destination with a contact you know independently. A display name alone cannot verify a sender.',
    'दिखने वाले प्रेषक और जवाब वाले पते की तुलना किसी भरोसेमंद संपर्क से करें। केवल नाम से पहचान तय नहीं होती।'
  ]
};

const ignored = new Set('what which where when then this that these those with mean about report found find check show explain more please how does tell mention say source evidence could should would there'.split(' '));

function words(value) {
  return String(value || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
}

function bounded(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function chooseEvidence(report, question, signals) {
  const keys = subjects[report.type].find(([pattern]) => pattern.test(question))?.[1];
  if (keys) {
    return signals.filter(({ signal }) => keys.some(key =>
      [signal.id, signal.category].some(value => typeof value === 'string' &&
        (value === key || value.startsWith(key + '-') || value.endsWith('-' + key))))).slice(0, 3);
  }
  const tokens = new Set(words(question).filter(word => word.length > 2 && !ignored.has(word)));
  if (!tokens.size) return [];
  return signals.map(item => {
    const title = new Set(words(item.signal.title || item.signal.label));
    const tags = new Set(words([item.signal.id, item.signal.category].join(' ')));
    const score = [...tokens].reduce((total, word) => total + (title.has(word) ? 3 : 0) + (tags.has(word) ? 2 : 0), 0);
    return { ...item, score };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
}

function cite({ signal, ref }, quote) {
  return {
    ref,
    title: bounded(signal.title || signal.label, 140),
    detail: bounded(signal.detail || signal.description, 450),
    ...(quote && typeof signal.evidence === 'string' ? { quote: bounded(signal.evidence, 300) } : {})
  };
}

function followUps(text, signals, action) {
  const general = [['overview', text.overview], ['actions', text.actions], ['limits', text.limits]]
    .filter(([id]) => id !== action).map(([id, label]) => ({ id, label }));
  return [...general, ...signals.slice(0, 2).map(({ ref }) =>
    ({ id: `evidence:${ref}`, label: text.evidence(ref) }))].slice(0, 4);
}

export function reportTurn({ report, question = '', suggestion, previous, language = 'en' }) {
  const text = copy[language];
  const heading = bounded(report.title, 140) || 'FutureX report';
  if (!Object.hasOwn(subjects, report.type)) {
    return { source: 'report', heading, answer: text.archived, archived: true };
  }

  const items = (Array.isArray(report.signals) ? report.signals : []).slice(0, 80)
    .flatMap((signal, index) => signal && (signal.title || signal.detail || signal.label)
      ? [{ signal, ref: index + 1 }] : []);
  const base = {
    source: 'report', heading,
    scope: { type: report.type, title: heading },
    ...(report.verdict ? { verdict: bounded(report.verdict, 140) } : {}),
    tool: tools[report.type],
    caveat: bounded(report.caveat, 550)
  };
  const contextRef = (previous?.refs || [])[0];
  const ordinal = /\b(first|second|third)\b|पहला|दूसरा|तीसरा/iu.exec(question)?.[0].toLowerCase();
  const index = ['second', 'दूसरा'].includes(ordinal) ? 1 : ['third', 'तीसरा'].includes(ordinal) ? 2 : 0;
  const typedRef = /(?:\b(?:evidence|source|finding)|सबूत)\s*#?\s*(\d{1,2})\b/iu.exec(question)?.[1];
  const pronoun = /^(?:explain that|what (?:does|about) (?:that|it)|why (?:does|is) that|and that|इसका मतलब|वह कैसे)/iu.test(question);
  const requestedRef = suggestion?.startsWith('evidence:') ? Number(suggestion.split(':')[1])
    : typedRef ? Number(typedRef) : ordinal ? previous?.refs?.[index] : pronoun ? contextRef : undefined;

  let action = suggestion;
  let matches = [];
  let answer = text.clarify;
  let steps;
  if (scopeRequest(question)) {
    action = 'scope';
    answer = text.restricted;
  } else if ((!action && /\b(?:limitations?|reliab\w*|confidence|miss(?:ed)?|coverage|uncertain)\b|सीमा|भरोसा|छूट/iu.test(question)) || action === 'limits') {
    action = 'limits';
    answer = base.caveat || text.limitsDefault;
    base.caveat = '';
    base.heading = text.limitsHeading;
    matches = items.filter(({ signal }) => ['coverage', 'limited-sample', 'insufficient-evidence', 'ml-not-applied'].includes(signal.id)).slice(0, 3);
  } else if ((!action && /\b(?:what (?:should|can) i do|what next|what now|protect|prevent|already clicked|already shared|next steps?)\b|अब.*क्या|बचाव/iu.test(question)) || action === 'actions') {
    action = 'actions';
    answer = text.steps[report.type];
    if (language === 'en' && ['message', 'link'].includes(report.type) && Array.isArray(report.takeaways)) {
      steps = report.takeaways.slice(0, 3).map(value => bounded(value, 320)).filter(Boolean);
    }
    matches = items.filter(({ ref }) => ref === contextRef);
  } else if (requestedRef || ordinal || typedRef || action?.startsWith('evidence:')) {
    action = 'evidence';
    matches = items.filter(({ ref }) => ref === requestedRef);
    answer = matches.length ? text.match : text.noMatch;
  } else if (action === 'overview' || !question ||
      /\b(?:summari[sz]e|overview|what (?:did|was) .*find|explain (?:this|the) report)\b|क्या मिला/iu.test(question)) {
    action = 'overview';
    answer = language === 'en' ? bounded(report.summary, 700) || text.verdict : text.match;
    matches = items.slice(0, 3);
  } else {
    matches = chooseEvidence(report, question, items);
    if (matches.length) {
      action = 'evidence';
      answer = text.match;
    } else if (/\b(?:safe|trustworthy|verdict|legit\w*|guarantee|high risk|why .*flag)\b|सुरक्षित|निष्कर्ष/iu.test(question)) {
      action = 'verdict';
      answer = text.verdict;
      matches = items.slice(0, 3);
    } else if (subjects[report.type].some(([pattern]) => pattern.test(question))) {
      answer = text.noMatch;
    }
  }

  if (action === 'evidence' && matches.length) {
    const { signal } = matches[0];
    const advice = [signal.id, signal.category].find(key => Object.hasOwn(interpretation, key));
    if (advice) steps = [interpretation[advice][language === 'hi' ? 1 : 0]];
  }
  return {
    ...base, answer, steps,
    evidence: matches.map(item => cite(item, action === 'evidence')),
    followUps: followUps(text, matches, action)
  };
}
