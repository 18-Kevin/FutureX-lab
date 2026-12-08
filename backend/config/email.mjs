import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

let transporter = null;
let initAttempted = false;

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function looksPlaceholder(value) {
  return /PASTE_|your[_-]|change[_-]?me|placeholder|example\.com/i.test(value) || value.includes('<');
}

export function emailConfigured() {
  const user = (process.env.EMAIL_USER || '').trim();
  const password = (process.env.EMAIL_PASSWORD || '').trim();
  if (!user || !password) return false;
  if (looksPlaceholder(user) || looksPlaceholder(password)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user);
}

export function initEmailService() {
  if (initAttempted) return transporter;
  initAttempted = true;

  if (!emailConfigured()) {
    console.warn('Email is not configured (EMAIL_USER / EMAIL_PASSWORD missing). Verification links will be shown in development only.');
    return null;
  }

  const options = process.env.EMAIL_SERVICE
    ? {
        service: process.env.EMAIL_SERVICE,
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASSWORD
        }
      }
    : {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: String(process.env.SMTP_SECURE).toLowerCase() === 'true',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASSWORD
        }
      };

  try {
    transporter = nodemailer.createTransport(options);
  } catch (error) {
    console.error(`Could not initialise email transport: ${error.message}`);
    transporter = null;
  }
  return transporter;
}

function frontendUrl() {
  return (process.env.FRONTEND_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
}

async function deliver(mailOptions) {
  const transport = transporter || initEmailService();
  if (!transport) return { sent: false, reason: 'not-configured' };

  try {
    await transport.sendMail(mailOptions);
    return { sent: true };
  } catch (error) {
    console.error(`Email delivery failed: ${error.message}`);
    return { sent: false, reason: 'delivery-failed' };
  }
}

export async function sendVerificationEmail(email, token, userName) {
  const verificationUrl = `${frontendUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  const result = await deliver({
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    to: email,
    subject: 'Verify your FutureX Lab email',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#111">
        <h2>Welcome to FutureX Lab, ${escapeHtml(userName)}</h2>
        <p>Confirm your email address to activate verification features and account recovery.</p>
        <p><a href="${verificationUrl}" style="background:#6f4cff;color:#fff;padding:12px 22px;text-decoration:none;border-radius:8px;display:inline-block">Verify email</a></p>
        <p style="font-size:13px;color:#555">Or copy this link:<br>${escapeHtml(verificationUrl)}</p>
        <p style="font-size:13px;color:#555">This link expires in 24 hours. If you did not create this account, ignore this email.</p>
      </div>
    `,
    text: `Verify your FutureX Lab email within 24 hours: ${verificationUrl}`
  });

  return { ...result, verificationUrl };
}

export async function sendPasswordResetEmail(email, token, userName) {
  const resetUrl = `${frontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  const result = await deliver({
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    to: email,
    subject: 'Reset your FutureX Lab password',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#111">
        <h2>Password reset</h2>
        <p>Hi ${escapeHtml(userName)}, use the button below to choose a new password.</p>
        <p><a href="${resetUrl}" style="background:#6f4cff;color:#fff;padding:12px 22px;text-decoration:none;border-radius:8px;display:inline-block">Reset password</a></p>
        <p style="font-size:13px;color:#555">Or copy this link:<br>${escapeHtml(resetUrl)}</p>
        <p style="font-size:13px;color:#555">This link expires in 1 hour. If you did not request a reset, ignore this email.</p>
      </div>
    `,
    text: `Reset your FutureX Lab password within 1 hour: ${resetUrl}`
  });

  return { ...result, resetUrl };
}
