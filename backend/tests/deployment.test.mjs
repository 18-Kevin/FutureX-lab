import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getReleaseInfo } from '../config/release.mjs';
import { assertProductionConfig } from '../config/production.mjs';
import { hasVerifiedPostgresTLS } from '../config/postgresTLS.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('Render blueprint stays free-tier and uses durable PostgreSQL storage', () => {
  const yaml = read('render.yaml');
  assert.match(yaml, /name: futurex-lab-api\r?\n\s+branch: main\r?\n\s+autoDeployTrigger: checksPass/);
  assert.match(yaml, /^\s*plan:\s*free\s*$/m);
  assert.match(yaml, /^\s*healthCheckPath:\s*\/api\/health\s*$/m);
  assert.match(yaml, /key:\s*DATABASE_URL/);
  assert.doesNotMatch(yaml, /^\s*rootDir:\s*backend\s*$/m);
  assert.match(yaml, /buildCommand: npm --prefix backend ci --omit=dev/);
  assert.match(yaml, /startCommand: npm --prefix backend start/);
  assert.doesNotMatch(yaml, /^\s*disk:\s*$/m, 'free web services have no persistent disk');
  assert.doesNotMatch(yaml, /postgres:\/\/[^\s]+/i, 'connection strings must stay in the dashboard');
});

test('deployment and recovery documentation is present', () => {
  const deployment = read('DEPLOYMENT.md');
  const recovery = read('RECOVERY.md');
  assert.match(deployment, /\/api\/health/);
  assert.match(deployment, /backup:json/);
  assert.match(recovery, /pg_dump/);
  assert.match(recovery, /JWT_SECRET/);
  assert.match(recovery, /deleteAppDataOnUninstall/);
});


test('only the live Vercel host delegates to production and preview traffic goes to isolated staging', () => {
  const config = JSON.parse(read('vercel.json'));
  const publicHost = [{ type: 'host', value: String.raw`^futurexlab\.vercel\.app$` }];
  assert.deepEqual(config.redirects, [{
    source: '/',
    destination: 'https://futurex-lab-api.onrender.com/',
    statusCode: 303,
    has: publicHost
  }, {
    source: '/:path*',
    destination: 'https://futurex-lab-api.onrender.com/:path*',
    statusCode: 303,
    has: publicHost
  }, {
    source: '/',
    destination: 'https://futurex-lab-staging.onrender.com/',
    statusCode: 303
  }, {
    source: '/:path*',
    destination: 'https://futurex-lab-staging.onrender.com/:path*',
    statusCode: 303
  }]);
  assert.equal(config.rewrites, undefined);
  assert.match(read(path.join(config.outputDirectory, 'index.html')), /futurex-lab-api\.onrender\.com/);
});

test('release metadata exposes only the app and engine versions, validated Git SHA and staging flag', () => {
  const sha = '49c2cd38e526ac657ac51e6275c055c6c3b6105e';
  const release = getReleaseInfo('https://futurex-lab-staging.onrender.com', {
    RENDER_GIT_COMMIT: sha,
    DATABASE_URL: 'must-not-be-exposed'
  });
  assert.deepEqual(release, {
    appVersion: JSON.parse(read('backend/package.json')).version,
    engineVersion: '3.1.1',
    commit: sha,
    staging: true
  });
  assert.equal(getReleaseInfo('https://futurex-lab-api.onrender.com', { RENDER_GIT_COMMIT: 'invalid' }).commit, null);
  assert.equal(getReleaseInfo('https://futurex-lab-api.onrender.com', {}).staging, false);
});

test('public beta requires durable PostgreSQL, verified TLS and HTTPS transactional mail', () => {
  const env = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32), PUBLIC_BETA: 'true' };
  assert.throws(() => assertProductionConfig(env), /requires PostgreSQL/);
  Object.assign(env, { DB_DRIVER: 'postgres', DATABASE_URL: 'postgres://fixture@localhost/db' });
  assert.throws(() => assertProductionConfig(env), /verified TLS/);
  Object.assign(env, { PGSSL: 'true' });
  assert.throws(() => assertProductionConfig({ ...env, DATABASE_URL: env.DATABASE_URL + '?sslmode=disable' }), /verified TLS/);
  assert.throws(() => assertProductionConfig({ ...env, DATABASE_URL: env.DATABASE_URL + '?sslmode=require&uselibpqcompat=true' }), /verified TLS/);
  assert.throws(() => assertProductionConfig(env), /HTTPS transactional email/);
  Object.assign(env, { EMAIL_TRANSPORT: 'brevo', BREVO_API_KEY: 'fixture', EMAIL_FROM: 'fixture@example.com' });
  assert.doesNotThrow(() => assertProductionConfig(env));
  assert.equal(getReleaseInfo('https://futurex-lab-api.onrender.com', env).channel, 'public-beta');
});

test('Neon preflight requires a certificate-authorized TLS socket', () => {
  const client = stream => ({ connection: { stream } });
  assert.equal(hasVerifiedPostgresTLS(client({})), false);
  assert.equal(hasVerifiedPostgresTLS(client({ encrypted: true, authorized: false })), false);
  assert.equal(hasVerifiedPostgresTLS(client({ encrypted: true, authorized: true, getProtocol: () => 'TLSv1.3' })), true);
});
