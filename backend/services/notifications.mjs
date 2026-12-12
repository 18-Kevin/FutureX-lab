import {
  notificationExists,
  markNotification,
  recordSecurityEvent
} from '../config/database.mjs';
import {
  sendLoginAlertEmail,
  sendPasswordChangedEmail,
  sendAccountDeletedEmail,
  sendContactNotification,
  sendSupportAcknowledgement,
  sendWelcomeEmail,
  sendFeedbackAcknowledgement,
  emailConfigured
} from '../config/email.mjs';

function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function deviceKey(device) {
  return `${device?.browser || 'unknown'}-${device?.os || 'unknown'}`
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 40);
}

export async function notifyLogin({ user, context, suspicious }) {
  if (suspicious) {
    await recordSecurityEvent({
      userId: user._id,
      type: 'suspicious-login',
      ipHash: context.ipHash,
      country: context.country,
      device: context.device?.label
    });
  }

  if (!emailConfigured()) return { sent: false, reason: 'not-configured' };
  if (user.preferences?.securityEmails === false) return { sent: false, reason: 'opted-out' };
  if (!suspicious && user.preferences?.loginAlerts === false) {
    return { sent: false, reason: 'opted-out' };
  }

  const bucket = suspicious
    ? `suspicious:${user._id}:${dayKey()}:${deviceKey(context.device)}`
    : `login:${user._id}:${dayKey()}:${String(context.ipHash).slice(0, 12)}:${deviceKey(context.device)}`;

  if (await notificationExists(bucket)) {
    return { sent: false, reason: 'duplicate' };
  }
  await markNotification(user._id, bucket, suspicious ? 'suspicious-login' : 'login');

  return sendLoginAlertEmail({
    email: user.email,
    userName: user.name,
    suspicious,
    context: {
      time: new Date().toUTCString(),
      location: context.location,
      device: context.device?.label || 'Unknown device'
    }
  });
}

export async function notifyPasswordChanged({ user, context, viaReset = false }) {
  if (!emailConfigured()) return { sent: false, reason: 'not-configured' };
  const bucket = `password-changed:${user._id}:${Math.floor(Date.now() / (5 * 60 * 1000))}`;
  if (await notificationExists(bucket)) return { sent: false, reason: 'duplicate' };
  await markNotification(user._id, bucket, 'password-changed');

  return sendPasswordChangedEmail({
    email: user.email,
    userName: user.name,
    viaReset,
    context: {
      time: new Date().toUTCString(),
      location: context.location || 'Unavailable',
      device: context.device?.label || 'Unknown device'
    }
  });
}

export async function notifyAccountDeleted({ user, context }) {
  if (!emailConfigured()) return { sent: false, reason: 'not-configured' };
  return sendAccountDeletedEmail({
    email: user.email,
    userName: user.name,
    context: {
      time: new Date().toUTCString(),
      location: context.location || 'Unavailable',
      device: context.device?.label || 'Unknown device'
    }
  });
}

export async function notifyContact(message) {
  if (!emailConfigured()) return { sent: false, reason: 'not-configured' };
  const result = await sendContactNotification(message);
  const ackBucket = `contact-ack:${message.email.toLowerCase()}:${Math.floor(Date.now() / (60 * 60 * 1000))}`;
  if (message.email && !(await notificationExists(ackBucket))) {
    await markNotification(null, ackBucket, 'contact-ack');
    await sendSupportAcknowledgement({ email: message.email, name: message.name });
  }
  return result;
}

export async function notifyWelcome(user) {
  if (!user?.email) return { sent: false, reason: 'missing-recipient' };
  if (!emailConfigured()) return { sent: false, reason: 'not-configured' };
  return sendWelcomeEmail(user.email, user.name || 'there');
}

export async function notifyFeedbackReceived({ user, feedback }) {
  if (process.env.FEEDBACK_ACK_EMAILS === 'false') {
    return { sent: false, reason: 'disabled' };
  }
  if (!user?.email || !feedback?.id) return { sent: false, reason: 'missing-recipient' };
  if (!emailConfigured()) return { sent: false, reason: 'not-configured' };

  // At most one acknowledgement per account per day, even if the tester sends
  // several notes. This prevents mail loops while still confirming receipt.
  const bucket = `feedback-ack:${user._id}:${dayKey()}`;
  if (await notificationExists(bucket)) return { sent: false, reason: 'already-sent' };
  await markNotification(user._id, bucket, 'feedback-ack');
  return sendFeedbackAcknowledgement({
    email: user.email,
    name: user.name,
    category: feedback.category || 'other'
  });
}
