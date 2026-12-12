#!/usr/bin/env node
/*
 * Optional aggregate founder summary.
 *
 * Usage:
 *   node scripts/founder-summary.mjs --dry-run
 *   node scripts/founder-summary.mjs
 *   node scripts/founder-summary.mjs --to=founder@example.com
 *
 * Recipients default to FOUNDER_SUMMARY_EMAILS, then ADMIN_EMAILS. The summary
 * contains aggregate counts only: no account identifiers, report text, IP
 * addresses or precise locations. Run it from a trusted scheduled job.
 */
import {
  connectDB,
  disconnectDB
} from '../config/database.mjs';
import { adminEmails } from '../config/admin.mjs';
import {
  emailConfigured,
  initEmailService,
  sendFounderSummaryEmail
} from '../config/email.mjs';
import { buildFounderSummary } from '../services/founderSummary.mjs';

function argument(name) {
  const prefix = `--${name}=`;
  const match = process.argv.find((value) => value.startsWith(prefix));
  return match ? match.slice(prefix.length) : '';
}

function recipients() {
  const explicit = argument('to')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
  if (explicit.length) return [...new Set(explicit)];
  const configured = String(process.env.FOUNDER_SUMMARY_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
  return configured.length ? [...new Set(configured)] : [...adminEmails()];
}

async function main() {
  await connectDB();
  try {
    const summary = await buildFounderSummary();
    const dryRun = process.argv.includes('--dry-run');
    const to = recipients();
    console.log(
      JSON.stringify(
        {
          date: summary.date,
          accounts: summary.accounts,
          analyses: summary.analyses,
          feedback: summary.feedback,
          security: summary.security,
          events: summary.events,
          storage: summary.storage,
          recipients: to.length,
          dryRun
        },
        null,
        2
      )
    );

    if (dryRun) return;
    if (!to.length) {
      console.log('No recipients configured. Set FOUNDER_SUMMARY_EMAILS or ADMIN_EMAILS.');
      return;
    }
    if (!emailConfigured()) {
      console.log('Email delivery is not configured; nothing sent.');
      return;
    }

    initEmailService();
    let sent = 0;
    for (const email of to) {
      const result = await sendFounderSummaryEmail({ to: email, summary });
      if (result?.sent) sent += 1;
    }
    console.log(`Founder summary sent to ${sent}/${to.length} recipient(s).`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error('Founder summary failed:', error?.code || error?.name || 'unknown-error');
  process.exitCode = 1;
});
