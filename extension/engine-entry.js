/*
 * Browser bundle entry for the shared FutureX detection engine.
 * Built into vendor/futurex-engine.js so the Trust Lens extension can run
 * message and link checks entirely offline.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { detectLink, detectMessage, ENGINE_VERSION } from '../shared/detection/index.mjs';
import { analyzeStylometry } from '../shared/detection/stylometry.mjs';

globalThis.FutureXEngine = {
  version: ENGINE_VERSION,
  detectMessage,
  detectLink,
  analyzeStylometry
};
