import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'backup-json.mjs');

test('JSON backup validates and copies the live database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-backup-'));
  const source = path.join(dir, 'database.json');
  const out = path.join(dir, 'backups', 'copy.json');
  fs.writeFileSync(
    source,
    JSON.stringify({ users: [{ id: 'u1' }], analyses: [{ id: 'a1' }], consent: [] }, null, 2)
  );

  const stdout = execFileSync(
    process.execPath,
    [SCRIPT, '--source', source, '--out', out],
    { encoding: 'utf8' }
  );
  assert.match(stdout, /Backup written:/);
  assert.match(stdout, /SHA-256: [a-f0-9]{64}/);
  assert.match(stdout, /Users: 1; analyses: 1/);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')).users, [{ id: 'u1' }]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('JSON backup refuses to copy an invalid database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-backup-bad-'));
  const source = path.join(dir, 'database.json');
  fs.writeFileSync(source, '{not json');

  const result = spawnSync(process.execPath, [SCRIPT, '--source', source, '--out', path.join(dir, 'out.json')], {
    encoding: 'utf8'
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Refusing to back up an unparseable database/);
  assert.equal(fs.existsSync(path.join(dir, 'out.json')), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
