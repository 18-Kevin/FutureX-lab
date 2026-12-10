/*
 * Bundle entry for the desktop app. The renderer never imports this; the
 * Electron main process uses the same detection and authenticity code as the
 * web backend so verdicts stay consistent.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

export {
  ENGINE_VERSION,
  SUPPORTED_LOCALES,
  detectLink,
  detectMessage,
  modelInfo
} from '../../shared/detection/index.mjs';

export {
  analyzeImageAuthenticity,
  analyzeTextAuthenticity,
  analyzeVideoAuthenticity
} from '../../backend/services/authenticity.mjs';

export {
  DocumentError,
  MAX_DOCUMENT_BYTES,
  extractDocument
} from '../../backend/services/documents.mjs';
