/*
 * Optional URL reputation enrichment using Google Safe Browsing. It is only
 * called when the signed-in user explicitly consents to sharing the extracted
 * link URLs. Messages, headers and file contents are never sent.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

const ENDPOINT = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';
const PROVIDER = 'Google Safe Browsing';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 500;
const MAX_URLS = 5;

const cache = new Map();

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value) {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function threatIntelStatus() {
  return {
    provider: PROVIDER,
    configured: Boolean(process.env.GOOGLE_SAFE_BROWSING_KEY),
    consentRequired: true
  };
}

/**
 * Looks up up to five http(s) URLs. Returns a structured, non-throwing result.
 *
 * @param {string[]} urls
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} options
 */
export async function lookupUrls(urls, { fetchImpl = fetch, timeoutMs = 7000 } = {}) {
  const key = process.env.GOOGLE_SAFE_BROWSING_KEY;
  if (!key) {
    return {
      provider: PROVIDER,
      configured: false,
      checked: false,
      matches: [],
      error: 'not-configured'
    };
  }

  const candidates = [...new Set(
    (Array.isArray(urls) ? urls : [])
      .filter((url) => /^https?:\/\//i.test(String(url)))
      .map((url) => String(url).slice(0, 2048))
  )].slice(0, MAX_URLS);

  if (!candidates.length) {
    return { provider: PROVIDER, configured: true, checked: false, matches: [], error: 'no-urls' };
  }

  const cached = candidates.map((url) => [url, cacheGet(url)]);
  const missing = cached.filter(([, value]) => !value).map(([url]) => url);
  const results = new Map(cached.filter(([, value]) => value));

  if (missing.length) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${ENDPOINT}?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          client: { clientId: 'futurex-lab', clientVersion: '2.0.0' },
          threatInfo: {
            threatTypes: [
              'MALWARE',
              'SOCIAL_ENGINEERING',
              'UNWANTED_SOFTWARE',
              'POTENTIALLY_HARMFUL_APPLICATION'
            ],
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: missing.map((url) => ({ url }))
          }
        })
      });

      if (response.status === 204) {
        for (const url of missing) cacheSet(url, []);
        return { provider: PROVIDER, configured: true, checked: true, matches: [], error: null };
      }

      if (!response.ok) {
        return {
          provider: PROVIDER,
          configured: true,
          checked: false,
          matches: [],
          error: `provider-http-${response.status}`
        };
      }

      const data = await response.json().catch(() => ({}));
      const byUrl = new Map(missing.map((url) => [url, []]));
      for (const match of Array.isArray(data.matches) ? data.matches : []) {
        const url = match?.threat?.url;
        if (!url || !byUrl.has(url)) continue;
        byUrl.get(url).push(...(Array.isArray(match.threatTypes) ? match.threatTypes : []));
      }
      for (const [url, threats] of byUrl) cacheSet(url, [...new Set(threats)]);
      for (const [url, threats] of byUrl) results.set(url, threats);
    } catch (error) {
      return {
        provider: PROVIDER,
        configured: true,
        checked: false,
        matches: [],
        error: error?.name === 'AbortError' ? 'timeout' : 'network-error'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  const matches = [];
  for (const [url, threats] of results) {
    if (threats?.length) matches.push({ url, threats });
  }
  return { provider: PROVIDER, configured: true, checked: true, matches, error: null };
}

export function clearThreatIntelCache() {
  cache.clear();
}
