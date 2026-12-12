/* Experimental offline evidence graph. Copyright (c) 2026 FutureX Lab. */
import { channelFeatures } from '../../shared/detection/channel-features.mjs';
import { channelDecision, decisionSignals } from '../../shared/detection/channel-decision.mjs';
import { sigmoid } from '../../shared/detection/features.mjs';

const ACTIONS = new Set(['credential', 'payment', 'remote_access', 'malware', 'investment']);
const PRESSURE = new Set(['authority', 'threat', 'urgency', 'scarcity', 'reward']);
const EDGE_OFFSET = 16;
const WORD_OFFSET = 64;

export const ARCHITECTURES = ['words', 'subwords', 'additive', 'graph'];

function strength(rules, categories) {
  const weights = new Map();
  for (const item of rules.evidence) {
    const kind = item.id.match(/^(?:manipulation|pattern)-([a-z_]+)/)?.[1];
    if (categories.has(kind)) weights.set(kind, Math.max(weights.get(kind) || 0, item.weight));
  }
  return Math.min(1, [...weights.values()].reduce((sum, weight) => sum + weight, 0) / 36);
}

export function buildEvidenceGraph(context) {
  const { rules, sender, urls, otherLink, words } = context;
  const action = strength(rules, ACTIONS);
  const pressure = strength(rules, PRESSURE);
  const protection = Math.min(1, rules.protective / 18);
  const urlRisk = (urls.worst?.score || 0) / 100;
  const hasHeader = Number(Boolean(sender.from?.domain));
  const nodes = [
    { id: 'sensitive-request', value: action, reliability: 0.75 },
    { id: 'pressure', value: pressure, reliability: 0.65 },
    { id: 'protective-wording', value: protection, reliability: 0.40 },
    { id: 'url-structure', value: urlRisk, reliability: 0.75 },
    { id: 'pasted-sender-conflict', value: sender.score / 100, reliability: 0.50 },
    { id: 'sender-header-present', value: hasHeader, reliability: 0.50 }
  ];
  const relations = [
    ['request-pressure-in-clause', 0, 1, rules.conjunction],
    ['protective-wording-near-request', 0, 2, rules.localProtection],
    ['request-with-structured-link-risk', 0, 3, 1],
    ['request-with-sender-conflict', 0, 4, 1],
    ['sender-and-link-domain-differ', 5, 3, Number(otherLink)],
    ['protective-wording-with-link-risk', 2, 3, 1]
  ];
  const edges = relations.map(([id, from, to, relation]) => ({
    id,
    from: nodes[from].id,
    to: nodes[to].id,
    value: relation * nodes[from].value * nodes[to].value *
      Math.sqrt(nodes[from].reliability * nodes[to].reliability)
  }));
  // Expose whether the bounded clause-level pass could run. Missing evidence
  // stays unknown and does not automatically become evidence of safety.
  return { nodes, edges, localContextAvailable: words <= 120 };
}

export function modelFeatures(context, architecture) {
  const lexical = channelFeatures(context, architecture === 'words' ? 'word' : 'subword-fusion')
    .filter(([index]) => index >= WORD_OFFSET);
  if (architecture === 'words' || architecture === 'subwords') return lexical;

  const { nodes, edges, localContextAvailable } = buildEvidenceGraph(context);
  const signals = nodes.map(({ id, value, reliability }, index) => [index, value * reliability, id]);
  if (architecture === 'graph') {
    for (const [index, { id, value }] of edges.entries()) signals.push([EDGE_OFFSET + index, value, id]);
    signals.push([EDGE_OFFSET + edges.length, Number(localContextAvailable), 'clause-context-available']);
  }
  return signals.filter(([, value]) => value !== 0).concat(lexical);
}

export function prepareScoring(context) {
  const signal = decisionSignals(context);
  return {
    eligible: signal.eligible,
    fallback: channelDecision(signal, null, null).verdict,
    preventLow: signal.email || signal.preventLow || signal.warning
  };
}

export function experimentalVerdict(status, probability, { high, low }) {
  if (!status.eligible) return status.fallback;
  if (probability >= high) return 'high';
  if (probability < low && !status.preventLow) return 'low';
  return 'uncertain';
}

export function scoreFeatures(model, features) {
  const contributions = [];
  let margin = model.bias;
  let lexical = 0;
  for (const [index, value, id] of features) {
    const contribution = value * (model.weights[index] || 0);
    margin += contribution;
    if (id) contributions.push({ id, contribution });
    else lexical += contribution;
  }
  contributions.push({ id: 'lexical', contribution: lexical });
  return { probability: sigmoid(model.calibration.slope * margin + model.calibration.intercept), margin, contributions };
}
