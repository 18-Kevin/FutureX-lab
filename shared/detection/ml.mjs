/*
 * Offline inference for the FutureX scam-language classifiers.
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { sigmoid, vectorize } from './features.mjs';

export function makeScamClassifier(model) {
  let weights;
  const info = Object.freeze({
    version: model.version,
    hashBuckets: model.hashBuckets,
    threshold: model.threshold,
    dataset: model.training.dataset,
    license: model.training.license,
    language: model.training.language
  });

  function classify(text, { minTokens = 3 } = {}) {
    const features = vectorize(text);
    if (features.length < minTokens * 3) {
      return { available: false, reason: 'too-short', probability: null, model: model.version };
    }

    if (!weights) {
      weights = new Float64Array(model.hashBuckets);
      for (const [index, value] of model.weights) weights[index] = value;
    }
    let logit = model.bias;
    for (const [index, value] of features) logit += value * weights[index];
    const probability = sigmoid(model.calibration.slope * logit + model.calibration.intercept);
    return { available: true, probability, model: model.version, threshold: model.threshold };
  }

  return Object.assign(classify, { info });
}
