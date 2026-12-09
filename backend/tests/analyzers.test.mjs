import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePrivacyText,
  analyzeTermsText,
  analyzePlatformText
} from '../services/analyzers.mjs';
import {
  analyzeTextAuthenticity,
  analyzeImageAuthenticity,
  analyzeVideoAuthenticity
} from '../services/authenticity.mjs';

const LONG_POLICY = `
  FutureX Lab Privacy Policy. Effective date: 1 January 2026.

  We collect your name, email address, account activity and device information to provide the
  service. We process this data to perform the contract with you and for our legitimate interest
  in keeping the service secure. We do not sell your personal data to third parties.

  We retain account data for as long as your account is active. You may request access,
  correction, export or deletion of your personal data at any time. We will respond within 30 days.
  You can contact our privacy team at privacy@example.com.

  Cookies are used for authentication and optional analytics. Optional analytics run only with your
  consent, and you can withdraw consent at any time. We share data with hosting, email and AI
  providers that process it on our behalf under contractual safeguards. International transfers use
  standard contractual clauses where required.

  Security measures include encryption in transit, hashed passwords, access controls and audit
  logging. We notify affected users of a data breach where the law requires it. Children under 16
  may not create an account. Material changes will be announced on this page and by email.
  You have the right to lodge a complaint with a supervisory authority.
`.repeat(5);

function invariant(analysis) {
  assert.equal(typeof analysis.type, 'string');
  assert.ok(analysis.score >= 0 && analysis.score <= 100, 'score is bounded');
  assert.ok(Array.isArray(analysis.signals) && analysis.signals.length > 0);
  assert.ok(['low', 'medium', 'high'].includes(analysis.confidence));
  assert.ok(analysis.summary.length > 40);
  assert.ok(Array.isArray(analysis.takeaways));
  for (const signal of analysis.signals) {
    assert.ok(['good', 'warn', 'bad'].includes(signal.status));
    assert.equal(typeof signal.title, 'string');
    assert.equal(typeof signal.detail, 'string');
  }
}

test('privacy analyzer returns bounded evidence for a long policy', () => {
  const analysis = analyzePrivacyText(LONG_POLICY);
  invariant(analysis);
  assert.equal(analysis.type, 'privacy');
  assert.equal(analysis.confidence, 'high');
  assert.ok(analysis.metrics.wordCount > 500);
});

test('privacy analyzer marks a very short policy as low confidence', () => {
  const analysis = analyzePrivacyText(
    'We collect your email address. We use cookies. Contact us for details. This policy may change.'
  );
  invariant(analysis);
  assert.equal(analysis.confidence, 'low');
  assert.ok(analysis.signals.some((signal) => signal.category === 'reliability' || signal.id.includes('short')));
});

test('terms and platform analyzers expose the same result contract', () => {
  invariant(analyzeTermsText(LONG_POLICY));
  invariant(analyzePlatformText(LONG_POLICY));
});

test('text authenticity reports bounded style signals, not an authorship probability', () => {
  const aiStyle = analyzeTextAuthenticity(
    (
      'In today\u2019s fast-paced world, it is important to note that leveraging a robust framework ' +
      'can unlock unprecedented opportunities. Moreover, this comprehensive approach fosters ' +
      'seamless collaboration and empowers teams to navigate complex challenges. ' +
      'Furthermore, the meticulous implementation of scalable solutions ensures a holistic ' +
      'outcome. In conclusion, embracing innovation is not just a trend; it is a paradigm shift. '
    ).repeat(4)
  );

  invariant(aiStyle);
  assert.equal(aiStyle.type, 'authenticity');
  assert.equal(aiStyle.kind, 'text');
  assert.ok(aiStyle.score > 0 && aiStyle.score <= 100);
  assert.ok(!/%\s*likelihood/i.test(aiStyle.summary), 'summary avoids a probability claim');
  assert.ok(!/probability of AI/i.test(aiStyle.scoreLabel));
  assert.equal(aiStyle.capabilities.syntheticMediaClassifier.available, false);
  assert.equal(aiStyle.capabilities.authorshipAttribution.available, false);
});

test('text authenticity refuses to call a short sample reliable', () => {
  const analysis = analyzeTextAuthenticity('This is a very short sample of writing.');
  invariant(analysis);
  assert.equal(analysis.confidence, 'low');
  assert.ok(analysis.signals.some((signal) => signal.id === 'short-sample'));
  assert.match(analysis.caveat, /cannot prove/i);
});

test('image authenticity stays bounded and transparent for unknown bytes', () => {
  const analysis = analyzeImageAuthenticity(Buffer.from('not a real image but safely handled'), {
    fileName: 'sample.bin',
    mimeType: ''
  });
  invariant(analysis);
  assert.equal(analysis.type, 'authenticity');
  assert.equal(analysis.kind, 'image');
  assert.equal(analysis.metrics.fileName, 'sample.bin');
  assert.equal(analysis.capabilities.syntheticMediaClassifier.available, false);
  assert.equal(analysis.capabilities.watermarkDetector.available, false);
  assert.ok(analysis.signals.some((signal) => signal.category === 'scope'));
});

test('video authenticity reports that frame and audio analysis are disabled', () => {
  const analysis = analyzeVideoAuthenticity(Buffer.from('ftypisom not a complete video'), {
    fileName: 'clip.mp4',
    mimeType: 'video/mp4'
  });
  invariant(analysis);
  assert.equal(analysis.type, 'authenticity');
  assert.equal(analysis.kind, 'video');
  assert.ok(
    analysis.signals.some((signal) => signal.category === 'scope'),
    'scope signal is always present'
  );
  assert.equal(analysis.capabilities.videoFrameAnalysis.available, false);
});
