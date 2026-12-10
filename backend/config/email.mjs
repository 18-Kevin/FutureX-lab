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
    console.warn(
      'Email is not configured (EMAIL_USER / EMAIL_PASSWORD missing). Verification links will be shown in development only.'
    );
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
    transporter = nodemailer.createTransport({
      ...options,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
      dnsTimeout: 8000,
      requireTLS: true
    });
  } catch (error) {
    console.error(`Could not initialise email transport: ${error.message}`);
    transporter = null;
  }
  return transporter;
}

function frontendUrl() {
  return (process.env.FRONTEND_URL || `http://localhost:${process.env.PORT || 3000}`).replace(
    /\/+$/,
    ''
  );
}

function fromAddress() {
  return (
    process.env.EMAIL_FROM ||
    `FutureX Lab <${process.env.EMAIL_USER || 'futurexlab1@gmail.com'}>`
  );
}

function supportAddress() {
  return (process.env.CONTACT_EMAIL || process.env.EMAIL_USER || 'futurexlab1@gmail.com').trim();
}

async function deliver(mailOptions) {
  const transport = transporter || initEmailService();
  if (!transport) return { sent: false, reason: 'not-configured' };

  try {
    const result = await transport.sendMail(mailOptions);
    return result.accepted?.length ? { sent: true } : { sent: false, reason: 'recipient-rejected' };
  } catch (error) {
    console.error('Email delivery failed:', error.code || error.name);
    return { sent: false, reason: 'delivery-failed' };
  }
}

function layout({ title, intro, body, cta, ctaUrl, footnote }) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f2efe6;color:#101512;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2efe6;padding:28px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#faf8f2;border:1px solid #d7d1c2;border-radius:18px;overflow:hidden">
        <tr>
          <td style="background:#101512;padding:20px 26px">
            <span style="font-size:22px;font-weight:800;letter-spacing:-.04em;color:#f2efe6">Future<span style="color:#e2522f">X</span> <span style="font-family:monospace;font-size:10px;letter-spacing:.18em;color:#8d9690">LAB</span></span>
          </td>
        </tr>
        <tr><td style="padding:30px 28px 8px">
          <h1 style="margin:0 0 14px;font-size:26px;line-height:1.15;letter-spacing:-.03em">${escapeHtml(title)}</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#59635c">${intro}</p>
          ${body || ''}
          ${
            cta && ctaUrl
              ? `<p style="margin:24px 0"><a href="${ctaUrl}" style="display:inline-block;background:#101512;color:#f2efe6;text-decoration:none;font-size:13px;font-weight:700;padding:13px 22px;border-radius:999px">${escapeHtml(cta)}</a></p>
                 <p style="margin:0 0 18px;font-size:12px;line-height:1.6;color:#7f8a82;word-break:break-all">Or copy this link:<br>${escapeHtml(ctaUrl)}</p>`
              : ''
          }
        </td></tr>
        <tr><td style="padding:0 28px 28px">
          <p style="margin:0;padding-top:16px;border-top:1px solid #e3ddd0;font-size:11px;line-height:1.6;color:#7f8a82">${footnote || 'FutureX Lab sends only account, security and requested support email.'}</p>
        </td></tr>
      </table>
      <p style="max-width:580px;margin:14px auto 0;font-size:10px;line-height:1.5;color:#8d9690;text-align:center">FutureX Lab · Independent research and product studio · <a href="${frontendUrl()}/privacy" style="color:#59635c">Privacy</a> · <a href="${frontendUrl()}/contact" style="color:#59635c">Support</a></p>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function sendVerificationEmail(email, token, userName) {
  const verificationUrl = `${frontendUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  const result = await deliver({
    from: fromAddress(),
    to: email,
    subject: 'Welcome to FutureX Lab — verify your email',
    html: layout({
      title: `Welcome to the lab, ${userName}.`,
      intro:
        'Your account is ready. Confirm this email address so account recovery works and we can reach you about security.',
      body: '<p style="margin:0;font-size:14px;line-height:1.65;color:#59635c">This link expires in 24 hours. If you did not create this account, ignore this email and no account changes will be made.</p>',
      cta: 'Verify email',
      ctaUrl: verificationUrl,
      footnote:
        'You received this message because someone registered this address at FutureX Lab. FutureX Lab will never ask for your password by email.'
    }),
    text: `Welcome to FutureX Lab. Verify your email within 24 hours: ${verificationUrl}`
  });

  return { ...result, verificationUrl };
}

export async function sendPasswordResetEmail(email, token, userName) {
  const resetUrl = `${frontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  const result = await deliver({
    from: fromAddress(),
    to: email,
    subject: 'Reset your FutureX Lab password',
    html: layout({
      title: 'Choose a new password.',
      intro: `Hi ${escapeHtml(userName)}, a password reset was requested for your FutureX Lab account.`,
      body: '<p style="margin:0;font-size:14px;line-height:1.65;color:#59635c">This link expires in one hour and can be used once. If you did not request it, ignore this message; your current password remains active.</p>',
      cta: 'Reset password',
      ctaUrl: resetUrl,
      footnote:
        'For your safety, FutureX Lab will never ask you to send your password or a reset link to anyone.'
    }),
    text: `Reset your FutureX Lab password within one hour: ${resetUrl}`
  });

  return { ...result, resetUrl };
}

function contextLines(context) {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border:1px solid #e3ddd0;border-radius:12px;background:#f2efe6">
      <tr><td style="padding:14px 16px;font-size:12px;line-height:1.8;color:#59635c">
        <strong style="color:#101512">Time</strong><br>${escapeHtml(context.time || new Date().toUTCString())}<br><br>
        <strong style="color:#101512">Approximate location</strong><br>${escapeHtml(context.location || 'Unavailable')}<br><br>
        <strong style="color:#101512">Device</strong><br>${escapeHtml(context.device || 'Unavailable')}
      </td></tr>
    </table>`;
}

export async function sendLoginAlertEmail({ email, userName, context, suspicious }) {
  const securityUrl = `${frontendUrl()}/dashboard#securityPanel`;
  const title = suspicious
    ? 'A new sign-in needs your attention.'
    : 'New sign-in to your account.';
  const intro = suspicious
    ? `Hi ${escapeHtml(userName)}, we noticed a sign-in pattern we have not seen before on your account.`
    : `Hi ${escapeHtml(userName)}, your FutureX Lab account was just signed in to.`;

  return deliver({
    from: fromAddress(),
    to: email,
    subject: suspicious
      ? 'Security alert: new sign-in to FutureX Lab'
      : 'New sign-in to your FutureX Lab account',
    html: layout({
      title,
      intro,
      body: `${contextLines(context)}
        <p style="margin:0 0 8px;font-size:14px;line-height:1.65;color:#59635c">If this was you, no action is needed. If it was not you:</p>
        <ol style="margin:0 0 8px;padding-left:20px;font-size:13px;line-height:1.7;color:#59635c">
          <li>Reset your password immediately.</li>
          <li>Use “Sign out all devices” on the dashboard.</li>
          <li>Check your email account for unexpected forwarding or recovery changes.</li>
        </ol>`,
      cta: 'Review account security',
      ctaUrl: securityUrl,
      footnote:
        'This security notice is sent because you have login alerts enabled. You can switch off non-essential alerts in your account settings.'
    }),
    text: `${title}\nTime: ${context.time}\nApproximate location: ${context.location}\nDevice: ${context.device}\nReview: ${securityUrl}`
  });
}

export async function sendPasswordChangedEmail({ email, userName, context, viaReset = false }) {
  const securityUrl = `${frontendUrl()}/dashboard#securityPanel`;
  return deliver({
    from: fromAddress(),
    to: email,
    subject: 'Your FutureX Lab password was changed',
    html: layout({
      title: 'Your password was changed.',
      intro: viaReset
        ? `Hi ${escapeHtml(userName)}, your password was reset through the account recovery flow.`
        : `Hi ${escapeHtml(userName)}, your FutureX Lab password was changed from your account settings.`,
      body: `${contextLines(context)}
        <p style="margin:0;font-size:14px;line-height:1.65;color:#59635c">Other sessions have been signed out. If you did not make this change, reset your password immediately and contact support.</p>`,
      cta: 'Open account security',
      ctaUrl: securityUrl,
      footnote:
        'This is a transactional security notice. FutureX Lab will never ask you to reply with your password.'
    }),
    text: `Your FutureX Lab password was changed. Time: ${context.time}. Location: ${context.location}. Device: ${context.device}. Review: ${securityUrl}`
  });
}

export async function sendAccountDeletedEmail({ email, userName, context }) {
  return deliver({
    from: fromAddress(),
    to: email,
    subject: 'Your FutureX Lab account was deleted',
    html: layout({
      title: 'Your account has been deleted.',
      intro: `Hi ${escapeHtml(userName)}, the FutureX Lab account for this address was deleted. Saved analyses, activity, consent records and extension tokens were removed.`,
      body: `${contextLines(context)}
        <p style="margin:0;font-size:14px;line-height:1.65;color:#59635c">If you did not request this deletion, contact support immediately. Some backup and security logs may persist for a limited period as described in the privacy policy.</p>`,
      cta: 'Read the privacy policy',
      ctaUrl: `${frontendUrl()}/privacy`,
      footnote: 'This is the final transactional message for this account.'
    }),
    text: `Your FutureX Lab account was deleted. If this was not you, contact ${supportAddress()} immediately.`
  });
}

export async function sendContactNotification({ name, email, topic, message, page }) {
  return deliver({
    from: fromAddress(),
    to: supportAddress(),
    replyTo: email,
    subject: `[FutureX support] ${topic || 'New message'} from ${name || email}`,
    html: layout({
      title: 'New support message.',
      intro: `From ${escapeHtml(name || 'Anonymous')} &lt;${escapeHtml(email)}&gt;${page ? ` on ${escapeHtml(page)}` : ''}`,
      body: `<div style="white-space:pre-wrap;padding:14px 16px;border:1px solid #e3ddd0;border-radius:12px;background:#f2efe6;font-size:13px;line-height:1.65;color:#101512">${escapeHtml(message)}</div>`,
      footnote: 'Reply directly to this message to reach the sender.'
    }),
    text: `From ${name || 'Anonymous'} <${email}> (${topic})\n\n${message}`
  });
}

export async function sendSupportAcknowledgement({ email, name }) {
  return deliver({
    from: fromAddress(),
    to: email,
    subject: 'We received your FutureX Lab message',
    html: layout({
      title: 'Your message reached the lab.',
      intro: `Hi ${escapeHtml(name || 'there')}, thank you for contacting FutureX Lab. A person will review your message. We do not use automated legal or security conclusions in support replies.`,
      body: '<p style="margin:0;font-size:14px;line-height:1.65;color:#59635c">Please do not send passwords, API keys, private documents or other secrets by email. If your message concerns account security, use the dashboard to reset your password and sign out other sessions.</p>',
      cta: 'Open the lab',
      ctaUrl: frontendUrl(),
      footnote: 'This acknowledgement confirms receipt only; it is not a support ticket number.'
    }),
    text: 'Thank you for contacting FutureX Lab. A person will review your message. Do not send passwords or secrets by email.'
  });
}

export { supportAddress };
