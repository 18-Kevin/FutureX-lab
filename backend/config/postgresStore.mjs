import crypto from 'node:crypto';
import { hasVerifiedPostgresTLS } from './postgresTLS.mjs';
import dotenv from 'dotenv';
import { isAdminUser } from './admin.mjs';
import { normalizeUser, toPublicUser, analysisSummary } from './jsonStore.mjs';
import { VERIFICATION_TOKENS, maySendAccountEmail, resolveAccountEmailDelivery } from './accountEmailToken.mjs';
import {
  applyFeedbackUpdates,
  feedbackFields,
  feedbackMatches,
  normalizeStatus
} from './feedback.mjs';

dotenv.config();

let pool = null;
let tlsVerified = false;

const COLLECTIONS = {
  users: 'users',
  email_verifications: 'email_verifications',
  password_reset_tokens: 'password_reset_tokens',
  analyses: 'analyses',
  activity: 'activity',
  consents: 'consents',
  events: 'events',
  feedback: 'feedback',
  extension_tokens: 'extension_tokens',
  admin_audit: 'admin_audit',
  security_events: 'security_events',
  notification_log: 'notification_log'
};

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
}

function clampString(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function query(text, params = []) {
  if (!pool) throw new Error('PostgreSQL is not connected.');
  return pool.query(text, params);
}

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function insertRecord(collection, id, userId, data, createdAt = null, email = null, run = query) {
  await run(
    `INSERT INTO fx_records (collection, id, user_id, email, created_at, data)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6::jsonb)`,
    [collection, id, userId, email, createdAt, JSON.stringify(data)]
  );
  return data;
}

async function getRecord(collection, id) {
  const result = await query(
    `SELECT data FROM fx_records WHERE collection = $1 AND id = $2 LIMIT 1`,
    [collection, id]
  );
  return result.rows[0]?.data || null;
}

async function updateRecord(collection, id, data, createdAt = null) {
  await query(
    `UPDATE fx_records SET data = $3::jsonb, created_at = COALESCE($4::timestamptz, created_at)
     WHERE collection = $1 AND id = $2`,
    [collection, id, JSON.stringify(data), createdAt]
  );
  return data;
}

async function pushActivity(userId, type, label, meta = {}, at = null, run = query) {
  const data = {
    id: newId('act'),
    userId,
    type,
    label,
    meta: meta && typeof meta === 'object' ? meta : {},
    at: at || nowIso()
  };
  await insertRecord(COLLECTIONS.activity, data.id, userId, data, data.at, null, run);
  await run(
    `DELETE FROM fx_records
     WHERE collection = 'activity' AND id IN (
       SELECT id FROM fx_records
       WHERE collection = 'activity' AND user_id = $1
       ORDER BY created_at DESC OFFSET 200
     )`,
    [userId]
  );
}

export async function connectDB() {
  const { default: pg } = await import('pg');
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required for the PostgreSQL driver.');

  const beta = process.env.PUBLIC_BETA === 'true';
  const connection = beta ? new URL(connectionString) : null;
  if (connection) connection.searchParams.delete('sslmode'); // Use the verified TLS options below.

  pool = new pg.Pool({
    connectionString: connection?.toString() || connectionString,
    max: Number(process.env.PG_POOL_MAX) || 10,
    connectionTimeoutMillis: 8000,
    ssl:
      process.env.PGSSL === 'true'
        ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' }
        : undefined
  });

  if (beta) {
    const client = await pool.connect();
    try {
      tlsVerified = hasVerifiedPostgresTLS(client);
      if (!tlsVerified) throw new Error('Public Beta PostgreSQL client did not establish verified TLS.');
      await client.query('SELECT 1');
    } finally {
      client.release();
    }
    console.log('Public Beta PostgreSQL preflight: verified TLS in use');
  }

  await query(`
    CREATE TABLE IF NOT EXISTS fx_records (
      collection text NOT NULL,
      id text NOT NULL,
      user_id text,
      email text,
      created_at timestamptz NOT NULL DEFAULT now(),
      data jsonb NOT NULL,
      PRIMARY KEY (collection, id)
    )
  `);
  await query(
    `CREATE INDEX IF NOT EXISTS fx_records_user_idx ON fx_records (collection, user_id, created_at DESC)`
  );
  await query(
    `CREATE INDEX IF NOT EXISTS fx_records_email_idx ON fx_records (collection, lower(email))`
  );
  await query(
    `CREATE INDEX IF NOT EXISTS fx_records_token_idx ON fx_records ((data->>'tokenHash')) WHERE collection = 'extension_tokens'`
  );

  const counts = await query(
    `SELECT collection, count(*)::int AS count FROM fx_records GROUP BY collection`
  );
  const users = counts.rows.find((row) => row.collection === 'users')?.count || 0;
  const analyses = counts.rows.find((row) => row.collection === 'analyses')?.count || 0;
  console.log(`PostgreSQL database ready (${users} users, ${analyses} analyses)`);
}

export async function healthCheck() {
  await query('SELECT 1');
  return { ok: true, driver: 'postgres', ...(tlsVerified ? { tlsVerified } : {}) };
}

export async function disconnectDB() {
  if (pool) await pool.end();
  pool = null;
  tlsVerified = false;
  console.log('Disconnected from PostgreSQL');
}

export function getDB() {
  throw new Error('getDB() is not available with the PostgreSQL driver.');
}

export { toPublicUser };

/* ------------------------------- users ---------------------------------- */

export async function findUserByEmail(email) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'users' AND lower(email) = lower($1)
     LIMIT 1`,
    [email]
  );
  return result.rows[0]?.data ? normalizeUser(result.rows[0].data) : null;
}

export async function createUser(user, verification) {
  user._id = newId('usr');
  user.tokenVersion = 0;
  user.status = 'active';
  normalizeUser(user);
  return transaction(async (client) => {
    const email = user.email.toLowerCase();
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1), 1)', [email]);
    const existing = await client.query(
      "SELECT 1 FROM fx_records WHERE collection = 'users' AND lower(email) = $1",
      [email]
    );
    if (existing.rowCount) return null;
    await client.query(
      `INSERT INTO fx_records (collection, id, user_id, email, created_at, data)
       VALUES ('users', $1, $1, $2, $3, $4::jsonb)`,
      [user._id, email, user.createdAt, JSON.stringify(user)]
    );
    if (verification) await insertAccountToken(client, VERIFICATION_TOKENS, { ...verification, userId: user._id });
    return user;
  });
}

export async function findUserById(id) {
  const data = await getRecord(COLLECTIONS.users, id);
  return data ? normalizeUser(data) : null;
}

export async function updateUser(id, updates, { expected, invalidateSessions = false } = {}) {
  return transaction(async (client) => {
    const result = await client.query(
      "SELECT data FROM fx_records WHERE collection = 'users' AND id = $1 FOR UPDATE",
      [id]
    );
    const user = result.rows[0]?.data;
    if (!user || (expected && (user.passwordHash !== expected.passwordHash ||
        (user.tokenVersion || 0) !== expected.tokenVersion || user.status === 'suspended'))) {
      return null;
    }

    const safeUpdates = { ...updates };
    delete safeUpdates._id;
    if (typeof safeUpdates.passwordHash !== 'string') delete safeUpdates.passwordHash;
    Object.assign(user, safeUpdates, { updatedAt: nowIso() });
    if (invalidateSessions) user.tokenVersion = (user.tokenVersion || 0) + 1;
    normalizeUser(user);
    await client.query(
      "UPDATE fx_records SET data = $2::jsonb, email = $3 WHERE collection = 'users' AND id = $1",
      [id, JSON.stringify(user), user.email]
    );
    return user;
  });
}

export async function recordLogin(id, context = null, expected = null) {
  const user = await findUserById(id);
  if (!user) return null;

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
  const saved = await query(
    `UPDATE fx_records SET data =
       jsonb_set(
         jsonb_set(data, '{stats}', COALESCE(data->'stats', '{}'::jsonb) ||
           jsonb_build_object('loginCount', COALESCE((data#>>'{stats,loginCount}')::int, 0) + 1,
                              'lastLoginAt', $2::text, 'lastSeenAt', $2::text)),
         '{security}', COALESCE(data->'security', '{}'::jsonb) || $3::jsonb
       ) || jsonb_build_object('updatedAt', $2::text)
     WHERE collection = 'users' AND id = $1 AND data->>'passwordHash' = $4
       AND COALESCE((data->>'tokenVersion')::int, 0) = $5
       AND COALESCE(data->>'status', 'active') <> 'suspended'
     RETURNING data`,
    [id, user.updatedAt, JSON.stringify(context ? { lastLogin: user.security.lastLogin } : {}), expected?.passwordHash || user.passwordHash,
      expected?.tokenVersion ?? user.tokenVersion]
  );
  if (!saved.rowCount) return null;
  await pushActivity(id, 'login', 'Signed in to FutureX Lab', {
    location: context?.location || null,
    device: context?.device?.label || null
  });
  return { user: normalizeUser(saved.rows[0].data), previous };
}

export async function deleteUser(id) {
  await transaction(async (client) => {
    if (!(await lockAccount(client, id))) return;

    await client.query(
      `DELETE FROM fx_records
     WHERE user_id = $1 AND collection NOT IN ('admin_audit', 'feedback')`,
      [id]
    );
    await client.query(`DELETE FROM fx_records WHERE collection = 'users' AND id = $1`, [id]);
    await client.query(
      `UPDATE fx_records
     SET user_id = NULL,
         data = data || '{"userId":null,"email":"","name":"Deleted account","analysisId":"","analysisContext":null,"consentToAttach":false}'::jsonb
     WHERE collection = 'feedback' AND user_id = $1`,
      [id]
    );
    await client.query(
      `UPDATE fx_records
     SET data = jsonb_set(data, '{details,redacted}', 'true')
     WHERE collection = 'admin_audit' AND data->>'targetId' = $1`,
      [id]
    );
  });
}

/* ------------------------------ account email ---------------------------- */

async function lockAccount(client, userId) {
  const user = await client.query(
    "SELECT data FROM fx_records WHERE collection = 'users' AND id = $1 FOR UPDATE",
    [userId]
  );
  return user.rows[0]?.data;
}

async function insertAccountToken(client, collection, attempt) {
  await client.query(
    `INSERT INTO fx_records (collection, id, user_id, created_at, data)
     VALUES ($1, $2, $3, $4::timestamptz, $5::jsonb)`,
    [collection, newId('mail'), attempt.userId, attempt.expiresAt, JSON.stringify(attempt)]
  );
}

async function listAccountTokens(client, collection, userId) {
  const records = await client.query(
    'SELECT id, data FROM fx_records WHERE collection = $1 AND user_id = $2',
    [collection, userId]
  );
  return records.rows;
}

export async function createAccountToken(collection, attempt) {
  return transaction(async (client) => {
    const user = await lockAccount(client, attempt.userId);
    if (!user) return false;
    const records = await listAccountTokens(client, collection, attempt.userId);
    if (!maySendAccountEmail(user, records.map(row => row.data), collection)) return false;
    await client.query('DELETE FROM fx_records WHERE collection = $1 AND user_id = $2 AND created_at <= now()',
      [collection, attempt.userId]);
    await insertAccountToken(client, collection, attempt);
    return true;
  });
}

export async function finishAccountTokenDelivery(collection, attempt, outcome) {
  await transaction(async (client) => {
    if (!await lockAccount(client, attempt.userId)) return;
    const records = await listAccountTokens(client, collection, attempt.userId);
    const before = records.map(row => row.data);
    const after = resolveAccountEmailDelivery(before, attempt, outcome);
    if (before === after) return;
    const kept = new Map(after.map(entry => [entry.token, entry]));
    for (const { id, data } of records) {
      if (!kept.has(data.token)) {
        await client.query('DELETE FROM fx_records WHERE collection = $1 AND id = $2', [collection, id]);
      } else if (kept.get(data.token) !== data) {
        await client.query('UPDATE fx_records SET data = $3::jsonb WHERE collection = $1 AND id = $2',
          [collection, id, JSON.stringify(kept.get(data.token))]);
      }
    }
  });
}

export async function findResetToken(token) {
  const result = await query(
    `SELECT id, data FROM fx_records
     WHERE collection = 'password_reset_tokens' AND data->>'token' = $1
     LIMIT 1`,
    [token]
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.data.expiresAt && new Date(row.data.expiresAt).getTime() < Date.now()) {
    await query(`DELETE FROM fx_records WHERE collection = 'password_reset_tokens' AND id = $1`, [
      row.id
    ]);
    return null;
  }
  return row.data;
}

export async function applyAccountToken(collection, token, updates) {
  return transaction(async (client) => {
    const match = await client.query(
      "SELECT user_id, data FROM fx_records WHERE collection = $1 AND data->>'token' = $2 LIMIT 1",
      [collection, token]
    );
    const entry = match.rows[0];
    if (!entry) return null;

    // Lock the user first so two tokens for the same account share one order of operations.
    const user = await lockAccount(client, entry.user_id);
    if (!user) return null;
    const consumed = await client.query(
      "DELETE FROM fx_records WHERE collection = $1 AND user_id = $2 AND data->>'token' = $3 RETURNING data",
      [collection, entry.user_id, token]
    );
    if (!consumed.rowCount || !(Date.parse(consumed.rows[0].data.expiresAt) > Date.now())) return null;

    const updated = normalizeUser(user);
    Object.assign(updated, updates, { updatedAt: nowIso() });
    if (updates.passwordHash) updated.tokenVersion += 1;

    await client.query(
      "UPDATE fx_records SET data = $2::jsonb WHERE collection = 'users' AND id = $1",
      [entry.user_id, JSON.stringify(updated)]
    );
    await client.query(
      'DELETE FROM fx_records WHERE collection = $1 AND user_id = $2',
      [collection, entry.user_id]
    );
    return updated;
  });
}

/* ------------------------------- analyses ------------------------------- */

export function newAnalysisId() {
  return newId('anl');
}

export async function createAnalysis(entry) {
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

  return transaction(async (client) => {
    if (!(await lockAccount(client, entry.userId))) {
      throw Object.assign(new Error('Sign in to save an analysis.'), { status: 401 });
    }
    const run = client.query.bind(client);
    await insertRecord(COLLECTIONS.analyses, analysis.id, entry.userId, analysis, analysis.createdAt, null, run);
    await run(
      `DELETE FROM fx_records
       WHERE collection = 'analyses' AND id IN (
         SELECT id FROM fx_records
         WHERE collection = 'analyses' AND user_id = $1
         ORDER BY created_at DESC OFFSET 500
       )`,
      [entry.userId]
    );
    await pushActivity(entry.userId, 'analysis', `${entry.title} completed`, {
      analysisId: analysis.id,
      analysisType: entry.type,
      score: entry.score
    }, null, run);
    return analysis;
  });
}

export async function listAnalyses(userId, { type = 'all', limit = 20, offset = 0, search = '' } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const needle = String(search || '').trim().toLowerCase().slice(0, 120);

  const conditions = [`collection = 'analyses'`, `user_id = $1`];
  const params = [userId];
  if (type !== 'all') {
    params.push(type);
    conditions.push(`data->>'type' = $${params.length}`);
  }
  if (needle) {
    params.push(`%${needle}%`);
    const placeholder = `$${params.length}`;
    conditions.push(
      `(data->>'title' ILIKE ${placeholder} OR data->>'verdict' ILIKE ${placeholder} OR data->>'summary' ILIKE ${placeholder} OR data->>'scoreLabel' ILIKE ${placeholder})`
    );
  }
  const where = conditions.join(' AND ');

  const countResult = await query(
    `SELECT count(*)::int AS total FROM fx_records WHERE ${where}`,
    params
  );

  const dataParams = [...params, safeLimit, safeOffset];
  const result = await query(
    `SELECT data FROM fx_records
     WHERE ${where}
     ORDER BY created_at DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );

  return {
    total: countResult.rows[0]?.total || 0,
    items: result.rows.map((row) => analysisSummary(row.data))
  };
}

export async function getAnalysis(userId, id) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'analyses' AND user_id = $1 AND id = $2
     LIMIT 1`,
    [userId, id]
  );
  return result.rows[0]?.data || null;
}

export async function getAllAnalyses(userId) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'analyses' AND user_id = $1
     ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows.map((row) => row.data);
}

export async function deleteAnalysis(userId, id) {
  const result = await query(
    `DELETE FROM fx_records
     WHERE collection = 'analyses' AND user_id = $1 AND id = $2`,
    [userId, id]
  );
  return result.rowCount > 0;
}

export async function clearAnalyses(userId) {
  const result = await query(
    `DELETE FROM fx_records WHERE collection = 'analyses' AND user_id = $1`,
    [userId]
  );
  return result.rowCount;
}

export async function analysisStats(userId) {
  const items = await getAllAnalyses(userId);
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
          (latest, item) => (new Date(item.createdAt) > new Date(latest) ? item.createdAt : latest),
          items[0].createdAt
        )
      : null
  };
}

/* ------------------------------- activity ------------------------------- */

export async function recordActivity(userId, type, label, meta = {}) {
  await pushActivity(userId, type, label, meta);
}

export async function listActivity(userId, limit = 20) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'activity' AND user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, Math.min(Math.max(Number(limit) || 20, 1), 100)]
  );
  return result.rows.map((row) => row.data);
}

export async function getAllActivity(userId) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'activity' AND user_id = $1
     ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows.map((row) => row.data);
}

/* -------------------------------- consent -------------------------------- */

export async function getConsent(userId) {
  const consent = await getRecord(COLLECTIONS.consents, userId);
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
  const consent = {
    userId,
    analytics: Boolean(input.analytics),
    preferences: Boolean(input.preferences),
    marketing: Boolean(input.marketing),
    version: Number(input.version) || 1,
    updatedAt: nowIso()
  };
  const existing = await getRecord(COLLECTIONS.consents, userId);
  if (existing) await updateRecord(COLLECTIONS.consents, userId, consent);
  else await insertRecord(COLLECTIONS.consents, userId, userId, consent);
  return getConsent(userId);
}

/* -------------------------------- events --------------------------------- */

const MAX_EVENTS = 60000;
const EVENT_RETENTION_DAYS = 90;

export async function recordEvent(event) {
  const data = {
    id: newId('evt'),
    userId: event.userId || null,
    event: clampString(event.event, 64),
    path: clampString(event.path, 180),
    country: clampString(event.country, 80),
    device: clampString(event.device, 20),
    meta: event.meta && typeof event.meta === 'object' ? event.meta : {},
    at: nowIso()
  };
  await insertRecord(COLLECTIONS.events, data.id, data.userId, data, data.at);
  const count = await query(
    `SELECT count(*)::int AS count FROM fx_records WHERE collection = 'events'`
  );
  if ((count.rows[0]?.count || 0) > MAX_EVENTS) {
    await query(
      `DELETE FROM fx_records WHERE collection = 'events' AND id IN (
         SELECT id FROM fx_records WHERE collection = 'events'
         ORDER BY created_at DESC OFFSET $1
       )`,
      [MAX_EVENTS]
    );
  }
}

export async function listEvents({ since = null, limit = 5000 } = {}) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'events' AND created_at >= COALESCE($1::timestamptz, now() - interval '${EVENT_RETENTION_DAYS} days')
     ORDER BY created_at DESC
     LIMIT $2`,
    [since, Math.min(Math.max(Number(limit) || 5000, 1), 20000)]
  );
  return result.rows.map((row) => row.data);
}

/* ------------------------------- feedback -------------------------------- */

export async function createFeedback(entry) {
  const feedback = {
    id: newId('fbk'),
    userId: entry.userId || null,
    ...feedbackFields(entry)
  };
  if (!feedback.userId) {
    await insertRecord(COLLECTIONS.feedback, feedback.id, null, feedback, feedback.createdAt);
    return feedback;
  }
  return transaction(async (client) => {
    if (!(await lockAccount(client, feedback.userId))) {
      throw Object.assign(new Error('Sign in to send feedback.'), { status: 401 });
    }
    await insertRecord(COLLECTIONS.feedback, feedback.id, feedback.userId, feedback, feedback.createdAt, null, client.query.bind(client));
    return feedback;
  });
}

export async function listFeedback({
  status = 'all',
  category = 'all',
  priority = 'all',
  query: search = '',
  limit = 100
} = {}) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'feedback'
     ORDER BY created_at DESC
     LIMIT $1`,
    [500]
  );
  return result.rows
    .map((row) => row.data)
    .filter((entry) => feedbackMatches(entry, { status, category, priority, query: search }))
    .slice(0, Math.min(Math.max(Number(limit) || 100, 1), 500));
}

export async function updateFeedback(id, updates = {}) {
  return transaction(async (client) => {
    const row = await client.query(
      "SELECT data FROM fx_records WHERE collection = 'feedback' AND id = $1 FOR UPDATE",
      [id]
    );
    const feedback = row.rows[0]?.data;
    if (!feedback) return null;
    applyFeedbackUpdates(feedback, updates, nowIso());
    await client.query(
      "UPDATE fx_records SET data = $2::jsonb WHERE collection = 'feedback' AND id = $1",
      [id, JSON.stringify(feedback)]
    );
    return feedback;
  });
}

export async function updateFeedbackStatus(id, status) {
  return updateFeedback(id, { status: normalizeStatus(status) });
}

/* --------------------------- extension tokens ---------------------------- */

export async function createExtensionToken(entry) {
  const record = {
    id: newId('ext'),
    userId: entry.userId,
    label: clampString(entry.label || 'Browser extension', 60),
    tokenHash: entry.tokenHash,
    createdAt: nowIso(),
    lastUsedAt: null,
    revokedAt: null
  };
  await insertRecord(COLLECTIONS.extension_tokens, record.id, record.userId, record, record.createdAt);
  return record;
}

export async function findExtensionTokenByHash(tokenHash) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'extension_tokens'
       AND data->>'tokenHash' = $1
       AND data->>'revokedAt' IS NULL
     LIMIT 1`,
    [tokenHash]
  );
  const token = result.rows[0]?.data;
  if (!token) return null;
  const user = await findUserById(token.userId);
  if (!user) return null;
  return { token, user };
}

export async function touchExtensionToken(id) {
  const token = await getRecord(COLLECTIONS.extension_tokens, id);
  if (!token) return;
  token.lastUsedAt = nowIso();
  await updateRecord(COLLECTIONS.extension_tokens, id, token, token.createdAt);
}

export async function listExtensionTokens(userId) {
  const result = await query(
    `SELECT data FROM fx_records
     WHERE collection = 'extension_tokens'
       AND user_id = $1
       AND data->>'revokedAt' IS NULL
     ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows.map((row) => {
    const { tokenHash, ...safe } = row.data;
    return safe;
  });
}

export async function revokeExtensionToken(userId, id) {
  const token = await getRecord(COLLECTIONS.extension_tokens, id);
  if (!token || token.userId !== userId || token.revokedAt) return false;
  token.revokedAt = nowIso();
  await updateRecord(COLLECTIONS.extension_tokens, id, token, token.createdAt);
  return true;
}

/* --------------------------- admin & security ---------------------------- */

export async function recordAdminAudit(entry) {
  const data = {
    id: newId('adt'),
    adminId: entry.adminId,
    action: clampString(entry.action, 80),
    targetType: clampString(entry.targetType, 40),
    targetId: clampString(entry.targetId, 80),
    details: entry.details && typeof entry.details === 'object' ? entry.details : {},
    at: nowIso()
  };
  await insertRecord(COLLECTIONS.admin_audit, data.id, data.adminId, data, data.at);
}

export async function listAdminAudit(limit = 100) {
  const result = await query(
    `SELECT data FROM fx_records WHERE collection = 'admin_audit' ORDER BY created_at DESC LIMIT $1`,
    [Math.min(Math.max(Number(limit) || 100, 1), 500)]
  );
  return result.rows.map((row) => row.data);
}

export async function recordSecurityEvent(entry) {
  const data = {
    id: newId('sec'),
    userId: entry.userId || null,
    type: clampString(entry.type, 40),
    ipHash: clampString(entry.ipHash, 128),
    country: clampString(entry.country, 80),
    device: clampString(entry.device, 120),
    at: nowIso()
  };
  await insertRecord(COLLECTIONS.security_events, data.id, data.userId, data, data.at);
}

export async function notificationExists(key) {
  const result = await query(
    `SELECT 1 FROM fx_records WHERE collection = 'notification_log' AND data->>'key' = $1 LIMIT 1`,
    [key]
  );
  return result.rowCount > 0;
}

export async function markNotification(userId, key, kind) {
  const data = {
    id: newId('ntf'),
    userId: userId || null,
    key: clampString(key, 180),
    kind: clampString(kind, 40),
    at: nowIso()
  };
  await insertRecord(COLLECTIONS.notification_log, data.id, data.userId, data, data.at);
}

/* ------------------------------- admin reads ----------------------------- */

export async function listUsers({ query: search = '', limit = 50, offset = 0 } = {}) {
  const needle = `%${String(search || '').trim().toLowerCase()}%`;
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const count = await query(
    `SELECT count(*)::int AS total FROM fx_records
     WHERE collection = 'users'
       AND (lower(data->>'name') LIKE $1 OR lower(email) LIKE $1 OR id LIKE $1)`,
    [needle]
  );
  const result = await query(
    `SELECT id, data FROM fx_records
     WHERE collection = 'users'
       AND (lower(data->>'name') LIKE $1 OR lower(email) LIKE $1 OR id LIKE $1)
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [needle, safeLimit, safeOffset]
  );

  const ids = result.rows.map((row) => row.id);
  const counts = ids.length
    ? await query(
        `SELECT user_id, count(*)::int AS count FROM fx_records
         WHERE collection = 'analyses' AND user_id = ANY($1::text[])
         GROUP BY user_id`,
        [ids]
      )
    : { rows: [] };
  const analysisCounts = new Map(counts.rows.map((row) => [row.user_id, row.count]));

  return {
    total: count.rows[0]?.total || 0,
    items: result.rows.map((row) => {
      const user = normalizeUser(row.data);
      return {
        id: user._id,
        name: user.name,
        email: user.email,
        role: isAdminUser(user) ? 'admin' : 'user',
        status: user.status,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        lastLoginAt: user.stats?.lastLoginAt || null,
        analyses: analysisCounts.get(user._id) || 0
      };
    })
  };
}

export async function getAllUsers() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'users'`);
  return result.rows.map((row) => {
    const { passwordHash, ...safe } = row.data;
    return normalizeUser(safe);
  });
}

export async function getAllAnalysesAdmin() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'analyses'`);
  return result.rows.map((row) => row.data);
}

export async function getAllFeedback() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'feedback'`);
  return result.rows.map((row) => row.data);
}

export async function getAllEvents() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'events'`);
  return result.rows.map((row) => row.data);
}

export async function getAllExtensionTokens() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'extension_tokens'`);
  return result.rows.map((row) => row.data);
}

export async function getAllSecurityEvents() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'security_events'`);
  return result.rows.map((row) => row.data);
}

export async function getAllNotifications() {
  const result = await query(`SELECT data FROM fx_records WHERE collection = 'notification_log'`);
  return result.rows.map((row) => row.data);
}

/* ------------------------------- retention ------------------------------- */

export async function pruneRetention() {
  const analysisRetentionDays = Math.max(
    30,
    parseInt(process.env.ANALYSIS_RETENTION_DAYS, 10) || 365
  );

  const events = await query(
    `DELETE FROM fx_records WHERE collection = 'events' AND created_at < now() - interval '${EVENT_RETENTION_DAYS} days'`
  );
  const notifications = await query(
    `DELETE FROM fx_records WHERE collection = 'notification_log' AND created_at < now() - interval '180 days'`
  );
  const security = await query(
    `DELETE FROM fx_records WHERE collection = 'security_events' AND created_at < now() - interval '180 days'`
  );
  const verifications = await query(
    `DELETE FROM fx_records
     WHERE collection = 'email_verifications'
       AND data->>'expiresAt' IS NOT NULL
       AND (data->>'expiresAt')::timestamptz < now()`
  );
  const resets = await query(
    `DELETE FROM fx_records
     WHERE collection = 'password_reset_tokens'
       AND data->>'expiresAt' IS NOT NULL
       AND (data->>'expiresAt')::timestamptz < now()`
  );
  const analyses = await query(
    `DELETE FROM fx_records
     WHERE collection = 'analyses'
       AND created_at < now() - interval '${analysisRetentionDays} days'`
  );

  return {
    events: events.rowCount,
    notification_log: notifications.rowCount,
    security_events: security.rowCount,
    email_verifications: verifications.rowCount,
    password_reset_tokens: resets.rowCount,
    analyses: analyses.rowCount
  };
}
