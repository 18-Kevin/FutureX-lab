import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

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
  activity: []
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

function normalizeUser(user) {
  if (!user) return user;

  user._id = user._id || createId('usr');
  user.isVerified = Boolean(user.isVerified);
  user.tokenVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0;
  user.createdAt = user.createdAt || nowIso();
  user.updatedAt = user.updatedAt || user.createdAt;

  const profile = user.profile && typeof user.profile === 'object' ? user.profile : {};
  user.profile = {
    bio: clampString(profile.bio, 600),
    role: clampString(profile.role, 80),
    company: clampString(profile.company, 120),
    location: clampString(profile.location, 120),
    website: clampString(profile.website, 300),
    timezone: clampString(profile.timezone, 80),
    avatarColor: /^#[0-9a-f]{6}$/i.test(profile.avatarColor || '') ? profile.avatarColor : '#8967ff'
  };

  const preferences = user.preferences && typeof user.preferences === 'object' ? user.preferences : {};
  user.preferences = {
    emailUpdates: Boolean(preferences.emailUpdates),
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

  return user;
}

export async function connectDB() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_COLLECTIONS, null, 2), 'utf-8');
  }

  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  let parsed = {};
  try {
    parsed = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    const backup = `${DB_PATH}.corrupt-${Date.now()}`;
    fs.copyFileSync(DB_PATH, backup);
    console.error(`database.json could not be parsed. A backup was written to ${backup}`);
    parsed = {};
  }

  db = parsed;
  for (const [name, fallback] of Object.entries(DEFAULT_COLLECTIONS)) {
    if (!Array.isArray(db[name])) db[name] = fallback;
  }

  db.users.forEach(normalizeUser);
  saveDB();
  console.log(`JSON database ready (${db.users.length} users, ${db.analyses.length} analyses)`);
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
  try {
    fs.writeFileSync(TMP_PATH, data, 'utf-8');
    fs.renameSync(TMP_PATH, DB_PATH);
  } catch {
    fs.writeFileSync(DB_PATH, data, 'utf-8');
  }
}

/* ------------------------------- users ---------------------------------- */

export function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    isVerified: user.isVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    profile: { ...user.profile },
    preferences: { ...user.preferences },
    stats: { ...user.stats }
  };
}

export async function findUserByEmail(email) {
  return getDB().users.find((user) => user.email === email);
}

export async function createUser(user) {
  const database = getDB();
  user._id = createId('usr');
  user.tokenVersion = 0;
  normalizeUser(user);
  database.users.push(user);
  saveDB();
  return user;
}

export async function findUserById(id) {
  return getDB().users.find((user) => user._id === id);
}

export async function updateUser(id, updates) {
  const database = getDB();
  const user = database.users.find((entry) => entry._id === id);
  if (!user) return null;

  const safeUpdates = { ...updates };
  delete safeUpdates._id;
  delete safeUpdates.passwordHash;
  if (typeof updates.passwordHash === 'string') {
    Object.assign(user, { passwordHash: updates.passwordHash });
  }

  Object.assign(user, safeUpdates);
  user.updatedAt = nowIso();
  normalizeUser(user);
  saveDB();
  return user;
}

export async function setUserVerified(id) {
  return updateUser(id, { isVerified: true });
}

export async function recordLogin(id) {
  const database = getDB();
  const user = database.users.find((entry) => entry._id === id);
  if (!user) return null;

  normalizeUser(user);
  user.stats.loginCount += 1;
  user.stats.lastLoginAt = nowIso();
  user.stats.lastSeenAt = nowIso();
  user.updatedAt = nowIso();
  pushActivity(user._id, 'login', 'Signed in to FutureX Lab');
  saveDB();
  return user;
}

export async function recordChat(id) {
  const database = getDB();
  const user = database.users.find((entry) => entry._id === id);
  if (!user) return;

  normalizeUser(user);
  user.stats.chatCount += 1;
  user.stats.lastChatAt = nowIso();
  user.stats.lastSeenAt = nowIso();
  saveDB();
}

export async function deleteUser(id) {
  const database = getDB();
  database.users = database.users.filter((user) => user._id !== id);
  database.email_verifications = database.email_verifications.filter((item) => item.userId !== id);
  database.password_reset_tokens = database.password_reset_tokens.filter((item) => item.userId !== id);
  database.analyses = database.analyses.filter((item) => item.userId !== id);
  database.activity = database.activity.filter((item) => item.userId !== id);
  saveDB();
}

/* ----------------------------- verification ------------------------------ */

export async function findVerificationToken(token) {
  const database = getDB();
  const entry = database.email_verifications.find((item) => item.token === token);
  if (!entry) return null;

  if (entry.expiresAt && new Date(entry.expiresAt).getTime() < Date.now()) {
    database.email_verifications = database.email_verifications.filter((item) => item.token !== token);
    saveDB();
    return null;
  }
  return entry;
}

export async function createVerificationToken(tokenData) {
  const database = getDB();
  database.email_verifications = database.email_verifications.filter(
    (item) => item.userId !== tokenData.userId
  );
  database.email_verifications.push(tokenData);
  saveDB();
  return tokenData;
}

export async function deleteVerificationToken(token) {
  const database = getDB();
  const before = database.email_verifications.length;
  database.email_verifications = database.email_verifications.filter((item) => item.token !== token);
  if (database.email_verifications.length !== before) saveDB();
}

export async function deleteVerificationTokensForUser(userId) {
  const database = getDB();
  database.email_verifications = database.email_verifications.filter((item) => item.userId !== userId);
  saveDB();
}

/* -------------------------------- resets -------------------------------- */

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

export async function createResetToken(tokenData) {
  const database = getDB();
  database.password_reset_tokens = database.password_reset_tokens.filter(
    (item) => item.userId !== tokenData.userId
  );
  database.password_reset_tokens.push(tokenData);
  saveDB();
  return tokenData;
}

export async function deleteResetToken(token) {
  const database = getDB();
  const before = database.password_reset_tokens.length;
  database.password_reset_tokens = database.password_reset_tokens.filter(
    (item) => item.token !== token
  );
  if (database.password_reset_tokens.length !== before) saveDB();
}

/* ------------------------------- analyses ------------------------------- */

export function newAnalysisId() {
  return createId('anl');
}

function analysisSummary(entry) {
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

export async function listAnalyses(userId, { type = 'all', limit = 20, offset = 0 } = {}) {
  const all = getDB()
    .analyses.filter((entry) => entry.userId === userId && (type === 'all' || entry.type === type))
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
