/* Evaluate the shipped engine against a pinned, independent email corpus. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { detectMessageWithClassifier } from '../shared/detection/index.mjs';
import { classifyLegacyScamLanguage, detectMessage as detectFte30 } from './baselines/fte30.mjs';
import { binaryMetrics, templateKey } from './train.mjs';

const archivePath = process.argv[2];
if (!archivePath) throw new Error('Usage: node ml/evaluate-fte3-email.mjs PhishPLENS.zip');
const digest = createHash('sha256').update(readFileSync(archivePath)).digest('hex');
if (digest !== '0074fea6e653a280ba826e4a1b635687b96ec3bfd0d9294fe60e20a0d6e9f83e') {
  throw new Error('Unexpected PhishPLENS archive SHA-256');
}

// Decode only the selected headers and message text. Do not open attachments or URLs.
const parsed = JSON.parse(execFileSync('python3', ['-c', String.raw`
import csv, io, json, sys, zipfile
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser

class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('style', 'script'):
            self.hidden += 1
        if not self.hidden and tag == 'a':
            for name, value in attrs:
                if name == 'href' and value and value.lower().startswith(('https://', 'http://')):
                    self.parts.append(value)
    def handle_endtag(self, tag):
        if self.hidden and tag in ('style', 'script'):
            self.hidden -= 1
    def handle_data(self, value):
        if not self.hidden:
            self.parts.append(value)

rows = []
with zipfile.ZipFile(sys.argv[1]) as archive:
    for subset in ('university', 'private'):
        with archive.open(f'{subset}/labels_{subset}.csv') as f:
            items = list(csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig')))
        for item in items:
            if item['language'] != 'en' or item['classification'] not in ('phishing', 'ham'):
                continue
            message = BytesParser(policy=policy.default).parsebytes(archive.read(f"{subset}/EN/{item['file']}"))
            part = message.get_body(('plain', 'html'))
            body = part.get_content() if part else ''
            if part and part.get_content_type() == 'text/html':
                visible = VisibleText()
                visible.feed(body)
                body = ' '.join(visible.parts)
            subject = str(message.get('Subject', ''))
            headers = '\n'.join(f'{name}: ' + ' '.join(str(value).splitlines()) for name in
                ('From', 'Reply-To', 'Return-Path', 'Authentication-Results', 'Received-SPF')
                for value in message.get_all(name, []))
            rows.append({'label': int(item['classification'] == 'phishing'),
                'text': subject + '\n' + body, 'headers': headers})
print(json.dumps(rows))
`, archivePath], { maxBuffer: 24 * 1024 * 1024 }));

const groups = new Map();
for (const row of parsed) {
  const key = templateKey(row.text);
  if (!key) continue;
  if (!groups.has(key)) groups.set(key, row);
  else if (groups.get(key)?.label !== row.label) groups.set(key, null);
}

let fusionCoverage = 0;
let changedVerdicts = 0;
const results = [...groups.values()].filter(Boolean).map(row => {
  const raw = `${row.headers}\n\n${row.text}`.slice(0, 20000);
  const before = detectMessageWithClassifier(raw, {}, classifyLegacyScamLanguage);
  const after = detectFte30(raw);
  if (after.meta?.fusion) fusionCoverage++;
  if (before.verdict !== after.verdict) changedVerdicts++;
  return { label: row.label, before: before.verdict, after: after.verdict };
});

function stats(field) {
  const metrics = binaryMetrics(results.map(row => ({ label: row.label, p: Number(row[field] === 'high') })), 0.5);
  const { brier, threshold, ...highOnly } = metrics;
  return { highOnly, uncertain: results.filter(row => row[field] === 'uncertain').length };
}

console.log(JSON.stringify({
  dataset: 'PhishPLENS', source: 'https://zenodo.org/records/23579138', license: 'CC BY 4.0', sha256: digest,
  rawEnglishHamOrPhishing: parsed.length, distinctMessages: results.length,
  fusionCoverage, changedVerdicts, before: stats('before'), after: stats('after')
}, null, 2));
