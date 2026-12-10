/* Runtime model registry. Copyright (c) 2026 FutureX Lab. */
import { CHANNEL_MODELS } from './channel-models.mjs';
import { channelDecision, decisionSignals, makeChannelClassifier } from './channel-decision.mjs';

const classifiers = new Map();

export function modelInfo() {
  return {
    version: 'fx-channel-3.1.0',
    channels: Object.fromEntries(Object.entries(CHANNEL_MODELS).map(([channel, model]) => [channel, model ? {
      version: model.version, language: 'en', architecture: model.architecture
    } : null]))
  };
}

export function scoreMessageChannel(context) {
  const { channel, language } = context;
  const model = CHANNEL_MODELS[channel];
  const signal = decisionSignals(context);
  const available = Boolean(model && signal.eligible);
  let probability = null;
  if (available) {
    if (!classifiers.has(channel)) classifiers.set(channel, makeChannelClassifier(model));
    probability = classifiers.get(channel)(context);
  }
  const ml = { available, probability, model: available ? model.version : null, threshold: available ? model.thresholds.high : null };
  const result = channelDecision(signal, model, probability);
  const coverage = available ? 'learned' : 'rules-only';
  const limitation = available ? null : language !== 'en' ? 'language' : !model ? 'channel' : 'short-text';
  return { ...result, ml, coverage, limitation };
}
