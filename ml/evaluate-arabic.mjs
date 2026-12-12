/*
 * Independent, read-only Arabic evaluation. CSV rows are never printed or committed.
 * Download ARA_SMS_Dataset_Final.csv from https://zenodo.org/records/24934692.
 * Usage: node ml/evaluate-arabic.mjs path/to/ARA_SMS_Dataset_Final.csv
 * Python 3 is used for RFC-style CSV parsing.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { detectMessage, ENGINE_VERSION } from '../shared/detection/index.mjs';
import { detectMessage as priorMessage } from './baselines/fte30.mjs';

const checksum = '32cf9ca6f209c8c73e203424b3c51c91b785827af639c2a8f0537c5026b591d0';
export function loadArabicDataset(input) {
  if (!input || createHash('sha256').update(readFileSync(input)).digest('hex') !== checksum) {
    throw new Error('Supply the pinned Arabic CSV from Zenodo record 24934692.');
  }
  const data = JSON.parse(execFileSync('python3', ['-c', `
import csv, json, sys
with open(sys.argv[1], encoding='utf-8-sig', newline='') as source:
    rows = csv.DictReader(source)
    print(json.dumps([[row['Label'], row['Message']] for row in rows], ensure_ascii=False))
`, input], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
  if (data.length !== 28429 || data.some(([label, text]) => !['ham', 'spam'].includes(label) || !text)) {
    throw new Error('Evaluation data does not match the expected schema.');
  }
  return data;
}

function metrics(rows, selectsPositive) {
  const count = (label, positive) => rows.filter((row) =>
    row.spam === label && selectsPositive(row.verdict) === positive).length;
  const tp = count(true, true);
  const fp = count(false, true);
  const tn = count(false, false);
  const fn = count(true, false);
  return {
    tp, fp, tn, fn,
    precision: tp / (tp + fp) || 0,
    recall: tp / (tp + fn),
    f1: 2 * tp / (2 * tp + fp + fn),
    falsePositiveRate: fp / (fp + tn),
    falseNegativeRate: fn / (fn + tp)
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = loadArabicDataset(process.argv[2]);
  const historical = process.argv.includes('--historical');
  const classify = historical ? priorMessage : detectMessage;
  const results = ['auto', 'ar'].map((language) => {
    const rows = data.map(([label, text]) => {
      const start = performance.now();
      const result = classify(text, { language, locale: 'ar' });
      return {
        verdict: result.verdict,
        detectedLanguage: result.meta.language,
        learned: result.meta.ml.available,
        spam: label === 'spam',
        milliseconds: performance.now() - start
      };
    });
    const uncertain = rows.filter((row) => row.verdict === 'uncertain');
    const timing = rows.map((row) => row.milliseconds).sort((a, b) => a - b);
    const lang = {};
    for (const row of rows) lang[row.detectedLanguage] = (lang[row.detectedLanguage] || 0) + 1;
    return {
      language,
      detectedLanguageCounts: lang,
      risky: metrics(rows, (verdict) => ['high', 'uncertain'].includes(verdict)),
      highOnly: metrics(rows, (verdict) => verdict === 'high'),
      falseReassurance: rows.filter(row => row.spam && row.verdict === 'low').length,
      learnedCoverage: rows.filter(row => row.learned).length,
      abstention: { count: uncertain.length, spam: uncertain.filter((row) => row.spam).length, rate: uncertain.length / rows.length },
      latencyMs: { p50: timing[Math.floor(timing.length * 0.5)], p95: timing[Math.floor(timing.length * 0.95)] }
    };
  });

  console.log(JSON.stringify({
    engineVersion: historical ? '3.0.0' : ENGINE_VERSION,
    dataset: { record: 24934692, name: 'Arabic SMS Spam Dataset', license: 'CC BY 4.0', collectionYears: '2020–2023', sha256: checksum, rows: data.length },
    results
  }, null, 2));
}
