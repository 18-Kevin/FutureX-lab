import { randomBytes } from 'node:crypto';
import { hashPassword } from '../config/auth.mjs';
import { createAnalysis, createUser, deleteUser, findUserByEmail, getAnalysis } from '../config/database.mjs';

const TAG = 'FutureX release storage probe';

function fail(reason) {
  throw new Error('Public Beta persistence check: ' + reason);
}

export async function runReleasePersistenceProbe(id, phase) {
  if (!/^[a-f0-9]{32}$/.test(id || '') || !['seed', 'verify'].includes(phase)) {
    fail('invalid fixture settings');
  }

  const email = `release-probe-${id}@example.invalid`;
  const marker = `${TAG} ${id}`;
  const reportId = `anl_release_probe_${id}`;
  let account = await findUserByEmail(email);
  if (phase === 'verify' && !account) return 'already clean or never seeded';

  if (!account) {
    account = await createUser({
      name: TAG,
      email,
      isVerified: false,
      passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
      profile: { bio: marker }
    }) || await findUserByEmail(email);
  }
  if (account?.profile?.bio !== marker || account.isVerified) {
    fail('fixture account ownership did not match');
  }

  const report = await getAnalysis(account._id, reportId);
  if (report && report.source?.probe !== marker) fail('fixture report ownership did not match');
  if (phase === 'seed') {
    if (!report) {
      await createAnalysis({
        id: reportId, userId: account._id, type: 'message', title: TAG,
        verdict: 'uncertain', summary: 'Synthetic release test', source: { probe: marker }
      });
    }
    return 'synthetic account and report recorded';
  }

  if (!report) fail('fixture report missing after redeployment');
  await deleteUser(account._id);
  if (await findUserByEmail(email) || await getAnalysis(account._id, reportId)) {
    fail('fixture cleanup incomplete');
  }
  return 'account and report survived redeployment; fixture removed';
}
