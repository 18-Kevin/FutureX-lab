import nodemailer from 'nodemailer';
import validator from 'validator';

const BREVO_API = 'https://api.brevo.com/v3';
const TIMEOUT_MS = 10000;

let smtp;
let initialized = false;

export function mailSettings(env = process.env) {
  const mode = (env.EMAIL_TRANSPORT || 'smtp').trim().toLowerCase();
  if (mode === 'brevo') {
    const key = env.BREVO_API_KEY?.trim();
    const from = env.EMAIL_FROM?.trim() || '';
    const mailbox = /^(?:([^<>]+?)\s*<([^<>]+)>|([^<>]+))$/.exec(from);
    const email = (mailbox?.[2] || mailbox?.[3] || '').trim();
    if (!key || !validator.isEmail(email) || /[\r\n]/.test(from)) return null;
    return { mode, key, sender: { email, name: mailbox[1]?.trim() || 'FutureX Lab' } };
  }
  if (mode !== 'smtp') return null;

  const user = env.EMAIL_USER?.trim() || '';
  // Gmail App Passwords may be copied with display spaces.
  const service = env.EMAIL_SERVICE?.trim();
  const rawPassword = env.EMAIL_PASSWORD?.trim() || '';
  const pass = service?.toLowerCase() === 'gmail' ? rawPassword.replace(/\s+/g, '') : rawPassword;
  const host = env.SMTP_HOST?.trim();
  const port = Number(env.SMTP_PORT || 587);
  const placeholder = /PASTE_|your[_-]|change[_-]?me|placeholder|example\.com/i;
  if (!validator.isEmail(user) || !pass || /[<>]/.test(pass) || placeholder.test(user) ||
      placeholder.test(pass) || (!service && (!host || !Number.isInteger(port) || port < 1 || port > 65535))) {
    return null;
  }
  const connection = service
    ? { service }
    : { host, port, secure: env.SMTP_SECURE?.toLowerCase() === 'true' };
  return { mode, connection, auth: { user, pass } };
}

export function emailConfigured() {
  return Boolean(mailSettings());
}

export function initEmailService() {
  if (initialized) return;
  initialized = true;
  const settings = mailSettings();
  if (!settings) {
    console.warn('Transactional email configuration is incomplete.');
    return;
  }
  if (settings.mode === 'smtp') {
    try {
      smtp = nodemailer.createTransport({
        ...settings.connection,
        auth: settings.auth,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12000,
        dnsTimeout: 8000,
        requireTLS: true
      });
    } catch (error) {
      failure(error);
    }
  }
}

async function brevoRequest(settings, endpoint, options = {}) {
  return fetch(BREVO_API + endpoint, {
    ...options,
    headers: { 'api-key': settings.key, Accept: 'application/json', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: 'error'
  });
}

function failure(error) {
  // Provider details can contain the recipient or request body.
  const code = error?.code || error?.name;
  console.error('Email delivery failed:', /^[A-Z_]+$/.test(code || '') ? code : 'transport-error');
  return { sent: false, reason: 'delivery-failed' };
}

export async function deliver(mail) {
  const settings = mailSettings();
  if (!settings) return { sent: false, reason: 'not-configured' };
  try {
    if (settings.mode === 'brevo') {
      const response = await brevoRequest(settings, '/smtp/email', {
        method: 'POST',
        body: JSON.stringify({
          sender: settings.sender,
          to: [{ email: mail.to }],
          subject: mail.subject,
          htmlContent: mail.html,
          textContent: mail.text,
          ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {})
        })
      });
      if (!response.ok) {
        await response.body?.cancel();
        console.error('Email delivery failed: HTTPS provider returned', response.status);
        return { sent: false, reason: 'delivery-failed' };
      }
      const receipt = await response.json();
      return typeof receipt.messageId === 'string' && receipt.messageId
        ? { sent: true } : { sent: false, reason: 'provider-receipt-missing' };
    }

    initEmailService();
    if (!smtp) return { sent: false, reason: 'not-configured' };
    const result = await smtp.sendMail(mail);
    return result.accepted?.length ? { sent: true } : { sent: false, reason: 'recipient-rejected' };
  } catch (error) {
    return failure(error);
  }
}

// Read-only preflight. An authenticated transport is not proof of inbox delivery.
export async function verifyEmailTransport() {
  const settings = mailSettings();
  if (!settings) return { ok: false, reason: 'not-configured' };
  try {
    if (settings.mode === 'brevo') {
      const response = await brevoRequest(settings, '/senders');
      if (!response.ok) {
        await response.body?.cancel();
        return { ok: false, reason: `provider-http-${response.status}` };
      }
      const data = await response.json();
      const active = Array.isArray(data.senders) && data.senders.some(sender =>
        sender.active === true && sender.email?.toLowerCase() === settings.sender.email.toLowerCase());
      return active ? { ok: true, mode: settings.mode } : { ok: false, reason: 'sender-inactive-or-missing' };
    }
    initEmailService();
    await smtp.verify();
    return { ok: true, mode: settings.mode };
  } catch {
    return { ok: false, reason: 'transport-unreachable-or-rejected' };
  }
}
