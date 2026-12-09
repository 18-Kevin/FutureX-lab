import {
  countWords,
  extractLinks,
  fetchPage,
  getRegistrableDomain,
  htmlToText,
  lookupDomainAge,
  normalizeUrlInput
} from './web.mjs';

const MAX_ANALYSIS_CHARS = 60000;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function normalizeText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_ANALYSIS_CHARS);
}

function snippetAround(text, index, length = 170) {
  const start = Math.max(0, index - 55);
  const end = Math.min(text.length, index + length);
  const snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '...' : ''}${snippet}${end < text.length ? '...' : ''}`;
}

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    const match = pattern.exec(text);
    if (match) return match;
  }
  return null;
}

function isNegated(text, index) {
  const before = text.slice(Math.max(0, index - 50), index).toLowerCase();
  return /\b(do not|does not|don't|doesn't|never|no longer|not)\s*$/i.test(before);
}

function applyRules(text, rules) {
  const signals = [];
  const seen = new Set();

  for (const rule of rules) {
    const match = firstMatch(text, rule.patterns);
    if (!match || seen.has(rule.id)) continue;

    // "We do not sell your data" should not be flagged as data selling.
    if (rule.status !== 'good' && isNegated(text, match.index)) continue;

    seen.add(rule.id);

    signals.push({
      id: rule.id,
      title: rule.title,
      status: rule.status,
      detail: rule.detail,
      evidence: snippetAround(text, match.index, Math.max(match[0].length, 110)),
      category: rule.category,
      weight: rule.weight
    });
  }

  return signals;
}

function applyMissing(text, missingRules, existingSignals, wordCount) {
  if (wordCount < 120) return [];
  const existing = new Set(existingSignals.map((signal) => signal.id));

  return missingRules
    .filter((rule) => !existing.has(rule.id) && !firstMatch(text, rule.patterns))
    .map((rule) => ({
      id: rule.id,
      title: rule.title,
      status: rule.status || 'warn',
      detail: rule.detail,
      evidence: '',
      category: rule.category,
      weight: rule.weight,
      missing: true
    }));
}

function scoreSignals(signals) {
  const riskPoints = signals
    .filter((signal) => signal.status !== 'good')
    .reduce((sum, signal) => sum + signal.weight, 0);
  const goodPoints = signals
    .filter((signal) => signal.status === 'good')
    .reduce((sum, signal) => sum + signal.weight, 0);

  const score = 55 - Math.min(48, riskPoints * 0.75) + Math.min(30, goodPoints * 0.6);
  return clamp(Math.round(score), 10, 96);
}

function scoreWebsiteSignals(signals) {
  let score = 50;
  for (const signal of signals) {
    score += signal.status === 'good' ? signal.weight : -signal.weight;
  }
  return clamp(Math.round(score), 10, 96);
}

function trustLabel(score) {
  if (score >= 82) return 'Strong safeguards';
  if (score >= 68) return 'Cautious';
  if (score >= 52) return 'Mixed';
  if (score >= 36) return 'Weak';
  return 'High risk';
}

function trustVerdict(score, tool) {
  if (tool === 'terms') {
    if (score >= 75) return 'Relatively balanced terms';
    if (score >= 50) return 'Mixed obligations';
    return 'Restrictive terms';
  }
  if (tool === 'platform') {
    if (score >= 75) return 'Reasonably transparent practices';
    if (score >= 50) return 'Mixed platform practices';
    return 'Concerning platform practices';
  }
  if (score >= 75) return 'Mostly protective';
  if (score >= 50) return 'Mixed safeguards';
  return 'Significant privacy concerns';
}

function confidenceFor(wordCount, signalCount = 0) {
  if (wordCount < 150) return 'low';
  if (wordCount < 450 || signalCount < 4) return 'medium';
  return 'high';
}

function reliabilitySignal(wordCount, signalCount) {
  if (wordCount < 220) {
    return {
      id: 'limited-sample',
      title: 'Limited evidence',
      status: 'warn',
      detail: `Only ${wordCount} words were supplied. Longer excerpts produce a more stable assessment.`,
      evidence: `${wordCount} words`,
      category: 'reliability'
    };
  }
  if (signalCount === 0) {
    return {
      id: 'no-signals',
      title: 'No configured signal matched',
      status: 'warn',
      detail:
        'The text did not trigger a specific rule. That is not a clean bill of health; read the source and the caveat.',
      evidence: '',
      category: 'reliability'
    };
  }
  return null;
}

function readingMinutes(wordCount) {
  return Math.max(1, Math.round(wordCount / 220));
}

function detectLastUpdated(text) {
  const match =
    /(?:last\s+updated|effective\s+date|date\s+of\s+last\s+revision|last\s+revised|updated)\s*[:\-]?\s*([A-Z][a-z]+\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{4}-\d{2}-\d{2})/i.exec(
      text
    );
  return match ? match[1].trim() : null;
}

function summarizeFindings({ subject, score, signals }) {
  const concerns = signals.filter((signal) => signal.status !== 'good').slice(0, 3);
  const strengths = signals.filter((signal) => signal.status === 'good').slice(0, 2);
  const concernText = concerns.map((signal) => signal.title.toLowerCase());
  const strengthText = strengths.map((signal) => signal.title.toLowerCase());

  let summary;
  if (!signals.length) {
    summary = `${subject} did not match the common risk and protection patterns this engine tests for. That is not proof it is safe; it may use unusual wording or the page may not have loaded its full text.`;
  } else if (score >= 75) {
    summary = `${subject} contains several user-protective clauses. ${
      concernText.length
        ? `The main area to review is ${concernText.join(' and ')}.`
        : 'No major risk pattern stood out in this pass.'
    }`;
  } else if (score >= 50) {
    summary = `${subject} is mixed: some protections are stated, but ${
      concernText.length ? concernText.join(' and ') : 'several clauses'
    } deserve attention before you accept it.`;
  } else {
    summary = `${subject} raises significant concerns, especially ${
      concernText.length ? concernText.join(' and ') : 'the clauses flagged below'
    }. Read the evidence excerpts before agreeing to it.`;
  }

  if (strengthText.length) {
    summary += ` Protective signals found: ${strengthText.join(' and ')}.`;
  }
  summary += ' This is an automated reading aid, not legal advice.';
  return summary;
}

function deterministicTakeaways(signals) {
  return signals
    .slice()
    .sort((a, b) => {
      const rank = { bad: 0, warn: 1, good: 2 };
      return rank[a.status] - rank[b.status] || b.weight - a.weight;
    })
    .slice(0, 4)
    .map((signal) => {
      const prefix =
        signal.status === 'good' ? 'Protection' : signal.status === 'bad' ? 'Concern' : 'Review';
      return `${prefix}: ${signal.title}`;
    });
}

function categoryCounts(signals) {
  const counts = {};
  for (const signal of signals) {
    const category = signal.category || 'general';
    counts[category] = (counts[category] || 0) + 1;
  }
  return counts;
}

function stripInternalFields(signals) {
  return signals.map(({ weight, missing, ...signal }) => signal);
}

/* ------------------------------- privacy -------------------------------- */

const PRIVACY_RULES = [
  {
    id: 'sale',
    title: 'Selling or renting personal data',
    status: 'bad',
    weight: 14,
    category: 'sharing',
    detail: 'The text appears to allow selling, renting, or trading personal information.',
    patterns: [
      /\b(sell|selling|sold|rent|renting|trade|trading)\b[^.]{0,120}\b(personal (data|information)|your (data|information)|user data|customer data)\b/i,
      /\b(personal (data|information)|your (data|information))\b[^.]{0,100}\b(sell|selling|sold|rent|trade)\b/i
    ]
  },
  {
    id: 'third-party-sharing',
    title: 'Third-party sharing',
    status: 'bad',
    weight: 11,
    category: 'sharing',
    detail: 'Personal data may be shared with partners, vendors, or other third parties.',
    patterns: [
      /\b(share|sharing|disclose|provide|transfer|give)\b[^.]{0,110}\b(third[- ]part(y|ies)|partners?|affiliates?|advertisers?|service providers?|vendors?|data brokers?)\b/i,
      /\b(third[- ]part(y|ies)|partners?|advertisers?|service providers?|vendors?)\b[^.]{0,90}\b(receive|access|collect|process|use)\b[^.]{0,60}\b(your|personal|user)\b/i
    ]
  },
  {
    id: 'advertising',
    title: 'Advertising and profiling',
    status: 'warn',
    weight: 8,
    category: 'sharing',
    detail: 'Advertising, targeted ads, or audience profiling are mentioned.',
    patterns: [
      /\b(advertis(e|ing|ers?)|ad tech|targeted ads?|behavio(u)?ral advertising|interest[- ]based ads?|personalized ads?)\b/i,
      /\b(profile|profiling)\b[^.]{0,80}\b(users?|you|consumers?)\b/i
    ]
  },
  {
    id: 'tracking',
    title: 'Tracking and cookies',
    status: 'warn',
    weight: 7,
    category: 'collection',
    detail: 'The policy describes tracking technologies, cookies, or cross-site activity.',
    patterns: [
      /\b(cookies?|pixels?|web beacons?|fingerprint(ing)?)\b[^.]{0,100}\b(track|collect|analytics|advertis|identify)\b/i,
      /\b(track(ing)? (you|users?|your activity|your device)|cross[- ]site|cross[- ]device)\b/i
    ]
  },
  {
    id: 'sensitive-data',
    title: 'Sensitive data categories',
    status: 'warn',
    weight: 8,
    category: 'collection',
    detail: 'Sensitive categories such as health, biometric, financial, or precise location data are referenced.',
    patterns: [
      /\b(biometric|genetic|health data|medical information|precise location|social security|financial account|credit card|sexual orientation|religious belief)\b/i
    ]
  },
  {
    id: 'retention-long',
    title: 'Open-ended retention',
    status: 'warn',
    weight: 6,
    category: 'retention',
    detail: 'Data may be retained for an open-ended period or without a clear limit.',
    patterns: [
      /\b(retain|retention|keep|store)\b[^.]{0,100}\b(indefinitely|for an unlimited period|until we decide|with no fixed (period|limit))\b/i
    ]
  },
  {
    id: 'international-transfer',
    title: 'International data transfers',
    status: 'warn',
    weight: 5,
    category: 'sharing',
    detail: 'Data may leave the user’s country, which can change the protections that apply.',
    patterns: [
      /\b(transfer|transferred|transferring)\b[^.]{0,90}\b(outside|international|another country|third country|other jurisdictions?)\b/i,
      /\binternational (data )?transfers?\b/i
    ]
  },
  {
    id: 'ai-training',
    title: 'Use for AI or model training',
    status: 'bad',
    weight: 10,
    category: 'collection',
    detail: 'User data or content may be used to train or improve AI / machine-learning models.',
    patterns: [
      /\b(train|training|improve|develop|build)\b[^.]{0,100}\b(AI|artificial intelligence|machine[- ]learning|models?)\b[^.]{0,80}\b(your|user|customer)?\s*(data|content|information|conversations?)\b/i,
      /\b(your|user|customer)\s+(data|content|information|conversations?)\b[^.]{0,90}\b(train|improve|develop)\b[^.]{0,60}\b(AI|models?|machine[- ]learning)\b/i
    ]
  },
  {
    id: 'law-enforcement',
    title: 'Law-enforcement disclosure',
    status: 'warn',
    weight: 5,
    category: 'sharing',
    detail: 'The policy allows disclosure in response to legal or government requests.',
    patterns: [
      /\b(law enforcement|legal process|government (request|order)|subpoena|court order)\b/i
    ]
  },
  {
    id: 'automated-decisions',
    title: 'Automated decisions or profiling',
    status: 'warn',
    weight: 6,
    category: 'collection',
    detail: 'Automated decision-making or algorithmic profiling is mentioned.',
    patterns: [
      /\b(automated decision[- ]?making|automated processing|algorithmic (decision|profiling)|profiling)\b/i
    ]
  },
  {
    id: 'merger-transfer',
    title: 'Data transferred in a merger',
    status: 'warn',
    weight: 5,
    category: 'sharing',
    detail: 'Data may be transferred as part of a merger, acquisition, or bankruptcy.',
    patterns: [
      /\b(merger|acquisition|bankruptcy|sale of (all|some) (or all )?of (our|the) assets)\b[^.]{0,100}\b(data|information|customer)\b/i
    ]
  },
  {
    id: 'rights-waiver',
    title: 'Rights waiver',
    status: 'bad',
    weight: 9,
    category: 'rights',
    detail: 'The policy appears to limit or waive certain user rights.',
    patterns: [/\b(waive|waiver)\b[^.]{0,90}\b(rights?|claims?|class action|remedies)\b/i]
  }
];

const PRIVACY_GOOD_RULES = [
  {
    id: 'deletion',
    title: 'Deletion path',
    status: 'good',
    weight: 9,
    category: 'rights',
    detail: 'A way to delete an account or personal data is described.',
    patterns: [
      /\b(delete|deletion|erase|erasure|remove)\b[^.]{0,100}\b(account|data|information|request)\b/i,
      /\b(request|ask us)\b[^.]{0,70}\b(delete|erase|remove)\b/i
    ]
  },
  {
    id: 'access-export',
    title: 'Access and portability',
    status: 'good',
    weight: 7,
    category: 'rights',
    detail: 'Users can access, correct, or export their information.',
    patterns: [
      /\b(access|correct|update|portability|port|export|download)\b[^.]{0,90}\b(your|personal)\s*(data|information|copy)\b/i,
      /\byou (may|can|have the right to)\b[^.]{0,70}\b(request|access|obtain|download)\b/i
    ]
  },
  {
    id: 'opt-out',
    title: 'Opt-out controls',
    status: 'good',
    weight: 8,
    category: 'rights',
    detail: 'Users can opt out of advertising, tracking, marketing, or sharing.',
    patterns: [
      /\b(opt[- ]?out|withdraw (your )?consent|turn off|disable)\b[^.]{0,90}\b(advertising|tracking|cookies?|marketing|sharing|personalization)\b/i
    ]
  },
  {
    id: 'security',
    title: 'Security safeguards',
    status: 'good',
    weight: 7,
    category: 'security',
    detail: 'Security measures such as encryption or access controls are described.',
    patterns: [
      /\b(encrypt(ion|ed)?|security measures|technical and organizational|safeguards?|access controls?|two[- ]factor)\b[^.]{0,100}\b(data|information|protection|measures|systems?)\b/i,
      /\bwe (protect|secure|safeguard)\b[^.]{0,80}\b(data|information|information|systems?)\b/i
    ]
  },
  {
    id: 'retention-defined',
    title: 'Defined retention period',
    status: 'good',
    weight: 6,
    category: 'retention',
    detail: 'A concrete retention period or necessity standard is stated.',
    patterns: [
      /\b(retain|keep|store)\b[^.]{0,110}\b(\d+\s*(days?|months?|years?)|no longer than|only as long as|as long as necessary)\b/i
    ]
  },
  {
    id: 'privacy-contact',
    title: 'Privacy contact',
    status: 'good',
    weight: 5,
    category: 'transparency',
    detail: 'A privacy team, officer, or dedicated contact is provided.',
    patterns: [
      /\b(privacy (officer|team|contact|department)|data protection officer|dpo|privacy@|contact us[^.]{0,50}privacy)\b/i,
      /\b(questions?|concerns?)\b[^.]{0,70}\b(privacy|personal data|this policy)\b/i
    ]
  },
  {
    id: 'changes-notice',
    title: 'Notice of policy changes',
    status: 'good',
    weight: 4,
    category: 'transparency',
    detail: 'The policy says users will be told about material changes.',
    patterns: [
      /\b(notify|inform|let you know)\b[^.]{0,90}\b(changes?|updates?|revisions?|modifications?)\b/i,
      /\b(material changes?)\b[^.]{0,80}\b(notify|notice|email|post)\b/i
    ]
  },
  {
    id: 'minimal-collection',
    title: 'Data minimisation language',
    status: 'good',
    weight: 5,
    category: 'collection',
    detail: 'The policy states that collection is limited to what is necessary.',
    patterns: [
      /\b(only|solely|limited to|minimum|minimal|necessary)\b[^.]{0,90}\b(collect|process|data|information)\b/i
    ]
  },
  {
    id: 'consent',
    title: 'Consent-based processing',
    status: 'good',
    weight: 5,
    category: 'rights',
    detail: 'Consent or opt-in permission is described for at least some processing.',
    patterns: [
      /\b(consent|opt[- ]?in|permission)\b[^.]{0,90}\b(collect|process|share|marketing|advertising)\b/i
    ]
  },
  {
    id: 'third-party-list',
    title: 'Named third parties',
    status: 'good',
    weight: 4,
    category: 'transparency',
    detail: 'Third parties or categories of recipients are named with some specificity.',
    patterns: [
      /\b(list|listed|name|named|categories)\b[^.]{0,80}\b(third[- ]part(y|ies)|partners?|processors?|recipients?)\b/i
    ]
  }
];

const PRIVACY_MISSING = [
  {
    id: 'missing-deletion',
    title: 'No clear deletion path',
    status: 'warn',
    weight: 7,
    category: 'rights',
    detail: 'The text does not clearly explain how to delete an account or personal data.',
    patterns: [/\b(delete|deletion|erase|erasure)\b[^.]{0,80}\b(account|data|information)\b/i]
  },
  {
    id: 'missing-access',
    title: 'No access or export right',
    status: 'warn',
    weight: 5,
    category: 'rights',
    detail: 'The text does not clearly provide a way to access, correct, or export data.',
    patterns: [/\b(access|correct|portability|export|download)\b[^.]{0,80}\b(data|information)\b/i]
  },
  {
    id: 'missing-optout',
    title: 'No clear opt-out',
    status: 'warn',
    weight: 6,
    category: 'rights',
    detail: 'No direct opt-out path for tracking, ads, or marketing was detected.',
    patterns: [/\b(opt[- ]?out|unsubscribe|withdraw consent|turn off)\b/i]
  },
  {
    id: 'missing-retention',
    title: 'No retention timeline',
    status: 'warn',
    weight: 5,
    category: 'retention',
    detail: 'The text does not state how long information is kept.',
    patterns: [/\b(retain|retention|keep|store)\b[^.]{0,90}\b(\d+\s*(days?|months?|years?)|no longer than|as long as necessary)\b/i]
  },
  {
    id: 'missing-contact',
    title: 'No privacy contact',
    status: 'warn',
    weight: 4,
    category: 'transparency',
    detail: 'No dedicated privacy contact or data-protection officer was detected.',
    patterns: [/\b(privacy (officer|team|contact|department)|data protection officer|dpo|privacy@)\b/i]
  },
  {
    id: 'missing-security',
    title: 'No security description',
    status: 'warn',
    weight: 5,
    category: 'security',
    detail: 'The text does not describe how information is protected.',
    patterns: [/\b(encrypt|security|safeguard|protect)\b[^.]{0,70}\b(data|information|systems?)\b/i]
  }
];

export function analyzePrivacyText(rawText) {
  const text = normalizeText(rawText);
  const wordCount = countWords(text);
  const risks = applyRules(text, PRIVACY_RULES);
  const protections = applyRules(text, PRIVACY_GOOD_RULES);
  const missing = applyMissing(text, PRIVACY_MISSING, [...risks, ...protections], wordCount);
  const allSignals = [...risks, ...protections, ...missing].sort(
    (a, b) => (a.status === 'good' ? 1 : 0) - (b.status === 'good' ? 1 : 0) || b.weight - a.weight
  );

  const score = scoreSignals(allSignals);
  const publicSignals = stripInternalFields(allSignals);
  const reliability = reliabilitySignal(wordCount, publicSignals.length);
  if (reliability) publicSignals.push(reliability);
  const summary = summarizeFindings({ subject: 'This privacy policy', score, signals: publicSignals });

  return {
    type: 'privacy',
    title: 'Privacy policy assessment',
    score,
    scoreLabel: trustLabel(score),
    verdict: trustVerdict(score, 'privacy'),
    confidence: confidenceFor(wordCount, publicSignals.length - (reliability ? 1 : 0)),
    summary,
    takeaways: deterministicTakeaways(publicSignals),
    signals: publicSignals,
    metrics: {
      wordCount,
      readingMinutes: readingMinutes(wordCount),
      riskCount: risks.length,
      protectionCount: protections.length,
      missingCount: missing.length,
      categories: categoryCounts(publicSignals),
      lastUpdated: detectLastUpdated(text),
      sourceType: 'text'
    },
    caveat:
      'Keyword and clause matching can miss nuance, sarcasm, or unusual drafting. Read the linked evidence before relying on this result.'
  };
}

/* -------------------------------- terms --------------------------------- */

const TERMS_RULES = [
  {
    id: 'arbitration',
    title: 'Binding arbitration',
    status: 'bad',
    weight: 13,
    category: 'disputes',
    detail: 'Disputes may be forced into arbitration instead of court.',
    patterns: [/\b(binding arbitration|arbitration|arbitrator|arbitral tribunal)\b/i]
  },
  {
    id: 'class-waiver',
    title: 'Class-action waiver',
    status: 'bad',
    weight: 12,
    category: 'disputes',
    detail: 'Users may be prevented from joining a class action or jury trial.',
    patterns: [
      /\b(class[- ]action|jury trial|waive[^.]{0,70}\b(rights?|trial|class)\b)/i,
      /\b(no|not)\b[^.]{0,40}\b(class action|jury trial)\b/i
    ]
  },
  {
    id: 'liability-limit',
    title: 'Liability limitation',
    status: 'warn',
    weight: 9,
    category: 'liability',
    detail: 'The provider limits its liability for damages or losses.',
    patterns: [
      /\b(limitation of liability|limit(ed)? (our )?liability|not (be )?liable|no liability|disclaim[^.]{0,50}(warrant|liabilit))/i
    ]
  },
  {
    id: 'auto-renewal',
    title: 'Automatic renewal',
    status: 'warn',
    weight: 8,
    category: 'billing',
    detail: 'A subscription may renew automatically and charge the payment method.',
    patterns: [
      /\b(automatically renew|auto[- ]?renew|recurring (billing|charge|payment)|subscription[^.]{0,80}renew)\b/i
    ]
  },
  {
    id: 'unilateral-changes',
    title: 'Unilateral changes',
    status: 'bad',
    weight: 10,
    category: 'changes',
    detail: 'The provider may change the terms at any time, possibly without notice.',
    patterns: [
      /\b(modify|change|update|amend|revise)\b[^.]{0,90}\b(terms|agreement|policy)\b[^.]{0,90}\b(at any time|without notice|sole discretion|from time to time)\b/i,
      /\b(we|company|provider)\s+(may|reserves? the right to)\s+(change|modify|amend)\b[^.]{0,90}\b(at any time|without notice|sole discretion)\b/i
    ]
  },
  {
    id: 'content-license',
    title: 'Broad content licence',
    status: 'warn',
    weight: 9,
    category: 'content',
    detail: 'The provider may receive a broad licence to use content you upload.',
    patterns: [
      /\b(licen[cs]e|grant)\b[^.]{0,110}\b(content|material|user generated|submissions?)\b[^.]{0,110}\b(worldwide|perpetual|irrevocable|royalty[- ]free|sublicens)/i,
      /\b(worldwide|perpetual|irrevocable|royalty[- ]free)\b[^.]{0,90}\b(licen[cs]e)\b/i
    ]
  },
  {
    id: 'indemnity',
    title: 'Indemnity obligation',
    status: 'warn',
    weight: 8,
    category: 'liability',
    detail: 'Users may have to cover the provider’s losses or legal costs.',
    patterns: [/\b(indemnif(y|ication)|hold harmless)\b[^.]{0,100}\b(us|company|provider|claims|losses|damages)\b/i]
  },
  {
    id: 'termination',
    title: 'Discretionary termination',
    status: 'warn',
    weight: 7,
    category: 'termination',
    detail: 'The provider may suspend or terminate access at its discretion.',
    patterns: [
      /\b(terminate|suspend|disable|close)\b[^.]{0,80}\b(account|access|service)\b[^.]{0,90}\b(any time|without notice|sole discretion|for any reason)\b/i
    ]
  },
  {
    id: 'non-refundable',
    title: 'Non-refundable payments',
    status: 'warn',
    weight: 7,
    category: 'billing',
    detail: 'Payments may be non-refundable or all sales final.',
    patterns: [/\b(non[- ]refundable|no refunds?|all sales (are )?final)\b/i]
  },
  {
    id: 'data-use',
    title: 'Content used to improve the service',
    status: 'warn',
    weight: 7,
    category: 'content',
    detail: 'Uploaded content may be used to improve, develop, or train systems.',
    patterns: [
      /\b(use|process)\b[^.]{0,90}\b(your content|user content|submissions?)\b[^.]{0,80}\b(improve|develop|train|machine learning|AI)\b/i
    ]
  },
  {
    id: 'age-restriction',
    title: 'Age restriction',
    status: 'warn',
    weight: 4,
    category: 'eligibility',
    detail: 'The service has an age limit or requires parental consent.',
    patterns: [/\b(at least (13|16|18)|under (13|16|18)|age of majority|parental consent)\b/i]
  },
  {
    id: 'unilateral-suspension',
    title: 'Suspension for any reason',
    status: 'warn',
    weight: 5,
    category: 'termination',
    detail: 'Access may be suspended for reasons beyond a clear breach of the terms.',
    patterns: [/\b(suspend|disable)\b[^.]{0,80}\b(any reason|without cause|at our discretion)\b/i]
  }
];

const TERMS_GOOD_RULES = [
  {
    id: 'cancellation',
    title: 'Cancellation path',
    status: 'good',
    weight: 8,
    category: 'billing',
    detail: 'Users are told how to cancel a subscription or close an account.',
    patterns: [
      /\b(cancel|cancellation)\b[^.]{0,100}\b(any time|subscription|account|plan|membership)\b/i,
      /\b(close|delete)\b[^.]{0,70}\b(your )?account\b/i
    ]
  },
  {
    id: 'refund-policy',
    title: 'Refund policy',
    status: 'good',
    weight: 6,
    category: 'billing',
    detail: 'A refund or money-back path is described.',
    patterns: [
      /\b(refunds? (are|will be) (available|issued|provided)|eligible for a refund|money[- ]back guarantee|refund policy)\b/i
    ]
  },
  {
    id: 'change-notice',
    title: 'Advance change notice',
    status: 'good',
    weight: 7,
    category: 'changes',
    detail: 'Users receive notice or a grace period before material changes take effect.',
    patterns: [
      /\b(notify|advance notice|prior notice|at least \d+ days)\b[^.]{0,100}\b(changes?|amendments?|updates?)\b/i,
      /\b(material changes?)\b[^.]{0,90}\b(notify|notice|email|advance)\b/i
    ]
  },
  {
    id: 'user-ownership',
    title: 'User retains ownership',
    status: 'good',
    weight: 8,
    category: 'content',
    detail: 'Users keep ownership of the content they create or upload.',
    patterns: [
      /\b(you (own|retain|keep)[^.]{0,70}\b(content|materials?|rights?|ownership)\b)/i,
      /\b(your content remains yours|you retain all rights|you retain ownership)\b/i
    ]
  },
  {
    id: 'self-termination',
    title: 'Self-service termination',
    status: 'good',
    weight: 6,
    category: 'termination',
    detail: 'Users may terminate or leave the service on their own.',
    patterns: [
      /\byou (may|can)\b[^.]{0,80}\b(terminate|close|delete|cancel|stop using)\b[^.]{0,50}\b(account|service|subscription)\b/i
    ]
  },
  {
    id: 'consumer-rights',
    title: 'Consumer-rights carve-out',
    status: 'good',
    weight: 6,
    category: 'liability',
    detail: 'The terms state that mandatory consumer rights are not limited.',
    patterns: [
      /\b(nothing|no provision)\b[^.]{0,80}\b(limits?|excludes?|affects?)\b[^.]{0,80}\b(consumer rights?|statutory rights?|mandatory rights?)\b/i,
      /\b(consumer rights?|statutory rights?)\b[^.]{0,70}\b(not (limited|affected|excluded))\b/i
    ]
  },
  {
    id: 'informal-dispute',
    title: 'Informal dispute step',
    status: 'good',
    weight: 5,
    category: 'disputes',
    detail: 'Users are asked to contact support before formal dispute action.',
    patterns: [
      /\b(informal dispute|contact us[^.]{0,80}dispute|resolve[^.]{0,50}dispute|talk to us[^.]{0,50}dispute)\b/i
    ]
  },
  {
    id: 'severability',
    title: 'Severability clause',
    status: 'good',
    weight: 3,
    category: 'transparency',
    detail: 'Unenforceable provisions are separated rather than invalidating the whole agreement.',
    patterns: [/\b(severab|if any provision[^.]{0,80}(unenforceable|invalid))\b/i]
  },
  {
    id: 'age-transparency',
    title: 'Clear eligibility rule',
    status: 'good',
    weight: 3,
    category: 'eligibility',
    detail: 'Eligibility requirements are stated explicitly.',
    patterns: [/\b(you must be (at least )?\d{1,2}|minimum age|at least (13|16|18) years)\b/i]
  }
];

const TERMS_MISSING = [
  {
    id: 'missing-cancellation',
    title: 'No clear cancellation path',
    status: 'warn',
    weight: 6,
    category: 'billing',
    detail: 'No clear way to cancel or close an account was detected.',
    patterns: [/\b(cancel|cancellation|close account)\b/i]
  },
  {
    id: 'missing-change-notice',
    title: 'No notice before changes',
    status: 'warn',
    weight: 6,
    category: 'changes',
    detail: 'The terms do not clearly promise notice before changes take effect.',
    patterns: [/\b(notify|advance notice|prior notice)\b[^.]{0,80}\b(changes?|amendments?)\b/i]
  },
  {
    id: 'missing-liability-carveout',
    title: 'No consumer-rights carve-out',
    status: 'warn',
    weight: 5,
    category: 'liability',
    detail: 'No statement protects mandatory consumer or statutory rights from liability limits.',
    patterns: [/\b(consumer rights?|statutory rights?)\b/i]
  },
  {
    id: 'missing-governing-law',
    title: 'No governing-law clause found',
    status: 'warn',
    weight: 3,
    category: 'disputes',
    detail: 'Which law or courts apply to the agreement is not stated clearly.',
    patterns: [/\b(governed by|governing law|jurisdiction|courts? of)\b/i]
  }
];

export function analyzeTermsText(rawText) {
  const text = normalizeText(rawText);
  const wordCount = countWords(text);
  const risks = applyRules(text, TERMS_RULES);
  const protections = applyRules(text, TERMS_GOOD_RULES);
  const missing = applyMissing(text, TERMS_MISSING, [...risks, ...protections], wordCount);
  const allSignals = [...risks, ...protections, ...missing].sort(
    (a, b) => (a.status === 'good' ? 1 : 0) - (b.status === 'good' ? 1 : 0) || b.weight - a.weight
  );

  const score = scoreSignals(allSignals);
  const publicSignals = stripInternalFields(allSignals);
  const reliability = reliabilitySignal(wordCount, publicSignals.length);
  if (reliability) publicSignals.push(reliability);
  const summary = summarizeFindings({ subject: 'These terms and conditions', score, signals: publicSignals });

  return {
    type: 'terms',
    title: 'Terms & conditions scan',
    score,
    scoreLabel: trustLabel(score),
    verdict: trustVerdict(score, 'terms'),
    confidence: confidenceFor(wordCount, publicSignals.length - (reliability ? 1 : 0)),
    summary,
    takeaways: deterministicTakeaways(publicSignals),
    signals: publicSignals,
    metrics: {
      wordCount,
      readingMinutes: readingMinutes(wordCount),
      riskCount: risks.length,
      protectionCount: protections.length,
      missingCount: missing.length,
      categories: categoryCounts(publicSignals),
      lastUpdated: detectLastUpdated(text),
      sourceType: 'text'
    },
    caveat:
      'This scan flags common clause patterns. It cannot tell you whether a specific clause is enforceable in your jurisdiction.'
  };
}

/* ------------------------------- platform ------------------------------- */

const PLATFORM_RULES = [
  {
    id: 'background-location',
    title: 'Background or precise location',
    status: 'bad',
    weight: 11,
    category: 'permissions',
    detail: 'The app may collect precise or always-on location data.',
    patterns: [
      /\b(precise|background|continuous|always[- ]on)\b[^.]{0,60}\blocation\b/i,
      /\blocation\b[^.]{0,80}\b(background|always|when the app is closed|precise)\b/i
    ]
  },
  {
    id: 'contacts',
    title: 'Contacts access',
    status: 'warn',
    weight: 8,
    category: 'permissions',
    detail: 'The app may access, upload, or sync the user’s contacts.',
    patterns: [/\b(contacts|address book|phone book|contact list)\b[^.]{0,70}\b(access|upload|sync|share|collect)\b/i]
  },
  {
    id: 'camera-mic',
    title: 'Camera or microphone access',
    status: 'warn',
    weight: 6,
    category: 'permissions',
    detail: 'Camera or microphone permissions are referenced.',
    patterns: [/\b(camera|microphone)\b[^.]{0,70}\b(access|record|listen|collect)\b/i]
  },
  {
    id: 'ad-tracking',
    title: 'Cross-app ad tracking',
    status: 'bad',
    weight: 10,
    category: 'tracking',
    detail: 'Advertising identifiers or cross-app tracking are described.',
    patterns: [
      /\b(advertising identifier|idfa|gaid|identifier for advertisers|ad id)\b/i,
      /\b(track(ing)?)\b[^.]{0,80}\b(across (other )?apps|third[- ]party apps|other companies)\b/i,
      /\b(behavio(u)?ral advertising|interest[- ]based ads?|personalized ads?)\b/i
    ]
  },
  {
    id: 'data-sharing',
    title: 'Third-party data sharing',
    status: 'warn',
    weight: 9,
    category: 'sharing',
    detail: 'Data may be shared with third parties, partners, or data brokers.',
    patterns: [
      /\b(share|disclose|sell|provide)\b[^.]{0,90}\b(third[- ]part(y|ies)|partners?|advertisers?|data brokers?|affiliates?)\b/i
    ]
  },
  {
    id: 'sensitive',
    title: 'Sensitive data',
    status: 'warn',
    weight: 8,
    category: 'collection',
    detail: 'Health, biometric, financial, or other sensitive categories are referenced.',
    patterns: [/\b(health|biometric|financial|precise location|sexual|religious|political|genetic)\b[^.]{0,60}\b(data|information|orientation|beliefs?)\b/i]
  },
  {
    id: 'background-activity',
    title: 'Background activity',
    status: 'warn',
    weight: 7,
    category: 'tracking',
    detail: 'The app may collect or refresh data while running in the background.',
    patterns: [/\b(background (data|activity|refresh|collection)|while (the )?app is (closed|not in use))\b/i]
  },
  {
    id: 'children-data',
    title: 'Children’s data',
    status: 'warn',
    weight: 5,
    category: 'collection',
    detail: 'The policy discusses children or age-limited data handling.',
    patterns: [/\b(children|child|kids|under (13|16))\b[^.]{0,80}\b(data|privacy|consent|parent)\b/i]
  },
  {
    id: 'biometric',
    title: 'Biometric processing',
    status: 'bad',
    weight: 9,
    category: 'collection',
    detail: 'Biometric identifiers (face, fingerprint, voice) are processed.',
    patterns: [/\b(biometric|face (data|recognition)|fingerprint|voiceprint)\b/i]
  }
];

const PLATFORM_GOOD_RULES = [
  {
    id: 'delete-account',
    title: 'Account deletion',
    status: 'good',
    weight: 9,
    category: 'rights',
    detail: 'An account or data deletion path is described.',
    patterns: [
      /\b(delete|deletion|remove)\b[^.]{0,80}\b(account|data|information)\b/i,
      /\b(account|data)\b[^.]{0,50}\b(deletion|removal)\b/i
    ]
  },
  {
    id: 'export-data',
    title: 'Data export',
    status: 'good',
    weight: 7,
    category: 'rights',
    detail: 'Users can export or download their data.',
    patterns: [/\b(export|download)\b[^.]{0,70}\b(your )?(data|information|copy)\b/i]
  },
  {
    id: 'permission-controls',
    title: 'Permission controls',
    status: 'good',
    weight: 8,
    category: 'permissions',
    detail: 'Users can control or revoke app permissions.',
    patterns: [
      /\b(permission|opt[- ]?in|consent)\b[^.]{0,80}\b(location|camera|microphone|contacts|notifications|tracking)\b/i,
      /\b(revoke|disable|manage)\b[^.]{0,60}\b(permission|access|tracking)\b/i
    ]
  },
  {
    id: 'security',
    title: 'Security features',
    status: 'good',
    weight: 7,
    category: 'security',
    detail: 'Encryption, two-factor authentication, or similar controls are described.',
    patterns: [/\b(encrypt(ion|ed)?|two[- ]factor|2fa|passkey|security measures|secure storage)\b/i]
  },
  {
    id: 'minimal-data',
    title: 'Minimal data collection',
    status: 'good',
    weight: 6,
    category: 'collection',
    detail: 'The policy says collection is limited to what is needed.',
    patterns: [/\b(only|minimal|necessary|limited)\b[^.]{0,80}\b(collect|data|information|permission)\b/i]
  },
  {
    id: 'privacy-controls',
    title: 'Privacy settings',
    status: 'good',
    weight: 6,
    category: 'rights',
    detail: 'In-app privacy settings or user controls are described.',
    patterns: [/\b(privacy settings?|user controls?|manage (your )?(privacy|data|permissions))\b/i]
  },
  {
    id: 'transparency',
    title: 'Published privacy details',
    status: 'good',
    weight: 5,
    category: 'transparency',
    detail: 'A privacy policy, privacy label, or data-safety disclosure is present.',
    patterns: [/\b(privacy (policy|label|nutrition)|data safety|privacy practices)\b/i]
  }
];

const PLATFORM_MISSING = [
  {
    id: 'missing-deletion',
    title: 'No account deletion path',
    status: 'warn',
    weight: 8,
    category: 'rights',
    detail: 'No clear way to delete an account or associated data was detected.',
    patterns: [/\b(delete|deletion|remove)\b[^.]{0,70}\b(account|data)\b/i]
  },
  {
    id: 'missing-export',
    title: 'No data export',
    status: 'warn',
    weight: 5,
    category: 'rights',
    detail: 'No way to export or download personal data was detected.',
    patterns: [/\b(export|download)\b[^.]{0,60}\b(data|information)\b/i]
  },
  {
    id: 'missing-controls',
    title: 'No permission controls',
    status: 'warn',
    weight: 6,
    category: 'permissions',
    detail: 'No user-facing controls over permissions or tracking were detected.',
    patterns: [/\b(permission|privacy settings?|opt[- ]out|revoke)\b/i]
  },
  {
    id: 'missing-security',
    title: 'No security description',
    status: 'warn',
    weight: 5,
    category: 'security',
    detail: 'No security measures are described.',
    patterns: [/\b(encrypt|security|2fa|two[- ]factor|secure)\b/i]
  }
];

export function analyzePlatformText(rawText) {
  const text = normalizeText(rawText);
  const wordCount = countWords(text);
  const risks = applyRules(text, PLATFORM_RULES);
  const protections = applyRules(text, PLATFORM_GOOD_RULES);
  const missing = applyMissing(text, PLATFORM_MISSING, [...risks, ...protections], wordCount);
  const allSignals = [...risks, ...protections, ...missing].sort(
    (a, b) => (a.status === 'good' ? 1 : 0) - (b.status === 'good' ? 1 : 0) || b.weight - a.weight
  );

  const score = scoreSignals(allSignals);
  const publicSignals = stripInternalFields(allSignals);
  const reliability = reliabilitySignal(wordCount, publicSignals.length);
  if (reliability) publicSignals.push(reliability);
  const summary = summarizeFindings({ subject: 'This platform description', score, signals: publicSignals });

  return {
    type: 'platform',
    title: 'Platform policy evaluation',
    score,
    scoreLabel: trustLabel(score),
    verdict: trustVerdict(score, 'platform'),
    confidence: confidenceFor(wordCount, publicSignals.length - (reliability ? 1 : 0)),
    summary,
    takeaways: deterministicTakeaways(publicSignals),
    signals: publicSignals,
    metrics: {
      wordCount,
      readingMinutes: readingMinutes(wordCount),
      riskCount: risks.length,
      protectionCount: protections.length,
      missingCount: missing.length,
      categories: categoryCounts(publicSignals),
      lastUpdated: detectLastUpdated(text),
      sourceType: 'text'
    },
    caveat:
      'App-store pages and policy excerpts are often incomplete. A missing signal does not prove the app never does it.'
  };
}

/* -------------------------------- website ------------------------------- */

const TRACKER_PATTERNS = [
  ['Google Analytics', /google-analytics\.com|googletagmanager\.com|analytics\.google\.com/i],
  ['Google Ads', /doubleclick\.net|googlesyndication\.com|googleadservices\.com/i],
  ['Meta Pixel', /connect\.facebook\.net|facebook\.com\/tr/i],
  ['Hotjar', /hotjar\.com|static\.hotjar\.io/i],
  ['Segment', /cdn\.segment\.com|segment\.io/i],
  ['Mixpanel', /cdn\.mxpnl\.com|mixpanel\.com/i],
  ['TikTok Pixel', /analytics\.tiktok\.com/i],
  ['LinkedIn Insight', /snap\.licdn\.com|px\.ads\.linkedin\.com/i],
  ['Criteo', /static\.criteo\.net|dis\.criteo\.com/i],
  ['HubSpot', /js\.hs-scripts\.com|hs-analytics\.net/i],
  ['Microsoft Clarity', /clarity\.ms/i],
  ['Cloudflare Insights', /static\.cloudflareinsights\.com/i]
];

function headerPresent(headers, name) {
  return Boolean(headers && headers[name]);
}

function headerCheck(headers, name) {
  const value = headers?.[name];
  return value ? String(value).slice(0, 240) : null;
}

function findSiteLinks(html, baseUrl) {
  const links = extractLinks(html, baseUrl);

  const checks = [
    { key: 'privacy', regex: /(privacy|datenschutz|confidentialit|privacidad|gizlilik)/i, label: 'Privacy policy' },
    { key: 'terms', regex: /(terms|conditions|tos\b|eula|agb|terms-of-service)/i, label: 'Terms of service' },
    { key: 'contact', regex: /(contact|support|help|kontakt|contact-us)/i, label: 'Contact page' },
    { key: 'about', regex: /(about|company|who-we-are|impressum|our-story)/i, label: 'About page' }
  ];

  const found = {};
  for (const check of checks) {
    const match = links.find(
      (link) => check.regex.test(link.href) || check.regex.test(link.label)
    );
    found[check.key] = match || null;
  }
  return { found, linkCount: links.length };
}

function analyseTrackers(html) {
  const sources = [];
  const scriptRegex = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = scriptRegex.exec(html)) && sources.length < 200) {
    sources.push(match[1]);
  }

  const found = [];
  for (const [name, pattern] of TRACKER_PATTERNS) {
    if (sources.some((src) => pattern.test(src)) || pattern.test(html.slice(0, 200000))) {
      found.push(name);
    }
  }
  return [...new Set(found)];
}

export async function analyzeWebsite(rawUrl) {
  const inputUrl = normalizeUrlInput(rawUrl);
  const page = await fetchPage(inputUrl, { timeout: 14000 });
  const finalUrl = normalizeUrlInput(page.finalUrl);
  const domain = getRegistrableDomain(finalUrl.hostname);
  const html = page.text || '';
  const text = htmlToText(html);
  const headers = page.headers || {};

  const domainAge = await lookupDomainAge(finalUrl.hostname);
  const { found: siteLinks, linkCount } = findSiteLinks(html, finalUrl);
  const trackers = analyseTrackers(html);
  const isHttps = finalUrl.protocol === 'https:';
  const mixedContent = isHttps
    ? (html.match(/(?:src|srcset)\s*=\s*["']http:\/\//gi) || []).length
    : 0;

  const signals = [];
  const add = (id, title, status, detail, category, weight, evidence = '') => {
    signals.push({ id, title, status, detail, category, weight, evidence });
  };

  if (isHttps) {
    add('https', 'HTTPS encryption', 'good', 'The page is served over HTTPS, so traffic is encrypted in transit.', 'transport', 12, page.finalUrl);
  } else {
    add('https', 'No HTTPS', 'bad', 'The page is served over plain HTTP. Anything submitted can be intercepted.', 'transport', 18, page.finalUrl);
  }

  if (headerPresent(headers, 'strict-transport-security')) {
    add('hsts', 'HSTS enabled', 'good', 'Browsers are told to use HTTPS for future visits.', 'transport', 8, headerCheck(headers, 'strict-transport-security'));
  } else {
    add('hsts', 'HSTS missing', 'warn', 'The site does not ask browsers to force HTTPS on future visits.', 'transport', 5, '');
  }

  if (headerPresent(headers, 'content-security-policy')) {
    add('csp', 'Content Security Policy', 'good', 'A CSP header limits where scripts and resources can load from.', 'hardening', 6, headerCheck(headers, 'content-security-policy'));
  } else {
    add('csp', 'CSP missing', 'warn', 'No Content Security Policy was found, which weakens defence against script injection.', 'hardening', 4, '');
  }

  const hardeningHeaders = [
    ['x-content-type-options', 'X-Content-Type-Options', 3],
    ['referrer-policy', 'Referrer-Policy', 3],
    ['permissions-policy', 'Permissions-Policy', 3],
    ['x-frame-options', 'X-Frame-Options', 2]
  ];
  for (const [header, label, weight] of hardeningHeaders) {
    if (headerPresent(headers, header)) {
      add(`header-${header}`, `${label} set`, 'good', `${label} is present.`, 'hardening', weight, headerCheck(headers, header));
    }
  }

  if (siteLinks.privacy) {
    add('privacy-link', 'Privacy policy linked', 'good', `The site links to a privacy page (${siteLinks.privacy.href}).`, 'transparency', 10, siteLinks.privacy.href);
  } else {
    add('privacy-link', 'No privacy policy link', 'bad', 'No privacy policy link was found on the homepage. That is a serious transparency gap.', 'transparency', 12, '');
  }

  if (siteLinks.terms) {
    add('terms-link', 'Terms linked', 'good', 'The site links to terms or conditions.', 'transparency', 5, siteLinks.terms.href);
  } else {
    add('terms-link', 'No terms link', 'warn', 'No terms of service link was found on the homepage.', 'transparency', 4, '');
  }

  if (siteLinks.contact) {
    add('contact-link', 'Contact route', 'good', 'A contact or support page is linked.', 'transparency', 5, siteLinks.contact.href);
  } else {
    add('contact-link', 'No contact link', 'warn', 'No obvious contact route was found on the homepage.', 'transparency', 4, '');
  }

  if (siteLinks.about) {
    add('about-link', 'About/company info', 'good', 'An about or company page is linked.', 'transparency', 4, siteLinks.about.href);
  }

  if (domainAge.found) {
    const years = domainAge.ageYears;
    if (domainAge.ageDays >= 730) {
      add('domain-age', 'Established domain', 'good', `The domain was registered ${years} years ago (${domainAge.registeredAt.slice(0, 10)}).`, 'reputation', 10, domainAge.registrar || '');
    } else if (domainAge.ageDays >= 365) {
      add('domain-age', 'Domain over one year old', 'good', `The domain is about ${years} years old.`, 'reputation', 6, domainAge.registeredAt.slice(0, 10));
    } else if (domainAge.ageDays < 180) {
      add('domain-age', 'Recently registered domain', 'warn', `The domain is only about ${domainAge.ageDays} days old. New domains deserve extra caution.`, 'reputation', 12, domainAge.registeredAt.slice(0, 10));
    } else {
      add('domain-age', 'Young domain', 'warn', `The domain is about ${years} years old.`, 'reputation', 5, domainAge.registeredAt.slice(0, 10));
    }
  } else {
    add('domain-age', 'Domain age unavailable', 'warn', 'Registration data could not be retrieved, so domain history was not scored.', 'reputation', 0, domainAge.reason || '');
  }

  if (trackers.length) {
    add('trackers', 'Third-party trackers', 'warn', `Detected ${trackers.length} common tracker${trackers.length === 1 ? '' : 's'}: ${trackers.join(', ')}.`, 'privacy', Math.min(3 + trackers.length * 2, 14), trackers.join(', '));
  } else {
    add('trackers', 'No common trackers detected', 'good', 'No well-known analytics or advertising scripts were detected in the page source.', 'privacy', 4, '');
  }

  if (mixedContent > 0) {
    add('mixed-content', 'Mixed content', 'warn', `${mixedContent} HTTP resource reference${mixedContent === 1 ? '' : 's'} found on an HTTPS page.`, 'transport', 6, '');
  }

  if (!page.ok) {
    add('status', `HTTP ${page.status}`, 'bad', `The homepage returned HTTP ${page.status}.`, 'availability', 15, '');
  } else {
    add('status', 'Page loads successfully', 'good', `The homepage returned HTTP ${page.status}.`, 'availability', 4, '');
  }

  if (text.length < 500) {
    add('content', 'Thin homepage content', 'warn', 'The homepage has very little readable content, which makes verification harder.', 'transparency', 4, '');
  } else {
    add('content', 'Readable homepage content', 'good', `About ${text.length.toLocaleString('en-US')} characters of readable content were found.`, 'transparency', 2, '');
  }

  if (headerPresent(headers, 'x-powered-by')) {
    add('powered-by', 'Server software disclosed', 'warn', 'The server reveals its framework or version in a response header.', 'hardening', 2, headerCheck(headers, 'x-powered-by'));
  }

  const score = scoreWebsiteSignals(signals);
  const publicSignals = stripInternalFields(signals).sort(
    (a, b) => (a.status === 'good' ? 1 : 0) - (b.status === 'good' ? 1 : 0)
  );

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const pageTitle = titleMatch ? htmlToText(titleMatch[1]).slice(0, 140) : null;

  const summary = summarizeFindings({ subject: `The website ${domain}`, score, signals: publicSignals });

  return {
    type: 'website',
    title: 'Website credibility assessment',
    score,
    scoreLabel: trustLabel(score),
    verdict:
      score >= 75
        ? 'Stronger trust signals'
        : score >= 50
          ? 'Mixed trust signals'
          : 'Weak trust signals',
    confidence: domainAge.found && text.length > 800 ? 'high' : 'medium',
    summary,
    takeaways: deterministicTakeaways(publicSignals),
    signals: publicSignals,
    metrics: {
      domain,
      finalUrl: page.finalUrl,
      pageTitle,
      status: page.status,
      https: isHttps,
      redirects: page.redirects,
      server: headers.server || null,
      poweredBy: headers['x-powered-by'] || null,
      securityHeaders: {
        hsts: Boolean(headers['strict-transport-security']),
        csp: Boolean(headers['content-security-policy']),
        xContentTypeOptions: Boolean(headers['x-content-type-options']),
        referrerPolicy: Boolean(headers['referrer-policy']),
        permissionsPolicy: Boolean(headers['permissions-policy']),
        xFrameOptions: Boolean(headers['x-frame-options'])
      },
      domainAge: domainAge.found
        ? {
            registeredAt: domainAge.registeredAt,
            ageDays: domainAge.ageDays,
            ageYears: domainAge.ageYears,
            registrar: domainAge.registrar
          }
        : { available: false, reason: domainAge.reason },
      links: {
        privacy: siteLinks.privacy?.href || null,
        terms: siteLinks.terms?.href || null,
        contact: siteLinks.contact?.href || null,
        about: siteLinks.about?.href || null,
        total: linkCount
      },
      trackers,
      mixedContent,
      contentLength: text.length,
      sourceType: 'url'
    },
    caveat:
      'Automated checks can be fooled by young-but-legitimate sites, cloaking, or missing headers on otherwise safe services. Treat this as one signal, not a verdict.',
    sourceText: text.slice(0, 8000)
  };
}
