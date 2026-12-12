/* Maintainer-only check for embedded C2PA signatures. Uses an explicitly trusted local CA. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [toolPath, assetPath, trustPath] = process.argv.slice(2);
const bindingCodes = new Set(['assertion.dataHash.match', 'assertion.bmffHash.match', 'assertion.boxesHash.match']);
const limit = 64 * 1024 * 1024;

function boundedFile(file, maxBytes) {
  const fullPath = path.resolve(file);
  const fileInfo = statSync(fullPath);
  if (!fileInfo.isFile() || fileInfo.size === 0 || fileInfo.size > maxBytes) throw new Error('File is empty, unsupported or too large.');
  return fullPath;
}

function verify() {
  if (!toolPath || !assetPath || !trustPath || process.argv.length !== 5) {
    throw new Error('Usage: node scripts/verify-content-credentials.mjs /path/to/c2patool asset /path/to/trusted-roots.pem');
  }
  const tool = path.resolve(toolPath);
  const asset = boundedFile(assetPath, limit);
  const anchors = readFileSync(boundedFile(trustPath, 1024 * 1024), 'utf8');
  if (!anchors.includes('-----BEGIN CERTIFICATE-----') || /PRIVATE KEY/.test(anchors)) {
    throw new Error('Supply public trust anchors obtained independently of the asset.');
  }
  const run = args => spawnSync(tool, args, { encoding: 'utf8', timeout: 12000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
  if (run(['--version']).stdout?.trim() !== 'c2patool 0.29.0') throw new Error('Use the reviewed c2patool 0.29.0 release.');

  const directory = mkdtempSync(path.join(os.tmpdir(), 'futurex-credentials-'));
  try {
    const settings = path.join(directory, 'settings.json');
    writeFileSync(settings, JSON.stringify({
      core: { allowed_network_hosts: [], allow_redirects: false },
      verify: { verify_trust: true, verify_timestamp_trust: true, ocsp_fetch: false, remote_manifest_fetch: false },
      trust: { anchors: [{ trust_anchors: anchors, trust_kind: 'manifest' }] }
    }), { mode: 0o600 });
    const result = run(['--settings', settings, asset]);
    if (result.status !== 0) {
      return { verification: 'unverified', reason: result.stderr?.includes('No claim found') ? 'no-embedded-claim' : 'verifier-error' };
    }
    const report = JSON.parse(result.stdout);
    const validation = report.validation_results?.activeManifest;
    const successes = new Set(validation?.success?.map(entry => entry.code));
    const failures = [...new Set([...(validation?.failure || []), ...(report.validation_status || [])].map(entry => entry.code))];
    const bound = [...successes].some(code => bindingCodes.has(code));
    const verified = report.active_manifest && report.validation_state === 'Trusted' && !failures.length && bound &&
      successes.has('claimSignature.validated') && successes.has('signingCredential.trusted');
    return verified ? { verification: 'verified-embedded-claim', scope: 'active-manifest-signature-and-asset-binding', liveRevocationChecked: false }
      : { verification: 'unverified', reason: 'signature-trust-or-asset-binding-incomplete', failures };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

let result;
try { result = verify(); } catch (error) {
  result = { verification: 'unverified', reason: error.message };
}
console.log(JSON.stringify(result));
if (result.verification === 'unverified') process.exitCode = 1;
