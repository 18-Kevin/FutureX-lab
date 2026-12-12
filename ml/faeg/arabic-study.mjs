/* Research-only Arabic SMS scoring. Keeps production language and decision policy intact. */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { detectMessage, ENGINE_VERSION } from '../../shared/detection/index.mjs';
import { collectMessageSignals } from '../../shared/detection/message-channel.mjs';
import { registrableDomain } from '../../shared/detection/sender.mjs';
import { calibrate, predict, trainLogistic } from '../train.mjs';
import { loadArabicDataset } from '../evaluate-arabic.mjs';
import { binary, partition } from './benchmark.mjs';
import { modelFeatures } from './evidence.mjs';

const URLS = /\b(?:https?:\/\/|www\.)[^\s<>"']+/giu;
const SHARED_DOMAINS = new Set(['bit.ly', 't.co', 'wa.me', 'tinyurl.com', 'google.com', 'facebook.com', 'example.org', 'example.com']);
const methods = ['words', 'subwords', 'graph'];
const [csv, previousCorpus] = process.argv.slice(2);
if (!csv || !previousCorpus) throw new Error('Usage: node ml/faeg/arabic-study.mjs ARABIC_CSV PREPARED_JSONL');

function normalizeArabic(text) {
  return text.normalize('NFKC')
    .replace(/[\u0640\u0610-\u061a\u064b-\u065f\u0670]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ى/gu, 'ي');
}

function identity(text) {
  const normalized = normalizeArabic(text).toLowerCase().replace(URLS, ' urltoken ').replace(/\p{N}+/gu, ' numbertoken ');
  const tokens = normalized.match(/[\p{L}\p{M}]+/gu) || [];
  return tokens.join(' ');
}

function groupRow(text, label, source) {
  const key = identity(text);
  const keys = ['exact:' + key];
  const words = key.split(' ');
  if (words.length >= 12) {
    keys.push('start:' + words.slice(0, 8).join(' '), 'end:' + words.slice(-8).join(' '));
  }
  for (const match of text.matchAll(URLS)) {
    try {
      const url = new URL(match[0].startsWith('www.') ? 'https://' + match[0] : match[0]);
      const domain = registrableDomain(url.hostname);
      if (domain && !SHARED_DOMAINS.has(domain)) keys.push('domain:' + domain);
    } catch { /* malformed URLs still contribute to the text template */ }
  }
  return { key, keys, label, source, text };
}

function sample(row, method) {
  const context = collectMessageSignals(row.text, { channel: 'sms', language: 'ar' });
  // Fold lexical forms while retaining sender, URL and safety signals parsed from the original.
  const features = modelFeatures({ ...context, text: normalizeArabic(context.text) }, method);
  return { label: row.label, x: features, keepUncertain: context.warning ||
    context.rules.rawPoints >= 18 || (context.urls.worst?.score || 0) >= 20 };
}

function verdict(row, p, thresholds) {
  if (p >= thresholds.high) return 'high';
  if (p < thresholds.low && !row.keepUncertain) return 'low';
  return 'uncertain';
}

function thresholds(rows, probability) {
  const predictions = rows.map(row => ({ ...row, p: probability(row) }));
  let best = null;
  for (let index = 20; index <= 99; index++) {
    const high = index / 100;
    const stats = binary(predictions.map(row => ({ label: row.label, verdict: verdict(row, row.p, { low: 0, high }) })));
    if (stats.falseAlarmRate > 0.03 || (stats.precision ?? 1) < 0.75) continue;
    if (!best || stats.f1 > best.f1 || (stats.f1 === best.f1 && stats.highFalse <= best.highFalse)) best = { ...stats, high };
  }
  if (!best) throw new Error('Arabic decision fold cannot meet the false-alarm budget.');
  let low = 0;
  for (let index = 1; index <= 25 && index / 100 < best.high; index++) {
    const trial = { high: best.high, low: index / 100 };
    if (predictions.filter(row => row.label && verdict(row, row.p, trial) === 'low').length > 0.03 * (best.highTrue + best.missed)) break;
    low = trial.low;
  }
  return { high: best.high, low };
}

function train(sets, method) {
  const fit = sets.fit.map(row => sample(row, method));
  const stop = sets.stop.map(row => sample(row, method));
  const fitted = trainLogistic(fit, stop);
  const packed = Float32Array.from(fitted.weights);
  const calibration = calibrate(packed, fitted.bias, sets.calibration.map(row => sample(row, method)));
  // Keep the full packed table through evaluation to score unseen hash positions as zero.
  const probability = row => predict(packed, fitted.bias, calibration, row.x);
  return {
    probability, epoch: fitted.epoch, lookupBytes: packed.byteLength,
    thresholds: thresholds(sets.decision.map(row => sample(row, method)), probability)
  };
}

function evaluate(rows, model, method) {
  function score(row) {
    if (!model) {
      const result = detectMessage(row.text, { channel: 'sms', language: 'ar' });
      return { label: row.label, verdict: result.verdict || 'uncertain', p: result.meta?.ml.probability };
    }
    const prepared = sample(row, method);
    const p = model.probability(prepared);
    return { label: row.label, verdict: verdict(prepared, p, model.thresholds), p };
  }
  for (const row of rows.slice(0, 100)) score(row);
  const times = [];
  const scored = rows.map(row => {
    const start = performance.now();
    const result = score(row);
    times.push(performance.now() - start);
    return result;
  });
  times.sort((a, b) => a - b);
  const metric = binary(scored);
  if (!rows.some(row => !row.label)) {
    metric.precision = null;
    metric.f1 = null;
    metric.brier = null;
    metric.ece10 = null;
  }
  return { ...metric, p95ms: Number(times[Math.ceil(.95 * times.length) - 1].toFixed(4)) };
}

const rows = loadArabicDataset(csv).map(([label, text]) => groupRow(text, Number(label === 'spam'), 'arabic-sms'));
for await (const line of createInterface({ input: createReadStream(previousCorpus), crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const row = JSON.parse(line);
  if (row.language === 'ar' && row.source === 'imc' && row.label === 1) {
    rows.push(groupRow(row.text, 1, 'imc-ar'));
  }
}
const { sets, ...split } = partition(rows.filter(row => row.key), 'imc-ar');
for (const fold of ['fit', 'stop', 'calibration', 'decision', 'test']) {
  if (new Set(sets[fold].map(row => row.label)).size !== 2) {
    throw new Error('Arabic ' + fold + ' fold lacks a class.');
  }
}
if (!sets.external.length) throw new Error('Missing the Arabic IMC positive-only cohort.');
const models = { fte: null, ...Object.fromEntries(methods.map(method => [method, train(sets, method)])) };
console.log(JSON.stringify({
  task: 'Arabic SMS spam research, with positive-only IMC external recall',
  baseline: ENGINE_VERSION,
  splits: {
    ...split, campaignKeyOverlap: 0,
    folds: Object.fromEntries(Object.entries(sets).map(([key, values]) => [key, {
      positive: values.filter(row => row.label).length, benign: values.filter(row => !row.label).length
    }]))
  },
  models: Object.fromEntries(methods.map(method => [method, {
    epoch: models[method].epoch, lookupBytes: models[method].lookupBytes, thresholds: models[method].thresholds
  }])),
  groupedTest: Object.fromEntries(Object.entries(models).map(([method, model]) => [method, evaluate(sets.test, model, method)])),
  positiveOnlyHoldout: Object.fromEntries(Object.entries(models).map(([method, model]) => [method, evaluate(sets.external, model, method)])),
  benchmarkPeakRssKiB: process.resourceUsage().maxRSS
}, null, 2));
