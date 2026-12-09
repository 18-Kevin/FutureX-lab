/*
 * Deterministic URL and domain analysis shared by every FutureX client.
 * This is one evidence source; remote reputation checks are optional and
 * never replace the local rules.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import {
  BRAND_LIST,
  brandForText,
  isOfficialDomain,
  normalizeLookalike,
  registrableDomain
} from './sender.mjs';
import { t } from './i18n.mjs';

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/giu;
const BARE_DOMAIN =
  /\b[a-z0-9](?:[a-z0-9-]{0,62}\.)+(?:com|net|org|io|co|app|dev|xyz|top|zip|mov|click|link|live|support|shop|site|online|info|biz|icu|vip|tk|ml|ga|cf|gq|de|in|uk|us|ca|au|fr|ar|ru|cn|br|es|it|nl|se|no|fi|dk|pl|ch|at|be|ie|nz|za|sg|jp|kr|tr|mx|cl)(?:\/[^\s<>"'`]*)?/giu;

const SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly',
  'shorturl.at', 'rebrand.ly', 'tiny.cc', 'rb.gy', 's.id', 'v.gd', 't.ly'
]);

const SUSPICIOUS_TLDS = new Set([
  'xyz', 'top', 'zip', 'mov', 'click', 'link', 'live', 'support', 'rest', 'cam', 'buzz',
  'gq', 'tk', 'ml', 'cf', 'ga', 'icu', 'vip', 'work', 'fit', 'loan', 'download', 'racing',
  'win', 'bid', 'stream', 'review', 'country', 'kim', 'party', 'science', 'gdn', 'men'
]);

const SENSITIVE_KEYWORDS = [
  'login', 'signin', 'sign-in', 'verify', 'verification', 'secure', 'security', 'account',
  'update', 'password', 'wallet', 'recovery', 'unlock', 'confirm', 'billing', 'invoice',
  'payment', 'refund', 'delivery', 'parcel', 'customs', 'support', 'helpdesk', 'auth'
];

const EXECUTABLE_EXTENSIONS = ['.exe', '.scr', '.bat', '.cmd', '.apk', '.msi', '.vbs', '.js', '.hta', '.iso', '.img'];

const REDIRECT_PARAMS = ['url', 'redirect', 'next', 'target', 'continue', 'return', 'dest', 'destination'];

function cleanUrl(value) {
  let text = String(value || '').trim();
  while (/[),.;!?\]}'"]$/.test(text)) text = text.slice(0, -1);
  if (/^www\./i.test(text)) text = `https://${text}`;
  return text;
}

export function extractUrls(raw) {
  const text = String(raw || '');
  const withoutEmails = text.replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/giu, ' ');
  const found = new Set();
  const keys = new Set();
  const keyFor = (value) =>
    value
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .replace(/\/+$/, '')
      .toLowerCase();
  for (const match of text.matchAll(URL_PATTERN)) {
    const cleaned = cleanUrl(match[0]);
    if (!cleaned) continue;
    const key = keyFor(cleaned);
    if (keys.has(key)) continue;
    keys.add(key);
    found.add(cleaned);
  }
  for (const match of withoutEmails.matchAll(BARE_DOMAIN)) {
    const cleaned = cleanUrl(match[0]);
    if (!cleaned) continue;
    const key = keyFor(cleaned);
    if (keys.has(key)) continue;
    keys.add(key);
    found.add(cleaned);
  }
  return [...found].slice(0, 12);
}

function addFlag(flags, id, titleKey, weight, severity = 'medium', extra = {}) {
  flags.push({ id, titleKey, weight, severity, ...extra });
}

function analyzeFlag(hostname, registrable, url, rawInput) {
  const flags = [];
  const host = hostname.toLowerCase();
  const pathAndQuery = `${url.pathname}${url.search}`.toLowerCase();
  const label = host.split('.')[0] || '';
  const labels = host.split('.');
  const brand = brandForText(host);
  const official = brand ? isOfficialDomain(host, brand) : false;

  if (url.protocol === 'http:') {
    addFlag(flags, 'url-http', 'evidence.urlNoHttps', 8, 'medium');
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    addFlag(flags, 'url-ip', 'evidence.urlIp', 24, 'high');
  }

  if (host.includes('xn--') || /[^\u0000-\u007f]/.test(rawInput)) {
    addFlag(flags, 'url-punycode', 'evidence.urlPunycode', 24, 'high');
  }

  if (url.username || url.password) {
    addFlag(flags, 'url-userinfo', 'evidence.urlUserinfo', 22, 'high');
  }

  if (url.port && !['80', '443'].includes(url.port)) {
    addFlag(flags, 'url-port', 'evidence.urlPort', 8, 'medium', { port: url.port });
  }

  if (SHORTENERS.has(registrable)) {
    addFlag(flags, 'url-shortener', 'evidence.urlShortener', 12, 'medium');
  }

  const tld = host.split('.').pop() || '';
  if (SUSPICIOUS_TLDS.has(tld)) {
    addFlag(flags, 'url-tld', 'evidence.urlTld', 12, 'medium', { tld });
  }

  if (labels.length >= 4) {
    addFlag(flags, 'url-subdomains', 'evidence.urlSubdomains', 6, 'low', {
      count: labels.length - 2
    });
  }

  if (host.length > 34) {
    addFlag(flags, 'url-long-host', 'evidence.urlLongHost', 5, 'low');
  }

  if ((label.match(/-/g) || []).length >= 2) {
    addFlag(flags, 'url-hyphens', 'evidence.urlHyphens', 6, 'low');
  }

  if (/\d/.test(label) && label.length >= 6) {
    addFlag(flags, 'url-digits', 'evidence.urlDigits', 4, 'low');
  }

  const keywords = SENSITIVE_KEYWORDS.filter(
    (keyword) => host.includes(keyword) || pathAndQuery.includes(keyword)
  );
  if (keywords.length && !official) {
    addFlag(flags, 'url-keywords', 'evidence.urlKeywords', Math.min(14, 4 + keywords.length * 3), 'medium', {
      keywords: keywords.slice(0, 4).join(', ')
    });
  }

  if (/%(?:[0-9a-f]{2}){2,}/i.test(rawInput) || /\\/.test(rawInput)) {
    addFlag(flags, 'url-encoding', 'evidence.urlEncoding', 6, 'low');
  }

  for (const parameter of url.searchParams.keys()) {
    if (REDIRECT_PARAMS.includes(parameter.toLowerCase())) {
      addFlag(flags, 'url-redirect', 'evidence.urlRedirect', 7, 'low', { parameter });
      break;
    }
  }

  for (const extension of EXECUTABLE_EXTENSIONS) {
    if (url.pathname.toLowerCase().endsWith(extension)) {
      addFlag(flags, 'url-executable', 'evidence.urlExecutable', 26, 'high', { extension });
      break;
    }
  }

  if (brand && !official) {
    addFlag(flags, 'url-brand', 'evidence.urlBrand', 30, 'high', { brand: brand.name });
  }

  for (const candidate of BRAND_LIST) {
    const officialLabel = candidate.domains[0].split('.')[0];
    if (!label || label === officialLabel) continue;
    const normalizedLabel = normalizeLookalike(label);
    const normalizedOfficial = normalizeLookalike(officialLabel);
    if (normalizedLabel === normalizedOfficial || (label.length > 4 && normalizedLabel.includes(normalizedOfficial))) {
      addFlag(flags, 'url-lookalike', 'evidence.urlLookalike', 28, 'high', {
        brand: candidate.name
      });
      break;
    }
  }

  if (brand && official && (host.includes('login') || host.includes('verify'))) {
    flags.push({
      id: 'url-official-login',
      titleKey: 'evidence.urlOfficialLogin',
      weight: -8,
      severity: 'info'
    });
  }

  return { flags, official, brand: brand?.name || null, registrable };
}

export function analyzeUrl(raw, { locale = 'en' } = {}) {
  const input = cleanUrl(raw);
  if (!input) {
    return {
      url: '',
      valid: false,
      score: 0,
      verdict: 'uncertain',
      evidence: [],
      error: 'Enter a website address.'
    };
  }

  if (/^(?:javascript|data|vbscript|file):/i.test(input)) {
    return {
      url: input,
      valid: false,
      score: 100,
      verdict: 'high',
      evidence: [
        {
          id: 'url-dangerous-scheme',
          category: 'url',
          severity: 'critical',
          weight: 100,
          title: t(locale, 'evidence.urlDangerousScheme'),
          detail: t(locale, 'detail.urlDangerousScheme')
        }
      ],
      error: ''
    };
  }

  let url;
  try {
    url = new URL(input);
  } catch {
    return {
      url: input,
      valid: false,
      score: 20,
      verdict: 'uncertain',
      evidence: [
        {
          id: 'url-invalid',
          category: 'url',
          severity: 'medium',
          weight: 20,
          title: t(locale, 'evidence.urlInvalid'),
          detail: t(locale, 'detail.urlInvalid')
        }
      ],
      error: 'This is not a valid http(s) address.'
    };
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    return {
      url: input,
      valid: false,
      score: 80,
      verdict: 'high',
      evidence: [
        {
          id: 'url-scheme',
          category: 'url',
          severity: 'high',
          weight: 80,
          title: t(locale, 'evidence.urlDangerousScheme'),
          detail: t(locale, 'detail.urlDangerousScheme')
        }
      ],
      error: ''
    };
  }

  const registrable = registrableDomain(url.hostname);
  const { flags, official, brand } = analyzeFlag(url.hostname, registrable, url, input);
  const total = Math.min(100, flags.filter((flag) => flag.weight > 0).reduce((sum, flag) => sum + flag.weight, 0));
  const verdict = total >= 55 ? 'high' : total >= 25 ? 'uncertain' : 'low';

  const evidence = flags
    .filter((flag) => flag.weight >= 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 8)
    .map((flag) => {
      const title = t(locale, flag.titleKey, flag);
      return {
        id: flag.id,
        category: 'url',
        severity: flag.severity,
        weight: flag.weight,
        title,
        detail: t(locale, 'detail.urlFlag', { url: url.hostname, factor: title }),
        titleKey: flag.titleKey
      };
    });

  return {
    url: url.toString(),
    hostname: url.hostname,
    registrableDomain: registrable,
    valid: true,
    score: total,
    verdict,
    evidence,
    official,
    brand,
    https: url.protocol === 'https:'
  };
}

export function analyzeUrls(raw, { locale = 'en' } = {}) {
  const urls = extractUrls(raw);
  const results = urls.map((url) => analyzeUrl(url, { locale }));
  const worst = results.reduce(
    (current, result) => (result.score > (current?.score || 0) ? result : current),
    null
  );
  return { urls: results, worst, count: results.length };
}
