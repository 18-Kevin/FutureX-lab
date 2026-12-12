import { ENGINE_VERSION as SHARED_ENGINE_VERSION } from '../../shared/detection/index.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION,
  LIMITS,
  scanLink,
  scanMessage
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

test('desktop engine version is reported', () => {
  assert.equal(ENGINE_VERSION, SHARED_ENGINE_VERSION);
});
