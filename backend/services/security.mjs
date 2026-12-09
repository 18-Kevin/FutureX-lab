import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

function secret() {
  return process.env.JWT_SECRET || 'futurex-local-security';
}

export function hashValue(value) {
  return crypto.createHmac('sha256', secret()).update(String(value || '')).digest('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || req.ip || req.socket?.remoteAddress || '';
}

function header(req, names) {
  for (const name of names) {
    const value = req.headers[name];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

export function approximateLocation(req) {
  const city = header(req, ['cf-ipcity', 'x-vercel-ip-city', 'x-appengine-city']);
  const region = header(req, [
    'cf-region',
    'x-vercel-ip-country-region',
    'x-appengine-region'
  ]);
  const country = header(req, [
    'cf-ipcountry',
    'x-vercel-ip-country',
    'x-appengine-country',
    'x-country-code'
  ]);
  const parts = [city, region, country].filter(Boolean);
  return parts.length ? parts.join(', ').slice(0, 120) : 'Approximate location unavailable';
}

export function deviceSummary(req) {
  const ua = String(req.headers['user-agent'] || '');
  let browser = 'Unknown browser';
  let os = 'Unknown device';

  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) browser = 'Command line';

  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const type = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';
  return { browser, os, type, label: `${browser} on ${os}` };
}

export function requestContext(req) {
  const device = deviceSummary(req);
  return {
    at: new Date().toISOString(),
    ipHash: hashValue(clientIp(req)),
    location: approximateLocation(req),
    device
  };
}

/**
 * Flag logins from a new country, browser/OS combination or network.
 * This is a heuristic, not a guarantee that an account is compromised.
 */
export function assessLogin(user, context) {
  const previous = user?.security?.lastLogin;
  if (!previous) {
    return { suspicious: false, reason: 'first-login' };
  }

  const reasons = [];
  if (previous.ipHash && previous.ipHash !== context.ipHash) {
    // A changed IP alone is common on mobile networks; only alert when the
    // country or device also changed, or when the previous IP was never seen.
    if (previous.country && context.country && previous.country !== context.country) {
      reasons.push('new country');
    }
  }
  if (
    previous.device?.browser &&
    previous.device?.os &&
    (previous.device.browser !== context.device.browser ||
      previous.device.os !== context.device.os)
  ) {
    reasons.push('new device or browser');
  }
  if (
    previous.country &&
    context.country &&
    previous.country !== context.country
  ) {
    if (!reasons.includes('new country')) reasons.push('new country');
  }

  return {
    suspicious: reasons.length > 0,
    reason: reasons.join(', ') || 'routine-login'
  };
}

export function loginContext(req) {
  const context = requestContext(req);
  const country = approximateLocation(req).split(',').pop()?.trim() || '';
  return { ...context, country };
}
