import { verifyToken, generateToken } from '../config/auth.mjs';
import {
  findUserById,
  findExtensionTokenByHash,
  touchExtensionToken
} from '../config/database.mjs';
import { isAdminUser } from '../config/admin.mjs';
import { hashToken } from '../services/security.mjs';

const EXTENSION_PREFIX = 'fx_ext_';

function readToken(req) {
  const authHeader = req.headers['authorization'];
  const bearer = /^Bearer\s+(\S+)$/i.exec(authHeader || '');
  return bearer?.[1] || req.cookies?.token || null;
}

function tokenIsCurrent(decoded, user) {
  const tokenVersion = Number.isInteger(decoded?.tv) ? decoded.tv : 0;
  const userVersion = Number.isInteger(user?.tokenVersion) ? user.tokenVersion : 0;
  return tokenVersion === userVersion;
}

async function resolveSession(token) {
  if (!token) return null;

  if (token.startsWith(EXTENSION_PREFIX)) {
    const found = await findExtensionTokenByHash(hashToken(token));
    if (!found) return null;
    return { user: found.user, extensionToken: found.token };
  }

  const decoded = verifyToken(token);
  if (!decoded) return null;

  const user = await findUserById(decoded.userId);
  if (!user || !tokenIsCurrent(decoded, user)) return null;
  return { user };
}

export async function authenticateToken(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: 'Sign in required.' });

  let session;
  try {
    session = await resolveSession(token);
  } catch {
    return next(Object.assign(new Error('Account storage is temporarily unavailable.'), { status: 503 }));
  }
  if (!session) {
    return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
  }

  if (session.user.status === 'suspended') {
    return res.status(403).json({
      error: 'This account is suspended. Contact support if you believe this is a mistake.'
    });
  }

  if (session.extensionToken) {
    req.extensionToken = session.extensionToken;
    req.authKind = 'extension';
    const lastUsed = session.extensionToken.lastUsedAt
      ? new Date(session.extensionToken.lastUsedAt).getTime()
      : 0;
    if (Date.now() - lastUsed > 5 * 60 * 1000) {
      touchExtensionToken(session.extensionToken.id).catch(() => {});
    }
  } else {
    req.authKind = 'session';
  }

  req.user = session.user;
  req.token = token;
  return next();
}

export async function optionalAuth(req, res, next) {
  try {
    const token = readToken(req);
    if (token) {
      const session = await resolveSession(token);
      if (session && session.user.status !== 'suspended') {
        req.user = session.user;
        req.token = token;
        if (session.extensionToken) {
          req.extensionToken = session.extensionToken;
          req.authKind = 'extension';
        }
      }
    }
  } catch {
    return next(Object.assign(new Error('Account storage is temporarily unavailable.'), { status: 503 }));
  }
  return next();
}

/** Sensitive account changes must come from a signed-in browser session. */
export function requireSession(req, res, next) {
  if (req.extensionToken) {
    return res.status(403).json({
      error: 'Extension tokens cannot change account, security or token settings. Sign in on the website.'
    });
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in required.' });
  if (req.extensionToken) {
    return res.status(403).json({ error: 'Admin access is not available to extension tokens.' });
  }
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Administrator access is required.' });
  }
  return next();
}

export function setAuthCookie(res, user) {
  const token = generateToken(user._id, user.tokenVersion || 0);
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  });
  return token;
}

export function clearAuthCookie(res) {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/'
  });
}
