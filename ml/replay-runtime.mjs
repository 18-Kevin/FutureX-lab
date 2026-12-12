/* Paired compatibility and performance replay for offline FTE builds. */
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { detectMessage, ENGINE_VERSION } from '../shared/detection/index.mjs';

const [baselineRoot, input] = process.argv.slice(2);
if (!baselineRoot || !input) {
  throw new Error('Usage: node ml/replay-runtime.mjs /path/to/baseline-checkout /path/to/examples.jsonl');
}
const baseline = await import(pathToFileURL(resolve(baselineRoot, 'shared/detection/index.mjs')));

const timings = { baseline: [], candidate: [] };
const byCorpus = new Map();
let seen = 0;
let mismatches = 0;

function comparable({ engineVersion, meta, ...result }) {
  if (!meta) return result;
  const { engineVersion: ignored, ...details } = meta;
  return { ...result, meta: details };
}

function run(engine, { text, channel }) {
  const start = performance.now();
  const result = engine(text, { channel });
  return { result, ms: performance.now() - start };
}

for await (const line of createInterface({ input: createReadStream(input), crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const row = JSON.parse(line);
  const runs = seen % 2
    ? [['candidate', detectMessage], ['baseline', baseline.detectMessage]]
    : [['baseline', baseline.detectMessage], ['candidate', detectMessage]];
  const pair = Object.fromEntries(runs.map(([name, engine]) => [name, run(engine, row)]));
  if (seen++ >= 150) {
    timings.baseline.push(pair.baseline.ms);
    timings.candidate.push(pair.candidate.ms);
  }

  const before = pair.baseline.result;
  const after = pair.candidate.result;
  if (JSON.stringify(comparable(before)) !== JSON.stringify(comparable(after))) mismatches++;

  const key = [row.source, row.language, row.channel].join('/');
  if (!byCorpus.has(key)) {
    byCorpus.set(key, { rows: 0, invalid: 0, learned: 0, high: 0, uncertain: 0, low: 0, tp: 0, fp: 0, fn: 0, tn: 0, falseReassurance: 0 });
  }
  const counts = byCorpus.get(key);
  counts.rows++;
  if (!after.ok) {
    counts.invalid++;
    continue;
  }
  counts[after.verdict]++;
  if (after.meta.coverage === 'learned') counts.learned++;
  if (after.verdict === 'high') counts[row.label ? 'tp' : 'fp']++;
  else counts[row.label ? 'fn' : 'tn']++;
  if (after.verdict === 'low' && row.label) counts.falseReassurance++;
}
if (!seen) throw new Error('No benchmark rows were found.');

const ratio = (part, total) => total ? Number((part / total).toFixed(6)) : null;
const corpus = Object.fromEntries([...byCorpus.entries()].map(([key, row]) => {
  const hasBothClasses = row.tn + row.fp > 0 && row.tp + row.fn > 0;
  return [key, {
    ...row,
    precision: hasBothClasses ? ratio(row.tp, row.tp + row.fp) : null,
    recall: ratio(row.tp, row.tp + row.fn),
    f1: hasBothClasses ? ratio(2 * row.tp, 2 * row.tp + row.fp + row.fn) : null,
    abstentionRate: ratio(row.uncertain, row.rows - row.invalid)
  }];
}));
const latency = Object.fromEntries(Object.entries(timings).map(([key, values]) => {
  values.sort((a, b) => a - b);
  const percentile = p => values.length ? Number(values[Math.ceil(p * values.length) - 1].toFixed(4)) : null;
  return [key, { n: values.length, p50Ms: percentile(.50), p95Ms: percentile(.95) }];
}));
console.log(JSON.stringify({ before: baseline.ENGINE_VERSION, after: ENGINE_VERSION, seen, mismatches, latency, corpus }, null, 2));
if (mismatches) process.exitCode = 1;
