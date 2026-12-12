/* Offline channel routing and evidence collection. Copyright (c) 2026 FutureX Lab. */
import { detectLanguage, normalizeText } from './language.mjs';
import { analyzeTextRules } from './textRules.mjs';
import { analyzeSender, registrableDomain } from './sender.mjs';
import { analyzeUrls } from './url.mjs';
import { normalizeLocale } from './i18n.mjs';

const HEADER = /^([a-z][a-z0-9-]*):[ \t]*(.*)$/i;
const EMAIL_HEADERS = new Set(['from', 'to', 'subject', 'reply-to', 'received', 'return-path', 'authentication-results', 'received-spf', 'mime-version', 'content-type', 'date', 'message-id']);
const SENDER_HEADERS = new Set(['from', 'reply-to', 'received', 'return-path', 'authentication-results', 'message-id']);
const ROMAN_HINDI = /\b(?:aap|aapka|aapke|apna|apne|aaj|abhi|jaldi|karo|karein|kijiye|kiye|hai|hain|kripya|bheje|bhejo|nahi|milega|hoga|yahan|khata|turant|rashi)\b/gi;

export function parseMessageChannel(raw, requested) {
  const source = String(raw ?? '').slice(0, 20000).replace(/\r\n?/g, '\n');
  const lines = source.trimStart().split('\n');
  const headers = new Map();
  let last;
  let boundary = 0;
  for (const line of lines) {
    const header = line.match(HEADER);
    if (header) {
      last = header[1].toLowerCase();
      if (EMAIL_HEADERS.has(last)) headers.set(last, header[2]);
    } else if (last && /^\s+\S/.test(line)) {
      if (headers.has(last)) headers.set(last, `${headers.get(last)} ${line.trim()}`);
    } else break;
    boundary++;
  }
  const emailHeader = (headers.has('from') && /@/.test(headers.get('from'))) ||
    (headers.size >= 2 && [...headers.keys()].some(header => SENDER_HEADERS.has(header))) ||
    (headers.has('subject') && lines[boundary] === '');
  const email = emailHeader || requested === 'email';
  const hasHeaderBlock = email && (emailHeader || headers.has('subject'));
  const headerSource = hasHeaderBlock ? lines.slice(0, boundary).join('\n') : '';
  const body = hasHeaderBlock ? lines.slice(boundary).join('\n') : source;
  const text = normalizeText(`${hasHeaderBlock ? headers.get('subject') || '' : ''} ${body}`);
  return { text, headerSource, channel: email ? 'email' : 'sms', route: emailHeader ? 'email-headers' : requested === 'email' ? 'declared' : 'message-text' };
}

function messageLanguage(text, requested) {
  const automatic = detectLanguage(text, { normalized: true });
  const romanHindi = new Set(text.toLowerCase().match(ROMAN_HINDI) || []).size;
  const nativeWords = text.match(/[\p{Script=Devanagari}][\p{Script=Devanagari}\p{M}]*/gu)?.length || 0;
  const latinWords = text.match(/\b[a-z]{2,}\b/gi)?.length || 0;
  if (romanHindi >= 2 || nativeWords >= 2 && latinWords >= 3) return { language: 'mixed', ruleLanguage: 'hi' };
  if (nativeWords || automatic === 'hi' || automatic === 'ar' || automatic === 'de') {
    const language = nativeWords ? 'hi' : automatic;
    return { language, ruleLanguage: language };
  }
  const nonLatinLetters = text.match(/[\p{L}&&\P{Script=Latin}]/gv)?.length || 0;
  const inferred = automatic === 'en' && nonLatinLetters >= 4 ? 'mixed' : automatic;
  const language = requested && requested !== 'auto' && requested !== 'en' ? requested : inferred;
  return { language, ruleLanguage: language };
}

export function collectMessageSignals(raw, { language: requested, locale: preferred, channel } = {}) {
  const parsed = parseMessageChannel(raw, channel);
  const { text } = parsed;
  const { language, ruleLanguage } = messageLanguage(text, requested);
  const locale = normalizeLocale(preferred || language);
  const words = text ? text.split(' ').length : 0;
  const rules = analyzeTextRules(text, { language: ruleLanguage, locale, normalized: true, contextual: words <= 120 });
  const sender = analyzeSender(parsed.headerSource);
  const urls = analyzeUrls(text, { locale });
  const baseDomain = sender.from?.domain && registrableDomain(sender.from.domain);
  const otherLink = Boolean(baseDomain && urls.urls.some(link => link.registrableDomain && link.registrableDomain !== baseDomain));
  const strongUrl = Boolean(urls.worst?.evidence.some(item => ['url-brand', 'url-scheme'].includes(item.id))) && urls.worst.score >= 70;
  const warning = strongUrl || sender.score >= 70;
  return { ...parsed, words, language, locale, rules, sender, urls, otherLink, warning };
}
