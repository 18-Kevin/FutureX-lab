import {
  countWords,
  extractLinks,
  fetchPage,
  getRegistrableDomain,
  htmlToText,
  lookupDomainAge,
  normalizeUrlInput
} from './web.mjs';
import { detectLink } from '../../shared/detection/index.mjs';

const MAX_ANALYSIS_CHARS = 60000;

function normalizeText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_ANALYSIS_CHARS);
}

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
// Keep exceptions attached to the claim they qualify in quoted evidence.
const contrast = /;|,\s*(?:but|however|although)\b/i;

function clauses(text) {
  return [...sentences.segment(text)].flatMap(({ segment }) =>
    segment.split(/\n+/).flatMap(line => line.split(contrast)).map(value => value.trim()).filter(Boolean));
}

function negatesMatch(clause, match) {
  const prefix = clause.slice(0, match.index);
  const negation = /\b(?:cannot|can['’]t|do(?:es)?\s+not|will\s+not|may\s+not|won['’]t|never|no longer|not|no)\b(?:\s+[\p{L}'’-]+){0,3}\s*$/iu;
  if (negation.test(prefix)) return true;
  return /\b(?:do(?:es)?|will|may|is|are|can)\s+not\s+(?:required|allowed|eligible|sold|shared|available|offered|provided|permitted)\b|\b(?:does|will)\s+not\s+(?:auto(?:matically)?\s+)?renew\b/i.test(match[0]);
}

function applyRules(text, rules) {
  const candidates = [...new Set(clauses(text))];
  const signals = [];
  for (const { id, title, status, detail, category, weight, patterns, negationPartOfClause } of rules) {
    const globalPatterns = patterns.map(pattern => new RegExp(pattern.source, `${pattern.flags}g`));
    for (const clause of candidates) {
      let accepted;
      for (const pattern of globalPatterns) {
        for (const match of clause.matchAll(pattern)) {
          if (!negationPartOfClause && negatesMatch(clause, match)) continue;
          accepted = match;
          break;
        }
        if (accepted) break;
      }
      if (!accepted) continue;
      // Include nearby qualifiers and preserve the exact wording of short clauses.
      const start = Math.max(0, accepted.index - 55);
      const end = Math.min(clause.length, Math.max(accepted.index + accepted[0].length + 50, 200));
      const evidence = `${start ? '…' : ''}${clause.slice(start, end)}${end < clause.length ? '…' : ''}`;
      signals.push({ id, title, status, detail, evidence, category, weight });
      break;
    }
  }
  return signals;
}

function detectLastUpdated(text) {
  const match =
    /(?:last\s+updated|effective\s+date|date\s+of\s+last\s+revision|last\s+revised|updated)\s*[:\-]?\s*([A-Z][a-z]+\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{4}-\d{2}-\d{2})/i.exec(
      text
    );
  return match ? match[1].trim() : null;
}

function deterministicTakeaways(signals) {
  return signals
    .slice()
    .sort((a, b) => {
      const rank = { bad: 0, warn: 1, good: 2, info: 3 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return b.weight - a.weight;
    })
    .slice(0, 4)
    .map((signal) => {
      return signal.title;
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

function analyzeClauses(rawText, { type, title, rules }) {
  const text = normalizeText(rawText);
  const wordCount = countWords(text);
  const matches = applyRules(text, rules).sort((a, b) =>
    (a.status === 'good') - (b.status === 'good') || b.weight - a.weight);
  const lowCoverage = wordCount < 150 || matches.length < 3;
  const signals = stripInternalFields(matches);
  if (lowCoverage) signals.push({
    id: 'limited-sample', title: 'Limited coverage', status: 'warn', category: 'reliability',
    detail: 'Review the full source for exceptions and clauses that use different wording.', evidence: ''
  });
  const concerns = matches.filter(signal => signal.status !== 'good').length;
  const protections = matches.length - concerns;
  return {
    type, title, score: null, scoreLabel: null,
    verdict: matches.length ? 'Clause findings' : 'Limited evidence',
    confidence: lowCoverage ? 'low' : 'medium',
    summary: matches.length ? `Matched ${matches.length} clause patterns in the supplied text. Read the quoted wording and check related sections for conditions or exceptions.`
      : 'The supplied text had no matches for the clauses this check covers. Review the full document before making a decision.',
    takeaways: deterministicTakeaways(matches), signals,
    metrics: { wordCount, riskCount: concerns, protectionCount: protections,
      categories: categoryCounts(signals), lastUpdated: detectLastUpdated(text), sourceType: 'text' },
    caveat: 'English clause matching is a reading aid. Excerpts can omit exceptions, and the service makes no legal or compliance determination.'
  };
}

export function analyzePrivacyText(text) {
  return analyzeClauses(text, { type: 'privacy', title: 'Privacy policy findings', rules: [...PRIVACY_RULES, ...PRIVACY_GOOD_RULES] });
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
    patterns: [/\b(?:must|shall|will|agree to|required to|exclusively)\b[^.!?]{0,100}\b(?:arbitration|arbitral tribunal)\b/i,
      /\barbitration\b[^.!?]{0,50}\b(?:is required|is mandatory)\b/i]
  },
  {
    id: 'class-waiver',
    title: 'Class-action waiver',
    status: 'bad',
    weight: 12,
    category: 'disputes',
    detail: 'Users may be prevented from joining a class action or jury trial.',
    patterns: [
      /\b(?:waive|waiver of|may not join|may not bring)\b[^.!?]{0,75}\b(?:class[- ]action|jury trial)\b/i,
      /\b(?:no class[- ]actions?|no jury trial)\b/i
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
      /\b(?:will |shall )?(?:(?:automatically|auto[- ]?)\s*renew(?:s|al)?|renew(?:s|al)? automatically|recurring (?:billing|charges?|payments?))\b/i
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
      /\b(refunds? (are|will be) (available|issued|provided)|eligible for a refund|money[- ]back guarantee)\b/i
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
    negationPartOfClause: true,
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

export function analyzeTermsText(text) {
  return analyzeClauses(text, { type: 'terms', title: 'Terms and conditions findings', rules: [...TERMS_RULES, ...TERMS_GOOD_RULES] });
}

const POLICY_LINKS = [
  ['privacy', /\b(?:privacy|datenschutz|privacidad)\b/i],
  ['terms', /\b(?:terms|conditions|eula)\b/i],
  ['contact', /\b(?:contact|support|kontakt)\b/i]
];

export async function analyzeWebsite(rawUrl, { readPage = fetchPage, lookupAge = lookupDomainAge } = {}) {
  const inputUrl = normalizeUrlInput(rawUrl);
  const page = await readPage(inputUrl, { timeout: 12000 });
  const finalUrl = normalizeUrlInput(page.finalUrl);
  const domain = getRegistrableDomain(finalUrl.hostname);
  const https = finalUrl.protocol === 'https:';
  const headers = page.headers || {};
  const mediaType = (page.contentType || '').split(';', 1)[0].trim().toLowerCase();
  const asHtml = mediaType === 'text/html' || mediaType === 'application/xhtml+xml';
  const readable = page.ok && asHtml && !page.binary && !page.bodyUnavailable && Boolean(page.text?.trim());
  const links = readable ? extractLinks(page.text, finalUrl) : [];
  let domainAge = { found: false, reason: 'Page unavailable' };
  if (page.ok) {
    try {
      domainAge = await lookupAge(finalUrl.hostname);
    } catch {
      domainAge = { found: false, reason: 'Registration data unavailable' };
    }
  }
  const signals = [];
  const add = (id, title, status, detail, category, evidence = '') =>
    signals.push({ id, title, status, detail, category, evidence });

  add('status', `HTTP ${page.status}`, page.ok ? 'info' : 'warn',
    page.ok ? 'The requested page responded.' : 'The page returned an error. Content findings are unavailable.', 'availability');
  add('https', https ? 'HTTPS connection' : 'Plain HTTP connection', https ? 'info' : 'bad',
    https ? 'The connection used TLS. This alone provides no information about the operator’s legitimacy.' : 'The connection did not use TLS. Avoid entering sensitive information.',
    'transport', finalUrl.origin);
  if (inputUrl.hostname !== finalUrl.hostname) {
    add('redirect-host', 'Redirect changed host', 'warn', 'Check whether this is the destination you expected.',
      'transport', `${inputUrl.hostname} → ${finalUrl.hostname}`);
  }

  const addresses = inputUrl.href === finalUrl.href ? [finalUrl] : [inputUrl, finalUrl];
  const urlRisk = addresses.map(url => detectLink(url.href));
  for (const [index, result] of urlRisk.entries()) {
    if (result.verdict !== 'high') continue;
    const reasons = result.evidence.filter(signal => signal.severity === 'high' || signal.severity === 'medium');
    add(index ? 'destination-url-risk' : 'submitted-url-risk', 'Suspicious URL structure', 'bad',
      reasons.slice(0, 3).map(signal => signal.title).join('. '), 'url', addresses[index].hostname);
  }

  const policies = {};
  for (const [name, pattern] of POLICY_LINKS) {
    const match = links.find(link => {
      const path = new URL(link.href).pathname;
      return pattern.test(path) || pattern.test(link.label);
    });
    policies[name] = match?.href || null;
    if (match) add(`linked-${name}`, `Possible ${name} page`, 'info',
      'A matching link appeared in the fetched HTML. Its destination and contents were not checked.', 'transparency', match.href);
  }
  if (readable && !page.truncated && !policies.privacy) {
    add('privacy-link', 'Privacy link not found', 'info', 'No matching privacy link appeared in the fetched HTML.', 'transparency');
  }
  if (page.truncated || !readable) add('coverage', 'Limited page coverage', 'warn',
    readable ? 'Only part of the response was read.' : 'This response did not provide readable page content for the checks.', 'reliability');
  if (domainAge.found) {
    add('domain-age', 'Domain registration date', 'info',
      'Registration records describe the domain. They do not verify the identity of the current operator.',
      'registration', domainAge.registeredAt);
  }

  const securityHeaders = {
    hsts: https && /(?:^|;)\s*max-age\s*=\s*[1-9]\d*\b/i.test(headers['strict-transport-security'] || ''),
    csp: Boolean(headers['content-security-policy']),
    xContentTypeOptions: /^nosniff$/i.test(headers['x-content-type-options'] || '')
  };
  if (securityHeaders.hsts || securityHeaders.csp || securityHeaders.xContentTypeOptions) {
    add('response-headers', 'Security directives observed', 'info', 'Browser security directives were present on the response.',
      'hardening', [['HSTS', securityHeaders.hsts], ['CSP', securityHeaders.csp], ['nosniff', securityHeaders.xContentTypeOptions]]
        .filter(([, value]) => value).map(([name]) => name).join(', '));
  }
  const titleMatch = readable ? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(page.text) : null;
  const checks = signals.some(signal => signal.status === 'bad' || signal.id === 'redirect-host');
  return {
    type: 'website', title: 'Website evidence', score: null, scoreLabel: null,
    verdict: checks ? 'Signals to review' : readable ? 'Public signals observed' : 'Limited evidence',
    confidence: readable && !page.truncated ? 'medium' : 'low',
    summary: `Reviewed the public response from ${domain}. ${checks ? 'Review the flagged addresses and connection details.' : 'Verify the operator independently before sharing information.'}`,
    takeaways: signals.filter(signal => signal.status === 'bad' || signal.status === 'warn').slice(0, 4).map(signal => signal.title),
    signals,
    metrics: { domain, finalUrl: finalUrl.href, pageTitle: titleMatch ? htmlToText(titleMatch[1]).slice(0, 140) : null,
      status: page.status, https, redirects: page.redirects, securityHeaders,
      domainAge: domainAge.found ? domainAge : { available: false, reason: domainAge.reason }, links: { ...policies, total: links.length },
      coverage: readable ? (page.truncated ? 'partial' : 'page-response') : 'headers-only', sourceType: 'url' },
    caveat: 'One public response cannot establish trustworthiness. The check does not execute scripts or inspect your browser session.'
  };
}
