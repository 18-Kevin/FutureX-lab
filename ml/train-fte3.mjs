/*
 * Grouped, out-of-fold research and optional FTE 3.0 artifact export.
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  ensureDataset, parseDataset, distinctRows, splitDataset, prepare,
  trainLogistic, calibrate, predict, chooseThreshold, binaryMetrics,
  expectedCalibrationError, withIntervals, overlap, templateKey,
  latency, shuffle, mulberry32, serializeModel
} from './train.mjs';
import { detectMessageWithClassifier } from '../shared/detection/index.mjs';
import { vectorize } from '../shared/detection/features.mjs';
import { classifyLegacyScamLanguage } from '../shared/detection/ml.mjs';
import {
  isFusionEligible, calibratedFusionProbability, scoreLearnedMessage, hasUncorroboratedLanguage
} from '../shared/detection/fusion.mjs';
import { fitFusion, calibrateFusionModel, logLoss } from './fusion-research.mjs';

const root = path.resolve(import.meta.dirname, '..');
const flags = process.argv.slice(2);
const architectures = ['score-stack', 'additive', 'interactions', 'stumps'];
const modelVersion = 'fx-sms-logreg-3.0.0';
const independentHash = '1bbd1e9e82c3ea023112207b80da268a5c4a07d2353c2b0898360ab037fa9a64';
const seed = 0x46583330;
const dataset = await ensureDataset();
const rawRows = parseDataset(dataset.buffer);
const { clean } = distinctRows(rawRows);
const partitions = splitDataset(clean);
const tuning = splitDataset(partitions.validation);
const baseValidation = prepare(tuning.train);
const training = prepare(partitions.train);
const holdout = partitions.test;
const fit = trainLogistic(training, baseValidation);
const calibration = calibrate(fit.weights, fit.bias, baseValidation);
const languageThreshold = chooseThreshold(fit.weights, fit.bias, calibration, baseValidation);

// Use the exact rounded inputs that the runtime serialization retains.
const baseModel = {
  weights: fit.weights.map(value => {
    const rounded = Number(value.toFixed(6));
    return Math.abs(rounded) > 1e-5 ? rounded : 0;
  }),
  bias: Number(fit.bias.toFixed(6))
};
const roundedCalibration = Object.fromEntries(Object.entries(calibration).map(([key, value]) => [key, Number(value.toFixed(6))]));

function classifier(fitted, transform) {
  return (text, { minTokens }) => {
    const vector = vectorize(text);
    if (vector.length < minTokens * 3) return { available: false, probability: null, model: modelVersion };
    return {
      available: true,
      probability: predict(fitted.weights, fitted.bias, transform, vector),
      threshold: languageThreshold,
      model: modelVersion
    };
  };
}

function example(row, classify, language = 'en') {
  let signal;
  const start = performance.now();
  const legacy = detectMessageWithClassifier(row.text, { language, locale: 'en' }, classify, input => {
    signal = input;
    return null;
  });
  return { label: row.label, signal, legacy, elapsed: performance.now() - start };
}

function folds(rows) {
  const random = mulberry32(seed);
  const buckets = Array.from({ length: 5 }, () => []);
  for (const label of [0, 1]) {
    shuffle(rows.filter(row => row.label === label), random).forEach((row, index) => {
      buckets[index % buckets.length].push(row);
    });
  }
  return buckets;
}

function eligible(rows) {
  return rows.filter(row => row.signal && isFusionEligible(row.signal));
}

function verdict(row, model) {
  return (row.signal && scoreLearnedMessage(model, row.signal))?.verdict || row.legacy.verdict;
}

function outcomes(rows, decide) {
  const decided = rows.map(row => ({ label: row.label, verdict: decide(row) }));
  const high = withIntervals(binaryMetrics(decided.map(row => ({ label: row.label, p: Number(row.verdict === 'high') })), 0.5));
  const risky = withIntervals(binaryMetrics(decided.map(row => ({ label: row.label, p: Number(row.verdict !== 'low') })), 0.5));
  const uncertain = decided.filter(row => row.verdict === 'uncertain');
  const spam = decided.filter(row => row.label).length;
  const missedAsLow = decided.filter(row => row.label && row.verdict === 'low').length;
  const { brier: highBrier, threshold: highThreshold, ...highOnly } = high;
  const { brier: riskyBrier, threshold: riskyThreshold, ...highOrUncertain } = risky;
  return { highOnly, highOrUncertain, uncertain: uncertain.length, uncertainRate: uncertain.length / decided.length,
    spamRatedLow: missedAsLow, spamRatedLowRate: missedAsLow / spam };
}

function calibrationMetrics(rows, model) {
  const predicted = eligible(rows).map(row => ({ label: row.label, p: calibratedFusionProbability(model, row.signal) }));
  return {
    n: predicted.length,
    brier: binaryMetrics(predicted, 0.5).brier,
    ece: expectedCalibrationError(predicted),
    logLoss: logLoss(predicted, row => row.p)
  };
}

function selectThresholds(rows, model) {
  // Decision tuning stays on validation. Keep an uncertainty band and cap the high-risk ham error.
  const scores = rows.map(row => ({
    row, p: row.signal && isFusionEligible(row.signal) ? calibratedFusionProbability(model, row.signal) : null
  }));
  const maxHighFalsePositive = Math.floor(rows.filter(row => !row.label).length * 0.0125);
  const positives = rows.filter(row => row.label).length;
  const maxMissedAsLow = Math.floor(positives * 0.10);
  let bestF1 = -1;
  let plateaus = [];
  for (let tick = 5; tick <= 95; tick++) {
    const high = tick / 100;
    const metrics = binaryMetrics(scores.map(({ row, p }) => ({
      label: row.label, p: Number(p === null ? row.legacy.verdict === 'high' : p >= high && !hasUncorroboratedLanguage(row.signal))
    })), 0.5);
    if (metrics.fp > maxHighFalsePositive || metrics.f1 < bestF1) continue;
    if (metrics.f1 > bestF1) {
      bestF1 = metrics.f1;
      plateaus = [];
    }
    const last = plateaus.at(-1);
    if (last && last.end + 1 === tick) last.end = tick;
    else plateaus.push({ start: tick, end: tick });
  }
  const band = plateaus.sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  const high = band ? Math.round((band.start + band.end) / 2) / 100 : 0.95;
  let low = 0.01;
  for (let tick = 1; tick <= Math.round(high * 100) - 4; tick++) {
    const cut = tick / 100;
    const misses = scores.filter(({ row, p }) => row.label && (p === null ? row.legacy.verdict === 'low' :
      hasUncorroboratedLanguage(row.signal) ||
      (p < cut && !(row.signal.legacyScore >= 58 && row.signal.portableThreat)))).length;
    if (misses > maxMissedAsLow) break;
    low = cut;
  }
  return { low, high };
}

function independentRows(file) {
  if (!file) return null;
  const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (digest !== independentHash) throw new Error('Unexpected IMC 2025 SMS dataset hash.');
  const parsed = JSON.parse(execFileSync('python3', ['-c', `
import csv, json, sys
with open(sys.argv[1], encoding="utf-8-sig", newline="") as source:
    reader = csv.DictReader(source)
    rows = [{"text": row["text"], "label": 1} for row in reader
            if row["language"] == "English" and row["text"].strip() and row["scam_type"].strip()]
    print(json.dumps(rows))
`, file], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }));
  const seen = new Set(rawRows.map(row => templateKey(row.text) || row.text));
  const independent = distinctRows(parsed).clean;
  return {
    original: parsed.length,
    groups: independent.length,
    rows: independent.filter(row => !seen.has(templateKey(row.text) || row.text))
  };
}

const oofBuckets = folds(training);
const outOfFold = oofBuckets.flatMap((bucket, index) => {
  const remaining = oofBuckets.filter((_, idx) => idx !== index).flat();
  const fitted = trainLogistic(remaining, baseValidation);
  const transform = calibrate(fitted.weights, fitted.bias, baseValidation);
  const classify = classifier(fitted, transform);
  return bucket.map(row => example(row, classify));
});
const classify = classifier(baseModel, roundedCalibration);
const calibrationRows = tuning.validation.map(row => example(row, classify));
const selectionRows = tuning.test.map(row => example(row, classify));

const candidates = architectures.map(architecture => {
  const uncalibrated = fitFusion(eligible(outOfFold), architecture);
  const model = calibrateFusionModel(uncalibrated, eligible(calibrationRows));
  const reversed = calibrateFusionModel(uncalibrated, eligible(selectionRows));
  const forwardMetrics = calibrationMetrics(selectionRows, model);
  const reverseMetrics = calibrationMetrics(calibrationRows, reversed);
  const cvLogLoss = (forwardMetrics.logLoss * forwardMetrics.n + reverseMetrics.logLoss * reverseMetrics.n) /
    (forwardMetrics.n + reverseMetrics.n);
  model.thresholds = selectThresholds(selectionRows, model);
  return {
    model,
    validation: outcomes(selectionRows, row => verdict(row, model)),
    validationCalibration: forwardMetrics,
    cvLogLoss
  };
});
const ordered = candidates.slice().sort((a, b) =>
  a.cvLogLoss - b.cvLogLoss ||
  b.validation.highOnly.f1 - a.validation.highOnly.f1 ||
  architectures.indexOf(a.model.architecture) - architectures.indexOf(b.model.architecture)
);
const selected = ordered[0];

const test = holdout.map(row => example(row, classify));
const auto = holdout.map(row => example(row, classify, 'auto'));
const legacy = outcomes(test, row => row.legacy.verdict);
const language = holdout.map(row => ({
  label: row.label, p: predict(baseModel.weights, baseModel.bias, roundedCalibration, vectorize(row.text))
}));
const externalIndex = flags.indexOf('--independent');
const independent = independentRows(externalIndex === -1 ? null : flags[externalIndex + 1]);
const external = independent?.rows.map(row => example(row, classify));

for (const candidate of candidates) {
  const { model } = candidate;
  candidate.test = outcomes(test, row => verdict(row, model));
  candidate.testCalibration = calibrationMetrics(test, model);
  if (external) {
    candidate.externalHighRecall = external.filter(row => verdict(row, model) === 'high').length / external.length;
  }
}

const externalLegacy = external ? external.filter(row => row.legacy.verdict === 'high').length / external.length : null;
const fuse = signal => scoreLearnedMessage(selected.model, signal);
function runtimeOutcomes(rows) {
  return outcomes(rows, row => detectMessageWithClassifier(row.text, {}, classify, fuse, classifyLegacyScamLanguage).verdict);
}
const externalRuntime = independent?.rows.map(row => ({
  before: detectMessageWithClassifier(row.text, {}, classifyLegacyScamLanguage).verdict,
  after: detectMessageWithClassifier(row.text, {}, classify, fuse, classifyLegacyScamLanguage).verdict
}));

const paired = test.map(row => ({ label: row.label, old: row.legacy.verdict === 'high', next: verdict(row, selected.model) === 'high' }));
const random = mulberry32(seed ^ 7);
const deltas = Array.from({ length: 2000 }, () => {
  const counts = [[0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < paired.length; i++) {
    const item = paired[Math.floor(random() * paired.length)];
    for (const [index, positive] of [item.old, item.next].entries()) {
      if (positive && item.label) counts[index][0]++;
      else if (positive) counts[index][1]++;
      else if (item.label) counts[index][2]++;
    }
  }
  const score = ([tp, fp, fn]) => 2 * tp / (2 * tp + fp + fn);
  return score(counts[1]) - score(counts[0]);
}).sort((a, b) => a - b);
const testLatency = [];
for (const row of test) {
  const start = performance.now();
  verdict(row, selected.model);
  testLatency.push(performance.now() - start);
}

const checks = {
  improvedHighF1: selected.test.highOnly.f1 >= legacy.highOnly.f1 + 0.015,
  hamErrorIncreaseBelowOnePoint: selected.test.highOnly.falsePositiveRate <= legacy.highOnly.falsePositiveRate + 0.01,
  externalRecallWithinTwoPoints: external !== undefined && selected.externalHighRecall >= externalLegacy - 0.02
};
const report = {
  dataset: {
    sha256: dataset.digest, groups: clean.length, train: training.length,
    textValidation: baseValidation.length, fusionCalibration: calibrationRows.length,
    selection: selectionRows.length, test: test.length,
    templateOverlap: overlap([...partitions.train, ...partitions.validation], holdout, templateKey)
  },
  policy: {
    thresholds: 'Midpoint of the widest best-F1 high threshold plateau with no more than 1.25% ham false positives. Target at most 10% spam rated low on validation when feasible.',
    modelSelection: 'Lowest pooled two-fold validation log loss with calibration fitted on the opposite fold; ties by validation F1 and fixed architecture order.',
    rollout: checks
  },
  chosen: selected.model.architecture,
  classifier: { ...withIntervals(binaryMetrics(language, languageThreshold)), ece: expectedCalibrationError(language) },
  baseline: legacy,
  candidates,
  autoLanguage: {
    eligible: eligible(auto).length,
    baseline: outcomes(auto, row => row.legacy.verdict),
    selected: outcomes(auto, row => verdict(row, selected.model)),
    runtime: runtimeOutcomes(holdout)
  },
  pairedDeltaF1Interval95: [deltas[50], deltas[1949]],
  latencyMs: { detectionBeforeFusion: latency(test.map(row => row.elapsed)), fusionDecision: latency(testLatency) },
  independent: external ? {
    doi: '10.1145/3730567.3764431', license: 'CC BY 4.0', sha256: independentHash,
    reportedEnglish: independent.original, distinct: independent.groups, size: external.length,
    baselineHighRecall: externalLegacy,
    selectedHighRecall: selected.externalHighRecall, eligible: eligible(external).length,
    runtimeAutoLanguage: {
      beforeHighRecall: externalRuntime.filter(row => row.before === 'high').length / externalRuntime.length,
      afterHighRecall: externalRuntime.filter(row => row.after === 'high').length / externalRuntime.length,
      afterUncertainRate: externalRuntime.filter(row => row.after === 'uncertain').length / externalRuntime.length
    },
    kind: 'Positive-only English smishing reports; precision and false positive rate are unavailable.'
  } : null
};
const out = flags.includes('--publish') ? path.join(root, 'ml', 'reports', 'fte3-benchmark.json') : null;
if (out) {
  if (!Object.values(checks).every(Boolean)) throw new Error('The candidate did not meet the recorded promotion checks.');
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  const header = '/* Generated by ml/train-fte3.mjs. Copyright (c) 2026 FutureX Lab. */\n';
  fs.writeFileSync(path.join(root, 'shared', 'detection', 'fusion-model.mjs'),
    header + 'export const FUSION_MODEL = ' + JSON.stringify(selected.model, null, 2) + ';\n');
  fs.writeFileSync(path.join(root, 'shared', 'detection', 'model-fte3.mjs'),
    serializeModel(baseModel.weights, baseModel.bias, roundedCalibration, languageThreshold, modelVersion, 'ml/train-fte3.mjs'));
}
console.log(JSON.stringify(report, null, 2));
