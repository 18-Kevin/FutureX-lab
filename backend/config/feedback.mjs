/*
 * Shared beta-feedback vocabulary. Keeping this in one place means the JSON
 * and PostgreSQL stores accept the same fields and the admin UI can rely on a
 * stable contract even for older entries.
 */

export const FEEDBACK_CATEGORIES = [
  'usability',
  'feature',
  'bug',
  'detection',
  'accuracy',
  'interface',
  'analysis',
  'other'
];

export const FEEDBACK_PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const FEEDBACK_STATUSES = ['open', 'in_progress', 'resolved'];

const CATEGORY_ALIASES = new Map([
  ['analysis', 'detection'],
  ['accuracy', 'detection'],
  ['detection-error', 'detection'],
  ['interface', 'usability'],
  ['ui', 'usability'],
  ['ux', 'usability'],
  ['technical', 'bug'],
  ['problem', 'bug'],
  ['request', 'feature'],
  ['support', 'other'],
  ['privacy', 'other'],
  ['security', 'bug'],
  ['billing', 'other'],
  ['accessibility', 'usability']
]);

const PRIORITY_ALIASES = new Map([
  ['critical', 'urgent'],
  ['blocker', 'urgent'],
  ['severe', 'high'],
  ['normal', 'medium'],
  ['minor', 'low']
]);

export function normalizeCategory(value) {
  const raw = String(value || '').trim().toLowerCase();
  const mapped = CATEGORY_ALIASES.get(raw) || raw;
  return FEEDBACK_CATEGORIES.includes(mapped) ? mapped : 'other';
}

export function isFeedbackCategory(value) {
  const raw = String(value || '').trim().toLowerCase();
  return FEEDBACK_CATEGORIES.includes(CATEGORY_ALIASES.get(raw) || raw);
}

export function defaultPriority(category) {
  if (category === 'bug' || category === 'detection') return 'high';
  if (category === 'feature' || category === 'usability') return 'medium';
  return 'low';
}

export function normalizePriority(value, category = 'other') {
  const raw = String(value || '').trim().toLowerCase();
  const mapped = PRIORITY_ALIASES.get(raw) || raw;
  return FEEDBACK_PRIORITIES.includes(mapped) ? mapped : defaultPriority(category);
}

export function isFeedbackPriority(value) {
  const raw = String(value || '').trim().toLowerCase();
  return FEEDBACK_PRIORITIES.includes(PRIORITY_ALIASES.get(raw) || raw);
}

export function normalizeStatus(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'closed') return 'resolved';
  if (raw === 'in-progress' || raw === 'in progress') return 'in_progress';
  return FEEDBACK_STATUSES.includes(raw) ? raw : 'open';
}

export function isFeedbackStatus(value) {
  const raw = String(value || '').trim().toLowerCase();
  return raw === 'closed' || raw === 'in-progress' || raw === 'in progress' ||
    FEEDBACK_STATUSES.includes(raw);
}

export function statusMatches(entryStatus, filter) {
  const current = entryStatus === 'closed' ? 'resolved' : normalizeStatus(entryStatus);
  return filter === 'all' || current === filter;
}

export function sanitizeAnalysisContext(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const text = (item, max) => (typeof item === 'string' ? item.trim().slice(0, max) : '');
  const signals = Array.isArray(value.signals)
    ? value.signals.slice(0, 5).map((signal) => ({
        title: text(signal?.title, 160),
        detail: text(signal?.detail, 300)
      })).filter((signal) => signal.title || signal.detail)
    : [];
  const context = {
    analysisId: text(value.analysisId, 100),
    type: text(value.type, 40),
    title: text(value.title, 180),
    verdict: text(value.verdict, 220),
    score: Number.isFinite(Number(value.score)) ? Number(value.score) : null,
    riskLevel: text(value.riskLevel, 40) || null,
    createdAt: text(value.createdAt, 40),
    signals
  };
  return context.analysisId ? context : null;
}

export function feedbackFields(entry = {}, now = new Date().toISOString()) {
  const category = normalizeCategory(entry.category || entry.topic);
  const priority = normalizePriority(entry.priority, category);
  const consentToAttach = entry.consentToAttach === true;
  return {
    name: typeof entry.name === 'string' ? entry.name.trim().slice(0, 80) : '',
    email: typeof entry.email === 'string' ? entry.email.trim().slice(0, 160) : '',
    topic: typeof entry.topic === 'string' ? entry.topic.trim().slice(0, 40) : category,
    category,
    priority,
    source: entry.source === 'contact' ? 'contact' : 'beta',
    message: typeof entry.message === 'string' ? entry.message.trim().slice(0, 4000) : '',
    page: typeof entry.page === 'string' ? entry.page.trim().slice(0, 180) : '',
    rating: Number.isFinite(Number(entry.rating))
      ? Math.max(1, Math.min(5, Math.round(Number(entry.rating))))
      : null,
    analysisId: consentToAttach && typeof entry.analysisId === 'string'
      ? entry.analysisId.trim().slice(0, 100)
      : '',
    consentToAttach,
    analysisContext: consentToAttach ? sanitizeAnalysisContext(entry.analysisContext) : null,
    status: normalizeStatus(entry.status),
    resolution: typeof entry.resolution === 'string' ? entry.resolution.trim().slice(0, 2000) : '',
    resolvedAt: entry.resolvedAt || (normalizeStatus(entry.status) === 'resolved' ? now : null),
    createdAt: entry.createdAt || now,
    updatedAt: now
  };
}

export function applyFeedbackUpdates(entry, updates = {}, now = new Date().toISOString()) {
  if ('status' in updates) {
    entry.status = normalizeStatus(updates.status);
    entry.resolvedAt = entry.status === 'resolved' ? entry.resolvedAt || now : null;
  }
  if ('category' in updates) {
    entry.category = normalizeCategory(updates.category);
    if (!('priority' in updates) && !entry.priority) entry.priority = defaultPriority(entry.category);
  }
  if ('priority' in updates) {
    entry.priority = normalizePriority(updates.priority, entry.category);
  }
  if ('resolution' in updates) {
    entry.resolution = typeof updates.resolution === 'string'
      ? updates.resolution.trim().slice(0, 2000)
      : '';
  }
  entry.updatedAt = now;
  return entry;
}

export function feedbackMatches(entry, { status = 'all', category = 'all', priority = 'all', query = '' } = {}) {
  if (!statusMatches(entry.status, status)) return false;
  const resolvedCategory = normalizeCategory(entry.category || entry.topic);
  if (category !== 'all' && resolvedCategory !== category) return false;
  if (priority !== 'all' && normalizePriority(entry.priority, resolvedCategory) !== priority) return false;
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  return [
    entry.id,
    entry.name,
    entry.email,
    entry.message,
    entry.category,
    entry.topic,
    entry.priority,
    entry.status,
    entry.resolution
  ].filter(Boolean).join(' ').toLowerCase().includes(needle);
}
