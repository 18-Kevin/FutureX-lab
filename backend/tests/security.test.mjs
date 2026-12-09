import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessLogin,
  deviceSummary,
  approximateLocation,
  loginContext,
  hashToken,
  hashValue
} from '../services/security.mjs';

function request(headers = {}) {
  return {
    headers,
    ip: '203.0.113.10',
    socket: { remoteAddress: '203.0.113.10' }
  };
}

test('device summary identifies common browsers and device classes', () => {
  const desktop = deviceSummary(
    request({
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
    })
  );
  assert.equal(desktop.browser, 'Chrome');
  assert.equal(desktop.os, 'Windows');
  assert.equal(desktop.type, 'desktop');

  const mobile = deviceSummary(
    request({
      'user-agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    })
  );
  assert.equal(mobile.browser, 'Safari');
  assert.equal(mobile.os, 'iOS');
  assert.equal(mobile.type, 'mobile');
});

test('approximate location uses provider headers without exposing an IP address', () => {
  const location = approximateLocation(
    request({
      'cf-ipcity': 'Berlin',
      'cf-region': 'Berlin',
      'cf-ipcountry': 'DE'
    })
  );
  assert.equal(location, 'Berlin, Berlin, DE');
  assert.equal(approximateLocation(request()), 'Approximate location unavailable');
});

test('login assessment flags new devices and countries, not routine repeats', () => {
  const previous = {
    security: {
      lastLogin: {
        ipHash: 'abc',
        country: 'DE',
        device: { browser: 'Firefox', os: 'Linux' }
      }
    }
  };

  const routine = assessLogin(previous, {
    ipHash: 'abc',
    country: 'DE',
    device: { browser: 'Firefox', os: 'Linux' }
  });
  assert.equal(routine.suspicious, false);

  const newDevice = assessLogin(previous, {
    ipHash: 'def',
    country: 'DE',
    device: { browser: 'Chrome', os: 'Windows' }
  });
  assert.equal(newDevice.suspicious, true);
  assert.match(newDevice.reason, /new device/);

  const newCountry = assessLogin(previous, {
    ipHash: 'ghi',
    country: 'FR',
    device: { browser: 'Firefox', os: 'Linux' }
  });
  assert.equal(newCountry.suspicious, true);
  assert.match(newCountry.reason, /new country/);

  assert.equal(assessLogin({}, { ipHash: 'x', country: 'DE' }).suspicious, false);
});

test('login context hashes the network address and keeps the country code', () => {
  const context = loginContext(
    request({
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0',
      'cf-ipcountry': 'NL'
    })
  );

  assert.equal(context.country, 'NL');
  assert.equal(context.device.browser, 'Firefox');
  assert.match(context.ipHash, /^[a-f0-9]{64}$/);
  assert.equal(context.ipHash.includes('203.0.113.10'), false);
});

test('token hashes are deterministic and one-way', () => {
  const token = 'fx_ext_example-token-value';
  assert.equal(hashToken(token), hashToken(token));
  assert.equal(hashToken(token).length, 64);
  assert.equal(hashToken(token).includes(token), false);
  assert.match(hashValue('127.0.0.1'), /^[a-f0-9]{64}$/);
});
