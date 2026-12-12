/* Controlled comparison of decision rules on the same fitted evidence graph. */
import { ENGINE_VERSION, detectMessage } from '../../shared/detection/index.mjs';
import { channelDecision, decisionSignals } from '../../shared/detection/channel-decision.mjs';
import { sigmoid } from '../../shared/detection/features.mjs';
import { collectMessageSignals } from '../../shared/detection/message-channel.mjs';
import { calibrate } from '../train.mjs';
import { binary, fit, loadCohorts, partition } from './benchmark.mjs';
import { experimentalVerdict, modelFeatures, scoreFeatures } from './evidence.mjs';

const METHODS = ['fte', 'original', 'matchedGuard', 'sourceGuard', 'weightedGuard', 'riskStratifiedGuard', 'availabilityGuard'];

function readEvidence(example, model, channel) {
  const context = collectMessageSignals(example.text, { channel });
  const signal = decisionSignals(context);
  const raw = signal.eligible ? scoreFeatures(model, modelFeatures(context, 'graph')) : null;
  // Wording and contextual edges already overlap the lexical features.
  // Partially shrink the raw margin when separate link/header observations are weak.
  const linkStructure = Number((context.urls.worst?.score || 0) >= 25);
  const senderConflict = Number(context.sender.score >= 20);
  const reliability = (2 + linkStructure + senderConflict) / 4;
  return {
    label: example.label, source: example.source, signal, p: raw?.probability ?? null,
    margin: raw?.margin ?? null,
    structuredRisk: Boolean(linkStructure || senderConflict),
    structuredAvailable: signal.senderPresent || context.urls.urls.length > 0,
    weightedMargin: raw ? raw.margin * reliability : null,
    originalStatus: {
      eligible: signal.eligible,
      fallback: channelDecision(signal, null, null).verdict,
      preventLow: signal.email || signal.preventLow || signal.warning
    }
  };
}

function fitStratifiedCalibration(rows, pooled, feature) {
  return Object.fromEntries([false, true].map(stratum => {
    const samples = rows.filter(row => row[feature] === stratum && row.margin !== null);
    const positive = samples.filter(row => row.label === 1).length;
    const negative = samples.length - positive;
    if (!positive || !negative) return [stratum, { ...pooled, positive, negative, weight: 0 }];
    const effectiveSize = 4 * positive * negative / samples.length;
    const weight = effectiveSize / (effectiveSize + 50);
    const local = calibrate(new Float64Array([1]), 0,
      samples.map(row => ({ label: row.label, x: [[0, row.margin]] })));
    return [stratum, {
      slope: pooled.slope + weight * (local.slope - pooled.slope),
      intercept: pooled.intercept + weight * (local.intercept - pooled.intercept),
      positive, negative, weight
    }];
  }));
}

function protectedVerdict(row, p, thresholds) {
  return channelDecision(row.signal, { thresholds }, p).verdict;
}

function scoreSource(row) {
  return row.source.startsWith('scenario-') ? 'scenario' : row.source;
}

function fitThresholds(rows, channel, probability) {
  const cap = channel === 'sms' ? 0.05 : 0.12;
  const controlSources = [...new Set(rows.filter(row => !row.label).map(scoreSource))]
    .map(source => [source, rows.filter(row => !row.label && scoreSource(row) === source)])
    .filter(([, controls]) => controls.length >= 15);
  let best = null;
  for (let point = 25; point <= 99; point++) {
    const high = point / 100;
    const thresholds = { high, low: 0 };
    const detected = row => protectedVerdict(row, probability(row), thresholds) === 'high';
    const stats = binary(rows.map(row => ({ label: row.label, verdict: detected(row) ? 'high' : 'uncertain' })));
    const exceedsSourceCap = controlSources.some(([, controls]) => controls.filter(detected).length > cap * controls.length);
    if (stats.falseAlarmRate > cap || (stats.precision ?? 1) < 0.75 || exceedsSourceCap) continue;
    if (!best || stats.f1 > best.stats.f1 || (stats.f1 === best.stats.f1 && stats.highFalse <= best.stats.highFalse)) {
      best = { high, stats };
    }
  }
  if (!best) return null;

  const positives = rows.filter(row => row.label);
  let low = 0;
  for (let point = 1; channel === 'sms' && point <= 25 && point / 100 < best.high; point++) {
    const trial = { high: best.high, low: point / 100 };
    const misses = positives.filter(row => protectedVerdict(row, probability(row), trial) === 'low').length;
    if (misses > 0.03 * positives.length) break;
    low = trial.low;
  }
  return {
    high: best.high, low, cap,
    decisionFalseAlarmRate: best.stats.falseAlarmRate,
    decisionControlCounts: Object.fromEntries(controlSources.map(([source, controls]) => [source, controls.length]))
  };
}

function noteFalseAlarm(row) {
  const { signal } = row;
  if (signal.warning) return 'strong-rule-warning';
  if (signal.protectiveOnly) return 'protective-wording';
  if (signal.email && !signal.senderPresent && !signal.corroborated) return 'unconfirmed-body-only-email';
  return signal.corroborated ? 'corroborated' : 'uncorroborated';
}

function evaluate(examples, model, channel, policies) {
  const records = Object.fromEntries(METHODS.map(method => [method, []]));
  const attribution = {
    originalOnlyFalseAlarms: {}, matchedGuardRemovedFalseAlarms: 0, matchedGuardRemovedTrueAlerts: 0,
    matchedGuardAddedFalseAlarms: 0, matchedGuardAddedTrueAlerts: 0
  };
  for (const example of examples) {
    let start = performance.now();
    const released = detectMessage(example.text, { channel });
    const fteMs = performance.now() - start;
    start = performance.now();
    const row = readEvidence(example, model, channel);
    const extractMs = performance.now() - start;
    const decisions = {
      fte: () => ({ verdict: released.verdict || 'uncertain', p: released.meta?.ml.probability }),
      original: () => ({ verdict: experimentalVerdict(row.originalStatus, row.p, model.thresholds), p: row.p }),
      matchedGuard: () => ({ verdict: protectedVerdict(row, row.p, model.thresholds), p: row.p }),
      sourceGuard: () => policies.source && ({ verdict: protectedVerdict(row, row.p, policies.source), p: row.p }),
      weightedGuard: () => {
        if (!policies.weighted) return null;
        const p = policies.weightedProbability(row);
        return { p, verdict: protectedVerdict(row, p, policies.weighted) };
      },
      ...Object.fromEntries(Object.entries(policies.stratified).map(([method, { probability, thresholds }]) => [method, () => {
        if (!thresholds) return null;
        const p = probability(row);
        return { p, verdict: protectedVerdict(row, p, thresholds) };
      }]))
    };
    const verdicts = {};
    for (const method of METHODS) {
      start = performance.now();
      const outcome = decisions[method]();
      const time = method === 'fte' ? fteMs : extractMs + performance.now() - start;
      if (!outcome) continue;
      records[method].push({ ...outcome, label: row.label, time });
      verdicts[method] = outcome.verdict === 'high';
    }
    if (!row.label && verdicts.original && !verdicts.fte) {
      const reason = noteFalseAlarm(row);
      attribution.originalOnlyFalseAlarms[reason] = (attribution.originalOnlyFalseAlarms[reason] || 0) + 1;
    }
    if (verdicts.original && !verdicts.matchedGuard) {
      attribution[row.label ? 'matchedGuardRemovedTrueAlerts' : 'matchedGuardRemovedFalseAlarms']++;
    }
    if (!verdicts.original && verdicts.matchedGuard) {
      attribution[row.label ? 'matchedGuardAddedTrueAlerts' : 'matchedGuardAddedFalseAlarms']++;
    }
  }

  return {
    attribution,
    methods: Object.fromEntries(METHODS.map(method => {
      const values = records[method];
      if (!values.length) return [method, null];
      const measured = values.map(row => row.time).sort((a, b) => a - b);
      const ms = q => Number(measured[Math.ceil(q * measured.length) - 1].toFixed(4));
      return [method, { ...binary(values), p50ms: ms(.5), p95ms: ms(.95) }];
    }))
  };
}

const [file, extraEmailSource] = process.argv.slice(2);
if (!file) throw new Error('Usage: node ml/faeg/policy-study.mjs PREPARED_JSONL [EXTRA_EMAIL_HOLDOUT_SOURCE]');
const { cohorts, inputSha256, unvalidatedLanguages } = await loadCohorts(file);
const report = {
  protocol: 2, comparison: 'fixed-score, source-capped and partially pooled calibration ablations',
  inputSha256, runtime: process.version, engine: ENGINE_VERSION, unvalidatedLanguages, channels: {}
};
for (const [channel, rows] of Object.entries(cohorts)) {
  const heldSources = channel === 'sms' ? ['scenario-test'] : ['private'];
  if (channel === 'email' && extraEmailSource && !heldSources.includes(extraEmailSource)) heldSources.push(extraEmailSource);
  // The historical spam dataset is prepared only as a holdout.
  if (channel === 'email' && rows.some(row => row.source === 'ceas08') && !heldSources.includes('ceas08')) heldSources.push('ceas08');
  const { sets, ...split } = partition(rows, heldSources);
  const model = fit(sets, 'graph', channel);
  const calibrationEvidence = sets.calibration.map(row => readEvidence(row, model, channel));
  const calibrationRows = calibrationEvidence
    .filter(row => row.weightedMargin !== null)
    .map(row => ({ label: row.label, x: [[0, row.weightedMargin]] }));
  const calibration = calibrate(new Float64Array([1]), 0, calibrationRows);
  const weightedProbability = row => row.weightedMargin === null ? null :
    sigmoid(calibration.slope * row.weightedMargin + calibration.intercept);
  const decision = sets.decision.map(row => readEvidence(row, model, channel));
  const stratified = Object.fromEntries([['riskStratifiedGuard', 'structuredRisk'], ['availabilityGuard', 'structuredAvailable']]
    .map(([method, feature]) => {
      const strata = fitStratifiedCalibration(calibrationEvidence, model.calibration, feature);
      const probability = row => {
        if (row.margin === null) return null;
        const { slope, intercept } = strata[row[feature]];
        return sigmoid(slope * row.margin + intercept);
      };
      const thresholds = fitThresholds(decision, channel, probability);
      return [method, { feature, strata, thresholds, probability }];
    }));
  const source = fitThresholds(decision, channel, row => row.p);
  const weighted = fitThresholds(decision, channel, weightedProbability);
  const policies = { source, weighted, weightedProbability, stratified };

  report.channels[channel] = {
    split: { ...split, campaignKeyOverlap: 0, ...Object.fromEntries(Object.entries(sets).map(([key, cohort]) => [key, cohort.length])) },
    model: { sharedGraphLookupBytes: model.weights.byteLength, fteLookupBytes: 131072, original: model.thresholds,
      source, weighted, stratified },
    grouped: evaluate(sets.test, model, channel, policies),
    external: Object.fromEntries(heldSources.map(source => [
      source, evaluate(sets.external.filter(row => row.source === source), model, channel, policies)
    ]))
  };
}
report.benchmarkPeakRssKiB = process.resourceUsage().maxRSS;
console.log(JSON.stringify(report, null, 2));
