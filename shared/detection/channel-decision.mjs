/* Shared offline decision policy. Copyright (c) 2026 FutureX Lab. */
import { channelFeatures } from './channel-features.mjs';
import { sigmoid } from './features.mjs';

export function channelModelEligible({ language, words }) {
  return language === 'en' && words >= 4;
}

export function makeChannelClassifier(model) {
  // Released weights are serialized to five decimal places. Use a smaller table
  // only when decoding reconstructs each original Number exactly.
  const fixedPointScale = 100_000;
  const canPack = model.weights.every(([, value]) => {
    const scaled = Math.round(value * fixedPointScale);
    return scaled >= -2_147_483_648 && scaled <= 2_147_483_647 && scaled / fixedPointScale === value;
  });
  const scale = canPack ? fixedPointScale : 1;
  const weights = canPack ? new Int32Array(32768) : new Float64Array(32768);
  for (const [index, value] of model.weights) {
    weights[index] = canPack ? Math.round(value * fixedPointScale) : value;
  }
  return context => {
    let margin = model.bias;
    for (const [index, value] of channelFeatures(context, model.architecture)) margin += value * (weights[index] / scale);
    return sigmoid(model.calibration.slope * margin + model.calibration.intercept);
  };
}

export function decisionSignals({ language, channel, warning, words, rules, sender, urls }) {
  const urlScore = urls.worst?.score || 0;
  const corroborated = rules.rawPoints >= 18 || sender.score >= 20 || urlScore >= 25;
  return {
    eligible: channelModelEligible({ language, words }),
    email: channel === 'email',
    senderPresent: sender.present,
    warning,
    ruleWarning: rules.rawPoints >= 42 && (rules.categoryCount >= 2 || rules.conjunction > 0.4) && rules.localProtection === 0,
    corroborated,
    protectiveOnly: rules.protective > 0 && !corroborated,
    preventLow: corroborated || urlScore >= 20
  };
}

export function channelDecision(signal, model, probability) {
  const usable = model && signal.eligible && probability !== null;
  if (signal.warning) return { score: 85, verdict: 'high', reason: 'strong-local-evidence' };
  if (!usable) {
    if (signal.ruleWarning) return { score: 65, verdict: 'high', reason: 'limited-rule-warning' };
    return { score: 26, verdict: 'uncertain', reason: 'limited-model-coverage' };
  }
  const { low, high } = model.thresholds;
  const warningThreshold = signal.corroborated ? high : Math.max(0.90, high + 0.65 * (1 - high));
  const sufficientEmailEvidence = !signal.email || signal.senderPresent || signal.corroborated;
  if (probability >= warningThreshold && !signal.protectiveOnly && sufficientEmailEvidence) {
    return { score: Math.round(58 + 42 * (probability - high) / (1 - high)), verdict: 'high', reason: null };
  }
  if (probability < low && !signal.email && !signal.preventLow) {
    return { score: Math.min(25, Math.round(26 * probability / low)), verdict: 'low', reason: null };
  }
  const uncertainty = Math.max(0, (probability - low) / (high - low));
  return { score: Math.min(57, Math.round(26 + 32 * uncertainty)), verdict: 'uncertain', reason: 'mixed-evidence' };
}
