/*
 * Text stylometry for content-authenticity reports.
 * This measures surface writing patterns. It is not an AI-authorship detector
 * and must never be presented as proof that a human or machine wrote a text.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { normalizeText, sentenceSplit } from './language.mjs';

const STOCK_PHRASES = [
  'it is important to note',
  'in conclusion',
  'furthermore',
  'moreover',
  'delve into',
  'navigating the',
  'in today’s fast-paced',
  "in today's fast-paced",
  'a testament to',
  'underscores the importance',
  'pivotal role',
  'seamless integration',
  'robust framework',
  'holistic approach',
  'meticulous attention',
  'ever-evolving landscape',
  'game-changer',
  'unlock the potential',
  'foster collaboration',
  'elevate your',
  'it is worth noting'
];

function ratio(value, total) {
  return total ? value / total : 0;
}

export function analyzeStylometry(raw) {
  const text = normalizeText(raw);
  const words = text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || [];
  const sentences = sentenceSplit(text);
  if (words.length < 25) {
    return {
      available: false,
      reason: 'Text is too short for a meaningful stylistic comparison (minimum 25 words).',
      score: 0,
      signals: [],
      metrics: { words: words.length, sentences: sentences.length }
    };
  }

  const lengths = sentences.map((sentence) => (sentence.match(/[\p{L}\p{N}]+/gu) || []).length);
  const mean = lengths.reduce((sum, value) => sum + value, 0) / (lengths.length || 1);
  const variance =
    lengths.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (lengths.length || 1);
  const deviation = Math.sqrt(variance);
  const burstiness = mean ? deviation / mean : 0;
  const lower = words.map((word) => word.toLowerCase());
  const unique = new Set(lower).size;
  const diversity = ratio(unique, lower.length);
  const openings = new Map();
  for (const sentence of sentences) {
    const first = (sentence.match(/[\p{L}\p{N}]+/gu) || [])[0]?.toLowerCase();
    if (first) openings.set(first, (openings.get(first) || 0) + 1);
  }
  const repeatedOpenings = [...openings.values()].filter((count) => count > 1).length;
  const lowerText = text.toLowerCase();
  const stockHits = STOCK_PHRASES.filter((phrase) => lowerText.includes(phrase));
  const contractions = (text.match(/\b\w+['’](?:s|t|re|ve|ll|d|m)\b/gi) || []).length;
  const emDashes = (text.match(/—/g) || []).length;
  const semicolons = (text.match(/;/g) || []).length;

  const signals = [];
  let score = 30;

  if (burstiness < 0.28) {
    score += 16;
    signals.push({
      id: 'style-uniform-rhythm',
      title: 'Uniform sentence rhythm',
      detail: `Sentence lengths vary less than usual (burstiness ${burstiness.toFixed(2)}). This can occur in edited or generated text, and in careful human writing.`,
      weight: 16
    });
  }
  if (diversity < 0.34) {
    score += 8;
    signals.push({
      id: 'style-low-diversity',
      title: 'Low lexical diversity',
      detail: `Only ${(diversity * 100).toFixed(1)}% of words are unique. Repetition is a weak signal on its own.`,
      weight: 8
    });
  }
  if (stockHits.length) {
    const points = Math.min(18, stockHits.length * 4);
    score += points;
    signals.push({
      id: 'style-stock-phrases',
      title: 'Stock phrasing',
      detail: `Found ${stockHits.length} common stock phrase(s): ${stockHits.slice(0, 4).map((phrase) => `“${phrase}”`).join(', ')}.`,
      weight: points
    });
  }
  if (repeatedOpenings >= 2 && sentences.length >= 6) {
    score += 6;
    signals.push({
      id: 'style-repeated-openings',
      title: 'Repeated sentence openings',
      detail: `${repeatedOpenings} opening words recur across ${sentences.length} sentences.`,
      weight: 6
    });
  }
  if (emDashes >= 4 && words.length < 800) {
    score += 4;
    signals.push({
      id: 'style-em-dashes',
      title: 'Frequent em dashes',
      detail: `${emDashes} em dashes in ${words.length} words. This is a formatting habit, not proof of authorship.`,
      weight: 4
    });
  }
  if (semicolons >= 4) {
    score += 3;
    signals.push({
      id: 'style-semicolons',
      title: 'Frequent semicolons',
      detail: `${semicolons} semicolons detected.`,
      weight: 3
    });
  }

  if (words.length < 120) {
    score -= 12;
  }
  score = Math.max(0, Math.min(100, Math.round(score)));

  return {
    available: true,
    score,
    label:
      score >= 65
        ? 'Several stylistic anomalies'
        : score >= 45
          ? 'Some stylistic anomalies'
          : 'Few stylistic anomalies',
    confidence: words.length >= 250 ? 'medium' : 'low',
    signals,
    metrics: {
      words: words.length,
      sentences: sentences.length,
      averageSentenceWords: Number(mean.toFixed(1)),
      burstiness: Number(burstiness.toFixed(3)),
      lexicalDiversity: Number(diversity.toFixed(3)),
      repeatedOpenings,
      contractions,
      emDashes,
      semicolons
    },
    caveat:
      'Stylometry measures writing patterns, not authorship. Human editing, translation, templates and genre all change these signals. Do not use this score as proof that AI wrote a text.'
  };
}
