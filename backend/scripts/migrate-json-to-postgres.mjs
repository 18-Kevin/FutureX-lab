/*
 * Safe JSON -> PostgreSQL migration for FutureX Lab.
 *
 *   node scripts/migrate-json-to-postgres.mjs --source ./database.json
 *   node scripts/migrate-json-to-postgres.mjs --source ./database.json --apply
 *
 * The default is a dry run: it reads the JSON database and reports what would be
 * written. Add --apply to upsert into the fx_records table created by
 * backend/config/postgresStore.mjs. Existing rows with the same id are updated,
 * so the migration is idempotent. Take a database backup first.
 *
 * Required environment for --apply:
 *   DATABASE_URL=postgres://user:password@host:5432/dbname
 *   PGSSL=true (optional, for managed providers)
 *
 * Never commit a real database.json or .env file.
 */
import fs from 'node:fs';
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

const total = COLLECTIONS.reduce(
  (sum, collection) => sum + (Array.isArray(database[collection]) ? database[collection].length : 0),
  0
);

console.log(`Source: ${sourcePath}`);
console.log(`${total} records across ${COLLECTIONS.length} collections`);
for (const collection of COLLECTIONS) {
  const count = Array.isArray(database[collection]) ? database[collection].length : 0;
  console.log(`  ${collection.padEnd(24)} ${count}`);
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

async function upsert(collection, record) {
  const id = idFor(collection, record);
  if (!id) return false;

  await pool.query(
    `INSERT INTO fx_records (collection, id, user_id, email, created_at, data)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6::jsonb)
     ON CONFLICT (collection, id) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           email = EXCLUDED.email,
           created_at = EXCLUDED.created_at,
           data = EXCLUDED.data`,
    [
      collection,
      id,
      userFor(collection, record),
      emailFor(collection, record),
      createdFor(collection, record),
      JSON.stringify(record)
    ]
  );
  return true;
}

await ensureSchema();

let written = 0;
for (const collection of COLLECTIONS) {
  const records = Array.isArray(database[collection]) ? database[collection] : [];
  let count = 0;
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    if (await upsert(collection, record)) count += 1;
  }
  written += count;
  console.log(`  ${collection.padEnd(24)} ${count} written`);
}

await pool.end();
console.log(`\nMigration complete: ${written} records upserted.`);
console.log('Start the server with DB_DRIVER=postgres and DATABASE_URL set, then verify sign-in and history.');
