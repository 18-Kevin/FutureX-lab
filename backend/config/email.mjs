import dotenv from 'dotenv';
import { getPublicOrigin } from './origin.mjs';
import { deliver } from './mailTransport.mjs';
export { emailConfigured, initEmailService } from './mailTransport.mjs';

dotenv.config();

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function layout({ title, intro, body, cta, ctaUrl, footnote }) {
  const origin = getPublicOrigin();
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#edf1f8;color:#132347;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#edf1f8;padding:28px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #cfdbef;border-radius:16px;overflow:hidden">
        <tr>
          <td style="background:#132347;border-bottom:4px solid #7f9dff;padding:20px 28px">
            <span style="font-size:24px;font-weight:800;letter-spacing:-.05em;color:#ffffff">FX<span style="color:#9eb7ff">L</span></span>&nbsp;&nbsp;<span style="vertical-align:3px;font-size:13px;font-weight:700;color:#dce7ff">FutureX Lab</span>
            <span style="float:right;margin-top:7px;padding:3px 8px;border:1px solid #6f86b9;border-radius:999px;font-size:9px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#dce7ff">Public Beta</span>
          </td>
        </tr>
        <tr><td style="padding:32px 28px 10px">
          <h1 style="margin:0 0 14px;font-size:30px;line-height:1.16;letter-spacing:-.03em">${escapeHtml(title)}</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#40516d">${intro}</p>
          ${body || ''}
          ${
            cta && ctaUrl
              ? `<p style="margin:24px 0"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#244bc5;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;line-height:20px;padding:14px 22px;border-radius:9px">${escapeHtml(cta)}</a></p>
                 <p style="margin:0 0 18px;font-size:12px;line-height:1.6;color:#4b5e7c;word-break:break-all">Or copy this link into your browser:<br><span style="color:#244bc5">${escapeHtml(ctaUrl)}</span></p>`
              : ''
          }
        </td></tr>
        <tr><td style="padding:0 28px 28px">
          <p style="margin:0;padding-top:16px;border-top:1px solid #dde5f2;font-size:11px;line-height:1.6;color:#4b5e7c">${footnote || 'FutureX Lab sends only account, security and requested support email.'}</p>
        </td></tr>
      </table>
      <p style="max-width:580px;margin:14px auto 0;font-size:12px;line-height:1.5;color:#4b5e7c;text-align:center">
        FutureX Lab · Public Beta<br>
        <a href="${origin}/help" style="color:#40516d">Help centre</a> ·
        <a href="${origin}/status" style="color:#40516d">System status</a> ·
        <a href="${origin}/privacy" style="color:#40516d">Privacy</a> ·
        <a href="${origin}/contact" style="color:#40516d">Support</a>
      </p>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function sendVerificationEmail(email, token, userName) {
  const verificationUrl = `${getPublicOrigin()}/verify-email?token=${encodeURIComponent(token)}`;
  const result = await deliver({
    from: fromAddress(),
    to: email,
    subject: 'Welcome to FutureX Lab — verify your email',
    html: layout({
      title: `Welcome to the lab, ${userName}.`,
      intro:
        'Your account is ready. Confirm this email address so account recovery works and we can reach you about security.',
      body: '<p style="margin:0;font-size:14px;line-height:1.65;color:#40516d">This link expires in 24 hours. If you did not create this account, ignore this email and no account changes will be made.</p>',
      cta: 'Verify email',
      ctaUrl: verificationUrl,
      footnote:
        'You received this message because someone registered this address at FutureX Lab. FutureX Lab will never ask for your password by email.'
    }),
    text: `Welcome to FutureX Lab. Verify your email within 24 hours: ${verificationUrl}`
  });

  return { ...result, verificationUrl };
}

export async function sendWelcomeEmail(email, userName) {
  const dashboardUrl = `${getPublicOrigin()}/dashboard`;
  return deliver({
    from: fromAddress(),
    to: email,
    subject: 'Your FutureX Lab account is verified',
    html: layout({
      title: `You are in, ${userName}.`,
      intro:
        'Your email address is verified. FutureX Lab is in Public Beta, so the lab is still changing and some data views are deliberately limited while we validate them.',
      body: `<ul style="margin:0 0 8px;padding-left:20px;font-size:13px;line-height:1.75;color:#40516d">
          <li>Analyze messages, links, websites, privacy policies and terms.</li>
          <li>Use X Lab AI for guidance grounded in the public help centre.</li>
          <li>Report a technical problem, usability issue or suspected detection error from your account.</li>
        </ul>
        <p style="margin:0;font-size:13px;line-height:1.65;color:#40516d">FutureX Lab never asks for your password by email, and analyzers never replace professional legal, financial or security advice.</p>`,
      cta: 'Open your dashboard',
      ctaUrl: dashboardUrl,
      footnote:
        'You received this because this address was verified for a FutureX Lab account. Security and account emails are part of the service.'
    }),
    text: `Your FutureX Lab account is verified. Open your dashboard: ${dashboardUrl}\n\nFutureX Lab is in Public Beta. Never share your password by email.`
  });
}

export async function sendPasswordResetEmail(email, token, userName) {
  const resetUrl = `${getPublicOrigin()}/reset-password?token=${encodeURIComponent(token)}`;
  const result = await deliver({
    from: fromAddress(),
    to: email,
    subject: 'Reset your FutureX Lab password',
    html: layout({
      title: 'Choose a new password.',
      intro: `Hi ${escapeHtml(userName)}, a password reset was requested for your FutureX Lab account.`,
      body: '<p style="margin:0;font-size:14px;line-height:1.65;color:#40516d">This link expires in one hour and can be used once. If you did not request it, ignore this message; your current password remains active.</p>',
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
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border:1px solid #dde5f2;border-radius:12px;background:#edf1f8">
      <tr><td style="padding:14px 16px;font-size:12px;line-height:1.8;color:#40516d">
        <strong style="color:#132347">Time</strong><br>${escapeHtml(context.time || new Date().toUTCString())}<br><br>
        <strong style="color:#132347">Approximate location</strong><br>${escapeHtml(context.location || 'Unavailable')}<br><br>
        <strong style="color:#132347">Device</strong><br>${escapeHtml(context.device || 'Unavailable')}
      </td></tr>
    </table>`;
}

export async function sendLoginAlertEmail({ email, userName, context, suspicious }) {
  const securityUrl = `${getPublicOrigin()}/dashboard#securityPanel`;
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
        <p style="margin:0 0 8px;font-size:14px;line-height:1.65;color:#40516d">If this was you, no action is needed. If it was not you:</p>
        <ol style="margin:0 0 8px;padding-left:20px;font-size:13px;line-height:1.7;color:#40516d">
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
  const securityUrl = `${getPublicOrigin()}/dashboard#securityPanel`;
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
        <p style="margin:0;font-size:14px;line-height:1.65;color:#40516d">Other sessions have been signed out. If you did not make this change, reset your password immediately and contact support.</p>`,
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
        <p style="margin:0;font-size:14px;line-height:1.65;color:#40516d">If you did not request this deletion, contact support immediately. Some backup and security logs may persist for a limited period as described in the privacy policy.</p>`,
      cta: 'Read the privacy policy',
      ctaUrl: `${getPublicOrigin()}/privacy`,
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
      body: `<div style="white-space:pre-wrap;padding:14px 16px;border:1px solid #dde5f2;border-radius:12px;background:#edf1f8;font-size:13px;line-height:1.65;color:#132347">${escapeHtml(message)}</div>`,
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
      body: '<p style="margin:0;font-size:14px;line-height:1.65;color:#40516d">Please do not send passwords, API keys, private documents or other secrets by email. If your message concerns account security, use the dashboard to reset your password and sign out other sessions.</p>',
      cta: 'Open the help centre',
      ctaUrl: `${getPublicOrigin()}/help`,
      footnote: 'This acknowledgement confirms receipt only; it is not a support ticket number.'
    }),
    text: `Thank you for contacting FutureX Lab. A person will review your message. Do not send passwords or secrets by email. Help: ${getPublicOrigin()}/help`
  });
}

const FEEDBACK_EMAIL_COPY = {
  detection: {
    subject: 'We received your detection feedback',
    title: 'Thank you for checking the verdict.',
    note:
      'A person will review the signals you described. FTE verdicts are not changed automatically, and attaching a report is optional and always consent-based.'
  },
  bug: {
    subject: 'We received your technical problem report',
    title: 'Thank you for reporting the problem.',
    note:
      'A person will review the steps you described. If we need more detail, we will reply to this address without asking for your password.'
  },
  usability: {
    subject: 'We received your usability feedback',
    title: 'Thank you for improving the beta.',
    note:
      'A person will review the interaction you described. Public Beta interfaces are still changing, so specific screens may move.'
  },
  feature: {
    subject: 'We received your feature request',
    title: 'Thank you for the idea.',
    note:
      'A person will review the request. A feature request is not a commitment to build or a schedule estimate.'
  },
  other: {
    subject: 'We received your FutureX Lab feedback',
    title: 'Thank you for the feedback.',
    note:
      'A person will review your message. We do not send private analysis content to external AI providers.'
  }
};

export async function sendFeedbackAcknowledgement({ email, name, category = 'other' }) {
  const copy = FEEDBACK_EMAIL_COPY[category] || FEEDBACK_EMAIL_COPY.other;
  const helpUrl = `${getPublicOrigin()}/help#feedback`;
  return deliver({
    from: fromAddress(),
    to: email,
    subject: `${copy.subject} · FutureX Lab`,
    html: layout({
      title: copy.title,
      intro: `Hi ${escapeHtml(name || 'there')}, your feedback was recorded. ${copy.note}`,
      body: `<p style="margin:0;font-size:13px;line-height:1.65;color:#40516d">You can review what feedback means and how it is handled in the <a href="${helpUrl}" style="color:#244bc5">help centre</a>. This acknowledgement does not include or repeat your private report text.</p>`,
      cta: 'Read the feedback guide',
      ctaUrl: helpUrl,
      footnote:
        'You received this because you submitted feedback while signed in to FutureX Lab. Feedback acknowledgements are transactional and are not marketing.'
    }),
    text: `Thank you for your FutureX Lab feedback. ${copy.note}\n\nFeedback guide: ${helpUrl}`
  });
}

export async function sendFounderSummaryEmail({ to, summary }) {
  const adminUrl = `${getPublicOrigin()}/admin`;
  const accounts = summary.accounts || {};
  const analyses = summary.analyses || {};
  const feedback = summary.feedback || {};
  const security = summary.security || {};
  const events = summary.events || {};
  const storage = summary.storage || {};
  const row = (label, value) =>
    `<tr><td style="padding:7px 0;border-bottom:1px solid #e1e8f3;font-size:12px;color:#4b5e7c">${escapeHtml(
      label
    )}</td><td style="padding:7px 0;border-bottom:1px solid #e1e8f3;font-size:12px;font-weight:700;text-align:right;color:#132347">${escapeHtml(
      String(value)
    )}</td></tr>`;
  const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0">
      ${row('Total accounts', accounts.total ?? 0)}
      ${row('New accounts · 24h', accounts.new24h ?? 0)}
      ${row('Active accounts · 24h', accounts.active24h ?? 0)}
      ${row('Analyses · 24h', analyses.last24h ?? 0)}
      ${row('Analyses · total', analyses.total ?? 0)}
      ${row('Open feedback', feedback.open ?? 0)}
      ${row('Urgent open feedback', feedback.urgent ?? 0)}
      ${row('New feedback · 24h', feedback.new24h ?? 0)}
      ${row('Average rating', feedback.averageRating == null ? 'No ratings' : `${feedback.averageRating}/5`)}
      ${row('Suspicious sign-ins · 24h', security.suspicious24h ?? 0)}
      ${row('Consented events · 24h', events.last24h ?? 0)}
      ${row('Storage', `${storage.driver || 'unknown'} · ${storage.ok ? 'healthy' : 'degraded'}`)}
    </table>`;
  const plain = [
    `FutureX Lab founder summary · ${summary.date || new Date().toISOString().slice(0, 10)}`,
    `Accounts: ${accounts.total ?? 0} total · ${accounts.new24h ?? 0} new · ${accounts.active24h ?? 0} active (24h)`,
    `Analyses: ${analyses.last24h ?? 0} in 24h · ${analyses.total ?? 0} total`,
    `Feedback: ${feedback.open ?? 0} open · ${feedback.urgent ?? 0} urgent · ${feedback.new24h ?? 0} new (24h)`,
    `Security: ${security.suspicious24h ?? 0} suspicious sign-ins (24h)`,
    `Events: ${events.last24h ?? 0} consented events (24h)`,
    `Storage: ${storage.driver || 'unknown'} · ${storage.ok ? 'healthy' : 'degraded'}`,
    `Open the command center: ${adminUrl}`
  ].join('\n');
  return deliver({
    from: fromAddress(),
    to,
    subject: `FutureX Lab founder summary · ${summary.date || new Date().toISOString().slice(0, 10)}`,
    html: layout({
      title: 'The lab at a glance.',
      intro:
        'A daily aggregate of product activity. This summary contains counts only: no raw IP addresses, report text, email addresses or precise locations.',
      body,
      cta: 'Open the founder command center',
      ctaUrl: adminUrl,
      footnote:
        'Optional founder summary. Disable FOUNDER_SUMMARY_EMAILS or remove the scheduled job to stop it.'
    }),
    text: plain
  });
}

export { supportAddress };
