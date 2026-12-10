import assert from 'node:assert/strict';
import test from 'node:test';
import { collectMessageSignals } from '../../shared/detection/message-channel.mjs';
import { buildEvidenceGraph, experimentalVerdict, modelFeatures, prepareScoring, scoreFeatures } from './evidence.mjs';

test('typed edges activate only for observed relationships and repeat words are bounded', () => {
  const message = { words: 24, sender: { score: 0 }, otherLink: false, urls: {}, rules: {
    evidence: [
      { id: 'manipulation-credential', weight: 18 },
      { id: 'pattern-credential-18', weight: 18 },
      { id: 'manipulation-urgency', weight: 18 }
    ],
    conjunction: 0.5, localProtection: 0, protective: 0
  } };
  const graph = buildEvidenceGraph(message);
  assert.equal(graph.nodes.find(node => node.id === 'sensitive-request').value, 0.5);
  assert.ok(graph.edges[0].value > 0);
  assert.ok(graph.edges.slice(1).every(edge => edge.value === 0));
  const separated = buildEvidenceGraph({ ...message, rules: { ...message.rules, conjunction: 0 } });
  assert.equal(separated.edges[0].value, 0);
});

test('unverified pass claims receive no protective graph feature', () => {
  const context = collectMessageSignals('From: Sender <sender@example.org>\nAuthentication-Results: mx.example.org; dkim=pass\n\nI am following up on our library discussion.');
  assert.ok(context.sender.present);
  assert.equal(buildEvidenceGraph(context).nodes.find(node => node.id === 'pasted-sender-conflict').value, 0);
  assert.equal(buildEvidenceGraph(context).nodes.find(node => node.id === 'protective-wording').value, 0);
});

test('contributions recover the learned margin and include no private input', () => {
  const context = collectMessageSignals('Please review our gardening plans after the library discussion.');
  const features = modelFeatures(context, 'graph');
  const model = { weights: new Float32Array(17000).fill(0.2), bias: -0.2, calibration: { slope: 1, intercept: 0 } };
  const result = scoreFeatures(model, features);
  const reconstructed = model.bias + result.contributions.reduce((sum, row) => sum + row.contribution, 0);
  assert.ok(Math.abs(result.margin - reconstructed) < 1e-12);
  assert.ok(result.probability > 0 && result.probability < 1);
  assert.doesNotMatch(JSON.stringify(result), /gardening|library/);
});

test('no learned decision for unsupported input and corroborated evidence prevents a low verdict', () => {
  const hindi = collectMessageSignals('यह कल की सार्वजनिक बैठक का कार्यक्रम है।');
  assert.equal(prepareScoring(hindi).eligible, false);
  assert.equal(experimentalVerdict(prepareScoring(hindi), 0.99, { high: 0.8, low: 0.05 }), 'uncertain');
  assert.equal(experimentalVerdict({ eligible: true, preventLow: true }, 0.01, { high: 0.8, low: 0.05 }), 'uncertain');
});
