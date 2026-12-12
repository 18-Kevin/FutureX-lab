/*
 * Rule-based manipulation and social-engineering analysis.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { CATEGORY_WEIGHTS, LEXICONS, PROTECTIVE_PHRASES, UNIVERSAL_PATTERNS } from './lexicons.mjs';
import { normalizeText } from './language.mjs';
import { t } from './i18n.mjs';

const GLOBAL_CATEGORIES = ['impersonation', 'remote_access', 'credential', 'malware'];
const MAX_EVIDENCE = 10;
const PRESSURE = new Set(['urgency', 'authority', 'threat', 'scarcity', 'reward']);
const ACTION = new Set(['credential', 'payment', 'remote_access', 'investment', 'malware']);
const CLAUSE_BREAK = /[.!?;](?:\s|$)/g;

function proximity(pressure, requests, protection, text) {
  if (!requests.length) return { conjunction: 0, localProtection: 0 };
  const breaks = [...text.matchAll(CLAUSE_BREAK)].map(match => match.index);
  const clauseAt = position => {
    let from = 0;
    let to = breaks.length;
    while (from < to) {
      const mid = (from + to) >>> 1;
      if (breaks[mid] < position) from = mid + 1;
      else to = mid;
    }
    return from;
  };
  const positions = indexes => indexes.map(index => [index, clauseAt(index)]);
  const press = positions(pressure);
  const protective = positions(protection);
  let conjunction = 0;
  let localProtection = 0;
  function weight(index, clause, [other, otherClause]) {
    return clause === otherClause ? Math.max(0, 1 - Math.abs(index - other) / 120) : 0;
  }
  for (const [index, clause] of positions(requests)) {
    for (const other of press) conjunction = Math.max(conjunction, weight(index, clause, other));
    for (const other of protective) localProtection = Math.max(localProtection, weight(index, clause, other));
  }
  return { conjunction, localProtection };
}

function phrasesFor(language, category) {
  const selected = LEXICONS[language]?.[category] || [];
  if (!selected.length) return LEXICONS.en[category] || [];
  if (language === 'en' || !GLOBAL_CATEGORIES.includes(category)) return selected;
  return [...new Set([...selected, ...(LEXICONS.en[category] || [])])];
}

function findMatches(haystack, phrases) {
  const matches = [];
  for (const phrase of phrases) {
    const needle = String(phrase || '').toLowerCase();
    if (!needle) continue;
    const index = haystack.indexOf(needle);
    if (index !== -1) matches.push({ phrase, index });
  }
  return matches.sort((a, b) => a.index - b.index);
}

export function analyzeTextRules(raw, { language = 'en', locale = 'en', normalized = false, contextual = false } = {}) {
  const text = normalized ? raw : normalizeText(raw);
  const haystack = text.toLowerCase();
  const evidence = [];
  let points = 0;
  let categoryCount = 0;
  const matchedCategories = new Set();
  const pressure = [];
  const requests = [];
  const protection = [];
  function capture(category, matches) {
    if (!contextual) return;
    const target = PRESSURE.has(category) ? pressure : ACTION.has(category) ? requests : null;
    if (target) for (const match of matches.slice(0, 3)) target.push(match.index);
  }

  for (const [category, weight] of Object.entries(CATEGORY_WEIGHTS)) {
    const phrases = phrasesFor(language, category);
    const matches = findMatches(haystack, phrases);
    if (!matches.length) continue;

    const extra = Math.min(matches.length - 1, 2);
    const categoryPoints = weight + extra * 3;
    points += categoryPoints;
    categoryCount += 1;
    matchedCategories.add(category);
    capture(category, matches);

    const displayMatches = matches
      .slice(0, 3)
      .map((match) => text.slice(match.index, match.index + match.phrase.length))
      .join(' · ');
    const label = t(locale, `category.${category}`);
    evidence.push({
      id: `manipulation-${category}`,
      category: 'manipulation',
      severity: categoryPoints >= 20 ? 'high' : categoryPoints >= 12 ? 'medium' : 'low',
      weight: categoryPoints,
      title: label,
      detail: t(locale, 'detail.manipulation', { category: label, match: displayMatches }),
      categoryKey: `category.${category}`
    });
  }

  for (const pattern of UNIVERSAL_PATTERNS) {
    if (pattern.category === 'url') continue;
    const matches = [];
    for (const match of haystack.matchAll(pattern.regex)) {
      matches.push(match);
      if (matches.length === 2) break;
    }
    if (!matches.length) continue;
    const label = t(locale, `category.${pattern.category}`);
    points += pattern.weight;
    capture(pattern.category, matches);
    evidence.push({
      id: `pattern-${pattern.category}-${pattern.weight}`,
      category: 'manipulation',
      severity: pattern.weight >= 15 ? 'high' : 'medium',
      weight: pattern.weight,
      title: label,
      detail: t(locale, 'detail.manipulation', {
        category: label,
        match: matches.map((match) => match[0]).join(' · ')
      })
    });
  }

  const rawPoints = points;
  let protective = 0;
  for (const phrase of PROTECTIVE_PHRASES[language] || PROTECTIVE_PHRASES.en) {
    const index = haystack.indexOf(phrase.toLowerCase());
    if (index !== -1) {
      protective += 6;
      if (contextual) protection.push(index);
    }
  }
  protective = Math.min(18, protective);
  if (protective > 0) {
    points -= protective;
    evidence.push({
      id: 'protective-language',
      category: 'authentication',
      severity: 'info',
      weight: -protective,
      title: t(locale, 'evidence.positive'),
      detail: t(locale, 'detail.protective')
    });
  }

  return {
    points: Math.max(0, points),
    evidence: evidence.slice(0, MAX_EVIDENCE),
    categoryCount,
    matchedCategories: [...matchedCategories],
    protective,
    rawPoints,
    ...proximity(pressure, requests, protection, haystack)
  };
}
