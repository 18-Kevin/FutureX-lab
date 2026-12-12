import { configuredStorageDriver } from './database.mjs';
import { mailSettings } from './mailTransport.mjs';

export function assertProductionConfig(env = process.env) {
  if (env.NODE_ENV !== 'production') return;
  if (String(env.JWT_SECRET || '').length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in production.');
  }
  if (env.PUBLIC_BETA !== 'true') return;
  if (configuredStorageDriver(env) !== 'postgres' || !env.DATABASE_URL?.trim()) {
    throw new Error('Public Beta requires PostgreSQL storage.');
  }

  const connection = new URL(env.DATABASE_URL);
  const unsafeTLSOptions = ['ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat'];
  if (!['postgres:', 'postgresql:'].includes(connection.protocol) || !connection.hostname ||
      env.PGSSL !== 'true' || env.PGSSL_REJECT_UNAUTHORIZED === 'false' ||
      unsafeTLSOptions.some(option => connection.searchParams.has(option)) ||
      connection.searchParams.getAll('sslmode').some(mode => !['require', 'verify-full'].includes(mode))) {
    throw new Error('Public Beta requires verified TLS for PostgreSQL.');
  }
  if (mailSettings(env)?.mode !== 'brevo') {
    throw new Error('Public Beta on Render requires an HTTPS transactional email transport.');
  }
}
