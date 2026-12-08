import jwt from 'jsonwebtoken';
import bcryptjs from 'bcryptjs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

export async function hashPassword(password) {
  const salt = await bcryptjs.genSalt(12);
  return bcryptjs.hash(password, salt);
}

export async function verifyPassword(password, hash) {
  if (typeof password !== 'string' || typeof hash !== 'string') return false;
  return bcryptjs.compare(password, hash);
}

export function generateToken(userId, tokenVersion = 0) {
  return jwt.sign({ userId, tv: tokenVersion }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
}

export function generateRandomToken() {
  return crypto.randomBytes(32).toString('base64url');
}
