import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { addAbortListener } from 'node:events';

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
  const [a, b, c] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2))) ||
    (a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateAddress(address) {
  const value = String(address).toLowerCase();
  if (net.isIPv4(value)) return isPrivateIPv4(value);
  if (!net.isIPv6(value)) return true;

  // Use globally routable unicast addresses and exclude transition and documentation ranges.
  return !/^[23][a-f0-9]{3}:/i.test(value) ||
    /^(?:2001:(?:0{0,4}:|0?db8:)|2002:|3fff:)/i.test(value);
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
  const standardPort = url.protocol === 'https:' ? '443' : '80';
  if (url.port && url.port !== standardPort) {
    throw new WebError('Only standard HTTP and HTTPS ports can be checked.', 'UNSUPPORTED_PORT', 400);
  }
  url.hash = '';
  return url;
}

async function publicDestination(input, signal) {
  const url = normalizeUrlInput(input);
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
    return { url, records: [{ address: hostname, family: net.isIP(hostname) }] };
  }

  let records;
  let abortListener;
  try {
    signal.throwIfAborted();
    const expired = new Promise((_, reject) => {
      abortListener = addAbortListener(signal, () => reject(signal.reason));
    });
    records = await Promise.race([dns.lookup(hostname, { all: true, verbatim: true }), expired]);
  } catch {
    if (signal.aborted) throw new WebError('The site took too long to respond.', 'FETCH_FAILED');
    throw new WebError(`Could not resolve the domain "${hostname}".`, 'DNS_FAILED', 422);
  } finally {
    abortListener?.[Symbol.dispose]();
  }

  if (!records.length || records.some((record) => isPrivateAddress(record.address))) {
    throw new WebError('That domain resolves to a private or reserved address.', 'PRIVATE_IP', 400);
  }

  return { url, records };
}

function pinnedRequest({ url, records }, headers, signal) {
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const request = transport.get(url, {
      headers, signal, agent: false,
      // The request can only use the previously checked addresses for this hop.
      lookup: (_host, options, done) => options.all
        ? done(null, records)
        : done(null, records[0].address, records[0].family)
    }, response => {
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(response.headers)) {
        if (typeof value === 'string') responseHeaders.set(name, value);
      }
      resolve({ status: response.statusCode, ok: response.statusCode >= 200 && response.statusCode < 300,
        headers: responseHeaders, body: Readable.toWeb(response) });
    });
    request.on('error', reject);
  });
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
    if (value.length > remaining) {
      if (remaining > 0) chunks.push(value.subarray(0, remaining));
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
  const signal = AbortSignal.timeout(timeout);
  let destination = await publicDestination(rawUrl, signal);
  const chain = [destination.url.href];
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const current = destination.url;
    let response;
    try {
      response = await pinnedRequest(destination, {
        'User-Agent': 'FutureXLab/3.1 Website Evidence',
        Accept: accept, 'Accept-Language': 'en-US,en;q=0.8', 'Accept-Encoding': 'identity'
      }, signal);
    } catch {
      throw new WebError(signal.aborted ? 'The site took too long to respond.' : 'The site could not be reached.', 'FETCH_FAILED');
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body.cancel().catch(() => {});
      const location = response.headers.get('location');
      if (!location) throw new WebError('The site returned a redirect without a destination.', 'BAD_REDIRECT');
      if (hop === MAX_REDIRECTS) throw new WebError('The site redirected too many times.', 'TOO_MANY_REDIRECTS');
      let next;
      try { next = new URL(location, current); } catch {
        throw new WebError('The site returned an invalid redirect destination.', 'BAD_REDIRECT');
      }
      destination = await publicDestination(next, signal);
      chain.push(destination.url.href);
      continue;
    }

    const contentType = response.headers.get('content-type') || '';
    const headers = Object.fromEntries(response.headers.entries());
    const encoding = response.headers.get('content-encoding') || 'identity';
    const binary = encoding !== 'identity' || Boolean(contentType && !/text\/|html|xml|json|javascript|x-www-form-urlencoded/i.test(contentType));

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
      truncated: false,
      unavailable: true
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
      bodyUnavailable: Boolean(body.unavailable),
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
    if (!href) continue;
    try {
      const url = new URL(href, baseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
      links.push({ href: url.href, label });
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
  if (!domain || net.isIP(String(hostname).replace(/^\[|\]$/g, ''))) return { found: false, domain, reason: 'invalid-domain' };

  try {
    const response = await fetchPage(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      accept: 'application/rdap+json, application/json', timeout: 3500, maxBytes: 256000
    });
    if (!response.ok || response.binary || response.truncated) {
      return { found: false, domain, reason: `rdap-${response.status}` };
    }

    const data = JSON.parse(response.text);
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
