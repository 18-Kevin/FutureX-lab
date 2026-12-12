/* Character subwords and portable evidence concepts. No domains or identifiers are learned. */
import { normalizeForModel, hashFeature } from './features.mjs';
import { CATEGORY_WEIGHTS } from './lexicons.mjs';

const WORD_OFFSET = 64;
const CHARACTER_OFFSET = 8256;
const BLOCK_SIZE = 8192;
const CATEGORIES = Object.keys(CATEGORY_WEIGHTS);

function lexicalTokens(text) {
  return normalizeForModel(text)
    .replace(/\b(?:[a-z\d-]+\.)+(?:com|net|org|in|de|uk|top|xyz|me|co|io|app|dev|info|edu|gov|click|online|site|ly|link)(?:\/[^\s<>"']*)?\b/giu, ' urltoken ')
    .replace(/\p{N}+/gu, ' numbertoken ')
    .match(/[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+)?/gu) || [];
}

function appendNormalized(target, counts, offset, scale) {
  const norm = Math.sqrt([...counts.values()].reduce((sum, count) => sum + count, 0)) || 1;
  for (const [position, count] of counts) target.push([offset + position, scale * Math.sqrt(count) / norm]);
}

function increment(counts, feature) {
  const index = hashFeature(feature) % BLOCK_SIZE;
  counts.set(index, (counts.get(index) || 0) + 1);
}

function semantic({ rules, words, urls, sender, otherLink }) {
  const categories = new Set(rules.matchedCategories);
  const urlScore = urls.worst?.score || 0;
  const has = (...types) => types.some(type => categories.has(type));
  const action = has('credential', 'payment', 'remote_access', 'malware', 'investment');
  const pressure = has('authority', 'threat', 'urgency', 'scarcity', 'reward');
  const failure = sender.evidence.some(item => item.id === 'sender-auth-fail');
  const replyMismatch = sender.evidence.some(item => item.id === 'sender-reply-to');
  const claimMismatch = sender.evidence.some(item => item.id === 'sender-display-brand');
  const features = [Math.log1p(words) / 8, 1 - Math.exp(-rules.rawPoints / 50), rules.conjunction, rules.localProtection,
    Math.min(1, urls.count / 3), urlScore / 100, +otherLink, +failure, +replyMismatch, +claimMismatch,
    +action, +pressure, +(action && pressure), +(action && urls.count > 0), +(pressure && urls.count > 0),
    rules.localProtection * Number(action), ...CATEGORIES.map(type => +categories.has(type))];
  return features.flatMap((value, index) => value ? [[index, value]] : []);
}

export function channelFeatures(context, architecture) {
  if (architecture === 'semantic') return semantic(context);
  const tokens = lexicalTokens(context.text);
  const bounded = tokens.length <= 240 ? tokens : tokens.slice(0, 160).concat(tokens.slice(-80));
  const words = new Map();
  for (const [index, word] of bounded.entries()) {
    increment(words, word);
    if (index && (index !== 160 || tokens.length <= 240)) increment(words, `${bounded[index - 1]} ${word}`);
  }
  const combined = architecture === 'subword-fusion';
  const result = combined ? semantic(context) : [];
  appendNormalized(result, words, WORD_OFFSET, combined ? 0.8 : 1);
  if (combined) {
    const characters = new Map();
    for (const word of bounded) {
      const chars = [...`^${word.slice(0, 28)}$`];
      for (let start = 0; start < chars.length - 2; start++) {
        for (let size = 3; size <= 5 && start + size <= chars.length; size++) {
          increment(characters, chars.slice(start, start + size).join(''));
        }
      }
    }
    appendNormalized(result, characters, CHARACTER_OFFSET, 0.8);
  }
  return result;
}
