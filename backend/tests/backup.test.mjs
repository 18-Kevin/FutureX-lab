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
  assert.deepEqual(fs.readFileSync(out), fs.readFileSync(source));
  if (process.platform !== 'win32') assert.equal(fs.statSync(out).mode & 0o777, 0o600);

  fs.writeFileSync(source, JSON.stringify({ users: [], analyses: [] }));
  const second = spawnSync(process.execPath, [SCRIPT, '--source', source, '--out', out], { encoding: 'utf8' });
  assert.notEqual(second.status, 0);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).users.length, 1);
  assert.deepEqual(fs.readdirSync(path.dirname(out)), ['copy.json']);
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

const canEncrypt = process.platform === 'linux' && ['bash', 'gpg', 'sha256sum'].every(
  tool => spawnSync(tool, ['--version'], { stdio: 'ignore' }).status === 0
);

test('PostgreSQL backup encrypts the dump and publishes a matching portable checksum', { skip: !canEncrypt }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-encrypted-backup-'));
  const gpgHome = path.join(dir, 'keys');
  const out = path.join(dir, 'archive');
  const toolsDir = path.join(dir, 'bin');
  for (const location of [gpgHome, out, toolsDir]) fs.mkdirSync(location, { mode: 0o700 });
  const env = { ...process.env, GNUPGHOME: gpgHome, PATH: toolsDir + path.delimiter + process.env.PATH };
  t.after(() => {
    spawnSync('gpgconf', ['--kill', 'gpg-agent'], { env, stdio: 'ignore' });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const gpg = args => execFileSync('gpg', ['--batch', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  gpg(['--pinentry-mode', 'loopback', '--passphrase', '', '--quick-generate-key', 'FutureX fixture', 'rsa2048', 'encrypt', '1d']);
  const fpr = gpg(['--with-colons', '--list-keys']).split('\n')
    .find(line => line.startsWith('fpr:')).split(':')[9];
  const fixtureDump = path.join(toolsDir, 'pg_dump');
  fs.writeFileSync(fixtureDump, '#!/bin/sh\nprintf "synthetic database dump\\n"\n', { mode: 0o700 });

  const run = () => spawnSync('bash', [path.join(ROOT, 'scripts', 'backup-postgres.sh')], {
    env: { ...env, FUTUREX_BACKUP_DIR: out, FUTUREX_BACKUP_RECIPIENT: fpr }, encoding: 'utf8'
  });
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const files = fs.readdirSync(out);
  const archive = files.find(name => name.endsWith('.dump.gpg'));
  assert.ok(archive);
  assert.deepEqual(files, [archive, archive + '.sha256']);
  execFileSync('sha256sum', ['--check', '--strict', archive + '.sha256'], { cwd: out });
  assert.equal(gpg(['--decrypt', path.join(out, archive)]), 'synthetic database dump\n');
  const check = () => spawnSync('bash', [path.join(ROOT, 'scripts', 'check-postgres-backup.sh')], {
    env: { ...env, FUTUREX_BACKUP_DIR: out }, encoding: 'utf8'
  });
  assert.match(check().stdout, /Latest PostgreSQL backup verified/);

  fs.writeFileSync(fixtureDump, '#!/bin/sh\nprintf "incomplete dump\\n"\nexit 1\n');
  assert.notEqual(run().status, 0);
  assert.deepEqual(fs.readdirSync(out), files, 'a failed dump keeps only the previous complete backup');
  const old = new Date(Date.now() - 32 * 3600 * 1000);
  const archivePath = path.join(out, archive);
  fs.utimesSync(archivePath, old, old);
  assert.match(check().stderr, /freshness window/);
  fs.appendFileSync(archivePath, 'modified');
  assert.match(check().stderr, /checksum does not match/);
});
