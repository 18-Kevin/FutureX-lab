/*
 * Reproducible training for the FutureX scam-language classifier.
 *
 * Dataset: UCI SMS Spam Collection (CC BY 4.0), Almeida & Hidalgo (2011).
 * DOI: https://doi.org/10.24432/C5CC84
 *
 * Usage:
 *   node ml/train.mjs                # download if needed, train, write model + report
 *   node ml/train.mjs --data path    # use a local TSV copy
 *   node ml/train.mjs --audit        # evaluate grouped splits without publishing weights
 *
 * The script exits non-zero if the dataset hash does not match the pinned
 * UCI file, so a benchmark cannot silently be produced from different data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import { HASH_BUCKETS, vectorize, sigmoid } from '../shared/detection/features.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_PATH = path.join(ROOT, 'ml', 'data', 'sms.tsv');
const MODEL_PATH = path.join(ROOT, 'shared', 'detection', 'model.mjs');
const REPORT_JSON = path.join(ROOT, 'ml', 'reports', 'scam-model-benchmark.json');
const REPORT_MD = path.join(ROOT, 'ml', 'reports', 'scam-model-benchmark.md');
const DATASET_URL =
  'https://raw.githubusercontent.com/justmarkham/pycon-2016-tutorial/master/data/sms.tsv';
const PINNED_SHA256 = '7d039a24a6083ed9ef0f806ebad56bbb976e3aeb8de05669173bfdc4996c239d';
const SEED = 0x46584c32; // "FXL2"
const MODEL_VERSION = 'fx-sms-logreg-1.0.0';

function fail(message) {
  console.error(`train: ${message}`);
  process.exit(1);
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function ensureDataset() {
  const explicit = process.argv.indexOf('--data');
  const requested = explicit !== -1 ? path.resolve(process.argv[explicit + 1]) : DATA_PATH;
  if (!fs.existsSync(requested)) {
    fs.mkdirSync(path.dirname(requested), { recursive: true });
    console.log(`Downloading ${DATASET_URL}`);
    const response = await fetch(DATASET_URL, {
      headers: { 'User-Agent': 'FutureX-Lab-model-training/1.0' }
    });
    if (!response.ok) fail(`dataset download failed with HTTP ${response.status}`);
    fs.writeFileSync(requested, Buffer.from(await response.arrayBuffer()));
  }
  const buffer = fs.readFileSync(requested);
  const digest = sha256(buffer);
  if (digest !== PINNED_SHA256) {
    fail(
      `dataset hash mismatch\nexpected ${PINNED_SHA256}\nreceived ${digest}\n` +
        'Remove the local file or supply the pinned UCI SMS Spam Collection TSV.'
    );
  }
  return { buffer, digest, path: requested };
}

function parseDataset(buffer) {
  const rows = [];
  const lines = buffer.toString('utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    const tab = line.indexOf('\t');
    if (tab === -1) continue;
    const label = line.slice(0, tab).trim().toLowerCase();
    const text = line.slice(tab + 1).trim();
    if ((label === 'spam' || label === 'ham') && text) {
      rows.push({ label: label === 'spam' ? 1 : 0, text });
    }
  }
  if (rows.length < 5000) fail(`parsed only ${rows.length} rows; expected the full corpus`);
  return rows;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const j = Math.floor(random() * (index + 1));
    [copy[index], copy[j]] = [copy[j], copy[index]];
  }
  return copy;
}

function splitDataset(rows) {
  const random = mulberry32(SEED);
  const spam = shuffle(rows.filter((row) => row.label === 1), random);
  const ham = shuffle(rows.filter((row) => row.label === 0), random);
  const train = [];
  const validation = [];
  const test = [];

  for (const group of [spam, ham]) {
    const a = Math.floor(group.length * 0.7);
    const b = Math.floor(group.length * 0.85);
    train.push(...group.slice(0, a));
    validation.push(...group.slice(a, b));
    test.push(...group.slice(b));
  }

  return {
    train: shuffle(train, random),
    validation: shuffle(validation, random),
    test: shuffle(test, random)
  };
}

function prepare(rows) {
  return rows.map((row) => ({ label: row.label, x: vectorize(row.text), text: row.text }));
}

function logitOf(weights, bias, features) {
  let value = bias;
  for (const [index, weight] of features) value += weight * weights[index];
  return value;
}

function trainLogistic(train, validation) {
  const weights = new Float64Array(HASH_BUCKETS);
  const squared = new Float64Array(HASH_BUCKETS);
  let bias = 0;
  let biasSquared = 0;
  const positive = train.filter((row) => row.label === 1).length;
  const negative = train.length - positive;
  const positiveWeight = train.length / (2 * positive);
  const negativeWeight = train.length / (2 * negative);
  const learningRate = 0.12;
  const epochs = 45;
  const l2 = 2e-6;
  const random = mulberry32(SEED ^ 0xa5a5a5a5);

  let best = { loss: Number.POSITIVE_INFINITY, weights: weights.slice(), bias, epoch: 0 };

  for (let epoch = 1; epoch <= epochs; epoch += 1) {
    const order = shuffle(train, random);
    for (const row of order) {
      const z = logitOf(weights, bias, row.x);
      const prediction = sigmoid(z);
      const classWeight = row.label === 1 ? positiveWeight : negativeWeight;
      const gradient = (prediction - row.label) * classWeight;

      for (const [index, value] of row.x) {
        const g = gradient * value + l2 * weights[index];
        squared[index] += g * g;
        weights[index] -= (learningRate * g) / Math.sqrt(squared[index] + 1e-8);
      }
      biasSquared += gradient * gradient;
      bias -= (learningRate * gradient) / Math.sqrt(biasSquared + 1e-8);
    }

    let loss = 0;
    for (const row of validation) {
      const p = sigmoid(logitOf(weights, bias, row.x));
      const clipped = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
      loss -= row.label * Math.log(clipped) + (1 - row.label) * Math.log(1 - clipped);
    }
    loss /= validation.length;

    if (loss < best.loss) {
      best = { loss, weights: weights.slice(), bias, epoch };
    }
  }

  return best;
}

function calibrate(weights, bias, validation) {
  const logits = validation.map((row) => logitOf(weights, bias, row.x));
  let slope = 1;
  let intercept = 0;
  const learningRate = 0.08;

  for (let step = 0; step < 800; step += 1) {
    let slopeGradient = 0;
    let interceptGradient = 0;
    for (let index = 0; index < logits.length; index += 1) {
      const label = validation[index].label;
      const p = sigmoid(slope * logits[index] + intercept);
      const error = p - label;
      slopeGradient += error * logits[index];
      interceptGradient += error;
    }
    slopeGradient /= logits.length;
    interceptGradient /= logits.length;
    slope -= learningRate * slopeGradient;
    intercept -= learningRate * interceptGradient;
    if (slope < 0.05) slope = 0.05;
  }

  return { slope, intercept };
}

function predict(weights, bias, calibration, features) {
  return sigmoid(calibration.slope * logitOf(weights, bias, features) + calibration.intercept);
}

function chooseThreshold(weights, bias, calibration, validation) {
  let best = { threshold: 0.5, f1: -1 };
  for (let threshold = 0.2; threshold <= 0.8001; threshold += 0.01) {
    const metrics = binaryMetrics(
      validation.map((row) => ({ label: row.label, p: predict(weights, bias, calibration, row.x) })),
      threshold
    );
    if (metrics.f1 > best.f1) best = { threshold: Number(threshold.toFixed(2)), f1: metrics.f1 };
  }
  return best.threshold;
}

function binaryMetrics(rows, threshold) {
  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;
  let brier = 0;
  for (const row of rows) {
    const predicted = row.p >= threshold ? 1 : 0;
    if (predicted === 1 && row.label === 1) tp += 1;
    else if (predicted === 0 && row.label === 0) tn += 1;
    else if (predicted === 1) fp += 1;
    else fn += 1;
    brier += (row.p - row.label) ** 2;
  }

  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  const specificity = tn + fp ? tn / (tn + fp) : 0;
  return {
    threshold,
    tp,
    tn,
    fp,
    fn,
    precision,
    recall,
    f1,
    specificity,
    falsePositiveRate: 1 - specificity,
    falseNegativeRate: 1 - recall,
    accuracy: (tp + tn) / rows.length,
    brier: brier / rows.length,
    n: rows.length,
    positives: rows.filter((row) => row.label === 1).length,
    negatives: rows.filter((row) => row.label === 0).length
  };
}

function wilson(successes, total, z = 1.96) {
  if (!total) return [0, 0];
  const p = successes / total;
  const denominator = 1 + (z * z) / total;
  const centre = p + (z * z) / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
  return [Math.max(0, (centre - spread) / denominator), Math.min(1, (centre + spread) / denominator)];
}

function withIntervals(metrics) {
  const precisionInterval = wilson(metrics.tp, metrics.tp + metrics.fp);
  const recallInterval = wilson(metrics.tp, metrics.tp + metrics.fn);
  return {
    ...metrics,
    precision95: precisionInterval.map((value) => Number(value.toFixed(4))),
    recall95: recallInterval.map((value) => Number(value.toFixed(4)))
  };
}

function expectedCalibrationError(rows, bins = 10) {
  const buckets = Array.from({ length: bins }, () => ({ count: 0, confidence: 0, positives: 0 }));
  for (const row of rows) {
    const index = Math.min(bins - 1, Math.floor(row.p * bins));
    buckets[index].count += 1;
    buckets[index].confidence += row.p;
    buckets[index].positives += row.label;
  }
  let error = 0;
  for (const bucket of buckets) {
    if (!bucket.count) continue;
    error +=
      (bucket.count / rows.length) *
      Math.abs(bucket.confidence / bucket.count - bucket.positives / bucket.count);
  }
  return error;
}

function round(value, places = 4) {
  return Number(value.toFixed(places));
}

function serializeModel(weights, bias, calibration, threshold, version = MODEL_VERSION, generator = 'ml/train.mjs') {
  const pairs = [];
  for (let index = 0; index < weights.length; index += 1) {
    if (Math.abs(weights[index]) > 1e-5) pairs.push([index, round(weights[index], 6)]);
  }
  return `/*
 * Generated by ${generator}. Do not edit by hand.
 * Model: ${version} (hashed logistic regression, ${HASH_BUCKETS} buckets)
 * Training data: UCI SMS Spam Collection (CC BY 4.0), Almeida & Hidalgo 2011.
 * DOI: https://doi.org/10.24432/C5CC84
 * This model detects scam/spam language patterns. It is one evidence source,
 * not a security verdict, and it was trained on English SMS messages.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

export const MODEL = ${JSON.stringify(
    {
      version,
      algorithm: 'hashed-unigram-bigram-logistic-regression',
      hashBuckets: HASH_BUCKETS,
      threshold: round(threshold, 2),
      calibration: { slope: round(calibration.slope, 6), intercept: round(calibration.intercept, 6) },
      bias: round(bias, 6),
      weights: pairs,
      training: {
        dataset: 'UCI SMS Spam Collection',
        license: 'CC BY 4.0',
        doi: '10.24432/C5CC84',
        language: 'en'
      }
    }
  )};

export default MODEL;
`;
}

function markdownReport(report) {
  const test = report.test;
  return `# FutureX scam-language model benchmark

Generated: ${report.generatedAt}

## Model

- Version: \`${report.model.version}\`
- Algorithm: hashed unigram + bigram logistic regression (${report.model.hashBuckets} buckets)
- Calibration: Platt scaling fitted on a held-out validation split
- Decision threshold selected on validation: **${report.model.threshold}**
- Output: calibrated probability that a message is scam/spam-like

## Dataset

- **UCI SMS Spam Collection** (Almeida & Hidalgo, 2011)
- Licence: CC BY 4.0
- DOI: https://doi.org/10.24432/C5CC84
- SHA-256 of the pinned TSV: \`${report.dataset.sha256}\`
- Rows: ${report.dataset.rows} (${report.dataset.spam} spam, ${report.dataset.ham} ham)
- Split: ${report.dataset.split.train} train / ${report.dataset.split.validation} validation / ${report.dataset.split.test} test, stratified, fixed seed
- Language: English SMS messages. This is **not** a phishing-email or multilingual benchmark.

## Held-out test results

| Metric | Value |
|---|---:|
| Accuracy | ${(test.accuracy * 100).toFixed(2)}% |
| Precision | ${(test.precision * 100).toFixed(2)}% (95% CI ${(test.precision95[0] * 100).toFixed(1)}–${(test.precision95[1] * 100).toFixed(1)}%) |
| Recall | ${(test.recall * 100).toFixed(2)}% (95% CI ${(test.recall95[0] * 100).toFixed(1)}–${(test.recall95[1] * 100).toFixed(1)}%) |
| F1 | ${(test.f1 * 100).toFixed(2)}% |
| False positives | ${test.fp} / ${test.negatives} ham messages (${(test.falsePositiveRate * 100).toFixed(2)}%) |
| False negatives | ${test.fn} / ${test.positives} spam messages (${(test.falseNegativeRate * 100).toFixed(2)}%) |
| Brier score | ${test.brier.toFixed(4)} (lower is better) |
| Expected calibration error (10 bins) | ${(test.ece * 100).toFixed(2)} percentage points |

Confusion matrix: TP ${test.tp}, FP ${test.fp}, TN ${test.tn}, FN ${test.fn}.

## Threshold sweep on the test set

| Threshold | Precision | Recall | F1 | False positive rate |
|---:|---:|---:|---:|---:|
${report.sweep
  .map(
    (row) =>
      `| ${row.threshold.toFixed(2)} | ${(row.precision * 100).toFixed(1)}% | ${(row.recall * 100).toFixed(1)}% | ${(row.f1 * 100).toFixed(1)}% | ${(row.falsePositiveRate * 100).toFixed(1)}% |`
  )
  .join('\n')}

## Interpretation and limits

- The benchmark measures SMS spam classification, not all fraud. A low false-positive rate on this corpus does not guarantee the same rate on email, chat apps, or other languages.
- The text classifier is one signal in the FutureX engine. Deterministic URL, sender-authentication and manipulation rules can raise or lower the overall verdict.
- Training data is historical (collected up to 2011) and English-only. Out-of-domain performance is unknown until independent evaluation is performed.
- No LLM is used for this score. The model runs offline in Node, the browser extension and the desktop app.
- Re-run with \`node ml/train.mjs\`; the script verifies the dataset SHA-256 and uses a fixed seed.
`;
}

function templateKey(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/(?:https?:\/\/|www\.)\S+/g, ' url ')
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/g, ' email ')
    .replace(/[0-9]+/g, '#')
    .replace(/[^a-z#]+/g, ' ')
    .trim();
}

function distinctRows(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = templateKey(row.text) || row.text;
    const group = groups.get(key) || [];
    group.push(row);
    groups.set(key, group);
  }
  const clean = [];
  let conflictingRows = 0;
  for (const group of groups.values()) {
    if (group.some((item) => item.label !== group[0].label)) {
      conflictingRows += group.length;
    } else {
      clean.push(group[0]);
    }
  }
  return { clean, groups: groups.size, conflictingRows };
}

function overlap(first, second, key) {
  const seen = new Set(first.map((row) => key(row.text)));
  const matches = second.filter((row) => seen.has(key(row.text)));
  return { rows: matches.length, spam: matches.filter((row) => row.label).length };
}

function latency(samples) {
  const ordered = samples.slice().sort((a, b) => a - b);
  return Object.fromEntries([0.5, 0.95].map((p) => ['p' + p * 100, round(ordered[Math.ceil(ordered.length * p) - 1], 3)]));
}

function calibrateFusion(rows, usesLanguage) {
  // Single-scale logistic fit with regularization. Learn only on the separate fusion split.
  const weights = [0, 0, 0];
  function features(row) {
    return [1, row.score / 100, usesLanguage ? (row.languageProbability ?? 0) : 0];
  }
  function probability(row) {
    return sigmoid(features(row).reduce((total, feature, index) => total + feature * weights[index], 0));
  }
  for (let step = 0; step < 2400; step += 1) {
    const gradient = [0, 0, 0];
    for (const row of rows) {
      const error = probability(row) - row.label;
      features(row).forEach((feature, index) => { gradient[index] += error * feature; });
    }
    gradient.forEach((value, index) => {
      weights[index] -= 0.6 * (value / rows.length + (index ? 0.002 * weights[index] : 0));
    });
  }
  return { probability, coefficients: weights.map((weight) => round(weight)) };
}

async function runGroupedAudit(dataset, rows) {
  const historical = splitDataset(rows);
  const { clean, groups, conflictingRows } = distinctRows(rows);
  const { train, validation, test } = splitDataset(clean);
  const tuning = splitDataset(validation);
  const fit = prepare(train);
  const modelValidation = prepare(tuning.train);
  const best = trainLogistic(fit, modelValidation);
  const calibration = calibrate(best.weights, best.bias, modelValidation);
  const threshold = chooseThreshold(best.weights, best.bias, calibration, modelValidation);
  const { detectMessageWithClassifier } = await import('../shared/detection/index.mjs');
  function heldOutClassifier(text, { minTokens }) {
    const features = vectorize(text);
    if (features.length < minTokens * 3) return { available: false, probability: null };
    const probability = predict(best.weights, best.bias, calibration, features);
    return { available: true, probability, threshold, model: 'fx-sms-grouped-candidate' };
  }
  let timings = [];
  function engine(row) {
    const started = performance.now();
    const result = detectMessageWithClassifier(row.text, { language: 'en', locale: 'en' }, heldOutClassifier);
    timings.push(performance.now() - started);
    return {
      label: row.label,
      score: result.score,
      verdict: result.verdict,
      languageProbability: result.meta.ml.probability
    };
  }
  function evaluate(rows, cutoff) {
    return {
      ...withIntervals(binaryMetrics(rows, cutoff)),
      ece: expectedCalibrationError(rows)
    };
  }
  function engineMetrics(rows, predicate) {
    const { brier, threshold, ...metrics } = withIntervals(binaryMetrics(
      rows.map((row) => ({ label: row.label, p: Number(predicate(row.verdict)) })), 0.5
    ));
    return metrics;
  }
  const fusionRows = tuning.validation.map(engine);
  const thresholdRows = tuning.test.map(engine);
  timings = [];
  const testRows = test.map(engine);
  const engineLatency = latency(timings);
  const language = test.map((row) => {
    const started = performance.now();
    const p = predict(best.weights, best.bias, calibration, vectorize(row.text));
    return { label: row.label, p, elapsed: performance.now() - started };
  });
  const uncertain = testRows.filter((row) => row.verdict === 'uncertain');
  const fusionCandidates = [false, true].map((usesLanguage) => {
    const candidate = calibrateFusion(fusionRows, usesLanguage);
    const scores = thresholdRows.map((row) => ({ label: row.label, p: candidate.probability(row) }));
    let selected = { f1: -1, threshold: 0.5 };
    for (let n = 10; n <= 90; n += 1) {
      const metrics = binaryMetrics(scores, n / 100);
      if (metrics.f1 > selected.f1) selected = metrics;
    }
    return {
      usesSeparateLanguageProbability: usesLanguage,
      coefficients: candidate.coefficients,
      test: evaluate(testRows.map((row) => ({ label: row.label, p: candidate.probability(row) })), selected.threshold)
    };
  });
  const report = {
    dataset: {
      name: 'UCI SMS Spam Collection',
      license: 'CC BY 4.0',
      doi: '10.24432/C5CC84',
      sha256: dataset.digest,
      rows: rows.length,
      templateGroups: groups,
      conflictingRows,
      retainedRepresentatives: clean.length,
      exactHistoricalTestOverlapWithTrain: overlap(historical.train, historical.test, (text) => text),
      templateHistoricalTestOverlapWithTrain: overlap(historical.train, historical.test, templateKey),
      templateHistoricalTestOverlapWithTrainOrValidation: overlap([...historical.train, ...historical.validation], historical.test, templateKey),
      groupedTestOverlapWithTrainOrValidation: overlap([...train, ...validation], test, (text) => templateKey(text) || text),
      groupedSplit: {
        train: train.length,
        modelValidation: tuning.train.length,
        fusionFit: fusionRows.length,
        fusionThreshold: thresholdRows.length,
        test: test.length
      }
    },
    classifier: {
      ...evaluate(language, threshold),
      latencyMs: latency(language.map((row) => row.elapsed))
    },
    engine: {
      risky: engineMetrics(testRows, (verdict) => verdict !== 'low'),
      highOnly: engineMetrics(testRows, (verdict) => verdict === 'high'),
      abstention: { count: uncertain.length, spam: uncertain.filter((row) => row.label).length, rate: uncertain.length / test.length },
      latencyMs: engineLatency
    },
    fusionCandidates
  };
  const output = path.join(ROOT, 'ml', 'reports', 'fte-grouped-audit.json');
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log('Grouped evaluation written to', path.relative(ROOT, output));
}

export {
  ensureDataset, parseDataset, splitDataset, prepare, trainLogistic, calibrate,
  predict, chooseThreshold, binaryMetrics, expectedCalibrationError, withIntervals,
  distinctRows, templateKey, overlap, latency, shuffle, mulberry32, serializeModel
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}

async function main() {
  const dataset = await ensureDataset();
  const rows = parseDataset(dataset.buffer);
  if (process.argv.includes('--audit')) {
    await runGroupedAudit(dataset, rows);
    return;
  }
  const splits = splitDataset(rows);
  const train = prepare(splits.train);
  const validation = prepare(splits.validation);
  const test = prepare(splits.test);

  console.log(
    `Training on ${train.length} rows, validating on ${validation.length}, testing on ${test.length}`
  );
  const best = trainLogistic(train, validation);
  const calibration = calibrate(best.weights, best.bias, validation);
  const threshold = chooseThreshold(best.weights, best.bias, calibration, validation);
  const testRows = test.map((row) => ({
    label: row.label,
    p: predict(best.weights, best.bias, calibration, row.x)
  }));
  const testMetrics = withIntervals(binaryMetrics(testRows, threshold));
  testMetrics.ece = expectedCalibrationError(testRows);
  const sweep = [0.35, 0.5, 0.65, threshold]
    .filter((value, index, list) => list.indexOf(value) === index)
    .sort((a, b) => a - b)
    .map((value) => withIntervals(binaryMetrics(testRows, value)));

  const report = {
    generatedAt: new Date().toISOString(),
    model: {
      version: MODEL_VERSION,
      algorithm: 'hashed-unigram-bigram-logistic-regression',
      hashBuckets: HASH_BUCKETS,
      threshold,
      validationLogLoss: round(best.loss, 6),
      bestEpoch: best.epoch,
      calibration: { slope: round(calibration.slope, 6), intercept: round(calibration.intercept, 6) }
    },
    dataset: {
      name: 'UCI SMS Spam Collection',
      licence: 'CC BY 4.0',
      doi: '10.24432/C5CC84',
      sha256: dataset.digest,
      rows: rows.length,
      spam: rows.filter((row) => row.label === 1).length,
      ham: rows.filter((row) => row.label === 0).length,
      split: {
        train: train.length,
        validation: validation.length,
        test: test.length
      }
    },
    test: testMetrics,
    sweep
  };

  fs.mkdirSync(path.dirname(MODEL_PATH), { recursive: true });
  fs.mkdirSync(path.dirname(REPORT_JSON), { recursive: true });
  fs.writeFileSync(MODEL_PATH, serializeModel(best.weights, best.bias, calibration, threshold));
  fs.writeFileSync(REPORT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(REPORT_MD, markdownReport(report));

  // Score the legacy engine with the exact historical artifact just written.
  const { detectMessageWithClassifier } = await import('../shared/detection/index.mjs');
  const { makeScamClassifier } = await import('../shared/detection/ml.mjs');
  const { MODEL } = await import(`${pathToFileURL(MODEL_PATH).href}?bench=${Date.now()}`);
  const classify = makeScamClassifier(MODEL);
  const engineRows = test.map((row) => {
    const result = detectMessageWithClassifier(row.text, { language: 'en', locale: 'en' }, classify);
    return {
      label: row.label,
      verdict: result.verdict,
      risky: result.verdict !== 'low',
      high: result.verdict === 'high'
    };
  });
  function engineMetrics(selector) {
    let tp = 0;
    let tn = 0;
    let fp = 0;
    let fn = 0;
    for (const row of engineRows) {
      const predicted = selector(row) ? 1 : 0;
      if (predicted === 1 && row.label === 1) tp += 1;
      else if (predicted === 0 && row.label === 0) tn += 1;
      else if (predicted === 1) fp += 1;
      else fn += 1;
    }
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    return {
      tp,
      tn,
      fp,
      fn,
      precision: round(precision, 4),
      recall: round(recall, 4),
      f1: round(precision + recall ? (2 * precision * recall) / (precision + recall) : 0, 4),
      falsePositiveRate: round(tn + fp ? fp / (tn + fp) : 0, 4),
      falseNegativeRate: round(tp + fn ? fn / (tp + fn) : 0, 4)
    };
  }
  report.engineTest = {
    risky: engineMetrics((row) => row.risky),
    highOnly: engineMetrics((row) => row.high),
    note:
      'Full shared engine (rules + ML + URL) on the UCI SMS held-out split. Uncertain and high are both counted as risky for the first row; "No significant risk" is the only negative prediction.'
  };
  fs.writeFileSync(REPORT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(
    REPORT_MD,
    `${markdownReport(report)}
  ## Full engine on the held-out SMS split

  The full shared engine was run on the same ${engineRows.length} held-out rows. Treating **Uncertain** and **High risk** as a positive detection:

  | Metric | Value |
  |---|---:|
  | Precision | ${(report.engineTest.risky.precision * 100).toFixed(2)}% |
  | Recall | ${(report.engineTest.risky.recall * 100).toFixed(2)}% |
  | F1 | ${(report.engineTest.risky.f1 * 100).toFixed(2)}% |
  | False positives | ${report.engineTest.risky.fp} ham messages |
  | False negatives | ${report.engineTest.risky.fn} spam messages |

  Counting only **High risk** as a positive detection:

  | Metric | Value |
  |---|---:|
  | Precision | ${(report.engineTest.highOnly.precision * 100).toFixed(2)}% |
  | Recall | ${(report.engineTest.highOnly.recall * 100).toFixed(2)}% |
  | F1 | ${(report.engineTest.highOnly.f1 * 100).toFixed(2)}% |
  | False positives | ${report.engineTest.highOnly.fp} ham messages |
  | False negatives | ${report.engineTest.highOnly.fn} spam messages |

  This is an SMS benchmark; it does not establish accuracy on email, social media, or other languages.
  `
  );

  console.log(`Model written to ${path.relative(ROOT, MODEL_PATH)}`);
  console.log(`Benchmark written to ${path.relative(ROOT, REPORT_MD)}`);
  console.log(
    `Test precision ${(testMetrics.precision * 100).toFixed(2)}%, recall ${(
      testMetrics.recall * 100
    ).toFixed(2)}%, F1 ${(testMetrics.f1 * 100).toFixed(2)}%, FP ${testMetrics.fp}, FN ${testMetrics.fn}`
  );
  console.log(
    `Engine risky precision ${(report.engineTest.risky.precision * 100).toFixed(2)}%, recall ${(
      report.engineTest.risky.recall * 100
    ).toFixed(2)}%`
  );
}
