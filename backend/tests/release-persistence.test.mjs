import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('release probe survives reconnection, removes only owned fixtures and can be retried', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'futurex-probe-'));
  process.env.DB_DRIVER = 'json';
  process.env.DATABASE_PATH = join(directory, 'probe.json');
  const store = await import('../config/database.mjs');
  const { runReleasePersistenceProbe } = await import('../services/releasePersistence.mjs');
  t.after(async () => {
    await store.disconnectDB();
    await rm(directory, { recursive: true, force: true });
  });
  await store.connectDB();

  await assert.rejects(runReleasePersistenceProbe('ordinary-account', 'seed'), /invalid fixture settings/);
  const id = 'a0'.repeat(16);
  assert.equal(await runReleasePersistenceProbe(id, 'verify'), 'already clean or never seeded');
  assert.equal(await runReleasePersistenceProbe(id, 'seed'), 'synthetic account and report recorded');
  assert.equal(await runReleasePersistenceProbe(id, 'seed'), 'synthetic account and report recorded');
  await store.disconnectDB();
  await store.connectDB();
  assert.equal(await runReleasePersistenceProbe(id, 'verify'), 'account and report survived redeployment; fixture removed');
  assert.equal(await runReleasePersistenceProbe(id, 'verify'), 'already clean or never seeded');

  const collision = 'b1'.repeat(16);
  const email = `release-probe-${collision}@example.invalid`;
  const other = await store.createUser({ name: 'Reserved domain fixture', email, profile: { bio: 'different marker' } });
  await assert.rejects(runReleasePersistenceProbe(collision, 'verify'), /fixture account ownership did not match/);
  assert.equal((await store.findUserByEmail(email))._id, other._id);
});
