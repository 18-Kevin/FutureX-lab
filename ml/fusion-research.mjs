/* FutureX Trust Engine fusion training. Copyright (c) 2026 FutureX Lab. */
import { sigmoid } from '../shared/detection/features.mjs';
import { fusionLogit, fusionFeatures } from '../shared/detection/fusion.mjs';

export function logLoss(rows, predict) {
  let loss = 0;
  for (const row of rows) {
    const p = Math.max(1e-9, Math.min(1 - 1e-9, predict(row)));
    loss -= row.label ? Math.log(p) : Math.log1p(-p);
  }
  return loss / rows.length;
}

function estimateLogistic(rows, penalty, iterations = 1000) {
  const size = rows[0].features.length;
  const weights = Array(size).fill(0);
  let bias = 0;
  for (let step = 0; step < iterations; step++) {
    const gradient = Array(size).fill(0);
    let biasGradient = 0;
    for (const { label, features } of rows) {
      const error = sigmoid(fusionLogit({ weights, bias }, features)) - label;
      biasGradient += error;
      for (let column = 0; column < size; column++) gradient[column] += error * features[column];
    }
    bias -= 0.9 * biasGradient / rows.length;
    for (let column = 0; column < size; column++) {
      weights[column] -= 0.9 * (gradient[column] / rows.length + penalty * weights[column]);
    }
  }
  return { weights, bias };
}

function estimateStumps(rows) {
  const positive = rows.filter(row => row.label).length;
  const bias = Math.log(positive / (rows.length - positive));
  const logits = new Float64Array(rows.length).fill(bias);
  const stumps = [];
  const thresholds = rows[0].features.map((_, column) => {
    const ordered = rows.map(row => row.features[column]).sort((a, b) => a - b);
    return [...new Set(Array.from({ length: 19 }, (_, index) => ordered[Math.floor((index + 1) * ordered.length / 20)]))];
  });

  for (let step = 0; step < 56; step++) {
    const predictions = logits.map(sigmoid);
    const gradients = predictions.map((p, index) => rows[index].label - p);
    const curvatures = predictions.map(p => p * (1 - p));
    const totalGradient = gradients.reduce((sum, value) => sum + value, 0);
    const totalCurvature = curvatures.reduce((sum, value) => sum + value, 0);
    let best = { gain: 0 };
    for (const [column, splits] of thresholds.entries()) {
      for (const split of splits) {
        let leftCount = 0;
        let leftGradient = 0;
        let leftCurvature = 0;
        for (const [index, row] of rows.entries()) {
          if (row.features[column] >= split) continue;
          leftCount++;
          leftGradient += gradients[index];
          leftCurvature += curvatures[index];
        }
        if (leftCount < 40 || rows.length - leftCount < 40) continue;
        const rightGradient = totalGradient - leftGradient;
        const left = leftCurvature + 2;
        const right = totalCurvature - leftCurvature + 2;
        const gain = leftGradient ** 2 / left + rightGradient ** 2 / right;
        if (gain > best.gain) {
          best = { gain, stump: [column, split, 0.13 * leftGradient / left, 0.13 * rightGradient / right] };
        }
      }
    }
    if (!best.stump) break;
    const [column, split, below, above] = best.stump;
    stumps.push(best.stump);
    for (const [index, row] of rows.entries()) logits[index] += row.features[column] < split ? below : above;
  }
  return { bias, stumps };
}

export function fitFusion(rows, architecture) {
  const data = rows.map(row => ({ label: row.label, features: fusionFeatures(row.signal, architecture) }));
  const fitted = architecture === 'stumps' ? estimateStumps(data) : estimateLogistic(data, 0.004);
  return { version: 'fx-fusion-3.0.0', architecture, ...fitted };
}

export function calibrateFusionModel(model, rows) {
  const recalibration = estimateLogistic(rows.map(row => ({
    label: row.label,
    features: [fusionLogit(model, fusionFeatures(row.signal, model.architecture))]
  })), 0.002, 600);
  return {
    ...model,
    calibration: { slope: Math.max(0.05, recalibration.weights[0]), intercept: recalibration.bias }
  };
}
