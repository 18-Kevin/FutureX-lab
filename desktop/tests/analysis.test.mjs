import { ENGINE_VERSION as SHARED_ENGINE_VERSION } from '../../shared/detection/index.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION,
  LIMITS,
  analyzeFileBuffer,
  scanLink,
  scanMessage,
  scanText
} from '../src/analysis.mjs';

test('desktop message scans use the shared three-outcome contract', () => {
  const scam = scanMessage(
    'URGENT: your account will be suspended. Confirm your password and one-time code at http://paypal-secure-login.xyz/verify within 24 hours.'
  );
  assert.equal(scam.ok, true);
  assert.equal(scam.result.verdict, 'high');
  assert.ok(scam.result.score >= 58);
  assert.ok(scam.result.evidence.length >= 3);
  assert.ok(scam.result.actions.length >= 1);

  const benign = scanMessage('See you at the library at six. Bring the notes from class.');
  assert.equal(benign.ok, true);
  assert.notEqual(benign.result.verdict, 'high');

  assert.equal(scanMessage('   ').ok, false);
  assert.equal(scanMessage('x'.repeat(LIMITS.messageChars + 1)).ok, false);
});

test('desktop link scans match the shared engine', () => {
  const phishing = scanLink('http://paypa1-secure-login.top/account/verify');
  assert.equal(phishing.ok, true);
  assert.equal(phishing.result.verdict, 'high');
  assert.equal(phishing.result.kind, 'link');
  assert.ok(phishing.result.evidence.some((item) => item.id === 'url-lookalike'));

  const plain = scanLink('https://example.com/news');
  assert.equal(plain.ok, true);
  assert.notEqual(plain.result.verdict, 'high');
  assert.equal(scanLink('').ok, false);
});

test('desktop writing-style checks stay descriptive', () => {
  const text =
    'In today’s fast-paced world, it is important to note that leveraging a robust framework can unlock ' +
    'unprecedented opportunities. Moreover, this comprehensive approach fosters seamless collaboration ' +
    'and empowers teams to navigate complex challenges. Furthermore, meticulous implementation of ' +
    'scalable solutions ensures a holistic outcome across every function of the organisation.';

  const check = scanText(text);
  assert.equal(check.ok, true);
  assert.equal(check.result.type, 'authenticity');
  assert.equal(check.result.kind, 'text');
  assert.equal(check.result.capabilities.authorshipAttribution.available, false);
  assert.match(check.result.caveat, /cannot prove/i);
  assert.equal(scanText('Too short.').ok, false);
});

test('desktop file analysis is bounded and reports disabled capabilities', () => {
  const image = analyzeFileBuffer(Buffer.from('not really a png but safe to parse'), {
    fileName: 'sample.png',
    mimeType: 'image/png'
  });
  assert.equal(image.ok, true);
  assert.equal(image.kind, 'image');
  assert.equal(image.result.capabilities.watermarkDetector.available, false);
  assert.ok(image.result.signals.some((signal) => signal.category === 'scope'));

  const document =
    'This memorandum records the ordinary course of business for the quarter. ' +
    'The team reviewed the budget, approved the travel schedule, and confirmed the next planning meeting. ' +
    'No unusual activity was reported, and the minutes were filed with the secretary.';
  const doc = analyzeFileBuffer(Buffer.from(document, 'utf8'), {
    fileName: 'notes.txt',
    mimeType: 'text/plain'
  });
  assert.equal(doc.ok, true);
  assert.equal(doc.kind, 'document');
  assert.equal(doc.result.kind, 'document');
  assert.equal(doc.result.type, 'authenticity');

  const empty = analyzeFileBuffer(Buffer.alloc(0), { fileName: 'empty.txt' });
  assert.equal(empty.ok, false);

  const huge = analyzeFileBuffer(Buffer.alloc(LIMITS.imageBytes + 1), {
    fileName: 'huge.png',
    mimeType: 'image/png'
  });
  assert.equal(huge.ok, false);
});

test('desktop engine version is reported', () => {
  assert.equal(ENGINE_VERSION, SHARED_ENGINE_VERSION);
});
