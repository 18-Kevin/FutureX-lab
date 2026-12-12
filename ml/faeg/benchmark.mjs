/* Reproduce the offline FAEG experiment without exporting messages or weights. */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { ENGINE_VERSION, detectMessage } from '../../shared/detection/index.mjs';
import { collectMessageSignals } from '../../shared/detection/message-channel.mjs';
import { calibrate, expectedCalibrationError, trainLogistic } from '../train.mjs';
import { ARCHITECTURES, experimentalVerdict, modelFeatures, prepareScoring, scoreFeatures } from './evidence.mjs';

function campaignGroups(rows) {
  const roots = rows.map((_, index) => index);
  const found = new Map();
  function root(index) {
    while (roots[index] !== index) {
      roots[index] = roots[roots[index]];
      index = roots[index];
    }
    return index;
  }
  for (const [index, row] of rows.entries()) {
    for (const key of row.keys) {
      if (found.has(key)) roots[root(index)] = root(found.get(key));
      else found.set(key, index);
    }
  }
  const groups = new Map();
  for (const [index, row] of rows.entries()) {
    const id = root(index);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups.values();
}

export function partition(rows, externalSource) {
  const holdouts = new Set([externalSource].flat());
  const sets = { fit: [], stop: [], calibration: [], decision: [], test: [], external: [] };
  let overlapExcluded = 0;
  let duplicates = 0;
  let conflicts = 0;
  let groups = 0;
  for (const group of campaignGroups(rows)) {
    groups++;
    const external = group.filter(row => holdouts.has(row.source));
    const anchor = group.map(row => row.key).sort()[0];
    const fraction = createHash('sha256').update('futurex-faeg-1:' + anchor).digest().readUInt32BE() / 2 ** 32;
    const fold = fraction < 0.14 ? 'test' : fraction < 0.26 ? 'decision' : fraction < 0.36 ? 'calibration' :
      fraction < 0.46 ? 'stop' : 'fit';
    if (external.length) overlapExcluded += group.length - external.length;

    const unique = new Map();
    for (const row of external.length ? external : group) {
      const old = unique.get(row.key);
      if (!unique.has(row.key)) unique.set(row.key, row);
      else if (old && old.label !== row.label) {
        unique.set(row.key, null);
        conflicts++;
      } else duplicates++;
    }
    sets[external.length ? 'external' : fold].push(...[...unique.values()].filter(Boolean));
  }
  const foldByKey = new Map();
  for (const [fold, examples] of Object.entries(sets)) {
    for (const row of examples) {
      for (const key of row.keys) {
        if (foldByKey.has(key) && foldByKey.get(key) !== fold) throw new Error('Campaign leakage across folds.');
        foldByKey.set(key, fold);
      }
    }
  }
  return { sets, overlapExcluded, duplicates, conflicts, groups };
}

export function binary(rows) {
  const counts = { highTrue: 0, highFalse: 0, missed: 0, benignNonHigh: 0, benignLow: 0, lowMalicious: 0,
    uncertain: 0, uncertainMalicious: 0 };
  const probabilities = [];
  for (const { label, verdict, p } of rows) {
    const high = verdict === 'high';
    counts[label ? (high ? 'highTrue' : 'missed') : (high ? 'highFalse' : 'benignNonHigh')]++;
    if (verdict === 'low') counts[label ? 'lowMalicious' : 'benignLow']++;
    if (verdict === 'uncertain') {
      counts.uncertain++;
      counts.uncertainMalicious += label;
    }
    if (Number.isFinite(p)) probabilities.push({ label, p });
  }
  const { highTrue: tp, highFalse: fp, missed: fn, benignNonHigh: tn } = counts;
  const ratio = (n, d) => d ? Number((n / d).toFixed(6)) : null;
  return {
    ...counts, rows: rows.length, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn),
    f1: (tp + fn > 0 && tn + fp > 0) ? ratio(2 * tp, 2 * tp + fp + fn) : null,
    falseAlarmRate: ratio(fp, fp + tn), falseReassuranceRate: ratio(counts.lowMalicious, tp + fn),
    uncertaintyRate: ratio(counts.uncertain, rows.length),
    learnedCoverage: ratio(probabilities.length, rows.length),
    brier: ratio(probabilities.reduce((sum, row) => sum + (row.p - row.label) ** 2, 0), probabilities.length),
    ece10: probabilities.length ? Number(expectedCalibrationError(probabilities).toFixed(6)) : null
  };
}

function thresholds(rows, channel) {
  const cap = channel === 'sms' ? 0.05 : 0.12;
  const highOptions = Array.from({ length: 76 }, (_, index) => (25 + index) / 100);
  let best;
  for (const high of highOptions) {
    const rule = { high, low: 0 };
    const metric = binary(rows.map(({ label, p, status }) => ({ label, verdict: experimentalVerdict(status, p, rule) })));
    if (metric.falseAlarmRate > cap || (metric.precision ?? 1) < 0.75) continue;
    if (!best || metric.f1 > best.f1 || (metric.f1 === best.f1 && metric.highFalse <= best.highFalse)) {
      best = { high, f1: metric.f1, highFalse: metric.highFalse };
    }
  }
  if (!best) throw new Error(`No threshold met the ${channel} false-alarm gate on the decision fold.`);
  let low = 0;
  if (channel === 'sms') {
    for (let tick = 1; tick <= 25; tick++) {
      const trial = tick / 100;
      if (trial >= best.high) break;
      const misses = rows.filter(({ label, p, status }) => label && experimentalVerdict(status, p, {
        high: best.high, low: trial
      }) === 'low').length;
      if (misses > Math.floor(0.03 * rows.filter(row => row.label).length)) break;
      low = trial;
    }
  }
  return { high: best.high, low };
}

export function fit(rows, architecture, channel) {
  const selected = {};
  for (const fold of ['fit', 'stop', 'calibration', 'decision']) {
    selected[fold] = rows[fold].map(({ text, label }) => {
      const context = collectMessageSignals(text, { channel });
      const status = prepareScoring(context);
      return { label, status, x: status.eligible ? modelFeatures(context, architecture) : [] };
    });
    if (new Set(selected[fold].filter(row => row.status.eligible).map(row => row.label)).size !== 2) {
      throw new Error(`${channel} ${fold} lacks model-eligible examples in both classes.`);
    }
  }
  const eligible = fold => selected[fold].filter(row => row.status.eligible);
  const fitted = trainLogistic(eligible('fit'), eligible('stop'));
  const lastIndex = fitted.weights.findLastIndex(weight => weight !== 0);
  const packed = Float32Array.from(fitted.weights);
  const calibration = calibrate(packed, fitted.bias, eligible('calibration'));
  const weights = packed.slice(0, lastIndex + 1);
  const model = { weights, calibration, bias: fitted.bias };
  const decisions = selected.decision.map(row => ({ ...row, p: row.status.eligible ? scoreFeatures(model, row.x).probability : null }));
  return { ...model, thresholds: thresholds(decisions, channel), epoch: fitted.epoch };
}

function score(row, model, method, channel) {
  if (method === 'fte') {
    const result = detectMessage(row.text, { channel });
    return { label: row.label, verdict: result.verdict || 'uncertain', p: result.meta?.ml.probability };
  }
  const context = collectMessageSignals(row.text, { channel });
  const status = prepareScoring(context);
  const p = status.eligible ? scoreFeatures(model, modelFeatures(context, method)).probability : null;
  return { label: row.label, verdict: experimentalVerdict(status, p, model.thresholds), p };
}

function evaluate(rows, models, channel) {
  const methods = ['fte', ...ARCHITECTURES];
  const records = Object.fromEntries(methods.map(method => [method, []]));
  for (const row of rows.slice(0, 120)) for (const method of methods) score(row, models[method], method, channel);

  for (const [index, row] of rows.entries()) {
    for (let offset = 0; offset < methods.length; offset++) {
      const method = methods[(index + offset) % methods.length];
      const started = performance.now();
      const outcome = score(row, models[method], method, channel);
      records[method].push({ ...outcome, source: row.source, time: performance.now() - started });
    }
  }
  return Object.fromEntries(methods.map(method => {
    const values = records[method];
    const measured = values.map(row => row.time).sort((a, b) => a - b);
    const percentile = p => Number(measured[Math.ceil(p * measured.length) - 1].toFixed(4));
    const sources = [...new Set(values.map(row => row.source))];
    return [method, {
      ...binary(values), p50ms: percentile(.50), p95ms: percentile(.95),
      bySource: Object.fromEntries(sources.map(source => [source, binary(values.filter(row => row.source === source))]))
    }];
  }));
}

export async function loadCohorts(file) {
  const cohorts = { sms: [], email: [] };
  const unvalidatedLanguages = Object.create(null);
  const input = createReadStream(file);
  const digest = createHash('sha256');
  input.on('data', data => digest.update(data));
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    const { channel, language, source, text, label, key, campaign } = JSON.parse(line);
    if (!(Object.hasOwn(cohorts, channel) && typeof text === 'string' && text && typeof key === 'string' &&
      typeof source === 'string' && [0, 1].includes(label) && Array.isArray(campaign) &&
      campaign.every(item => typeof item === 'string'))) throw new Error('Invalid prepared record.');
    if (language === 'en') cohorts[channel].push({ source, text, label, key, keys: ['exact:' + key, ...campaign] });
    else {
      const counts = unvalidatedLanguages[language] ??= { positives: 0, controls: 0 };
      counts[label ? 'positives' : 'controls']++;
    }
  }

  return { cohorts, unvalidatedLanguages, inputSha256: digest.digest('hex') };
}

async function runBenchmark(file) {
  if (!file) throw new Error('Usage: node ml/faeg/benchmark.mjs /path/to/prepared-examples.jsonl');
  const { cohorts, unvalidatedLanguages, inputSha256 } = await loadCohorts(file);

  if (cohorts.email.some(row => row.source === 'ceas08')) throw new Error('Use policy-study.mjs for the optional CEAS08 holdout.');
  const report = { protocol: 1, inputSha256, fte: ENGINE_VERSION,
    runtime: process.version, platform: `${process.platform}-${process.arch}`, unvalidatedLanguages, channels: {} };
  for (const channel of Object.keys(cohorts)) {
    const externalSource = channel === 'sms' ? 'scenario-test' : 'private';
    const { sets, ...split } = partition(cohorts[channel], externalSource);
    const profile = Object.fromEntries(Object.entries(sets).map(([name, rows]) => [
      name, { positives: rows.filter(row => row.label).length, controls: rows.filter(row => !row.label).length }
    ]));
    if (Object.values(profile).some(({ positives, controls }) => !positives || !controls)) {
      throw new Error(`${channel} has a fold without both classes.`);
    }

    const models = Object.fromEntries(ARCHITECTURES.map(method => [method, fit(sets, method, channel)]));
    report.channels[channel] = {
      externalSource, split: { ...split, campaignKeyOverlap: 0, ...profile },
      model: {
        fte: { lookupBytes: 131072 },
        ...Object.fromEntries(Object.entries(models).map(([name, model]) => [name, {
          lookupBytes: model.weights.byteLength, epoch: model.epoch, thresholds: model.thresholds
        }]))
      },
      groupedTest: evaluate(sets.test, models, channel),
      sourceHoldout: evaluate(sets.external, models, channel)
    };
  }
  report.benchmarkPeakRssKiB = process.resourceUsage().maxRSS;
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runBenchmark(process.argv[2]);
}
