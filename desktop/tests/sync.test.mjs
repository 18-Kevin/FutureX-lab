import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { listHistory, saveAnalysis, testToken } from '../src/sync.mjs';

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

test('sync requests send the app token as a Bearer credential', async (t) => {
  const seen = [];
  const { server, base } = await startServer((req, res) => {
    seen.push({ url: req.url, auth: req.headers.authorization });
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/api/auth/me')) {
      res.end(JSON.stringify({ user: { email: 'owner@example.com' } }));
      return;
    }
    if (req.url.startsWith('/api/history')) {
      res.end(JSON.stringify({ items: [], total: 0 }));
      return;
    }
    res.end(JSON.stringify({ analysis: { id: 'analysis-1' } }));
  });
  t.after(() => server.close());

  const user = await testToken(base, 'fx_ext_test_token_value_123456');
  assert.equal(user.email, 'owner@example.com');

  const history = await listHistory(base, 'fx_ext_test_token_value_123456', { type: 'link', limit: 10 });
  assert.equal(history.total, 0);

  const analysis = await saveAnalysis(base, 'fx_ext_test_token_value_123456', 'message', {
    input: 'hello',
    locale: 'en'
  });
  assert.equal(analysis.id, 'analysis-1');

  assert.equal(seen.length, 3);
  for (const entry of seen) {
    assert.equal(entry.auth, 'Bearer fx_ext_test_token_value_123456');
  }
  assert.match(seen[1].url, /\/api\/history\?type=link&limit=10$/);
  assert.equal(seen[2].url, '/api/analyze/message');
});

test('sync surfaces server errors without leaking request details', async (t) => {
  const { server, base } = await startServer((_req, res) => {
    res.statusCode = 401;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: 'Sign in required.' }));
  });
  t.after(() => server.close());

  await assert.rejects(() => testToken(base, 'fx_ext_expired_token_1234567890'), /Sign in required/);
  await assert.rejects(
    () => saveAnalysis(base, 'fx_ext_expired_token_1234567890', 'message', { input: 'A normal note.' }),
    /Sign in required/
  );
  await assert.rejects(
    () => saveAnalysis(base, 'fx_ext_token_1234567890', 'image', {}),
    /Unsupported analysis kind/
  );
});

test('sync reports a friendly error when the server is unreachable', async () => {
  // Port 1 is not an HTTP service; the connection must fail fast.
  await assert.rejects(() => testToken('http://127.0.0.1:1', 'fx_ext_token_1234567890'), /Could not reach/);
});
