import express from 'express';
import {
  getAllUsers,
  getAllAnalysesAdmin,
  getAllEvents,
  getAllFeedback,
  getConsent,
  listUsers,
  listFeedback,
  listAdminAudit,
  updateFeedbackStatus,
  updateUser,
  recordAdminAudit,
  pruneRetention
} from '../config/database.mjs';
import { authenticateToken, requireAdmin } from '../middleware/auth.mjs';
import { aiStatus } from '../config/ai.mjs';
import { emailConfigured } from '../config/email.mjs';
import { isAdminUser, adminEmails } from '../config/admin.mjs';

const router = express.Router();

const DAY = 24 * 60 * 60 * 1000;

function dayKey(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function daysAgo(days) {
  return Date.now() - days * DAY;
}

function topEntries(map, limit = 8) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function bucketByDay(items, dateField, days = 14) {
  const buckets = new Map();
  for (let i = days - 1; i >= 0; i -= 1) {
    buckets.set(dayKey(Date.now() - i * DAY), 0);
  }
  for (const item of items) {
    const key = dayKey(item[dateField]);
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  }
  return [...buckets.entries()].map(([date, count]) => ({ date, count }));
}

router.use(authenticateToken, requireAdmin);

router.get('/overview', async (req, res, next) => {
  try {
    const [users, analyses, events, feedback, audit] = await Promise.all([
      getAllUsers(),
      getAllAnalysesAdmin(),
      getAllEvents(),
      getAllFeedback(),
      listAdminAudit(15)
    ]);

    const now = Date.now();
    const last30 = daysAgo(30);
    const eventWindow = events.filter((entry) => new Date(entry.at).getTime() >= last30);
    const analysesWindow = analyses.filter((entry) => new Date(entry.createdAt).getTime() >= last30);

    const verified = users.filter((user) => user.isVerified).length;
    const admins = users.filter((user) => isAdminUser(user)).length;
    const suspended = users.filter((user) => user.status === 'suspended').length;
    const newUsers = users.filter((user) => new Date(user.createdAt).getTime() >= last30).length;
    const activeUsers = users.filter(
      (user) => user.stats?.lastSeenAt && new Date(user.stats.lastSeenAt).getTime() >= last30
    ).length;

    const byType = {};
    for (const item of analyses) byType[item.type] = (byType[item.type] || 0) + 1;

    const scored = analyses.filter((item) => Number.isFinite(Number(item.score)));
    const durations = analysesWindow
      .map((item) => Number(item.metrics?.durationMs))
      .filter((value) => Number.isFinite(value) && value >= 0);
    const aiAnalyses = analyses.filter((item) => item.ai?.provider);
    const aiUnavailable = analyses.filter((item) => item.ai?.unavailable).length;
    const aiByProvider = new Map();
    for (const item of aiAnalyses) {
      const key = `${item.ai.provider} / ${item.ai.model || 'unknown'}`;
      aiByProvider.set(key, (aiByProvider.get(key) || 0) + 1);
    }

    const eventCounts = new Map();
    const pathCounts = new Map();
    const countryCounts = new Map();
    const deviceCounts = new Map();
    for (const event of eventWindow) {
      eventCounts.set(event.event, (eventCounts.get(event.event) || 0) + 1);
      if (event.path) pathCounts.set(event.path, (pathCounts.get(event.path) || 0) + 1);
      const country = event.country || 'Unknown';
      countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
      const device = event.device || 'unknown';
      deviceCounts.set(device, (deviceCounts.get(device) || 0) + 1);
    }

    const openFeedback = feedback.filter((item) => item.status !== 'closed');
    const rated = feedback.filter((item) => Number.isFinite(Number(item.rating)));
    const avgRating = rated.length
      ? Math.round((rated.reduce((sum, item) => sum + Number(item.rating), 0) / rated.length) * 10) / 10
      : null;

    const retention = {
      unverifiedOver30Days: users.filter(
        (user) => !user.isVerified && new Date(user.createdAt).getTime() < last30
      ).length,
      analysesOlderThan180Days: analyses.filter(
        (item) => new Date(item.createdAt).getTime() < daysAgo(180)
      ).length,
      analysesOlderThan365Days: analyses.filter(
        (item) => new Date(item.createdAt).getTime() < daysAgo(365)
      ).length,
      eventsStored: events.length,
      feedbackStored: feedback.length,
      eventRetentionDays: 90,
      analysisRetentionDays: Math.max(
        30,
        parseInt(process.env.ANALYSIS_RETENTION_DAYS, 10) || 365
      )
    };

    const ai = aiStatus();

    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.view_overview',
      targetType: 'dashboard',
      targetId: 'overview',
      details: { users: users.length, analyses: analyses.length }
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      generatedAt: new Date().toISOString(),
      users: {
        total: users.length,
        verified,
        unverified: users.length - verified,
        admins,
        suspended,
        newLast30Days: newUsers,
        activeLast30Days: activeUsers,
        growth: bucketByDay(users, 'createdAt', 14)
      },
      analyses: {
        total: analyses.length,
        last30Days: analysesWindow.length,
        byType,
        averageScore: scored.length
          ? Math.round(scored.reduce((sum, item) => sum + Number(item.score), 0) / scored.length)
          : null,
        averageDurationMs: durations.length
          ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
          : null,
        p95DurationMs: percentile(durations, 95),
        daily: bucketByDay(analyses, 'createdAt', 14)
      },
      events: {
        consentBased: true,
        last30Days: eventWindow.length,
        byEvent: topEntries(eventCounts),
        byPath: topEntries(pathCounts),
        byCountry: topEntries(countryCounts),
        byDevice: topEntries(deviceCounts),
        daily: bucketByDay(eventWindow, 'at', 14)
      },
      ai: {
        configured: ai.configured,
        preferred: ai.preferred,
        model: ai.preferred ? ai.models[ai.preferred] : null,
        explainedAnalyses: aiAnalyses.length,
        unavailableAnalyses: aiUnavailable,
        byProvider: topEntries(aiByProvider)
      },
      retention,
      performance: {
        uptimeSeconds: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        node: process.version,
        emailConfigured: emailConfigured(),
        adminEmailsConfigured: adminEmails().size
      },
      feedback: {
        total: feedback.length,
        open: openFeedback.length,
        averageRating: avgRating,
        recent: feedback
          .slice()
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, 8)
          .map((item) => ({
            id: item.id,
            name: item.name || 'Anonymous',
            email: item.email || '',
            topic: item.topic,
            message: item.message,
            rating: item.rating,
            status: item.status,
            createdAt: item.createdAt
          }))
      },
      audit: audit.map((entry) => ({
        id: entry.id,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        at: entry.at
      })),
      privacyNote:
        'Aggregates only. Analytics are consent-gated and stored without raw IP addresses, precise location, passwords, tokens, uploaded files or raw analysis inputs.'
    });
  } catch (error) {
    next(error);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const result = await listUsers({
      query: String(req.query.query || '').slice(0, 80),
      limit: Number(req.query.limit) || 50,
      offset: Number(req.query.offset) || 0
    });
    const authenticated = await Promise.all(
      result.items.map(async (user) => {
        const consent = await getConsent(user.id);
        return { ...user, analyticsConsent: Boolean(consent?.analytics) };
      })
    );
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.view_users',
      targetType: 'dashboard',
      targetId: 'users',
      details: {
        query: String(req.query.query || '').slice(0, 80),
        returned: authenticated.length,
        total: result.total
      }
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...result, items: authenticated });
  } catch (error) {
    next(error);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    const targetId = String(req.params.id || '');
    if (targetId === req.user._id) {
      return res.status(400).json({ error: 'You cannot change your own role or account status.' });
    }

    const users = await getAllUsers();
    const target = users.find((user) => user._id === targetId);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const updates = {};
    if (req.body?.status === 'active' || req.body?.status === 'suspended') {
      updates.status = req.body.status;
    }
    if (req.body?.role === 'admin' || req.body?.role === 'user') {
      if (process.env.ADMIN_ALLOW_ROLE_CHANGES === 'false') {
        return res.status(403).json({ error: 'Role changes are disabled for this deployment.' });
      }
      updates.role = req.body.role;
    }

    if (!Object.keys(updates).length) {
      return res.status(400).json({ error: 'No supported account changes were supplied.' });
    }

    const updated = await updateUser(targetId, updates);
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.update_user',
      targetType: 'user',
      targetId,
      details: updates
    });
    res.json({
      message: 'Account updated.',
      user: {
        id: updated._id,
        name: updated.name,
        email: updated.email,
        role: isAdminUser(updated) ? 'admin' : 'user',
        status: updated.status
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get('/feedback', async (req, res, next) => {
  try {
    const status = ['open', 'closed'].includes(String(req.query.status))
      ? String(req.query.status)
      : 'all';
    const items = await listFeedback({ status, limit: Number(req.query.limit) || 100 });
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.view_feedback',
      targetType: 'feedback',
      targetId: status,
      details: { returned: items.length }
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

router.patch('/feedback/:id', async (req, res, next) => {
  try {
    const status = req.body?.status === 'closed' ? 'closed' : 'open';
    const updated = await updateFeedbackStatus(String(req.params.id || ''), status);
    if (!updated) return res.status(404).json({ error: 'Feedback entry not found.' });
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.update_feedback',
      targetType: 'feedback',
      targetId: updated.id,
      details: { status }
    });
    res.json({ message: 'Feedback status updated.', status });
  } catch (error) {
    next(error);
  }
});

router.get('/audit', async (req, res, next) => {
  try {
    const items = await listAdminAudit(Number(req.query.limit) || 200);
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.view_audit',
      targetType: 'system',
      targetId: 'audit',
      details: { returned: items.length }
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

router.post('/retention/run', async (req, res, next) => {
  try {
    const result = await pruneRetention();
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.run_retention',
      targetType: 'system',
      targetId: 'retention',
      details: result
    });
    res.json({ message: 'Retention pass completed.', removed: result });
  } catch (error) {
    next(error);
  }
});

export default router;
