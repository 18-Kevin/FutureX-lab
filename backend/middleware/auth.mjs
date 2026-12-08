import { verifyToken, generateToken } from '../config/auth.mjs';
import { findUserById } from '../config/database.mjs';

function readToken(req) {
  const authHeader = req.headers['authorization'];
  return (authHeader && authHeader.split(' ')[1]) || req.cookies?.token || null;
}

function tokenIsCurrent(decoded, user) {
  const tokenVersion = Number.isInteger(decoded?.tv) ? decoded.tv : 0;
  const userVersion = Number.isInteger(user?.tokenVersion) ? user.tokenVersion : 0;
  return tokenVersion === userVersion;
}

export async function authenticateToken(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: 'Sign in required.' });

  const decoded = verifyToken(token);
  if (!decoded) return res.status(401).json({ error: 'Your session expired. Please sign in again.' });

  const user = await findUserById(decoded.userId);
  if (!user) return res.status(401).json({ error: 'Account not found.' });

  if (!tokenIsCurrent(decoded, user)) {
    return res.status(401).json({ error: 'Your session is no longer valid. Please sign in again.' });
  }

  req.user = user;
  req.token = token;
  next();
}

export async function optionalAuth(req, res, next) {
  try {
    const token = readToken(req);
    if (token) {
      const decoded = verifyToken(token);
      if (decoded && tokenIsCurrent(decoded, await findUserById(decoded.userId))) {
        req.user = await findUserById(decoded.userId);
        req.token = token;
      }
    }
  } catch {
    /* anonymous request */
  }
  next();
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
