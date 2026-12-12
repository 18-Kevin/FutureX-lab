/*
 * Makes a verified, timestamped copy of the JSON store.
 *
 * Usage (from backend/):
 *   node scripts/backup-json.mjs
 *   node scripts/backup-json.mjs --source ./database.json --out ./backups/futurex.json
 *
 * The source is parsed before and after copying. A backup that cannot be
 * parsed is never reported as successful. PostgreSQL deployments should use
 * pg_dump instead; see DEPLOYMENT.md.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = { source: 'database.json', out: '' };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--source') args.source = argv[++index] || '';
    else if (value === '--out') args.out = argv[++index] || '';
    else if (value === '--help' || value === '-h') {
      console.log('Usage: node scripts/backup-json.mjs [--source FILE] [--out FILE]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }
  return args;
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').replace('Z', '');
}

function validateDatabase(value, file) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${file} does not contain a JSON object.`);
  }
  for (const key of ['users', 'analyses']) {
    if (!Array.isArray(value[key])) {
      throw new Error(`${file} is missing the "${key}" collection.`);
    }
  }
}

const args = parseArgs(process.argv.slice(2));
const source = path.resolve(args.source);
if (!fs.existsSync(source)) {
  console.error(`No database found at ${source}. Create one by starting the app first.`);
  process.exit(1);
}

const raw = fs.readFileSync(source);
let database;
try {
  database = JSON.parse(raw.toString('utf8'));
} catch (error) {
  console.error(`Refusing to back up an unparseable database: ${error.message}`);
  process.exit(1);
}
validateDatabase(database, source);

const out = path.resolve(
  args.out || path.join('backups', `futurex-json-${timestamp()}.json`)
);
const directory = path.dirname(out);
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
const work = fs.mkdtempSync(path.join(directory, '.futurex-backup-'));
const temporary = path.join(work, 'snapshot');
const digest = crypto.createHash('sha256').update(raw).digest('hex');
try {
  fs.writeFileSync(temporary, raw, { flag: 'wx', mode: 0o600, flush: true });
  const copied = fs.readFileSync(temporary);
  if (!raw.equals(copied)) throw new Error('The written snapshot differs from the source.');
  // Publish only the completed copy and leave any existing backup in place.
  fs.linkSync(temporary, out);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

console.log(`Backup written: ${out}`);
console.log(`SHA-256: ${digest}`);
console.log(`Users: ${database.users.length}; analyses: ${database.analyses.length}`);
