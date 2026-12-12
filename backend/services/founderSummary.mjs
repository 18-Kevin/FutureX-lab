import {
  getAllUsers,
  getAllAnalysesAdmin,
  getAllEvents,
  getAllFeedback,
  getAllSecurityEvents,
  healthCheck,
  storageDriver
} from '../config/database.mjs';
import { normalizeCategory, normalizePriority, normalizeStatus } from '../config/feedback.mjs';

const DAY = 24 * 60 * 60 * 1000;

function since(days) {
  return Date.now() - days * DAY;
}

function timestamp(value) {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

// Aggregate-only snapshot for the optional founder summary. It deliberately
// excludes account identifiers, report text, IP addresses and precise location.
export async function buildFounderSummary() {
  const [users, analyses, events, feedback, securityEvents] = await Promise.all([
    getAllUsers(),
    getAllAnalysesAdmin(),
    getAllEvents(),
    getAllFeedback(),
    getAllSecurityEvents()
  ]);

  const last24 = since(1);
  const rated = feedback.filter((item) => Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5);
  const openFeedback = feedback.filter((item) => normalizeStatus(item.status) !== 'resolved');
  const urgentFeedback = openFeedback.filter(
    (item) =>
      normalizePriority(item.priority, normalizeCategory(item.category || item.topic)) === 'urgent'
  );

  let storage;
  const started = Date.now();
  try {
    const result = await healthCheck();
    storage = {
      driver: result.driver || storageDriver(),
      ok: Boolean(result.ok),
      latencyMs: Date.now() - started
    };
  } catch {
    storage = { driver: storageDriver(), ok: false, latencyMs: Date.now() - started };
  }

  return {
    date: new Date().toISOString().slice(0, 10),
    generatedAt: new Date().toISOString(),
    accounts: {
      total: users.length,
      verified: users.filter((user) => user.isVerified).length,
      new24h: users.filter((user) => timestamp(user.createdAt) >= last24).length,
      active24h: users.filter((user) => timestamp(user.stats?.lastSeenAt) >= last24).length
    },
    analyses: {
      total: analyses.length,
      last24h: analyses.filter((item) => timestamp(item.createdAt) >= last24).length
    },
    feedback: {
      total: feedback.length,
      open: openFeedback.length,
      urgent: urgentFeedback.length,
      new24h: feedback.filter((item) => timestamp(item.createdAt) >= last24).length,
      averageRating: rated.length
        ? Math.round((rated.reduce((sum, item) => sum + Number(item.rating), 0) / rated.length) * 10) / 10
        : null
    },
    security: {
      suspicious24h: securityEvents.filter(
        (entry) => entry.type === 'suspicious-login' && timestamp(entry.at) >= last24
      ).length
    },
    events: {
      last24h: events.filter((entry) => timestamp(entry.at) >= last24).length
    },
    storage
  };
}
