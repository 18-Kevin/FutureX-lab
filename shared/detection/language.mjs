/*
 * Lightweight language and text normalisation for the detection engine.
 * No network calls, no external language model.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

const GERMAN_STOPWORDS = [
  'der', 'die', 'das', 'und', 'ist', 'nicht', 'sie', 'wir', 'ihr', 'konto', 'bitte',
  'sofort', 'dringend', 'bestätigen', 'überweisen', 'zahlung', 'paket', 'sendung'
];
const ENGLISH_STOPWORDS = [
  'the', 'and', 'is', 'not', 'you', 'your', 'we', 'our', 'account', 'please',
  'click', 'verify', 'payment', 'package', 'delivery', 'message', 'will'
];

const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

export function normalizeText(raw) {
  return String(raw || '')
    .normalize('NFKC')
    .replace(ZERO_WIDTH, ' ')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectLanguage(raw, { normalized = false } = {}) {
  const text = normalized ? raw : normalizeText(raw);
  if (!text) return 'unknown';

  let devanagari = 0;
  let arabic = 0;
  let latin = 0;
  let otherLetters = 0;
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code >= 0x0900 && code <= 0x097f) devanagari += 1;
    else if (code >= 0x0600 && code <= 0x06ff) arabic += 1;
    else if (/[A-Za-z\u00c0-\u024f]/u.test(character)) latin += 1;
    else if (/\p{L}/u.test(character)) otherLetters += 1;
  }

  const meaningful = devanagari + arabic + latin + otherLetters;
  if (!meaningful) return 'unknown';
  if (devanagari / meaningful > 0.15) return 'hi';
  if (arabic / meaningful > 0.15) return 'ar';
  if (otherLetters > latin) return 'unknown';

  const words = text.toLowerCase().match(/[\p{L}]+/gu) || [];
  let german = 0;
  let english = 0;
  for (const word of words) {
    if (GERMAN_STOPWORDS.includes(word)) german += 1;
    if (ENGLISH_STOPWORDS.includes(word)) english += 1;
  }
  if (/[äöüß]/iu.test(text)) german += 3;
  if (german > english + 1) return 'de';
  if (english > 0) return 'en';
  return 'unknown';
}

export function sentenceSplit(raw) {
  return normalizeText(raw)
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}
