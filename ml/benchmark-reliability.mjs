/* Campaign-grouped channel model experiments and artifact export. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { collectMessageSignals } from '../shared/detection/message-channel.mjs';
import { channelFeatures } from '../shared/detection/channel-features.mjs';
import { channelDecision, decisionSignals } from '../shared/detection/channel-decision.mjs';
import { detectMessage as detectPrior } from './baselines/fte30.mjs';
import { binaryMetrics, calibrate, expectedCalibrationError, latency, predict, trainLogistic, withIntervals } from './train.mjs';

const input = process.argv[2];
if (!input) throw new Error('Usage: node ml/benchmark-reliability.mjs /path/to/examples.jsonl [--publish]');
const architectures = ['semantic', 'word', 'subword-fusion'];
const rows = fs.readFileSync(input, 'utf8').trim().split('\n').map(line => JSON.parse(line));
if (rows.some(row => row.source === 'ceas08')) throw new Error('CEAS08 is reserved for the FAEG policy study.');
const groupHash = key => createHash('sha256').update(`fte31:2026:${key}`).digest().readUInt32BE() / 2 ** 32;

function deduplicate(examples) {
  const unique = new Map();
  for (const row of examples) {
    const key = `${row.source}:${row.key}`;
    const old = unique.get(key);
    if (!unique.has(key)) unique.set(key, row);
    else if (old?.label !== row.label) unique.set(key, null);
  }
  return [...unique.values()].filter(Boolean);
}

function campaigns(examples) {
  const parents = examples.map((_, index) => index);
  const seen = new Map();
  const root = index => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  for (const [index, row] of examples.entries()) {
    for (const key of row.campaign) {
      if (seen.has(key)) parents[root(index)] = root(seen.get(key));
      else seen.set(key, index);
    }
  }
  const groups = new Map();
  examples.forEach((row, index) => {
    const group = root(index);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(row);
  });
  return [...groups.values()];
}

function partition(channel, externalSource) {
  const candidates = deduplicate(rows.filter(row => row.channel === channel && row.language === 'en'));
  const train = [];
  const validation = [];
  const test = [];
  const external = [];
  let externalOverlapRemoved = 0;
  let validationOverlapRemoved = 0;
  const groups = campaigns(candidates);
  for (const batch of groups) {
    const sourceTest = batch.filter(row => row.source === externalSource);
    if (sourceTest.length) {
      external.push(...sourceTest);
      externalOverlapRemoved += batch.length - sourceTest.length;
      continue;
    }
    const scenarioValidation = batch.filter(row => row.source === 'scenario-validation');
    if (scenarioValidation.length) {
      validation.push(...scenarioValidation);
      validationOverlapRemoved += batch.length - scenarioValidation.length;
      continue;
    }
    if (batch.some(row => row.source === 'scenario-train')) {
      train.push(...batch);
      continue;
    }
    const fold = groupHash(batch.map(row => row.key).sort()[0]);
    if (fold < 0.15) test.push(...batch);
    else if (fold < 0.33) validation.push(...batch);
    else train.push(...batch);
  }
  return { train, validation, test, external, groups: groups.length, externalOverlapRemoved, validationOverlapRemoved,
    largestCampaign: Math.max(...groups.map(group => group.length)) };
}

function summarizeSplit(examples) {
  const result = {};
  for (const { source, label } of examples) {
    if (!result[source]) result[source] = { positive: 0, benign: 0 };
    result[source][label ? 'positive' : 'benign']++;
  }
  return result;
}

function overlap(left, right) {
  const seen = new Set(left.flatMap(row => row.campaign));
  return new Set(right.flatMap(row => row.campaign.filter(key => seen.has(key)))).size;
}

function scoreMetrics(examples, verdict) {
  const pairs = examples.map(row => ({ label: row.label, verdict: verdict(row) }));
  const stats = withIntervals(binaryMetrics(pairs.map(row => ({ label: row.label, p: Number(row.verdict === 'high') })), 0.5));
  const { brier, threshold, ...high } = stats;
  if (!high.negatives) {
    high.precision = high.precision95 = high.specificity = high.falsePositiveRate = high.f1 = null;
  }
  if (!high.positives) high.recall = high.recall95 = high.falseNegativeRate = high.f1 = null;
  return { ...high,
    uncertain: pairs.filter(row => row.verdict === 'uncertain').length,
    uncertainMalicious: pairs.filter(row => row.label && row.verdict === 'uncertain').length,
    falseReassurance: pairs.filter(row => row.label && row.verdict === 'low').length,
    benignLow: pairs.filter(row => !row.label && row.verdict === 'low').length
  };
}

function prepare(example, forced = false) {
  const started = performance.now();
  const context = collectMessageSignals(example.text, { channel: example.channel, ...(forced ? { language: example.language } : {}) });
  return { ...example, context, decision: decisionSignals(context), collectMs: performance.now() - started };
}

function validationTargets(channel, examples) {
  const preferred = examples.filter(row => row.source === 'university');
  return channel === 'email' && preferred.some(row => row.label) && preferred.some(row => !row.label) ? preferred : examples;
}

function chooseThresholds(channel, rows) {
  const target = validationTargets(channel, rows);
  // A fallback ranked by precision is recorded when deterministic warnings exceed the false alarm ceiling.
  const cap = channel === 'sms' ? 0.025 : 0.12;
  const scenarioControls = rows.filter(row => row.source === 'scenario-validation' && !row.label);
  const highTicks = Array.from({ length: 87 }, (_, index) => (12 + index) / 100);
  const rank = high => scoreMetrics(target, row => channelDecision(row.decision, { thresholds: { low: 0.01, high } }, row.p).verdict);
  const candidates = highTicks.map(high => ({ high, metric: rank(high) }));
  const supported = candidates.filter(candidate => {
    const threshold = { thresholds: { low: 0.01, high: candidate.high } };
    const scenarioFp = scenarioControls.filter(row => channelDecision(row.decision, threshold, row.p).verdict === 'high').length;
    return candidate.metric.falsePositiveRate <= cap && candidate.metric.precision >= 0.8 &&
      scenarioFp <= Math.floor(0.08 * scenarioControls.length);
  });
  const selected = (supported.length ? supported : candidates).sort((a, b) =>
    b.metric.f1 - a.metric.f1 || a.metric.fp - b.metric.fp || b.high - a.high)[0];
  let low = 0.005;
  const maxLow = Math.floor(target.filter(row => row.label).length * 0.03);
  for (let next = 0.01; next <= Math.min(0.25, selected.high - 0.04); next += 0.01) {
    const trial = { thresholds: { low: next, high: selected.high } };
    const falseReassurance = target.filter(row => row.label && channelDecision(row.decision, trial, row.p).verdict === 'low').length;
    if (falseReassurance > maxLow) break;
    low = Number(next.toFixed(2));
  }
  return { low, high: selected.high };
}

function fit(channel, architecture, train, validation) {
  const vectorize = row => ({ ...row, x: channelFeatures(row.context, architecture) });
  const training = train.filter(row => row.decision.eligible).map(vectorize);
  const contemporary = training.filter(row => row.source === (channel === 'email' ? 'university' : 'scenario-train'));
  const repetitions = channel === 'email' ? 5 : 2;
  for (let repeat = 0; repeat < repetitions; repeat++) training.push(...contemporary);
  const validate = validation.map(vectorize);
  const fitValidation = validationTargets(channel, validate.filter(row => row.decision.eligible));
  const fitted = trainLogistic(training, fitValidation);
  const weights = [];
  for (const [index, weight] of fitted.weights.entries()) {
    const rounded = Number(weight.toFixed(5));
    fitted.weights[index] = rounded;
    if (rounded) weights.push([index, rounded]);
  }
  const transform = calibrate(fitted.weights, fitted.bias, fitValidation);
  const probability = row => predict(fitted.weights, fitted.bias, transform, row.x || channelFeatures(row.context, architecture));
  const pooled = validate.map(row => ({ ...row, p: row.decision.eligible ? probability(row) : null }));
  const model = { version: `fx-${channel}-3.1.0`, architecture, weights, bias: fitted.bias, calibration: transform,
    thresholds: chooseThresholds(channel, pooled) };
  const ranked = validationTargets(channel, pooled);
  const validationMetrics = scoreMetrics(ranked, row => channelDecision(row.decision, model, row.p).verdict);
  const pRows = ranked.filter(row => row.p !== null);
  const brier = binaryMetrics(pRows, 0.5).brier;
  const ece = expectedCalibrationError(pRows);
  return { model, probability, validationMetrics, brier, ece, calibrationN: pRows.length };
}

function baselineExamples(examples) {
  return examples.map(row => ({ ...row, baseline: detectPrior(row.text).verdict }));
}

function comparison(examples, fitted) {
  const timings = [];
  const scored = examples.map(row => {
    const start = performance.now();
    const p = row.decision.eligible ? fitted.probability(row) : null;
    const verdict = channelDecision(row.decision, fitted.model, p).verdict;
    timings.push(performance.now() - start);
    return { ...row, verdict, p };
  });
  const bySource = Object.fromEntries([...new Set(scored.map(row => row.source))].map(source => {
    const subset = scored.filter(row => row.source === source);
    return [source, { before: scoreMetrics(subset, row => row.baseline), after: scoreMetrics(subset, row => row.verdict) }];
  }));
  const calibrated = scored.filter(row => row.p !== null);
  return { before: scoreMetrics(scored, row => row.baseline), after: scoreMetrics(scored, row => row.verdict), bySource,
    scored: calibrated.length, brier: binaryMetrics(calibrated, 0.5).brier, ece: expectedCalibrationError(calibrated),
    harmful: Object.fromEntries([...new Set(scored.filter(row => row.kind).map(row => row.kind))].map(kind => {
      const subset = scored.filter(row => row.kind === kind && row.label);
      return [kind, { positives: subset.length, priorLow: subset.filter(row => row.baseline === 'low').length,
        candidateLow: subset.filter(row => row.verdict === 'low').length }];
    })),
    latencyMs: { collect: latency(scored.map(row => row.collectMs)), modelAndDecision: latency(timings) } };
}

const report = { inputSha256: createHash('sha256').update(fs.readFileSync(input)).digest('hex') };
const models = {};
let multilingualProbe;
for (const [channel, externalSource] of [['sms', 'scenario-test'], ['email', 'private']]) {
  const split = partition(channel, externalSource);
  const partitionOverlap = {
    trainValidationOverlap: overlap(split.train, split.validation), trainTestOverlap: overlap(split.train, split.test),
    validationTestOverlap: overlap(split.validation, split.test),
    externalOverlap: overlap(split.external, [...split.train, ...split.validation, ...split.test])
  };
  if (Object.values(partitionOverlap).some(Boolean)) throw new Error(`${channel} campaign overlap`);
  const data = Object.fromEntries(['train', 'validation', 'test', 'external'].map(key => [key, split[key].map(row => prepare(row))]));
  const trial = architectures.map(architecture => fit(channel, architecture, data.train, data.validation));
  if (channel === 'sms') multilingualProbe = trial.find(fitted => fitted.model.architecture === 'semantic');
  const selected = trial.slice().sort((a, b) => b.validationMetrics.f1 - a.validationMetrics.f1 ||
    a.validationMetrics.falseReassurance - b.validationMetrics.falseReassurance || a.brier - b.brier)[0];
  const test = baselineExamples(data.test);
  const external = baselineExamples(data.external);
  const measures = trial.map(fitted => ({ architecture: fitted.model.architecture, validation: fitted.validationMetrics,
    validationBrier: fitted.brier, validationEce: fitted.ece, calibrationN: fitted.calibrationN,
    thresholds: fitted.model.thresholds, weights: fitted.model.weights.length,
    test: comparison(test, fitted), external: comparison(external, fitted) }));
  const evidence = measures.find(item => item.architecture === selected.model.architecture);
  const { after, before } = evidence.external;
  const { after: testAfter, before: testBefore } = evidence.test;
  const gates = {
    independentF1: after.f1 >= before.f1 + 0.03,
    independentFalsePositives: after.falsePositiveRate <= (channel === 'sms' ? 0.08 : 0.14),
    independentFalseReassurance: after.falseReassurance <= before.falseReassurance,
    groupedFalsePositives: testAfter.falsePositiveRate <= Math.max(testBefore.falsePositiveRate + 0.015, 0.04),
    groupedFalseReassurance: testAfter.falseReassurance <= testBefore.falseReassurance
  };
  models[channel] = Object.values(gates).every(Boolean) ? selected.model : null;
  report[channel] = { selected: selected.model.architecture, enabled: Boolean(models[channel]), gates,
    partition: { groups: split.groups, largestCampaign: split.largestCampaign, externalOverlapRemoved: split.externalOverlapRemoved, validationOverlapRemoved: split.validationOverlapRemoved,
      ...partitionOverlap,
      sizes: Object.fromEntries(['train', 'validation', 'test', 'external'].map(key => [key, summarizeSplit(split[key])])) },
    architectures: measures,
    shipped: models[channel] ? { test: evidence.test.after, external: evidence.external.after } : {
      test: scoreMetrics(test, row => channelDecision(row.decision, null, null).verdict),
      external: scoreMetrics(external, row => channelDecision(row.decision, null, null).verdict)
    } };
}

report.additionalLanguages = Object.fromEntries(['hi', 'de', 'ar'].map(language => {
  const slice = baselineExamples(deduplicate(rows.filter(row => row.source === 'imc' && row.language === language)).map(row => prepare(row, true)));
  const short = metrics => ({ n: metrics.n, high: metrics.tp, uncertain: metrics.uncertain, falseReassurance: metrics.falseReassurance });
  return [language, { before: short(scoreMetrics(slice, row => row.baseline)),
    limited: short(scoreMetrics(slice, row => channelDecision(row.decision, null, null).verdict)),
    semanticTransferResearch: short(scoreMetrics(slice, row => channelDecision({ ...row.decision, eligible: true },
      multilingualProbe.model, multilingualProbe.probability(row)).verdict)) }];
}));

if (process.argv.includes('--publish')) {
  fs.writeFileSync(new URL('../shared/detection/channel-models.mjs', import.meta.url),
    '/* Generated by ml/benchmark-reliability.mjs. */\nexport const CHANNEL_MODELS = ' + JSON.stringify(models) + ';\n');
  fs.writeFileSync(new URL('./reports/fte31-reliability.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 2));
