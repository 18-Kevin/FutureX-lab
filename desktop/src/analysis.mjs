/*
 * Offline analysis wrappers used by the Electron main process.
 * No network calls happen here. Inputs are bounded before they reach the
 * shared engine so a hostile file or paste cannot exhaust memory.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import {
  DocumentError,
  ENGINE_VERSION,
  analyzeImageAuthenticity,
  analyzeTextAuthenticity,
  analyzeVideoAuthenticity,
  detectLink,
  detectMessage,
  extractDocument,
  modelInfo,
  SUPPORTED_LOCALES
} from '../build/engine.mjs';

export const LIMITS = {
  messageChars: 20000,
  textChars: 60000,
  imageBytes: 8 * 1024 * 1024,
  videoBytes: 18 * 1024 * 1024,
  documentBytes: 12 * 1024 * 1024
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

export function scanText(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return { ok: false, error: 'Paste some text to inspect.' };
  if (text.length > LIMITS.textChars) {
    return { ok: false, error: `Keep text under ${LIMITS.textChars.toLocaleString()} characters.` };
  }
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words < 20) {
    return { ok: false, error: 'Add at least 20 words so the writing-style comparison has something to work with.' };
  }
  return { ok: true, result: analyzeTextAuthenticity(text) };
}

export function fileKind(fileName, mimeType) {
  const mime = String(mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  const ext = String(fileName || '').toLowerCase().split('.').pop();
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext)) return 'image';
  if (['mp4', 'mov', 'webm', 'mkv', 'm4v'].includes(ext)) return 'video';
  return 'document';
}

export function analyzeFileBuffer(buffer, { fileName = 'file', mimeType = '' } = {}) {
  const kind = fileKind(fileName, mimeType);
  const max = LIMITS[`${kind}Bytes`];

  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    return { ok: false, error: 'The selected file is empty.' };
  }
  if (buffer.length > max) {
    return {
      ok: false,
      error: `That file is ${(buffer.length / 1024 / 1024).toFixed(1)} MB. The limit is ${Math.round(max / 1024 / 1024)} MB.`
    };
  }

  if (kind === 'image') {
    return { ok: true, kind, result: analyzeImageAuthenticity(buffer, { fileName, mimeType }) };
  }
  if (kind === 'video') {
    return { ok: true, kind, result: analyzeVideoAuthenticity(buffer, { fileName, mimeType }) };
  }

  let extraction;
  try {
    extraction = extractDocument(buffer, { fileName, mimeType });
  } catch (error) {
    if (error instanceof DocumentError) return { ok: false, error: error.message };
    throw error;
  }

  const words = extraction.stats?.words || extraction.text.split(/\s+/).filter(Boolean).length;
  if (words < 20) {
    return {
      ok: false,
      error: `Only ${words} readable words were found in that document. Add at least 20 words of selectable text, or paste the text directly.`
    };
  }

  const result = analyzeTextAuthenticity(extraction.text, { kind: 'document', extraction });
  if (extraction.warnings?.length) {
    result.takeaways = [...(result.takeaways || []), ...extraction.warnings.slice(0, 2)];
  }
  result.caveat = [result.caveat, ...(extraction.warnings || [])].filter(Boolean).join(' ');

  return { ok: true, kind, result, extraction: { warnings: extraction.warnings || [], stats: extraction.stats } };
}
