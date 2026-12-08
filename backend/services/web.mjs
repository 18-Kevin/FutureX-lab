import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_BYTES = 2_500_000;
const MAX_REDIRECTS = 4;
const DEFAULT_TIMEOUT = 12000;

const MULTI_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'co.nz',
  'co.in', 'co.jp', 'co.kr', 'co.za', 'com.br', 'com.mx', 'com.tr', 'com.sg',
  'com.hk', 'com.tw', 'com.cn', 'com.ar', 'com.co', 'com.pk', 'com.ng', 'co.id'
]);

export class WebError extends Error {
  constructor(message, code = 'WEB_ERROR', status = 422) {
    super(message);
    this.name = 'WebError';
    this.code = code;
    this.status = status;
  }
}

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateAddress(address) {
  const value = String(address).toLowerCase();
  if (net.isIPv4(value)) return isPrivateIPv4(value);
  if (!net.isIPv6(value)) return true;

  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);

  return (
    value === '::' ||
    value === '::1' ||
    value.startsWith('fc') ||
    value.startsWith('fd') ||
    value.startsWith('fe80') ||
    value.startsWith('ff') ||
    value.startsWith('2001:db8')
  );
}

export function normalizeUrlInput(raw) {
  const value = String(raw || '').trim();
  if (!value) throw new WebError('Enter a website address or URL.', 'EMPTY_URL', 400);
  if (value.length > 2048) throw new WebError('That URL is too long.', 'URL_TOO_LONG', 400);

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new WebError('That does not look like a valid URL.', 'INVALID_URL', 400);
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new WebError('Only http:// and https:// addresses are supported.', 'UNSUPPORTED_PROTOCOL', 400);
  }
  if (url.username || url.password) {
    throw new WebError('URLs with embedded credentials are not allowed.', 'URL_CREDENTIALS', 400);
  }
  return url;
}

export async function assertPublicHttpUrl(input) {
  const url = input instanceof URL ? input : normalizeUrlInput(input);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home.arpa') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new WebError('That address is not publicly accessible.', 'PRIVATE_HOST', 400);
  }

  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) {
      throw new WebError('Private or reserved IP addresses are not allowed.', 'PRIVATE_IP', 400);
    }
    return url;
  }

  let records;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new WebError(`Could not resolve the domain "${hostname}".`, 'DNS_FAILED', 422);
  }

  if (!records.length || records.some((record) => isPrivateAddress(record.address))) {
    throw new WebError('That domain resolves to a private or reserved address.', 'PRIVATE_IP', 400);
  }

  return url;
}

function getCharset(contentType) {
  const match = /charset=([^;\s]+)/i.exec(contentType || '');
  return match ? match[1].replace(/["']/g, '') : 'utf-8';
}

async function readLimitedBody(response, maxBytes = MAX_BYTES) {
  if (!response.body) return { text: '', bytes: 0, truncated: false };

  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  let truncated = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value?.length) continue;

    const remaining = maxBytes - bytes;
    if (value.length >= remaining) {
      chunks.push(value.subarray(0, remaining));
      bytes += remaining;
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
    bytes += value.length;
  }

  const buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  const charset = getCharset(response.headers.get('content-type'));
  let text;
  try {
    text = new TextDecoder(charset).decode(buffer);
  } catch {
    text = new TextDecoder('utf-8').decode(buffer);
  }
  return { text, bytes, truncated };
}

export async function fetchPage(rawUrl, options = {}) {
  const {
    timeout = DEFAULT_TIMEOUT,
    maxBytes = MAX_BYTES,
    accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5'
  } = options;

  const started = Date.now();
  let current = await assertPublicHttpUrl(rawUrl);
  const chain = [current.toString()];

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response;
    try {
      response = await fetch(current, {
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; FutureXLab/2.0; +https://futurexlab.example) TrustAnalyzer',
          Accept: accept,
          'Accept-Language': 'en-US,en;q=0.8'
        },
        signal: AbortSignal.timeout(timeout)
      });
    } catch (error) {
      const message =
        error.name === 'TimeoutError' || error.name === 'AbortError'
          ? 'The site took too long to respond.'
          : 'The site could not be reached.';
      throw new WebError(message, 'FETCH_FAILED', 422);
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        throw new WebError('The site returned a redirect without a destination.', 'BAD_REDIRECT', 422);
      }
      const next = new URL(location, current);
      current = await assertPublicHttpUrl(next);
      chain.push(current.toString());
      if (hop === MAX_REDIRECTS) {
        throw new WebError('The site redirected too many times.', 'TOO_MANY_REDIRECTS', 422);
      }
      continue;
    }

    const contentType = response.headers.get('content-type') || '';
    const headers = Object.fromEntries(response.headers.entries());
    const binary =
      contentType &&
      !/text\/|html|xml|json|javascript|x-www-form-urlencoded/i.test(contentType);

    if (binary) {
      await response.body?.cancel().catch(() => {});
      return {
        url: rawUrl,
        finalUrl: current.toString(),
        redirects: chain.slice(1),
        status: response.status,
        ok: response.ok,
        headers,
        contentType,
        text: '',
        bytes: 0,
        truncated: false,
        binary: true,
        elapsedMs: Date.now() - started
      };
    }

    const body = await readLimitedBody(response, maxBytes).catch(() => ({
      text: '',
      bytes: 0,
      truncated: false
    }));

    return {
      url: rawUrl,
      finalUrl: current.toString(),
      redirects: chain.slice(1),
      status: response.status,
      ok: response.ok,
      headers,
      contentType,
      text: body.text,
      bytes: body.bytes,
      truncated: body.truncated,
      binary: false,
      elapsedMs: Date.now() - started
    };
  }

  throw new WebError('The site redirected too many times.', 'TOO_MANY_REDIRECTS', 422);
}

export function decodeHtmlEntities(text) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '-',
    mdash: '-',
    rsquo: "'",
    lsquo: "'",
    rdquo: '"',
    ldquo: '"',
    hellip: '...',
    copy: '(c)',
    reg: '(r)',
    trade: '(tm)',
    euro: 'EUR',
    pound: 'GBP'
  };

  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return ' ';
      }
    })
    .replace(/&#(\d+);/g, (_, num) => {
      try {
        return String.fromCodePoint(parseInt(num, 10));
      } catch {
        return ' ';
      }
    })
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}

export function htmlToText(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .replace(/^\s+|\s+$/g, '');
}

export function extractLinks(html, baseUrl) {
  const links = [];
  const regex = /<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = regex.exec(String(html || ''))) && links.length < 500) {
    const href = decodeHtmlEntities(match[1]).trim();
    const label = htmlToText(match[2]).replace(/\s+/g, ' ').trim();
    if (!href || /^(javascript|mailto|tel|data):/i.test(href)) continue;
    try {
      links.push({ href: new URL(href, baseUrl).toString(), label });
    } catch {
      /* ignore malformed links */
    }
  }
  return links;
}

export function getRegistrableDomain(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host || net.isIP(host)) return host;
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_TLDS.has(lastTwo)) return parts.slice(-3).join('.');
  return lastTwo;
}

function parseRegistrar(entities) {
  if (!Array.isArray(entities)) return null;
  for (const entity of entities) {
    if (!Array.isArray(entity.roles) || !entity.roles.includes('registrar')) continue;
    const vcard = entity.vcardArray?.[1];
    if (!Array.isArray(vcard)) continue;
    const fn = vcard.find((entry) => Array.isArray(entry) && entry[0] === 'fn');
    if (fn && typeof fn[3] === 'string') return fn[3];
  }
  return null;
}

export async function lookupDomainAge(hostname) {
  const domain = getRegistrableDomain(hostname);
  if (!domain) return { found: false, domain, reason: 'invalid-domain' };

  try {
    const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: { Accept: 'application/rdap+json, application/json' },
      redirect: 'follow',
      signal: AbortSignal.timeout(9000)
    });

    if (!response.ok) {
      return { found: false, domain, reason: `rdap-${response.status}` };
    }

    const data = await response.json();
    const events = Array.isArray(data.events) ? data.events : [];
    const registration = events.find(
      (event) => String(event.eventAction || '').toLowerCase() === 'registration'
    );
    const registeredAt = registration?.eventDate ? new Date(registration.eventDate) : null;

    if (!registeredAt || Number.isNaN(registeredAt.getTime())) {
      return { found: false, domain, reason: 'no-registration-date' };
    }

    const ageDays = Math.max(0, Math.floor((Date.now() - registeredAt.getTime()) / 86400000));
    return {
      found: true,
      domain,
      registeredAt: registeredAt.toISOString(),
      ageDays,
      ageYears: Math.round((ageDays / 365.25) * 10) / 10,
      registrar: parseRegistrar(data.entities),
      status: Array.isArray(data.status) ? data.status.slice(0, 8) : []
    };
  } catch {
    return { found: false, domain, reason: 'rdap-unavailable' };
  }
}

export function isUrlLike(value) {
  const text = String(value || '').trim();
  if (!text || /\s/.test(text)) return false;
  if (/^https?:\/\//i.test(text)) return true;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?:\/[^\s]*)?$/i.test(
    text
  );
}

export function countWords(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}
