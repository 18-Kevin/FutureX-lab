import dotenv from 'dotenv';

dotenv.config();

export function adminEmails() {
  return new Set(
    String(process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminUser(user) {
  if (!user || user.isVerified !== true) return false;
  if (user.role === 'admin') return true;
  return adminEmails().has(String(user.email || '').toLowerCase());
}

export function publicRole(user) {
  return isAdminUser(user) ? 'admin' : 'user';
}
