/*
 * Email sender-authentication analysis. Works on pasted raw headers only and
 * never contacts the sender's mail infrastructure.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

export const BRANDS = [
  { name: 'Microsoft', domains: ['microsoft.com', 'live.com', 'outlook.com', 'office.com'] },
  { name: 'Apple', domains: ['apple.com', 'icloud.com'] },
  { name: 'Amazon', domains: ['amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.in'] },
  { name: 'PayPal', domains: ['paypal.com', 'paypal.me'] },
  { name: 'Google', domains: ['google.com', 'gmail.com'] },
  { name: 'Netflix', domains: ['netflix.com'] },
  { name: 'DHL', domains: ['dhl.com', 'dhl.de'] },
  { name: 'FedEx', domains: ['fedex.com'] },
  { name: 'UPS', domains: ['ups.com'] },
  { name: 'Chase', domains: ['chase.com'] },
  { name: 'Bank of America', domains: ['bankofamerica.com'] },
  { name: 'Wells Fargo', domains: ['wellsfargo.com'] },
  { name: 'HSBC', domains: ['hsbc.com', 'hsbc.co.uk'] },
  { name: 'WhatsApp', domains: ['whatsapp.com'] },
  { name: 'Instagram', domains: ['instagram.com'] },
  { name: 'Facebook', domains: ['facebook.com', 'fb.com'] },
  { name: 'IRS', domains: ['irs.gov'] },
  { name: 'HMRC', domains: ['gov.uk'] }
];

export const BRAND_LIST = BRANDS;

const FREEMAIL = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com',
  'icloud.com', 'aol.com', 'protonmail.com', 'proton.me', 'gmx.com', 'mail.com',
  'yandex.com', 'zoho.com'
]);

const MULTI_LABEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'co.in', 'net.in', 'org.in', 'com.au',
  'net.au', 'org.au', 'co.nz', 'com.br', 'com.mx', 'co.jp', 'co.kr', 'com.sg',
  'com.tr', 'com.ua', 'co.za'
]);

const HOMOGLYPHS = new Map([
  ['0', 'o'], ['1', 'l'], ['3', 'e'], ['4', 'a'], ['5', 's'], ['7', 't'],
  ['@', 'a'], ['$', 's'], ['!', 'i']
]);

export function parseAddress(value) {
  const text = String(value || '').trim();
  if (!text) return { display: '', address: '', domain: '' };
  const angle = text.match(/^(.*?)<([^>]+)>/);
  const display = angle ? angle[1].trim().replace(/^["']|["']$/g, '').trim() : '';
  const address = (angle ? angle[2] : text).trim().split(/\s+/)[0].replace(/[;,]+$/, '');
  const at = address.lastIndexOf('@');
  const domain = at === -1 ? '' : address.slice(at + 1).toLowerCase().replace(/[.>]+$/, '');
  return { display, address: address.toLowerCase(), domain };
}

export function registrableDomain(hostname) {
  const labels = String(hostname || '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const suffix = labels.slice(-2).join('.');
  if (MULTI_LABEL_SUFFIXES.has(suffix)) return labels.slice(-3).join('.');
  return suffix;
}

export function normalizeLookalike(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/[013457@$!]/g, (character) => HOMOGLYPHS.get(character) || character)
    .replace(/[^a-z0-9]/g, '');
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 0; i < a.length; i += 1) {
    let last = i;
    previous[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const current = previous[j + 1];
      const cost = a[i] === b[j] ? 0 : 1;
      previous[j + 1] = Math.min(previous[j + 1] + 1, previous[j] + 1, last + cost);
      last = current;
    }
  }
  return previous[b.length];
}

export function brandForText(value) {
  const text = String(value || '').toLowerCase();
  return BRANDS.find((brand) => text.includes(brand.name.toLowerCase())) || null;
}

export function isOfficialDomain(domain, brand) {
  if (!brand) return false;
  const registrable = registrableDomain(domain);
  return brand.domains.some(
    (official) => registrable === official || registrable.endsWith(`.${official}`)
  );
}

function extractHeader(source, name) {
  const lines = String(source || '').split(/\r?\n/);
  const collected = [];
  let active = false;
  for (const line of lines) {
    if (/^\s/.test(line) && active) {
      collected.push(line.trim());
      continue;
    }
    active = false;
    const match = line.match(new RegExp(`^${name}\\s*:\\s*(.*)$`, 'i'));
    if (match) {
      collected.push(match[1].trim());
      active = true;
    }
  }
  return collected.join(' ').trim();
}

function authResult(source, mechanism) {
  const results = extractHeader(source, 'Authentication-Results');
  const spf = extractHeader(source, 'Received-SPF');
  const haystack = `${results} ${spf}`.toLowerCase();
  const match =
    haystack.match(new RegExp(`\\b${mechanism}\\s*=\\s*(pass|fail|softfail|neutral|none|temperror|permerror)`)) ||
    haystack.match(new RegExp(`\\b${mechanism}\\s*:\\s*(pass|fail|softfail|neutral|none|temperror|permerror)`));
  return match ? match[1] : '';
}

/**
 * Returns structured sender evidence. Missing headers are not treated as a
 * failure; they simply reduce confidence in the sender dimension.
 */
export function analyzeSender(raw, { legacyAuthCredit = false } = {}) {
  const fromHeader = extractHeader(raw, 'From');
  const replyToHeader = extractHeader(raw, 'Reply-To');
  const returnPathHeader = extractHeader(raw, 'Return-Path');
  const from = parseAddress(fromHeader);
  const replyTo = parseAddress(replyToHeader);
  const returnPath = parseAddress(returnPathHeader);
  const present = Boolean(from.address);
  const evidence = [];
  const notes = [];
  let score = 0;

  if (!present) {
    return {
      present: false,
      score: 0,
      from,
      replyTo,
      returnPath,
      auth: {},
      evidence,
      notes: ['No From header found; sender checks were not applied.']
    };
  }

  const auth = {
    spf: authResult(raw, 'spf'),
    dkim: authResult(raw, 'dkim'),
    dmarc: authResult(raw, 'dmarc')
  };
  const authValues = Object.entries(auth).filter(([, value]) => value);
  const failures = authValues.filter(([, value]) => ['fail', 'softfail', 'permerror'].includes(value));
  const passes = authValues.filter(([, value]) => value === 'pass');

  if (failures.length) {
    score += 28;
    evidence.push({
      id: 'sender-auth-fail',
      category: 'sender',
      severity: 'high',
      weight: 28,
      titleKey: 'evidence.authFail',
      detailKey: 'detail.authFail',
      detailVars: { mechanisms: failures.map(([name, value]) => `${name.toUpperCase()}=${value}`).join(', ') }
    });
  } else if (passes.length === authValues.length && authValues.length > 0) {
    evidence.push({
      id: 'sender-auth-pass',
      category: 'authentication',
      severity: 'info',
      weight: legacyAuthCredit ? -6 : 0,
      titleKey: legacyAuthCredit ? 'evidence.authPass' : 'evidence.authClaim',
      detailKey: legacyAuthCredit ? 'detail.authPass' : 'detail.authClaim',
      detailVars: { mechanisms: passes.map(([name]) => name.toUpperCase()).join(', ') }
    });
    if (legacyAuthCredit) score -= 6;
  } else {
    notes.push('Sender authentication results were incomplete or absent.');
  }

  if (replyTo.domain && replyTo.domain !== from.domain) {
    score += 24;
    evidence.push({
      id: 'sender-reply-to',
      category: 'sender',
      severity: 'high',
      weight: 24,
      titleKey: 'evidence.replyToMismatch',
      detailKey: 'detail.replyToMismatch',
      detailVars: { from: from.domain, replyTo: replyTo.domain }
    });
  }

  if (returnPath.domain && returnPath.domain !== from.domain) {
    score += 8;
    evidence.push({
      id: 'sender-return-path',
      category: 'sender',
      severity: 'medium',
      weight: 8,
      titleKey: 'evidence.returnPathMismatch',
      detailKey: 'detail.returnPathMismatch',
      detailVars: { from: from.domain, returnPath: returnPath.domain }
    });
  }

  const brand = brandForText(from.display);
  if (brand && !isOfficialDomain(from.domain, brand)) {
    score += 30;
    evidence.push({
      id: 'sender-display-brand',
      category: 'impersonation',
      severity: 'high',
      weight: 30,
      titleKey: 'evidence.displayBrandMismatch',
      detailKey: 'detail.displayBrandMismatch',
      detailVars: { brand: brand.name, domain: from.domain }
    });
  }

  if (brand && FREEMAIL.has(registrableDomain(from.domain))) {
    score += 10;
    evidence.push({
      id: 'sender-freemail-brand',
      category: 'sender',
      severity: 'medium',
      weight: 10,
      titleKey: 'evidence.freemailBrand',
      detailKey: 'detail.freemailBrand',
      detailVars: { brand: brand.name, domain: from.domain }
    });
  }

  const fromLabel = from.domain.split('.')[0] || '';
  for (const candidate of BRANDS) {
    if (candidate.name === brand?.name) continue;
    const officialLabel = candidate.domains[0].split('.')[0];
    if (!fromLabel || fromLabel === officialLabel) continue;
    if (
      normalizeLookalike(fromLabel) === normalizeLookalike(officialLabel) ||
      (fromLabel.length > 4 && levenshtein(fromLabel, officialLabel) === 1)
    ) {
      score += 26;
      evidence.push({
        id: 'sender-lookalike-domain',
        category: 'sender',
        severity: 'high',
        weight: 26,
        titleKey: 'evidence.lookalikeSender',
        detailKey: 'detail.lookalikeSender',
        detailVars: { domain: from.domain, brand: candidate.name }
      });
      break;
    }
  }

  return {
    present: true,
    score: Math.max(0, Math.min(100, score)),
    from,
    replyTo,
    returnPath,
    auth,
    evidence,
    notes
  };
}
