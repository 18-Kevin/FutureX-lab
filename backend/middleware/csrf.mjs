import crypto from 'node:crypto';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_COOKIE = 'fx_csrf';
const CSRF_HEADER = 'x-csrf-token';

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function cookieOptions() {
  return {
    httpOnly: false,
    secure: isProduction(),
    sameSite: 'lax',
    maxAge: 180 * 24 * 60 * 60 * 1000,
    path: '/'
  };
}

/** Ensure every visitor has a double-submit CSRF token. */
export function csrfCookie(req, res, next) {
  if (!req.cookies?.[CSRF_COOKIE]) {
    req.csrfCookie = newToken();
    res.cookie(CSRF_COOKIE, req.csrfCookie, cookieOptions());
  }
  next();
}

/** Bearer requests are not cookie-authenticated, so CSRF does not apply. */
function usesBearerAuth(req) {
  return /^Bearer\s+\S+$/i.test(String(req.headers.authorization || ''));
}

export function csrfProtection(origin) {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method) || usesBearerAuth(req)) return next();

    const requestOrigin = req.get('origin');
    const cookieToken = req.cookies?.[CSRF_COOKIE];
    const headerToken = req.get(CSRF_HEADER);
    if ((origin && requestOrigin && requestOrigin !== origin) || !tokensMatch(cookieToken, headerToken)) {
      return res.set('Cache-Control', 'no-store').status(403).json({
        error: 'This request could not be verified. Refresh the page and try again.'
      });
    }

    return next();
  };
}

export function csrfToken(req, res) {
  let token = req.cookies?.[CSRF_COOKIE] || req.csrfCookie;
  if (!token) {
    token = newToken();
    res.cookie(CSRF_COOKIE, token, cookieOptions());
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ csrfToken: token });
}
