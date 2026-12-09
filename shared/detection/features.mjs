/*
 * Shared feature extraction for the FutureX scam-language classifier.
 * The exact same functions are used by training and runtime inference.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

export const HASH_BUCKETS = 32768;
export const MAX_MODEL_TOKENS = 4000;

const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"']+/giu;
const EMAIL_PATTERN = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/giu;
const PHONE_PATTERN = /\+?\d[\d\s().-]{6,}\d/g;
const TOKEN_PATTERN = /[\p{L}\p{N}]+(?:['\u2019][\p{L}]+)?/gu;

const CURRENCY_WORDS = new Map([
  ['$', ' dollar '],
  ['\u20ac', ' euro '],
  ['\u00a3', ' pound '],
  ['\u20b9', ' rupee '],
  ['\u20a9', ' won '],
  ['\u00a5', ' yen ']
]);

export function normalizeForModel(raw) {
  let text = String(raw || '').normalize('NFKC').replace(ZERO_WIDTH, ' ');
  for (const [symbol, word] of CURRENCY_WORDS) {
    text = text.split(symbol).join(word);
  }
  return text
    .replace(URL_PATTERN, ' urltoken ')
    .replace(EMAIL_PATTERN, ' emailtoken ')
    .replace(PHONE_PATTERN, (match) => (/^\+?\d[\d\s().-]{6,}\d$/.test(match) ? ' phonetoken ' : match))
    .toLowerCase();
}

export function tokenize(raw) {
  const text = normalizeForModel(raw);
  const tokens = text.match(TOKEN_PATTERN) || [];
  if (tokens.length > MAX_MODEL_TOKENS) tokens.length = MAX_MODEL_TOKENS;
  return tokens;
}

export function hashFeature(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % HASH_BUCKETS;
}

/**
 * Returns a sparse, L2-normalised feature vector as [[bucket, value], ...].
 * Unigrams and bigrams are hashed into the same space.
 */
export function vectorize(raw) {
  const tokens = tokenize(raw);
  const counts = new Map();

  for (let index = 0; index < tokens.length; index += 1) {
    const unigram = `u:${tokens[index]}`;
    counts.set(hashFeature(unigram), (counts.get(hashFeature(unigram)) || 0) + 1);
    if (index + 1 < tokens.length) {
      const bigram = `b:${tokens[index]}_${tokens[index + 1]}`;
      counts.set(hashFeature(bigram), (counts.get(hashFeature(bigram)) || 0) + 1);
    }
  }

  let norm = 0;
  for (const value of counts.values()) norm += value * value;
  norm = Math.sqrt(norm) || 1;

  return [...counts.entries()].map(([bucket, value]) => [bucket, value / norm]);
}

export function sigmoid(value) {
  if (value >= 0) {
    const z = Math.exp(-value);
    return 1 / (1 + z);
  }
  const z = Math.exp(value);
  return z / (1 + z);
}
