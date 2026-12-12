/*
 * Safe JSON -> PostgreSQL migration for FutureX Lab.
 *
 *   node scripts/migrate-json-to-postgres.mjs --source ./database.json
 *   node scripts/migrate-json-to-postgres.mjs --source ./database.json --apply
 *
 * The default is a dry run: it reads the JSON database and reports what would be
 * written. Add --apply to insert into the fx_records table created by
 * backend/config/postgresStore.mjs. Repeated imports preserve existing rows.
 * Take a database backup first and pause writes during cutover.
 *
 * Required environment for --apply:
 *   DATABASE_URL=postgres://user:password@host:5432/dbname
 *   PGSSL=true (optional, for managed providers)
 *
 * Never commit a real database.json or .env file.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import process from 'node:process';
import dotenv from 'dotenv';

dotenv.config();

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const sourceFlag = args.indexOf('--source');
const sourceArg =
  sourceFlag !== -1 && args[sourceFlag + 1] ? args[sourceFlag + 1] : null;

function resolveSource() {
  if (sourceArg) return path.resolve(sourceArg);
  if (process.env.DATABASE_PATH) return path.resolve(process.env.DATABASE_PATH);
  for (const candidate of ['database.json', path.join('backend', 'database.json')]) {
    if (fs.existsSync(path.resolve(candidate))) return path.resolve(candidate);
  }
  return path.resolve('database.json');
}

const sourcePath = resolveSource();

const COLLECTIONS = [
  'users',
  'email_verifications',
  'password_reset_tokens',
  'analyses',
  'activity',
  'consents',
  'events',
  'feedback',
  'extension_tokens',
  'admin_audit',
  'security_events',
  'notification_log'
];

function createdFor(collection, record) {
  if (collection === 'users') return record.createdAt || record.updatedAt || null;
  if (['email_verifications', 'password_reset_tokens'].includes(collection)) return record.expiresAt || null;
  return (
    record.createdAt ||
    record.at ||
    record.created ||
    record.issuedAt ||
    record.updatedAt ||
    null
  );
}

function userFor(collection, record) {
  if (collection === 'users') return record._id || record.id || null;
  return record.userId || record.adminId || null;
}

function idFor(collection, record) {
  if (collection === 'users') return record._id || record.id;
  if (collection === 'consents') return record.userId;
  if (['email_verifications', 'password_reset_tokens'].includes(collection)) {
    if (!record.token || !record.userId) return null;
    return 'migration_' + createHash('sha256').update(String(record.token)).digest('hex');
  }
  return record.id || record._id;
}

function emailFor(collection, record) {
  if (collection === 'users') return record.email || null;
  if (collection === 'feedback') return record.email || null;
  return null;
}

if (!fs.existsSync(sourcePath)) {
  console.error(`Source database not found: ${sourcePath}`);
  console.error('Pass --source <path> or set DATABASE_PATH.');
  process.exit(1);
}

const raw = fs.readFileSync(sourcePath, 'utf8');
let database;
try {
  database = JSON.parse(raw);
} catch (error) {
  console.error(`Could not parse ${sourcePath}: ${error.message}`);
  process.exit(1);
}

const recordsByCollection = new Map();
const sourceEmails = new Set();
for (const collection of COLLECTIONS) {
  const records = database?.[collection] ?? [];
  if (!Array.isArray(records)) throw new Error(`Invalid ${collection} collection.`);
  const ids = new Set();
  for (const record of records) {
    const id = record && typeof record === 'object' && idFor(collection, record);
    if (typeof id !== 'string' || !id || ids.has(id)) {
      throw new Error(`Invalid or duplicate identifier in ${collection}.`);
    }
    ids.add(id);
    if (collection === 'users') {
      const email = String(record.email || '').trim().toLowerCase();
      if (!email || sourceEmails.has(email)) throw new Error('Missing or duplicate account email in the source.');
      sourceEmails.add(email);
    }
  }
  recordsByCollection.set(collection, records);
}
const total = [...recordsByCollection.values()].reduce((sum, rows) => sum + rows.length, 0);

console.log(`Source: ${sourcePath}`);
console.log(`${total} records across ${recordsByCollection.size} collections`);
for (const [collection, records] of recordsByCollection) {
  console.log(`  ${collection.padEnd(24)} ${records.length}`);
}

if (!apply) {
  console.log('\nDry run complete. Re-run with --apply to write to PostgreSQL.');
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error('\nDATABASE_URL is required with --apply.');
  process.exit(1);
}

const { default: pg } = await import('pg');
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 4,
  ssl:
    process.env.PGSSL === 'true'
      ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' }
      : undefined
});

async function ensureSchema() {
  await pool.query(`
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
  await pool.query(
    `CREATE INDEX IF NOT EXISTS fx_records_user_idx ON fx_records (collection, user_id, created_at DESC)`
  );
  await pool.query(
    `CREATE INDEX IF NOT EXISTS fx_records_email_idx ON fx_records (collection, lower(email))`
  );
  await pool.query(
    `CREATE INDEX IF NOT EXISTS fx_records_token_idx ON fx_records ((data->>'tokenHash')) WHERE collection = 'extension_tokens'`
  );
}

async function insert(client, collection, record) {
  const id = idFor(collection, record);
  if (collection === 'users') {
    const collision = await client.query(
      "SELECT 1 FROM fx_records WHERE collection = 'users' AND lower(email) = lower($1) AND id <> $2",
      [record.email, id]
    );
    if (collision.rowCount) throw new Error('The source account email matches a different target account.');
  }
  const saved = await client.query(
    `INSERT INTO fx_records (collection, id, user_id, email, created_at, data)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6::jsonb)
     ON CONFLICT (collection, id) DO NOTHING`,
    [collection, id, userFor(collection, record), emailFor(collection, record),
      createdFor(collection, record), JSON.stringify(record)]
  );
  return saved.rowCount;
}

try {
  await ensureSchema();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE fx_records IN SHARE ROW EXCLUSIVE MODE');
    let written = 0;
    for (const [collection, records] of recordsByCollection) {
      let count = 0;
      for (const record of records) count += await insert(client, collection, record);
      written += count;
      console.log(`  ${collection.padEnd(24)} ${count} inserted, ${records.length - count} already present`);
    }
    await client.query('COMMIT');
    console.log(`\nMigration complete: ${written} records inserted, ${total - written} already present.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
console.log('Start the server with DB_DRIVER=postgres and DATABASE_URL set, then verify sign-in and history.');
