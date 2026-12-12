/*
 * Adapter between the shared detection engine and the backend analysis record
 * format. Keeps every client on the same verdicts and evidence contract.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { detectMessage, detectLink, ENGINE_VERSION } from '../../shared/detection/index.mjs';
import { normalizeLocale, t } from '../../shared/detection/i18n.mjs';

const STATUS_BY_SEVERITY = {
  critical: 'bad',
  high: 'bad',
  medium: 'warn',
  low: 'warn',
  info: 'good'
};

const TITLES = {
  message: 'Scam message assessment',
  link: 'Link risk assessment'
};

function signalStatus(item) {
  if (item.severity === 'info' && Number(item.weight) > 0) return 'warn';
  return STATUS_BY_SEVERITY[item.severity] || 'warn';
}

function toSignals(result) {
  return (result.evidence || []).map((item) => ({
    id: item.id,
    title: item.title,
    status: signalStatus(item),
    detail: item.detail,
    category: item.category,
    severity: item.severity,
    weight: item.weight
  }));
}

export function detectionToAnalysis(result) {
  return {
    type: result.kind === 'link' ? 'link' : 'message',
    title: TITLES[result.kind] || TITLES.message,
    score: result.score,
    scoreLabel: result.label,
    verdict: result.label,
    confidence: result.confidence.level,
    summary: result.summary,
    takeaways: (result.actions || []).map((action) => action.text).slice(0, 6),
    signals: toSignals(result),
    metrics: {
      ...(result.meta || {}),
      riskScore: result.score,
      riskLevel: result.verdict,
      confidenceScore: result.confidence.score,
      confidenceReasons: result.confidence.reasons || [],
      actionCodes: (result.actions || []).map((action) => action.code),
      engineVersion: result.meta?.engineVersion || ENGINE_VERSION
    },
    caveat: result.caveat
  };
}

export function scanMessage(input, { language, locale, channel } = {}) {
  return detectMessage(input, { language, locale, channel });
}

export function scanLink(input, { locale } = {}) {
  return detectLink(input, { locale });
}

/**
 * Applies optional reputation results after local analysis. Reputation can add
 * risk but can never lower a locally computed verdict.
 */
export function applyLinkReputation(result, intel, localeInput = 'en') {
  if (!result?.ok || !intel) return result;
  const locale = normalizeLocale(localeInput);
  const matches = Array.isArray(intel.matches) ? intel.matches : [];
  const note = {
    configured: Boolean(intel.configured),
    checked: Boolean(intel.checked),
    provider: intel.provider || null,
    flagged: matches.length,
    error: intel.error || null
  };
  result.meta = { ...(result.meta || {}), threatIntel: note };

  if (!intel.checked) {
    result.evidence = [
      {
        id: 'threat-intel-unavailable',
        category: 'url',
        severity: 'info',
        weight: 0,
        title: t(locale, 'evidence.limited'),
        detail: t(locale, 'detail.threatIntelUnavailable')
      },
      ...(result.evidence || [])
    ].slice(0, 12);
    return result;
  }

  if (matches.length) {
    const urls = [...new Set(matches.map((match) => match.url))].slice(0, 3);
    result.score = Math.max(92, Number(result.score) || 0);
    result.verdict = 'high';
    result.label = t(locale, 'verdict.high');
    result.summary = t(locale, 'summary.high');
    result.meta.abstention = null;
    if (result.kind === 'message') result.meta.decisionReason = 'reputation-match';
    result.evidence = [
      {
        id: 'threat-intel-match',
        category: 'url',
        severity: 'critical',
        weight: 100,
        title: t(locale, 'evidence.threatIntelFlagged'),
        detail: t(locale, 'detail.threatIntelFlagged', { urls: urls.join(', ') })
      },
      ...(result.evidence || [])
    ].slice(0, 12);
    result.categories = [...new Set([...(result.categories || []), 'url'])];
    const actions = new Map((result.actions || []).map((action) => [action.code, action]));
    for (const code of ['do_not_click', 'verify_official', 'report']) {
      if (!actions.has(code)) actions.set(code, { code, text: t(locale, `action.${code}`) });
    }
    result.actions = [...actions.values()].slice(0, 7);
    return result;
  }

  result.evidence = [
    {
      id: 'threat-intel-clear',
      category: 'url',
      severity: 'info',
      weight: 0,
      title: t(locale, 'evidence.threatIntelClear'),
      detail: t(locale, 'detail.threatIntelClear')
    },
    ...(result.evidence || [])
  ].slice(0, 12);
  return result;
}

export { ENGINE_VERSION };
