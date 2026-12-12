import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { isAdminUser } from './admin.mjs';
import { maySendAccountEmail, resolveAccountEmailDelivery } from './accountEmailToken.mjs';
import {
  applyFeedbackUpdates,
  feedbackFields,
  feedbackMatches,
  normalizeStatus
} from './feedback.mjs';

dotenv.config();

const DB_PATH = path.resolve(process.env.DATABASE_PATH || './database.json');
const TMP_PATH = `${DB_PATH}.tmp`;
const MAX_ACTIVITY_PER_USER = 200;
const MAX_ANALYSES_PER_USER = 500;

let db = null;

const DEFAULT_COLLECTIONS = {
  users: [],
  email_verifications: [],
  password_reset_tokens: [],
  analyses: [],
  activity: [],
  consents: [],
  events: [],
  feedback: [],
  extension_tokens: [],
  admin_audit: [],
  security_events: [],
  notification_log: []
};

function nowIso() {
  return new Date().toISOString();
}

function createId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
}

function clampString(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function normalizeUser(user) {
  if (!user) return user;

  user._id = user._id || createId('usr');
  user.isVerified = Boolean(user.isVerified);
  user.tokenVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0;
  user.createdAt = user.createdAt || nowIso();
  user.updatedAt = user.updatedAt || user.createdAt;
  user.status = user.status === 'suspended' ? 'suspended' : 'active';
  if (user.role !== 'admin') user.role = 'user';

  const profile = user.profile && typeof user.profile === 'object' ? user.profile : {};
  user.profile = {
    bio: clampString(profile.bio, 600),
    role: clampString(profile.role, 80),
    company: clampString(profile.company, 120),
    location: clampString(profile.location, 120),
    website: clampString(profile.website, 300),
    timezone: clampString(profile.timezone, 80),
    avatarColor: /^#[0-9a-f]{6}$/i.test(profile.avatarColor || '') ? profile.avatarColor : '#d9ff57'
  };

  const preferences = user.preferences && typeof user.preferences === 'object' ? user.preferences : {};
  user.preferences = {
    securityEmails: preferences.securityEmails !== false,
    loginAlerts: preferences.loginAlerts !== false,
    productNews: Boolean(preferences.productNews)
  };

  const stats = user.stats && typeof user.stats === 'object' ? user.stats : {};
  user.stats = {
    loginCount: Number.isFinite(stats.loginCount) ? stats.loginCount : 0,
    chatCount: Number.isFinite(stats.chatCount) ? stats.chatCount : 0,
    lastLoginAt: stats.lastLoginAt || null,
    lastSeenAt: stats.lastSeenAt || null,
    lastChatAt: stats.lastChatAt || null
  };

  const security = user.security && typeof user.security === 'object' ? user.security : {};
  const lastLogin = security.lastLogin && typeof security.lastLogin === 'object' ? security.lastLogin : null;
  user.security = {
    lastLogin: lastLogin
      ? {
          at: lastLogin.at || null,
          ipHash: clampString(lastLogin.ipHash, 128),
          country: clampString(lastLogin.country, 80),
          location: clampString(lastLogin.location, 120),
          device: lastLogin.device && typeof lastLogin.device === 'object'
            ? {
                browser: clampString(lastLogin.device.browser, 60),
                os: clampString(lastLogin.device.os, 60),
                type: clampString(lastLogin.device.type, 20),
                label: clampString(lastLogin.device.label, 120)
              }
            : null
        }
      : null
  };

  return user;
}

export async function connectDB() {
  if (process.env.NODE_ENV === 'production' &&
      (!process.env.DATABASE_PATH || !path.isAbsolute(process.env.DATABASE_PATH) || !fs.existsSync(DB_PATH))) {
    throw new Error('JSON production storage requires an existing database at an absolute DATABASE_PATH. Restore the database before starting.');
  }
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_COLLECTIONS, null, 2), { mode: 0o600 });
  }

  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users) || !Array.isArray(parsed.analyses)) {
    throw new Error('Invalid JSON database. Restore a verified backup before restarting.');
  }

  db = parsed;
  for (const [name, fallback] of Object.entries(DEFAULT_COLLECTIONS)) {
    if (!Array.isArray(db[name])) db[name] = fallback;
  }

  db.users.forEach(normalizeUser);
  saveDB();
  console.log(`JSON database ready (${db.users.length} users, ${db.analyses.length} analyses)`);
}

export async function healthCheck() {
  const data = getDB();
  const stats = fs.statSync(DB_PATH);
  return {
    ok: Array.isArray(data.users) && stats.size > 0,
    driver: 'json'
  };
}

export async function disconnectDB() {
  if (db) saveDB();
  db = null;
  console.log('Disconnected from JSON database');
}

export function getDB() {
  if (!db) throw new Error('Database not connected. Call connectDB() first.');
  return db;
}

function saveDB() {
  if (!db) return;
  const data = JSON.stringify(db, null, 2);
  fs.writeFileSync(TMP_PATH, data, { mode: 0o600 });
  fs.renameSync(TMP_PATH, DB_PATH);
}

/* ------------------------------- users ---------------------------------- */

export function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: isAdminUser(user) ? 'admin' : 'user',
    status: user.status || 'active',
    isVerified: user.isVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    profile: { ...user.profile },
    preferences: { ...user.preferences },
    stats: { ...user.stats },
    security: {
      lastLogin: user.security?.lastLogin
        ? {
            at: user.security.lastLogin.at,
            location: user.security.lastLogin.location,
            device: user.security.lastLogin.device
          }
        : null
    }
  };
}

export async function findUserByEmail(email) {
  return getDB().users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
}

export async function createUser(user, verification) {
  const database = getDB();
  if (database.users.some((entry) => entry.email?.toLowerCase() === user.email.toLowerCase())) return null;
  user._id = createId('usr');
  user.tokenVersion = 0;
  user.status = 'active';
  normalizeUser(user);
  database.users.push(user);
  if (verification) database.email_verifications.push({ ...verification, userId: user._id });
  try {
    saveDB();
  } catch (error) {
    database.users.pop();
    if (verification) database.email_verifications.pop();
    throw error;
  }
  return user;
}

export async function findUserById(id) {
  return getDB().users.find((user) => user._id === id);
}

export async function updateUser(id, updates, { expected, invalidateSessions = false } = {}) {
  const database = getDB();
  const user = database.users.find((entry) => entry._id === id);
  if (!user || (expected && (user.passwordHash !== expected.passwordHash ||
      (user.tokenVersion || 0) !== expected.tokenVersion || user.status === 'suspended'))) {
    return null;
  }

  const safeUpdates = { ...updates };
  delete safeUpdates._id;
  delete safeUpdates.passwordHash;
  if (typeof updates.passwordHash === 'string') {
    Object.assign(user, { passwordHash: updates.passwordHash });
  }

  Object.assign(user, safeUpdates);
  if (invalidateSessions) user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.updatedAt = nowIso();
  normalizeUser(user);
  saveDB();
  return user;
}

export async function recordLogin(id, context = null, expected = null) {
  const database = getDB();
  const user = database.users.find((entry) => entry._id === id);
  if (!user || user.status === 'suspended' ||
      (expected && (user.passwordHash !== expected.passwordHash || user.tokenVersion !== expected.tokenVersion))) return null;

  normalizeUser(user);
  const previous = user.security?.lastLogin ? { ...user.security.lastLogin } : null;
  user.stats.loginCount += 1;
  user.stats.lastLoginAt = nowIso();
  user.stats.lastSeenAt = nowIso();
  user.updatedAt = nowIso();
  if (context) {
    user.security.lastLogin = {
      at: nowIso(),
      ipHash: context.ipHash || '',
      country: context.country || '',
      location: context.location || '',
      device: context.device || null
    };
  }
  pushActivity(user._id, 'login', 'Signed in to FutureX Lab', {
    location: context?.location || null,
    device: context?.device?.label || null
  });
  saveDB();
  return { user, previous };
}

export async function deleteUser(id) {
  const database = getDB();
  database.users = database.users.filter((user) => user._id !== id);
  database.email_verifications = database.email_verifications.filter((item) => item.userId !== id);
  database.password_reset_tokens = database.password_reset_tokens.filter((item) => item.userId !== id);
  database.analyses = database.analyses.filter((item) => item.userId !== id);
  database.activity = database.activity.filter((item) => item.userId !== id);
  database.consents = database.consents.filter((item) => item.userId !== id);
  database.events = database.events.filter((item) => item.userId !== id);
  database.extension_tokens = database.extension_tokens.filter((item) => item.userId !== id);
  database.security_events = database.security_events.filter((item) => item.userId !== id);
  database.notification_log = database.notification_log.filter((item) => item.userId !== id);
  database.feedback = database.feedback.map((item) =>
    item.userId === id ? {
      ...item, userId: null, email: '', name: 'Deleted account',
      analysisId: '', analysisContext: null, consentToAttach: false
    } : item
  );
  // Admin audit entries are retained without personal content so the audit
  // trail remains reviewable after an account is removed.
  database.admin_audit = database.admin_audit.map((item) =>
    item.targetType === 'user' && item.targetId === id
      ? { ...item, details: { ...(item.details || {}), redacted: true } }
      : item
  );
  saveDB();
}

/* ------------------------------ account email ---------------------------- */

function replaceAccountTokens(database, collection, userId, entries) {
  const prior = database[collection];
  database[collection] = [...prior.filter(entry => entry.userId !== userId), ...entries];
  try {
    saveDB();
  } catch (error) {
    database[collection] = prior;
    throw error;
  }
}

export async function createAccountToken(collection, attempt) {
  const database = getDB();
  const user = database.users.find(entry => entry._id === attempt.userId);
  const entries = database[collection].filter(entry => entry.userId === attempt.userId);
  if (!maySendAccountEmail(user, entries, collection)) return false;
  replaceAccountTokens(database, collection, attempt.userId, [
    ...entries.filter(entry => Date.parse(entry.expiresAt) > Date.now()),
    attempt
  ]);
  return true;
}

export async function finishAccountTokenDelivery(collection, attempt, outcome) {
  const database = getDB();
  const entries = database[collection].filter(entry => entry.userId === attempt.userId);
  const updated = resolveAccountEmailDelivery(entries, attempt, outcome);
  if (updated !== entries) replaceAccountTokens(database, collection, attempt.userId, updated);
}

export async function findResetToken(token) {
  const database = getDB();
  const entry = database.password_reset_tokens.find((item) => item.token === token);
  if (!entry) return null;

  if (entry.expiresAt && new Date(entry.expiresAt).getTime() < Date.now()) {
    database.password_reset_tokens = database.password_reset_tokens.filter(
      (item) => item.token !== token
    );
    saveDB();
    return null;
  }
  return entry;
}

export async function applyAccountToken(collection, token, updates) {
  const database = getDB();
  const entry = database[collection].find((item) => item.token === token);
  if (!entry || !(Date.parse(entry.expiresAt) > Date.now())) return null;

  const index = database.users.findIndex((user) => user._id === entry.userId);
  if (index < 0) return null;
  const user = structuredClone(database.users[index]);
  const tokens = database[collection];
  const previousUser = database.users[index];
  Object.assign(user, updates, { updatedAt: nowIso() });
  if (updates.passwordHash) user.tokenVersion += 1;

  database.users[index] = user;
  database[collection] = tokens.filter((item) => item.userId !== entry.userId);
  try {
    saveDB();
  } catch (error) {
    database.users[index] = previousUser;
    database[collection] = tokens;
    throw error;
  }
  return user;
}

/* ------------------------------- analyses ------------------------------- */

export function newAnalysisId() {
  return createId('anl');
}

export function analysisSummary(entry) {
  return {
    id: entry.id,
    type: entry.type,
    title: entry.title,
    score: entry.score,
    scoreLabel: entry.scoreLabel,
    verdict: entry.verdict,
    confidence: entry.confidence,
    summary: entry.summary,
    source: entry.source,
    createdAt: entry.createdAt
  };
}

export async function createAnalysis(entry) {
  const database = getDB();
  const analysis = {
    id: entry.id || newAnalysisId(),
    userId: entry.userId,
    type: entry.type,
    title: entry.title,
    score: entry.score,
    scoreLabel: entry.scoreLabel,
    verdict: entry.verdict,
    confidence: entry.confidence,
    summary: entry.summary,
    takeaways: Array.isArray(entry.takeaways) ? entry.takeaways.slice(0, 6) : [],
    signals: Array.isArray(entry.signals) ? entry.signals.slice(0, 20) : [],
    metrics: entry.metrics && typeof entry.metrics === 'object' ? entry.metrics : {},
    ai: entry.ai || null,
    source: entry.source && typeof entry.source === 'object' ? entry.source : {},
    caveat: entry.caveat || '',
    createdAt: nowIso()
  };

  database.analyses.push(analysis);

  const userAnalyses = database.analyses.filter((item) => item.userId === entry.userId);
  if (userAnalyses.length > MAX_ANALYSES_PER_USER) {
    const removeCount = userAnalyses.length - MAX_ANALYSES_PER_USER;
    const removeIds = new Set(userAnalyses.slice(0, removeCount).map((item) => item.id));
    database.analyses = database.analyses.filter((item) => !removeIds.has(item.id));
  }

  pushActivity(
    entry.userId,
    'analysis',
    `${entry.title} completed`,
    { analysisId: analysis.id, analysisType: entry.type, score: entry.score }
  );
  saveDB();
  return analysis;
}

export async function listAnalyses(userId, { type = 'all', limit = 20, offset = 0, search = '' } = {}) {
  const needle = String(search || '').trim().toLowerCase().slice(0, 120);
  const all = getDB()
    .analyses.filter((entry) => {
      if (entry.userId !== userId) return false;
      if (type !== 'all' && entry.type !== type) return false;
      if (!needle) return true;
      return [entry.title, entry.verdict, entry.summary, entry.scoreLabel, entry.type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  return {
    total: all.length,
    items: all.slice(safeOffset, safeOffset + safeLimit).map(analysisSummary)
  };
}

export async function getAnalysis(userId, id) {
  return getDB().analyses.find((entry) => entry.userId === userId && entry.id === id) || null;
}

export async function getAllAnalyses(userId) {
  return getDB()
    .analyses.filter((entry) => entry.userId === userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function deleteAnalysis(userId, id) {
  const database = getDB();
  const before = database.analyses.length;
  database.analyses = database.analyses.filter(
    (entry) => !(entry.userId === userId && entry.id === id)
  );
  const removed = database.analyses.length !== before;
  if (removed) saveDB();
  return removed;
}

export async function clearAnalyses(userId) {
  const database = getDB();
  const before = database.analyses.length;
  database.analyses = database.analyses.filter((entry) => entry.userId !== userId);
  const removed = before - database.analyses.length;
  if (removed) saveDB();
  return removed;
}

export async function analysisStats(userId) {
  const items = getDB().analyses.filter((entry) => entry.userId === userId);
  const byType = {};
  for (const item of items) byType[item.type] = (byType[item.type] || 0) + 1;

  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = items.filter((item) => new Date(item.createdAt).getTime() >= thirtyDaysAgo);
  const scored = items.filter(
    (item) => item.score !== null && item.score !== undefined && Number.isFinite(Number(item.score))
  );
  const averageScore = scored.length
    ? Math.round(scored.reduce((sum, item) => sum + Number(item.score), 0) / scored.length)
    : null;

  return {
    total: items.length,
    byType,
    last30Days: recent.length,
    averageScore,
    latestAt: items.length
      ? items.reduce(
          (latest, item) =>
            new Date(item.createdAt) > new Date(latest) ? item.createdAt : latest,
          items[0].createdAt
        )
      : null
  };
}

/* ------------------------------- activity ------------------------------- */

function pushActivity(userId, type, label, meta = {}) {
  const database = getDB();
  database.activity.push({
    id: createId('act'),
    userId,
    type,
    label,
    meta,
    at: nowIso()
  });

  const userActivity = database.activity.filter((entry) => entry.userId === userId);
  if (userActivity.length > MAX_ACTIVITY_PER_USER) {
    const removeIds = new Set(
      userActivity
        .slice(0, userActivity.length - MAX_ACTIVITY_PER_USER)
        .map((entry) => entry.id)
    );
    database.activity = database.activity.filter((entry) => !removeIds.has(entry.id));
  }
}

export async function recordActivity(userId, type, label, meta = {}) {
  pushActivity(userId, type, label, meta);
  saveDB();
}

export async function listActivity(userId, limit = 20) {
  return getDB()
    .activity.filter((entry) => entry.userId === userId)
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, Math.min(Math.max(Number(limit) || 20, 1), 100));
}

export async function getAllActivity(userId) {
  return getDB()
    .activity.filter((entry) => entry.userId === userId)
    .sort((a, b) => new Date(b.at) - new Date(a.at));
}

/* -------------------------------- consent -------------------------------- */

export async function getConsent(userId) {
  const consent = getDB().consents.find((entry) => entry.userId === userId);
  if (!consent) return null;
  return {
    analytics: Boolean(consent.analytics),
    preferences: Boolean(consent.preferences),
    marketing: Boolean(consent.marketing),
    updatedAt: consent.updatedAt,
    version: Number(consent.version) || 1
  };
}

export async function saveConsent(userId, input = {}) {
  const database = getDB();
  const consent = {
    userId,
    analytics: Boolean(input.analytics),
    preferences: Boolean(input.preferences),
    marketing: Boolean(input.marketing),
    version: Number(input.version) || 1,
    updatedAt: nowIso()
  };
  database.consents = database.consents.filter((entry) => entry.userId !== userId);
  database.consents.push(consent);
  saveDB();
  return getConsent(userId);
}

/* -------------------------------- events --------------------------------- */

const MAX_EVENTS = 60000;
const EVENT_RETENTION_DAYS = 90;

export async function recordEvent(event) {
  const database = getDB();
  database.events.push({
    id: createId('evt'),
    userId: event.userId || null,
    event: clampString(event.event, 64),
    path: clampString(event.path, 180),
    country: clampString(event.country, 80),
    device: clampString(event.device, 20),
    meta: event.meta && typeof event.meta === 'object' ? event.meta : {},
    at: nowIso()
  });

  if (database.events.length > MAX_EVENTS) {
    database.events = database.events.slice(database.events.length - MAX_EVENTS);
  }
  saveDB();
}

export async function listEvents({ since = null, limit = 5000 } = {}) {
  const cutoff = since ? new Date(since).getTime() : 0;
  return getDB()
    .events.filter((entry) => new Date(entry.at).getTime() >= cutoff)
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, Math.min(Math.max(Number(limit) || 5000, 1), 20000));
}

/* ------------------------------- feedback -------------------------------- */

export async function createFeedback(entry) {
  const database = getDB();
  if (entry.userId && !database.users.some(user => user._id === entry.userId)) {
    throw Object.assign(new Error('Sign in to send feedback.'), { status: 401 });
  }
  const feedback = {
    id: createId('fbk'),
    userId: entry.userId || null,
    ...feedbackFields(entry)
  };
  database.feedback.push(feedback);
  if (database.feedback.length > 5000) database.feedback = database.feedback.slice(-5000);
  saveDB();
  return feedback;
}

export async function listFeedback({
  status = 'all',
  category = 'all',
  priority = 'all',
  query = '',
  limit = 100
} = {}) {
  return getDB()
    .feedback.filter((entry) => feedbackMatches(entry, { status, category, priority, query }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, Math.min(Math.max(Number(limit) || 100, 1), 500));
}

export async function updateFeedback(id, updates = {}) {
  const database = getDB();
  const entry = database.feedback.find((item) => item.id === id);
  if (!entry) return null;
  applyFeedbackUpdates(entry, updates, nowIso());
  saveDB();
  return entry;
}

export async function updateFeedbackStatus(id, status) {
  return updateFeedback(id, { status: normalizeStatus(status) });
}

/* --------------------------- extension tokens ---------------------------- */

export async function createExtensionToken(entry) {
  const database = getDB();
  const record = {
    id: createId('ext'),
    userId: entry.userId,
    label: clampString(entry.label || 'Browser extension', 60),
    tokenHash: entry.tokenHash,
    createdAt: nowIso(),
    lastUsedAt: null,
    revokedAt: null
  };
  database.extension_tokens.push(record);
  saveDB();
  return record;
}

export async function findExtensionTokenByHash(tokenHash) {
  const database = getDB();
  const record = database.extension_tokens.find(
    (item) => item.tokenHash === tokenHash && !item.revokedAt
  );
  if (!record) return null;
  const user = database.users.find((item) => item._id === record.userId);
  if (!user) return null;
  return { token: record, user };
}

export async function touchExtensionToken(id) {
  const database = getDB();
  const record = database.extension_tokens.find((item) => item.id === id);
  if (!record) return;
  record.lastUsedAt = nowIso();
  saveDB();
}

export async function listExtensionTokens(userId) {
  return getDB()
    .extension_tokens.filter((item) => item.userId === userId && !item.revokedAt)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(({ tokenHash, ...safe }) => safe);
}

export async function revokeExtensionToken(userId, id) {
  const database = getDB();
  const record = database.extension_tokens.find(
    (item) => item.userId === userId && item.id === id && !item.revokedAt
  );
  if (!record) return false;
  record.revokedAt = nowIso();
  saveDB();
  return true;
}

/* --------------------------- admin & security ---------------------------- */

export async function recordAdminAudit(entry) {
  const database = getDB();
  database.admin_audit.push({
    id: createId('adt'),
    adminId: entry.adminId,
    action: clampString(entry.action, 80),
    targetType: clampString(entry.targetType, 40),
    targetId: clampString(entry.targetId, 80),
    details: entry.details && typeof entry.details === 'object' ? entry.details : {},
    at: nowIso()
  });
  if (database.admin_audit.length > 10000) {
    database.admin_audit = database.admin_audit.slice(-10000);
  }
  saveDB();
}

export async function listAdminAudit(limit = 100) {
  return getDB()
    .admin_audit.slice()
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, Math.min(Math.max(Number(limit) || 100, 1), 500));
}

export async function recordSecurityEvent(entry) {
  const database = getDB();
  database.security_events.push({
    id: createId('sec'),
    userId: entry.userId || null,
    type: clampString(entry.type, 40),
    ipHash: clampString(entry.ipHash, 128),
    country: clampString(entry.country, 80),
    device: clampString(entry.device, 120),
    at: nowIso()
  });
  if (database.security_events.length > 20000) {
    database.security_events = database.security_events.slice(-20000);
  }
  saveDB();
}

export async function notificationExists(key) {
  return getDB().notification_log.some((entry) => entry.key === key);
}

export async function markNotification(userId, key, kind) {
  const database = getDB();
  database.notification_log.push({
    id: createId('ntf'),
    userId: userId || null,
    key: clampString(key, 180),
    kind: clampString(kind, 40),
    at: nowIso()
  });
  if (database.notification_log.length > 20000) {
    database.notification_log = database.notification_log.slice(-20000);
  }
  saveDB();
}

/* ------------------------------- admin reads ----------------------------- */

export async function listUsers({ query = '', limit = 50, offset = 0 } = {}) {
  const needle = String(query || '').trim().toLowerCase();
  const all = getDB()
    .users.filter((user) => {
      if (!needle) return true;
      return (
        String(user.name || '').toLowerCase().includes(needle) ||
        String(user.email || '').toLowerCase().includes(needle) ||
        String(user._id || '').toLowerCase().includes(needle)
      );
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  return {
    total: all.length,
    items: all.slice(safeOffset, safeOffset + safeLimit).map((user) => ({
      id: user._id,
      name: user.name,
      email: user.email,
      role: isAdminUser(user) ? 'admin' : 'user',
      status: user.status || 'active',
      isVerified: user.isVerified,
      createdAt: user.createdAt,
      lastLoginAt: user.stats?.lastLoginAt || null,
      analyses: getDB().analyses.filter((item) => item.userId === user._id).length
    }))
  };
}

export async function getAllUsers() {
  return getDB().users.map((user) => ({ ...user, passwordHash: undefined }));
}

export async function getAllAnalysesAdmin() {
  return getDB().analyses.slice();
}

export async function getAllFeedback() {
  return getDB().feedback.slice();
}

export async function getAllEvents() {
  return getDB().events.slice();
}

export async function getAllExtensionTokens() {
  return getDB().extension_tokens.slice();
}

export async function getAllSecurityEvents() {
  return getDB().security_events.slice();
}

export async function getAllNotifications() {
  return getDB().notification_log.slice();
}

/* ------------------------------- retention ------------------------------- */

export async function pruneRetention() {
  const database = getDB();
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const before = {
    events: database.events.length,
    notification_log: database.notification_log.length,
    security_events: database.security_events.length,
    email_verifications: database.email_verifications.length,
    password_reset_tokens: database.password_reset_tokens.length
  };

  database.events = database.events.filter(
    (entry) => now - new Date(entry.at).getTime() < EVENT_RETENTION_DAYS * day
  );
  database.notification_log = database.notification_log.filter(
    (entry) => now - new Date(entry.at).getTime() < 180 * day
  );
  database.security_events = database.security_events.filter(
    (entry) => now - new Date(entry.at).getTime() < 180 * day
  );
  database.email_verifications = database.email_verifications.filter(
    (entry) => !entry.expiresAt || new Date(entry.expiresAt).getTime() > now
  );
  database.password_reset_tokens = database.password_reset_tokens.filter(
    (entry) => !entry.expiresAt || new Date(entry.expiresAt).getTime() > now
  );

  const analysisRetentionDays = Math.max(
    30,
    parseInt(process.env.ANALYSIS_RETENTION_DAYS, 10) || 365
  );
  const analysesBefore = database.analyses.length;
  database.analyses = database.analyses.filter(
    (entry) => now - new Date(entry.createdAt).getTime() < analysisRetentionDays * day
  );

  saveDB();
  return {
    events: before.events - database.events.length,
    notification_log: before.notification_log - database.notification_log.length,
    security_events: before.security_events - database.security_events.length,
    email_verifications: before.email_verifications - database.email_verifications.length,
    password_reset_tokens: before.password_reset_tokens - database.password_reset_tokens.length,
    analyses: analysesBefore - database.analyses.length
  };
}
