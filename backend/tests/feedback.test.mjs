import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFeedbackUpdates,
  feedbackFields,
  feedbackMatches,
  normalizeCategory,
  normalizePriority,
  normalizeStatus,
  sanitizeAnalysisContext
} from '../config/feedback.mjs';

test('beta feedback categories, priorities and legacy statuses normalize predictably', () => {
  assert.equal(normalizeCategory('interface'), 'usability');
  assert.equal(normalizeCategory('technical'), 'bug');
  assert.equal(normalizeCategory('accuracy'), 'detection');
  assert.equal(normalizeCategory('nonsense'), 'other');
  assert.equal(normalizePriority('critical', 'bug'), 'urgent');
  assert.equal(normalizePriority('', 'detection'), 'high');
  assert.equal(normalizePriority('', 'feature'), 'medium');
  assert.equal(normalizePriority('', 'usability'), 'medium');
  assert.equal(normalizePriority('', 'other'), 'low');
  assert.equal(normalizeStatus('closed'), 'resolved');
  assert.equal(normalizeStatus('in-progress'), 'in_progress');
  assert.equal(normalizeStatus('anything'), 'open');
});

test('feedback fields are bounded and analysis data needs explicit consent', () => {
  const withoutConsent = feedbackFields({
    name: '  Ada  ',
    email: ' ada@test.local ',
    category: 'detection',
    message: '  The verdict looked wrong.  ',
    rating: 9,
    analysisId: 'ana_1',
    analysisContext: { analysisId: 'ana_1', title: 'Should be dropped' },
    page: '/dashboard'
  });
  assert.equal(withoutConsent.name, 'Ada');
  assert.equal(withoutConsent.category, 'detection');
  assert.equal(withoutConsent.priority, 'high');
  assert.equal(withoutConsent.rating, 5);
  assert.equal(withoutConsent.analysisId, '');
  assert.equal(withoutConsent.analysisContext, null);
  assert.equal(withoutConsent.consentToAttach, false);
  assert.equal(withoutConsent.status, 'open');
  assert.ok(withoutConsent.createdAt && withoutConsent.updatedAt);

  const withConsent = feedbackFields({
    category: 'detection',
    consentToAttach: true,
    analysisId: 'ana_1',
    analysisContext: {
      analysisId: 'ana_1',
      title: 'Report title',
      verdict: 'Suspicious',
      signals: [{ title: 'Pressure', detail: 'Urgent demand' }, { title: '', detail: '' }]
    }
  });
  assert.equal(withConsent.analysisId, 'ana_1');
  assert.equal(withConsent.analysisContext.verdict, 'Suspicious');
  assert.equal(withConsent.analysisContext.signals.length, 1);
  assert.equal(withConsent.analysisContext.signals[0].title, 'Pressure');
});

test('analysis context is capped and requires a report id', () => {
  assert.equal(sanitizeAnalysisContext(null), null);
  assert.equal(sanitizeAnalysisContext({ title: 'No id' }), null);
  const context = sanitizeAnalysisContext({
    analysisId: 'ana_2',
    type: 'message',
    title: 'x'.repeat(400),
    verdict: 'y'.repeat(400),
    score: '72',
    signals: Array.from({ length: 9 }, (_, index) => ({ title: `Signal ${index}`, detail: 'detail' }))
  });
  assert.equal(context.analysisId, 'ana_2');
  assert.equal(context.title.length, 180);
  assert.equal(context.verdict.length, 220);
  assert.equal(context.score, 72);
  assert.equal(context.signals.length, 5);
});

test('feedback filters support status, category, priority and search', () => {
  const entry = {
    id: 'fbk_1',
    name: 'Ada',
    email: 'ada@test.local',
    message: 'Detection threshold looked too strict',
    category: 'detection',
    priority: 'urgent',
    status: 'in_progress',
    resolution: 'Reviewing evidence weighting'
  };
  assert.equal(feedbackMatches(entry), true);
  assert.equal(feedbackMatches(entry, { status: 'open' }), false);
  assert.equal(feedbackMatches(entry, { status: 'in_progress' }), true);
  assert.equal(feedbackMatches(entry, { category: 'detection' }), true);
  assert.equal(feedbackMatches(entry, { category: 'bug' }), false);
  assert.equal(feedbackMatches(entry, { priority: 'urgent' }), true);
  assert.equal(feedbackMatches(entry, { query: 'threshold' }), true);
  assert.equal(feedbackMatches(entry, { query: 'weighting' }), true);
  assert.equal(feedbackMatches(entry, { query: 'not-there' }), false);
  assert.equal(feedbackMatches({ ...entry, status: 'closed' }, { status: 'resolved' }), true);
});

test('feedback updates preserve resolution timestamps when reopening', () => {
  const entry = {
    status: 'open',
    category: 'other',
    priority: 'low',
    resolution: '',
    resolvedAt: null
  };
  applyFeedbackUpdates(entry, { status: 'resolved', resolution: 'Answered by email' }, '2026-01-02T00:00:00Z');
  assert.equal(entry.status, 'resolved');
  assert.equal(entry.resolution, 'Answered by email');
  assert.equal(entry.resolvedAt, '2026-01-02T00:00:00Z');
  applyFeedbackUpdates(entry, { status: 'open' }, '2026-01-03T00:00:00Z');
  assert.equal(entry.status, 'open');
  assert.equal(entry.resolvedAt, null);
});
