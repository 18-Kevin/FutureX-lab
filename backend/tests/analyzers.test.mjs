import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePrivacyText, analyzeTermsText, analyzeWebsite } from '../services/analyzers.mjs';
import { fetchPage, htmlToText } from '../services/web.mjs';

const ids = result => new Set(result.signals.map(signal => signal.id));

const policyCases = [
  ['We do not sell your personal data. Your personal information is not sold to data brokers.', 'sale', false],
  ['We do not sell your data, but we may sell customer data to partners.', 'sale', true],
  ['You cannot delete your account. We retain the account while your membership is active.', 'deletion', false],
  ['You can delete your account by opening settings and choosing account deletion.', 'deletion', true],
  ['We do not share your personal data with advertisers. We distribute our public product announcements.', 'third-party-sharing', false],
  ['We share data with our third-party service providers to deliver the service.', 'third-party-sharing', true]
];
const termsCases = [
  ['The parties may discuss arbitration voluntarily. No disputes are required to use that process.', 'arbitration', false],
  ['All disputes will be resolved through binding arbitration.', 'arbitration', true],
  ['The subscription does not renew automatically after the first month.', 'auto-renewal', false],
  ['Your subscription renews automatically unless you cancel before the next bill.', 'auto-renewal', true],
  ['You can participate in a class action or request a jury trial.', 'class-waiver', false],
  ['You waive your right to participate in a class action.', 'class-waiver', true],
  ['You cannot cancel your subscription before the end of the term.', 'cancellation', false],
  ['You can cancel your subscription in your account settings.', 'cancellation', true]
];

for (const [name, analyze, cases] of [['Privacy', analyzePrivacyText, policyCases], ['Terms', analyzeTermsText, termsCases]]) {
  test(`${name} findings distinguish operative clauses from negated or voluntary mentions`, () => {
    for (const [sample, signal, expected] of cases) {
      const result = analyze(sample);
      assert.equal(ids(result).has(signal), expected, `${signal} for ${sample}`);
      assert.equal(result.score, null);
      if (expected) {
        const evidence = result.signals.find(item => item.id === signal).evidence;
        assert.ok(evidence && sample.includes(evidence));
      }
    }
  });
}

test('quoted policy and terms findings retain their exceptions', () => {
  const privacy = 'You can delete your account, except when we must preserve records required by law.';
  const terms = 'Your subscription renews automatically, unless you cancel by the end of the trial.';
  for (const [analyze, sample, id] of [[analyzePrivacyText, privacy, 'deletion'], [analyzeTermsText, terms, 'auto-renewal']]) {
    const signal = analyze(sample).signals.find(item => item.id === id);
    assert.equal(signal.evidence, sample);
  }
});

test('repeating unrelated text does not produce supportive or conclusive policy findings', () => {
  const result = analyzePrivacyText('The store opens early on weekdays. '.repeat(200));
  assert.equal(result.confidence, 'low');
  assert.equal(result.verdict, 'Limited evidence');
  assert.equal(result.metrics.protectionCount, 0);
  assert.ok(ids(result).has('limited-sample'));
  assert.equal(htmlToText('<script>we sell your data</script><p>You can read this notice.</p>'), 'You can read this notice.');
});

const fixture = ({ finalUrl = 'https://example.com/', status = 200, text = '', truncated = false, ...rest } = {}) => ({
  finalUrl, status, ok: status < 400, text, truncated, contentType: 'text/html', headers: {}, redirects: [], ...rest
});

test('website report describes TLS, headers, redirects and links without grading operator credibility', async () => {
  const report = await analyzeWebsite('https://example.org', {
    readPage: async () => fixture({ headers: { 'strict-transport-security': 'max-age=0', 'content-security-policy': "default-src 'none'" },
      text: '<title>Example</title><a href="/privacy">Policy</a><a href="/report?next=terms">Information</a>' }),
    lookupAge: async () => ({ found: true, registeredAt: '1997-01-01', ageYears: 29 })
  });
  assert.equal(report.score, null);
  assert.equal(report.metrics.securityHeaders.hsts, false);
  assert.equal(report.metrics.securityHeaders.csp, true);
  assert.equal(report.metrics.links.privacy, 'https://example.com/privacy');
  assert.equal(report.metrics.links.terms, null);
  assert.ok(ids(report).has('redirect-host'));
  assert.ok(report.signals.every(signal => signal.status !== 'good'));
});

test('website analysis preserves page evidence when registration lookup fails', async () => {
  const report = await analyzeWebsite('https://example.com', {
    readPage: async () => fixture({ contentType: ' Text/HTML ; charset=UTF-8', text: '<a href="/privacy">Privacy</a>' }),
    lookupAge: async () => { throw new Error('Registration fixture outage'); }
  });
  assert.equal(report.metrics.links.privacy, 'https://example.com/privacy');
  assert.equal(report.metrics.coverage, 'page-response');
  assert.deepEqual(report.metrics.domainAge, { available: false, reason: 'Registration data unavailable' });
});

test('a different media type cannot support HTML page findings', async () => {
  const report = await analyzeWebsite('https://example.com', {
    readPage: async () => fixture({ contentType: 'text/html-sample', text: '<a href="/privacy">Privacy</a>' }),
    lookupAge: async () => ({ found: false })
  });
  assert.equal(report.metrics.links.privacy, null);
  assert.equal(report.metrics.coverage, 'headers-only');
});

test('unavailable or partial pages cannot support content absence claims', async () => {
  for (const page of [fixture({ status: 403, text: '<a href="/privacy">Privacy</a>' }),
    fixture({ text: '<title>Partial</title>', truncated: true })]) {
    const report = await analyzeWebsite('https://example.com', { readPage: async () => page, lookupAge: async () => ({ found: false }) });
    assert.equal(report.confidence, 'low');
    assert.equal(report.metrics.links.privacy, null);
    assert.ok(ids(report).has('coverage'));
    assert.ok(!ids(report).has('privacy-link'));
  }
});

test('public website fetching rejects unsupported URL input before fetching', async () => {
  await assert.rejects(fetchPage('ftp://example.com/'), { code: 'UNSUPPORTED_PROTOCOL' });
  await assert.rejects(fetchPage('http://example.com:8443/'), { code: 'UNSUPPORTED_PORT' });
  await assert.rejects(fetchPage('https://user@example.com/'), { code: 'URL_CREDENTIALS' });
  await assert.rejects(fetchPage('http://localhost/'), { code: 'PRIVATE_HOST' });
});

test('website transport uses the validated address set through an ordinary HTTPS redirect', async (t) => {
  const { default: dns } = await import('node:dns/promises');
  const { default: https } = await import('node:https');
  const { Readable } = await import('node:stream');
  const { EventEmitter } = await import('node:events');
  const hosts = [];
  t.mock.method(dns, 'lookup', async host => [{ address: host === 'example.org' ? '1.1.1.1' : '8.8.8.8', family: 4 }]);
  t.mock.method(https, 'get', (url, options, respond) => {
    options.lookup(url.hostname, { all: true }, (error, addresses) => {
      assert.equal(error, null);
      hosts.push([url.hostname, addresses[0].address]);
    });
    const response = Readable.from(url.hostname === 'example.org' ? [] : [Buffer.from('<title>Public example</title>')]);
    response.statusCode = url.hostname === 'example.org' ? 302 : 200;
    response.headers = url.hostname === 'example.org' ? { location: 'https://example.com/' } : { 'content-type': 'text/html' };
    queueMicrotask(() => respond(response));
    return new EventEmitter();
  });
  const page = await fetchPage('https://example.org');
  assert.equal(page.status, 200);
  assert.equal(page.bodyUnavailable, false);
  assert.match(page.text, /Public example/);
  assert.deepEqual(hosts, [['example.org', '1.1.1.1'], ['example.com', '8.8.8.8']]);
});

test('website fetch deadline applies before the first connection', async (t) => {
  const { default: dns } = await import('node:dns/promises');
  const { default: https } = await import('node:https');
  const resolve = t.mock.method(dns, 'lookup', () => new Promise(done => {
    setTimeout(() => done([{ address: '1.1.1.1', family: 4 }]), 100);
  }));
  const connect = t.mock.method(https, 'get', () => { throw new Error('Unexpected connection'); });
  await assert.rejects(fetchPage('https://example.org/', { timeout: 20 }), {
    code: 'FETCH_FAILED', message: 'The site took too long to respond.'
  });
  assert.equal(resolve.mock.callCount(), 1);
  assert.equal(connect.mock.callCount(), 0);
});

test('website response exactly at the byte limit still has complete evidence', async (t) => {
  const { default: dns } = await import('node:dns/promises');
  const { default: https } = await import('node:https');
  const { Readable } = await import('node:stream');
  const { EventEmitter } = await import('node:events');
  t.mock.method(dns, 'lookup', async () => [{ address: '1.1.1.1', family: 4 }]);
  t.mock.method(https, 'get', (url, options, respond) => {
    const response = Readable.from(url.pathname === '/exact' ? [Buffer.from('ABCD')] : [Buffer.from('ABCD'), Buffer.from('E')]);
    response.statusCode = 200;
    response.headers = { 'content-type': 'text/plain' };
    queueMicrotask(() => respond(response));
    return new EventEmitter();
  });
  const complete = await fetchPage('https://example.org/exact', { maxBytes: 4 });
  const truncated = await fetchPage('https://example.org/over', { maxBytes: 4 });
  assert.deepEqual([complete.text, complete.truncated, truncated.text, truncated.truncated], ['ABCD', false, 'ABCD', true]);
});

test('privacy and terms accept readable HTML, XHTML and plain-text policy sources', async () => {
  const { resolvePolicySource } = await import('../services/policySource.mjs');
  const body = 'Our policy describes which records are retained, how account data can be deleted, and how customers can contact us. '.repeat(4);
  for (const contentType of ['text/html; charset=UTF-8', 'Application/XHTML+XML; charset=utf-8']) {
    const { text, source } = await resolvePolicySource('https://example.org/policy', {
      readPage: async () => fixture({ contentType, text: `<title>Sample policy</title><p>${body}</p>` })
    });
    assert.ok(text.includes(body.trim()));
    assert.equal(source.kind, 'url');
    assert.equal(source.title, 'Sample policy');
    assert.equal(source.url, 'https://example.com/');
  }
  const note = 'Use the <Privacy> tab to view the settings. ' + body;
  const plain = await resolvePolicySource('https://example.org/policy', {
    readPage: async () => fixture({ contentType: 'text/plain; charset=utf-8', text: note })
  });
  assert.equal(plain.text, note);
  assert.equal(plain.source.title, null);
  await assert.rejects(resolvePolicySource('https://example.org/policy', {
    readPage: async () => fixture({ contentType: 'application/pdf', binary: true })
  }), { status: 422 });
});
