/* Reproduce the FTE 3.0 comparator. Historical artifacts are never loaded by products. */
import { detectMessageWithClassifier } from '../../shared/detection/index.mjs';
import { makeScamClassifier } from '../../shared/detection/ml.mjs';
import { MODEL as OLD_MODEL } from '../../shared/detection/model.mjs';
import { MODEL as GROUPED_MODEL } from '../../shared/detection/model-fte3.mjs';
import { FUSION_MODEL } from '../../shared/detection/fusion-model.mjs';
import { scoreLearnedMessage } from '../../shared/detection/fusion.mjs';

export const classifyLegacyScamLanguage = makeScamClassifier(OLD_MODEL);
const classifyGrouped = makeScamClassifier(GROUPED_MODEL);
const fuse = signal => scoreLearnedMessage(FUSION_MODEL, signal);
export const detectMessage = (raw, options = {}) =>
  detectMessageWithClassifier(raw, options, classifyGrouped, fuse, classifyLegacyScamLanguage);
