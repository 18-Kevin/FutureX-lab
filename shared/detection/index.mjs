/*
 * FutureX Trust Engine (FTE) — shared by the web backend, Trust Lens extension
 * and Windows desktop app.
 *
 * Layers: deterministic manipulation rules, an offline calibrated scam-language
 * classifier, URL/domain analysis, sender-authentication analysis and optional
 * backend reputation enrichment. Every result is evidence-first and explicitly
 * bounded; a missing layer never becomes a silent "safe" verdict.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { detectLanguage, normalizeText } from './language.mjs';
import { analyzeTextRules } from './textRules.mjs';
import { classifyLegacyScamLanguage, classifyScamLanguage, modelInfo } from './ml.mjs';
import { FUSION_MODEL } from './fusion-model.mjs';
import { isFusionInScope, scoreLearnedMessage } from './fusion.mjs';
import { analyzeSender } from './sender.mjs';
import { analyzeUrls, analyzeUrl } from './url.mjs';
import { CATEGORY_ACTIONS } from './lexicons.mjs';
import { SUPPORTED_LOCALES, normalizeLocale, t } from './i18n.mjs';

export const ENGINE_VERSION = '3.0.0';

const HIGH_RISK = 58;
const UNCERTAIN = 26;

function verdictFor(score) {
  if (score >= HIGH_RISK) return 'high';
  if (score >= UNCERTAIN) return 'uncertain';
  return 'low';
}

function localizeEvidence(evidence, locale) {
  return evidence.map((item) => ({
    id: item.id,
    category: item.category,
    severity: item.severity,
    weight: item.weight,
    title: item.title || t(locale, item.titleKey, item.detailVars || {}),
    detail: item.detail || t(locale, item.detailKey, item.detailVars || {})
  }));
}

function mlContribution(probability) {
  if (probability === null) return 0;
  if (probability < 0.35) return 0;
  return Math.min(80, ((probability - 0.35) / 0.65) * 80);
}

function confidenceFor({ words, language, ml, urls, sender, categories, evidence }) {
  let score = 42;
  const reasons = [];

  if (words >= 12) {
    score += 12;
    reasons.push('enough-text');
  } else {
    score -= 18;
    reasons.push('short-text');
  }
  if (words >= 60) {
    score += 8;
    reasons.push('long-text');
  }
  if (ml.available) {
    score += 16;
    reasons.push('statistical-model');
  }
  if (urls.count) {
    score += 10;
    reasons.push('links-analysed');
  }
  if (sender.present) {
    score += 10;
    reasons.push('sender-headers');
  }
  if (categories.length >= 2) {
    score += 10;
    reasons.push('multiple-categories');
  }
  if (!['en', 'hi', 'de', 'ar'].includes(language)) {
    score -= 18;
    reasons.push('limited-language');
  }
  if (evidence.length >= 5) {
    score += 6;
    reasons.push('multiple-signals');
  }

  score = Math.max(5, Math.min(96, Math.round(score)));
  return {
    score,
    level: score >= 72 ? 'high' : score >= 48 ? 'medium' : 'low',
    reasons
  };
}

function actionsFor({ verdict, categories, urls, sender, ml, locale }) {
  const codes = new Set();
  if (verdict !== 'low') codes.add('verify_official');
  for (const category of categories) {
    for (const action of CATEGORY_ACTIONS[category] || []) codes.add(action);
  }
  if (urls.count) {
    codes.add('do_not_click');
    codes.add('check_domain');
  }
  if (sender.present && (sender.score > 20 || verdict === 'high')) codes.add('verify_official');
  if (ml.available && ml.probability >= 0.8) codes.add('verify_official');
  if (verdict === 'high') codes.add('report');
  if (categories.includes('credential')) codes.add('never_share_codes');
  if (categories.includes('payment') || categories.includes('investment')) codes.add('seek_help');
  if (codes.size === 0) codes.add('share_with_care');

  return [...codes].slice(0, 7).map((code) => ({
    code,
    text: t(locale, `action.${code}`)
  }));
}

function summarize(verdict, locale) {
  return t(locale, `summary.${verdict}`);
}

function combineRisk({ rulePoints, mlProbability, urlScore, senderScore, categoryCount, protective, wordCount }) {
  const ruleRisk = 100 * (1 - Math.exp(-Math.max(0, rulePoints) / 50));
  const mlReliability = Math.max(0.35, Math.min(1, wordCount / 18));
  const mlRisk = mlContribution(mlProbability) * mlReliability;
  const urlRisk = Math.min(100, urlScore * 0.82);
  const senderRisk = Math.min(100, senderScore * 0.88);
  const components = [ruleRisk, mlRisk, urlRisk, senderRisk].filter((value) => value > 0);
  const surviving = components.reduce((product, value) => product * (1 - value / 100), 1);
  let risk = 100 * (1 - surviving);
  risk += Math.min(8, Math.max(0, categoryCount - 1) * 2);
  risk -= Math.min(14, protective || 0);
  return Math.max(0, Math.min(100, Math.round(risk)));
}

/**
 * Analyse a suspicious message, email, SMS or chat snippet.
 *
 * @param {string} raw
 * @param {{ language?: string, locale?: string }} options
 */
const fuseSms = signal => scoreLearnedMessage(FUSION_MODEL, signal);

export function detectMessage(raw, options = {}) {
  return detectMessageWithClassifier(raw, options, classifyScamLanguage, fuseSms, classifyLegacyScamLanguage);
}

// Used by the offline benchmark to evaluate a fresh classifier on held-out data.
export function detectMessageWithClassifier(raw, options, classify, fuse, fallbackClassifier = classify) {
  const text = normalizeText(raw);
  if (!text) {
    const locale = normalizeLocale(options.locale);
    return {
      ok: false,
      kind: 'message',
      error: t(locale, 'error.empty'),
      engineVersion: ENGINE_VERSION
    };
  }

  const language = options.language && options.language !== 'auto'
    ? options.language : detectLanguage(text, { normalized: true });
  const locale = normalizeLocale(options.locale || (['en', 'hi', 'de', 'ar'].includes(language) ? language : 'en'));
  const words = text.split(/\s+/).filter(Boolean);

  const sender = analyzeSender(raw);
  const urls = analyzeUrls(text, { locale });
  const scope = { language, words: words.length, senderPresent: sender.present, urlScore: urls.worst?.score || 0 };
  const inScope = isFusionInScope(scope);
  const scorer = inScope ? classify : fallbackClassifier;
  const rules = analyzeTextRules(text, { language, locale, normalized: true, contextual: Boolean(fuse) && inScope });
  const canUseEnglishModel = language === 'en' ||
    (language === 'unknown' && /\p{Script=Latin}/u.test(text) &&
      !/[\p{Letter}&&\P{Script=Latin}]/v.test(text));
  const ml = canUseEnglishModel
    ? scorer(text, { minTokens: 3 }) : { available: false, threshold: null, model: scorer.info?.version };
  const mlApplied = ml.available;
  const mlProbability = mlApplied ? ml.probability : null;

  const evidence = [...rules.evidence];
  if (sender.present) {
    evidence.push(...localizeEvidence(sender.evidence, locale));
  }

  if (mlApplied) {
    const percent = Math.round(ml.probability * 100);
    let weight = 0;
    let severity = 'info';
    if (ml.probability >= 0.85) {
      weight = 34;
      severity = 'high';
    } else if (ml.probability >= 0.65) {
      weight = 22;
      severity = 'medium';
    } else if (ml.probability >= 0.45) {
      weight = 9;
      severity = 'low';
    } else if (ml.probability < 0.2) {
      weight = -6;
    }
    if (weight !== 0) {
      evidence.push({
        id: 'ml-scam-language',
        category: 'ml',
        severity,
        weight,
        title: t(locale, 'category.ml'),
        detail: t(locale, 'detail.ml', { percent })
      });
    }
  } else {
    evidence.push({
      id: 'ml-not-applied',
      category: 'ml',
      severity: 'info',
      weight: 0,
      title: t(locale, 'evidence.limited'),
      detail: t(locale, 'detail.mlUnavailable')
    });
  }

  if (urls.count && urls.worst) {
    evidence.push({
      id: 'url-summary',
      category: 'url',
      severity: urls.worst.score >= 55 ? 'high' : 'medium',
      weight: Math.round(urls.worst.score * 0.35),
      title: t(locale, 'category.url'),
      detail: t(locale, 'detail.urlCount', { count: urls.count, score: urls.worst.score })
    });
    evidence.push(...urls.worst.evidence.slice(0, 3));
  }

  const deduped = [];
  const seen = new Set();
  for (const item of evidence) {
    const key = item.id || `${item.category}:${item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  deduped.sort((a, b) => Math.abs(b.weight || 0) - Math.abs(a.weight || 0));

  const categories = [...new Set(rules.matchedCategories)];
  const legacyScore = combineRisk({
    rulePoints: rules.points,
    mlProbability,
    urlScore: urls.worst?.score || 0,
    senderScore: sender.score,
    categoryCount: rules.categoryCount,
    protective: rules.protective,
    wordCount: words.length
  });
  const fusion = fuse?.({
    ...scope, mlProbability, legacyScore,
    rulePoints: rules.rawPoints,
    conjunction: rules.conjunction, localProtection: rules.localProtection,
    portableThreat: rules.evidence.some(item => item.severity === 'high')
  });
  const score = fusion?.score ?? legacyScore;
  const confidence = confidenceFor({
    words: words.length,
    language,
    ml: { available: mlApplied },
    urls,
    sender,
    categories,
    evidence: deduped
  });
  const insufficient = !mlApplied && words.length < 5 && !urls.count &&
    !sender.present && categories.length === 0;
  if (insufficient) {
    confidence.reasons.push('insufficient-evidence');
    deduped.push({
      id: 'insufficient-evidence',
      category: 'coverage',
      severity: 'info',
      weight: 0,
      title: t(locale, 'evidence.limited'),
      detail: t(locale, 'detail.insufficientMessage')
    });
  }
  const verdict = fusion?.verdict ?? (insufficient && score < UNCERTAIN ? 'uncertain' : verdictFor(score));
  const abstention = insufficient ? 'insufficient-evidence' : verdict === 'uncertain' ? 'mixed-evidence' : null;
  if (fusion && abstention) {
    confidence.score = Math.min(confidence.score, 71);
    if (confidence.level === 'high') confidence.level = 'medium';
    confidence.reasons.push(fusion.meta.guard === 'legacy-warning' ? 'conflicting-evidence' : 'fusion-uncertainty');
  }

  return {
    ok: true,
    kind: 'message',
    verdict,
    label: t(locale, `verdict.${verdict}`),
    score,
    confidence: {
      ...confidence,
      label: t(locale, `confidence.${confidence.level}`)
    },
    summary: summarize(verdict, locale),
    actions: actionsFor({
      verdict,
      categories,
      urls,
      sender,
      ml: { available: mlApplied, probability: mlProbability },
      locale
    }),
    evidence: deduped.slice(0, 12),
    categories,
    meta: {
      language,
      ...(fusion ? { fusion: fusion.meta } : {}),
      abstention,
      languageStatus:
        SUPPORTED_LOCALES.find((item) => item.code === language)?.status || 'limited',
      locale,
      words: words.length,
      characters: text.length,
      urls: urls.count,
      ml: {
        available: mlApplied,
        probability: mlProbability,
        threshold: ml.threshold,
        model: ml.model
      },
      sender: {
        present: sender.present,
        from: sender.from?.domain || '',
        replyTo: sender.replyTo?.domain || '',
        auth: sender.auth || {}
      },
      model: scorer.info ? { ...scorer.info } : modelInfo(),
      engineVersion: ENGINE_VERSION
    },
    caveat: t(locale, 'caveat.default'),
    source: { preview: text.slice(0, 240) }
  };
}

/**
 * Analyse a single URL with the shared local rules.
 */
export function detectLink(raw, options = {}) {
  const locale = normalizeLocale(options.locale);
  const result = analyzeUrl(raw, { locale });
  const score = result.score;
  const verdict = result.verdict;
  const actions = new Set(['check_domain']);
  if (verdict !== 'low') actions.add('do_not_click');
  if (score >= 60) {
    actions.add('verify_official');
    actions.add('report');
  }
  actions.add('share_with_care');

  return {
    ok: Boolean(result.valid),
    kind: 'link',
    verdict,
    label: t(locale, `verdict.${verdict}`),
    score,
    confidence: {
      score: result.valid ? 78 : 35,
      level: result.valid ? 'high' : 'low',
      label: t(locale, result.valid ? 'confidence.high' : 'confidence.low')
    },
    summary: summarize(verdict, locale),
    actions: [...actions].slice(0, 6).map((code) => ({ code, text: t(locale, `action.${code}`) })),
    evidence: result.evidence,
    categories: ['url'],
    meta: {
      language: 'unknown',
      locale,
      url: result.url || raw,
      hostname: result.hostname || '',
      registrableDomain: result.registrableDomain || '',
      engineVersion: ENGINE_VERSION
    },
    caveat: t(locale, 'caveat.default'),
    source: { preview: String(result.url || raw).slice(0, 240) }
  };
}

export { analyzeSender, analyzeUrl, analyzeUrls, modelInfo };
export { SUPPORTED_LOCALES };
export { t } from './i18n.mjs';
