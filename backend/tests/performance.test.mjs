import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMessage, detectLink } from '../../shared/detection/index.mjs';

const MESSAGES = [
  'Your parcel is held at the depot. Pay the redelivery fee within 24 hours: http://parcel-fee.top/pay',
  'URGENT: your bank account will be closed. Verify your identity now at https://secure-bank-check.xyz/login',
  'Hi, are we still meeting at the library at four? I can bring the notes.',
  'Congratulations! You have won a 500 euro gift card. Send your details to claim it.',
  'Your one-time code is 482913. Do not share it with anyone.',
  'I found your wallet on the bus. Call me on 020 7946 0018 to arrange collection.'
];

const LINKS = [
  'https://www.microsoft.com/en-gb/security',
  'http://paypal-secure-login.xyz/verify',
  'https://micros0ft-login.top/account',
  'https://example.com/privacy',
  'http://192.168.1.1/admin',
  'javascript:alert(1)'
];

function measure(fn, items, rounds) {
  // Warm up the rule and model paths so timings are not dominated by first use.
  for (const item of items) fn(item);
  const durations = [];
  const totalStart = process.hrtime.bigint();
  for (let round = 0; round < rounds; round += 1) {
    for (const item of items) {
      const start = process.hrtime.bigint();
      const result = fn(item);
      durations.push(Number(process.hrtime.bigint() - start) / 1e6);
      assert.ok(result && result.verdict, 'every scan returns a verdict');
    }
  }
  const totalMs = Number(process.hrtime.bigint() - totalStart) / 1e6;
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.floor(durations.length * 0.95)];
  return { totalMs, p95, count: durations.length };
}

test('message scans stay interactive under repeated load', () => {
  const { totalMs, p95, count } = measure(detectMessage, MESSAGES, 20);
  assert.equal(count, 120);
  assert.ok(totalMs < 10_000, `120 message scans took ${totalMs.toFixed(0)} ms`);
  assert.ok(p95 < 250, `message scan p95 was ${p95.toFixed(1)} ms`);
});

test('link scans stay interactive under repeated load', () => {
  const { totalMs, p95, count } = measure(detectLink, LINKS, 25);
  assert.equal(count, 150);
  assert.ok(totalMs < 10_000, `150 link scans took ${totalMs.toFixed(0)} ms`);
  assert.ok(p95 < 250, `link scan p95 was ${p95.toFixed(1)} ms`);
});
