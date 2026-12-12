/* FutureX Trust Engine learned message fusion. Copyright (c) 2026 FutureX Lab. */
import { sigmoid } from './features.mjs';

const MIN_PROBABILITY = 0.005;

export function isFusionInScope({ language, senderPresent, words, urlScore }) {
  return language === 'en' && !senderPresent && words <= 80 && urlScore < 55;
}

export function isFusionEligible(signal) {
  return signal.mlProbability !== null && isFusionInScope(signal);
}

export function fusionFeatures(signal, architecture) {
  const p = Math.max(MIN_PROBABILITY, Math.min(1 - MIN_PROBABILITY, signal.mlProbability ?? 0.5));
  if (architecture === 'score-stack') return [signal.legacyScore / 100, p];

  const lexical = Math.log(p / (1 - p)) / 5;
  const rules = 1 - Math.exp(-signal.rulePoints / 50);
  const features = [
    lexical, rules, signal.conjunction, signal.localProtection,
    Math.log1p(signal.words) / Math.log(81), signal.urlScore / 55
  ];
  if (architecture === 'additive') return features;

  // Correlated text experts and contradictions are represented separately.
  return features.concat([
    Math.min(Math.max(0, lexical), rules),
    Math.min(Math.max(0, -lexical), rules),
    rules * signal.localProtection,
    signal.conjunction * (signal.urlScore / 55)
  ]);
}

export function fusionLogit(model, features) {
  if (model.stumps) {
    let value = model.bias;
    for (const [column, split, below, above] of model.stumps) {
      value += features[column] < split ? below : above;
    }
    return value;
  }
  let value = model.bias;
  for (let index = 0; index < features.length; index++) value += model.weights[index] * features[index];
  return value;
}

export function calibratedFusionProbability(model, signal) {
  const logit = fusionLogit(model, fusionFeatures(signal, model.architecture));
  return sigmoid(model.calibration.slope * logit + model.calibration.intercept);
}

function displayScore(probability, low, high) {
  if (probability < low) return Math.min(25, Math.round(26 * probability / low));
  if (probability < high) return Math.min(57, Math.round(26 + 32 * (probability - low) / (high - low)));
  return Math.round(58 + 42 * (probability - high) / (1 - high));
}

export function hasUncorroboratedLanguage(signal) {
  return signal.legacyScore < 26 && !signal.rulePoints && !signal.urlScore;
}

export function scoreLearnedMessage(model, signal) {
  if (!isFusionEligible(signal)) return null;
  const probability = calibratedFusionProbability(model, signal);
  const { low, high } = model.thresholds;
  const verdict = probability >= high ? 'high' : probability < low ? 'low' : 'uncertain';

  // A weak SMS-model prediction cannot clear a high-severity legacy warning.
  const protectedWarning = signal.legacyScore >= 58 && signal.portableThreat && verdict === 'low';
  // Keep a low baseline when a weak sample has only lexical evidence.
  const uncorroborated = hasUncorroboratedLanguage(signal);
  let score = displayScore(probability, low, high);
  let decision = verdict;
  if (protectedWarning) {
    score = 26;
    decision = 'uncertain';
  } else if (uncorroborated) {
    score = signal.legacyScore;
    decision = 'low';
  }
  return {
    score,
    verdict: decision,
    meta: {
      version: model.version,
      smsSpamProbability: Math.round(probability * 10000) / 10000,
      guard: protectedWarning ? 'legacy-warning' : uncorroborated ? 'uncorroborated-language' : null
    }
  };
}
