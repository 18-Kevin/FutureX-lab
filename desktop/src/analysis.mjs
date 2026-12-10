/*
 * Offline analysis wrappers used by the Electron main process.
 * No network calls happen here. Inputs are bounded before they reach the
 * shared engine so a hostile file or paste cannot exhaust memory.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import {
  ENGINE_VERSION,
  detectLink,
  detectMessage,
  modelInfo,
  SUPPORTED_LOCALES
} from '../build/engine.mjs';

export const LIMITS = {
  messageChars: 20000
};

export { ENGINE_VERSION, modelInfo, SUPPORTED_LOCALES };

export function scanMessage(raw, { locale = 'en', channel } = {}) {
  const text = typeof raw === 'string' ? raw : '';
  if (!text.trim()) return { ok: false, error: 'Paste a message to check.' };
  if (text.length > LIMITS.messageChars) {
    return {
      ok: false,
      error: `Keep messages under ${LIMITS.messageChars.toLocaleString()} characters. Split longer text into sections.`
    };
  }
  const result = detectMessage(text, { locale, channel });
  if (!result.ok) return { ok: false, error: result.error || 'The message could not be analysed.' };
  return { ok: true, result };
}

export function scanLink(raw, { locale = 'en' } = {}) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (!url) return { ok: false, error: 'Paste a link to check.' };
  if (url.length > 4000) return { ok: false, error: 'That link is too long to check.' };
  const result = detectLink(url, { locale });
  if (!result.ok) return { ok: false, error: result.error || 'The link could not be analysed.' };
  return { ok: true, result };
}

export function scanClipboard(raw, { locale = 'en' } = {}) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return { ok: false, error: 'The clipboard does not contain any text.' };
  if (text.length > LIMITS.messageChars) {
    return {
      ok: false,
      error: `The clipboard text is longer than ${LIMITS.messageChars.toLocaleString()} characters.`
    };
  }
  return /^https?:\/\/\S+$/i.test(text) ? scanLink(text, { locale }) : scanMessage(text, { locale });
}
