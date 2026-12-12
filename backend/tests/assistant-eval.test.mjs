import test from 'node:test';
import assert from 'node:assert/strict';
import { answerLanguage, getGuide, guideAnswer, guideSuggestions, scopeRequest } from '../public/assistant-guides.mjs';
import { knowledgeArticles } from '../public/assistant-knowledge.mjs';
import { retrievalCases, noAnswerCases } from './fixtures/assistant-eval.mjs';

test('knowledge base is structured, multilingual and covers every required area', () => {
  assert.ok(knowledgeArticles.length >= 15);
  const ids = new Set(knowledgeArticles.map((item) => item.id));
  for (const required of ['futurex', 'reports', 'scams', 'accounts', 'privacy', 'terms', 'links', 'website', 'data-rights']) {
    assert.ok(ids.has(required), required);
  }
  for (const item of knowledgeArticles) {
    for (const language of ['en', 'hi', 'hinglish']) {
      const copy = item[language];
      assert.ok(copy.title && copy.question && copy.summary, `${item.id}:${language}`);
      assert.ok(copy.steps.length >= 2, `${item.id}:${language}:steps`);
      assert.ok(copy.detail, `${item.id}:${language}:detail`);
    }
    assert.ok(item.keys.length >= 5, `${item.id}:keys`);
  }
});

test('retrieval matches diverse paraphrases in English, Hindi and Hinglish', () => {
  for (const item of retrievalCases) {
    const language = answerLanguage(item.locale || 'auto', item.question);
    const reply = guideAnswer({ question: item.question, language });
    assert.equal(reply.guide, item.expected, `${item.question} (${language})`);
    assert.ok(reply.heading, item.question);
    assert.ok(reply.answer, item.question);
  }
});

test('retrieval refuses out-of-scope, unsafe and new-material questions', () => {
  for (const question of noAnswerCases) {
    assert.ok(scopeRequest(question) || !guideAnswer({ question }).guide, question);
  }
});

test('follow-ups keep the previous topic and add deeper guidance', () => {
  const initial = guideAnswer({ question: 'How can I check these terms?' });
  assert.equal(initial.guide, 'terms');
  for (const question of ['What else?', 'Why?', 'Aur batao', 'Iske baad kya?']) {
    const followUp = guideAnswer({ question, previous: initial.guide, language: question.includes('batao') ? 'hinglish' : 'en' });
    assert.equal(followUp.guide, initial.guide, question);
    assert.ok(followUp.steps.length >= 2, question);
  }
});

test('language routing distinguishes Devanagari, Hinglish and English', () => {
  assert.equal(answerLanguage('auto', 'मेरा खाता सुरक्षित कैसे रखूँ?'), 'hi');
  assert.equal(answerLanguage('auto', 'Mera account safe kaise rakhoon?'), 'hinglish');
  assert.equal(answerLanguage('auto', 'How do I keep my account safe?'), 'en');
  assert.equal(answerLanguage('hinglish', 'How do I keep my account safe?'), 'hinglish');
  assert.equal(answerLanguage('hi', 'How do I keep my account safe?'), 'hi');
});

test('suggestion labels and tools stay compatible with the existing UI contract', () => {
  const suggestions = guideSuggestions(['scams', 'accounts', 'privacy'], 'en');
  assert.deepEqual(suggestions.map((item) => item.id), ['scams', 'accounts', 'privacy']);
  assert.ok(suggestions.every((item) => item.label.length > 8));
  assert.equal(getGuide('terms', 'hi').tool.href, '/tools/terms');
  assert.equal(getGuide('links', 'hinglish').tool.href, '/tools/link');
  assert.equal(getGuide('missing'), null);
});

test('articles never claim a missing signal proves safety and never override a verdict', () => {
  for (const item of knowledgeArticles) {
    const text = Object.values(item).filter((value) => value && typeof value === 'object')
      .map((copy) => [copy.summary, copy.detail, ...(copy.steps || [])].join(' '))
      .join(' ');
    assert.doesNotMatch(text, /guaranteed safe|certified safe|proves? (?:it is )?safe/i, item.id);
  }
});
