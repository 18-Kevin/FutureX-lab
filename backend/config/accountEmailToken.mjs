import { generateRandomToken } from './auth.mjs';

const MINUTE = 60 * 1000;
export const VERIFICATION_TOKENS = 'email_verifications';
export const RESET_TOKENS = 'password_reset_tokens';

export function newAccountEmailToken(collection, userId) {
  const issuedAt = Date.now();
  const lifetime = collection === VERIFICATION_TOKENS ? 24 * 60 * MINUTE : 60 * MINUTE;
  return {
    userId,
    token: generateRandomToken(),
    issuedAt,
    expiresAt: new Date(issuedAt + lifetime).toISOString(),
    deliveryPendingUntil: issuedAt + 2 * MINUTE
  };
}

export function maySendAccountEmail(user, entries, collection) {
  const now = Date.now();
  return Boolean(user && user.status !== 'suspended' &&
    !(collection === VERIFICATION_TOKENS && user.isVerified) &&
    !entries.some(entry => entry.deliveryPendingUntil > now || entry.deliveredAt > now - 10 * MINUTE));
}

export function resolveAccountEmailDelivery(entries, attempt, outcome) {
  if (!entries.some(entry => entry.token === attempt.token)) return entries;
  if (outcome === 'failed') return entries.filter(entry => entry.token !== attempt.token);

  return entries.flatMap(entry => {
    if (entry.token === attempt.token) {
      const updated = { ...entry };
      delete updated.deliveryPendingUntil;
      if (outcome === 'sent') updated.deliveredAt = Date.now();
      return [updated];
    }
    // A newer attempt may have taken over if the earlier mail call exceeded its lease.
    return entry.issuedAt > attempt.issuedAt ? [entry] : [];
  });
}
