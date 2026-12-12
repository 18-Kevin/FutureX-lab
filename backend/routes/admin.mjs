import express from 'express';
import {
  getAllUsers,
  getAllAnalysesAdmin,
  getAllEvents,
  getAllFeedback,
  getAllSecurityEvents,
  getAllNotifications,
  getAllExtensionTokens,
  getConsent,
  healthCheck,
  listUsers,
  listFeedback,
  listAdminAudit,
  updateFeedback,
  updateUser,
  recordAdminAudit,
  pruneRetention,
  storageDriver
} from '../config/database.mjs';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_PRIORITIES,
  FEEDBACK_STATUSES,
  isFeedbackCategory,
  isFeedbackPriority,
  isFeedbackStatus,
  normalizeCategory,
  normalizePriority,
  normalizeStatus
} from '../config/feedback.mjs';
import { authenticateToken, requireAdmin } from '../middleware/auth.mjs';
import { aiStatus } from '../config/ai.mjs';
import { emailConfigured, sendFounderSummaryEmail } from '../config/email.mjs';
import { isAdminUser, adminEmails } from '../config/admin.mjs';
import { buildFounderSummary } from '../services/founderSummary.mjs';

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
    const [users, analyses, events, feedback, securityEvents, notifications, extensionTokens, audit] =
      await Promise.all([
        getAllUsers(),
        getAllAnalysesAdmin(),
        getAllEvents(),
        getAllFeedback(),
        getAllSecurityEvents(),
        getAllNotifications(),
        getAllExtensionTokens(),
        listAdminAudit(15)
      ]);

    const now = Date.now();
    const lastHour = now - 60 * 60 * 1000;
    const lastDay = daysAgo(1);
    const last7 = daysAgo(7);
    const last30 = daysAgo(30);
    const eventWindow = events.filter((entry) => new Date(entry.at).getTime() >= last30);
    const analysesWindow = analyses.filter((entry) => new Date(entry.createdAt).getTime() >= last30);
    const securityWindow = securityEvents.filter((entry) => new Date(entry.at).getTime() >= last30);
    const notificationWindow = notifications.filter(
      (entry) => new Date(entry.at).getTime() >= last30
    );

    const verified = users.filter((user) => user.isVerified).length;
    const admins = users.filter((user) => isAdminUser(user)).length;
    const suspended = users.filter((user) => user.status === 'suspended').length;
    const newUsers = users.filter((user) => new Date(user.createdAt).getTime() >= last30).length;
    const newUsers7 = users.filter((user) => new Date(user.createdAt).getTime() >= last7).length;
    const newUsers24 = users.filter((user) => new Date(user.createdAt).getTime() >= lastDay).length;
    const activeUsers = users.filter(
      (user) => user.stats?.lastSeenAt && new Date(user.stats.lastSeenAt).getTime() >= last30
    ).length;
    const activeUsers7 = users.filter(
      (user) => user.stats?.lastSeenAt && new Date(user.stats.lastSeenAt).getTime() >= last7
    ).length;
    const activeUsers24 = users.filter(
      (user) => user.stats?.lastSeenAt && new Date(user.stats.lastSeenAt).getTime() >= lastDay
    ).length;
    const neverSignedIn = users.filter((user) => !user.stats?.lastLoginAt).length;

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
    const analysts30 = new Set(
      analysesWindow.map((item) => item.userId).filter(Boolean)
    ).size;

    const eventCounts = new Map();
    const pathCounts = new Map();
    const countryCounts = new Map();
    const countryPaths = new Map();
    const deviceCounts = new Map();
    const errorPaths = new Map();
    const errorNames = new Map();
    for (const event of eventWindow) {
      eventCounts.set(event.event, (eventCounts.get(event.event) || 0) + 1);
      if (event.path) pathCounts.set(event.path, (pathCounts.get(event.path) || 0) + 1);
      const country = event.country || 'Unknown';
      countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
      if (event.path) {
        if (!countryPaths.has(country)) countryPaths.set(country, new Map());
        const paths = countryPaths.get(country);
        paths.set(event.path, (paths.get(event.path) || 0) + 1);
      }
      const device = event.device || 'unknown';
      deviceCounts.set(device, (deviceCounts.get(device) || 0) + 1);
      if (/error|exception|failed|crash/i.test(event.event || '')) {
        errorNames.set(event.event, (errorNames.get(event.event) || 0) + 1);
        if (event.path) errorPaths.set(event.path, (errorPaths.get(event.path) || 0) + 1);
      }
    }

    const signInCountries = new Map();
    const signInPlatforms = new Map();
    for (const user of users) {
      const lastLogin = user.security?.lastLogin;
      if (lastLogin?.country) {
        signInCountries.set(lastLogin.country, (signInCountries.get(lastLogin.country) || 0) + 1);
      }
      const platform = lastLogin?.device?.os;
      if (platform) signInPlatforms.set(platform, (signInPlatforms.get(platform) || 0) + 1);
    }

    const latestSignIns = users
      .map((user) => user.stats?.lastLoginAt)
      .filter(Boolean)
      .map((value) => ({ at: value }));
    const suspiciousWindow = securityWindow.filter((entry) => entry.type === 'suspicious-login');

    const growthDaily = bucketByDay(users, 'createdAt', 30);
    const preWindowUsers = users.filter(
      (user) => new Date(user.createdAt).getTime() < last30
    ).length;
    let runningUsers = preWindowUsers;
    const growthCumulative = growthDaily.map((item) => {
      runningUsers += item.count;
      return { date: item.date, count: runningUsers };
    });

    const notificationKinds = new Map();
    for (const entry of notificationWindow) {
      const kind = entry.kind || 'other';
      notificationKinds.set(kind, (notificationKinds.get(kind) || 0) + 1);
    }
    const lastNotification = notifications
      .slice()
      .sort((a, b) => new Date(b.at) - new Date(a.at))[0];

    const feedbackStatusCounts = { open: 0, in_progress: 0, resolved: 0 };
    const feedbackCategoryCounts = new Map();
    const feedbackPriorityCounts = new Map();
    for (const item of feedback) {
      const status = normalizeStatus(item.status);
      feedbackStatusCounts[status] += 1;
      const category = normalizeCategory(item.category || item.topic);
      feedbackCategoryCounts.set(category, (feedbackCategoryCounts.get(category) || 0) + 1);
      const priority = normalizePriority(item.priority, category);
      feedbackPriorityCounts.set(priority, (feedbackPriorityCounts.get(priority) || 0) + 1);
    }
    const openFeedback = feedback.filter((item) => normalizeStatus(item.status) !== 'resolved');
    const rated = feedback.filter((item) => Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5);
    const avgRating = rated.length
      ? Math.round((rated.reduce((sum, item) => sum + Number(item.rating), 0) / rated.length) * 10) / 10
      : null;

    const activeExtensionTokens = extensionTokens.filter((entry) => !entry.revokedAt);
    const activeExtensionTokens30 = activeExtensionTokens.filter(
      (entry) => entry.lastUsedAt && new Date(entry.lastUsedAt).getTime() >= last30
    );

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
    const storageStarted = Date.now();
    let storage;
    try {
      const result = await healthCheck();
      storage = { ok: result.ok, driver: result.driver || storageDriver(), latencyMs: Date.now() - storageStarted };
    } catch {
      storage = { ok: false, driver: storageDriver(), latencyMs: Date.now() - storageStarted };
    }

    const eventsLastHour = events.filter((entry) => new Date(entry.at).getTime() >= lastHour);
    const eventsLast24Hours = events.filter((entry) => new Date(entry.at).getTime() >= lastDay);
    const analysesLast24Hours = analyses.filter(
      (entry) => new Date(entry.createdAt).getTime() >= lastDay
    );
    const recentEvents = events
      .slice()
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, 10)
      .map((entry) => ({
        event: entry.event,
        path: entry.path,
        country: entry.country || 'Unknown',
        device: entry.device || 'unknown',
        at: entry.at
      }));
    const recentErrors = eventWindow
      .filter((entry) => /error|exception|failed|crash/i.test(entry.event || ''))
      .slice()
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, 6)
      .map((entry) => ({
        event: entry.event,
        path: entry.path,
        device: entry.device || 'unknown',
        at: entry.at
      }));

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
      live: {
        windowMinutes: 60,
        eventsLastHour: eventsLastHour.length,
        eventsLast24Hours: eventsLast24Hours.length,
        analysesLast24Hours: analysesLast24Hours.length,
        signupsLast24Hours: newUsers24,
        activeAccountsLast24Hours: activeUsers24,
        recentEvents
      },
      users: {
        total: users.length,
        verified,
        unverified: users.length - verified,
        verifiedRate: users.length ? Math.round((verified / users.length) * 100) : null,
        admins,
        suspended,
        neverSignedIn,
        newLast24Hours: newUsers24,
        newLast7Days: newUsers7,
        newLast30Days: newUsers,
        activeLast24Hours: activeUsers24,
        activeLast7Days: activeUsers7,
        activeLast30Days: activeUsers,
        growth: bucketByDay(users, 'createdAt', 14),
        growthDaily,
        growthCumulative
      },
      auth: {
        totalSignInsRecorded: users.reduce(
          (sum, user) => sum + Number(user.stats?.loginCount || 0),
          0
        ),
        signedInLast24Hours: users.filter(
          (user) => user.stats?.lastLoginAt && new Date(user.stats.lastLoginAt).getTime() >= lastDay
        ).length,
        signedInLast7Days: users.filter(
          (user) => user.stats?.lastLoginAt && new Date(user.stats.lastLoginAt).getTime() >= last7
        ).length,
        signedInLast30Days: users.filter(
          (user) => user.stats?.lastLoginAt && new Date(user.stats.lastLoginAt).getTime() >= last30
        ).length,
        latestSignInsDaily: bucketByDay(latestSignIns, 'at', 30),
        suspiciousLoginsLast30Days: suspiciousWindow.length,
        suspiciousLoginsTotal: securityEvents.filter(
          (entry) => entry.type === 'suspicious-login'
        ).length,
        recentSuspicious: suspiciousWindow
          .slice()
          .sort((a, b) => new Date(b.at) - new Date(a.at))
          .slice(0, 6)
          .map((entry) => ({
            at: entry.at,
            country: entry.country || 'Unknown',
            device: entry.device || 'Unknown device'
          })),
        sessionModel:
          'Signed HTTP-only cookie sessions; individual server-side session inventory is not retained.',
        activeExtensionTokens: activeExtensionTokens.length,
        activeExtensionTokensLast30Days: activeExtensionTokens30.length
      },
      analyses: {
        total: analyses.length,
        last24Hours: analysesLast24Hours.length,
        last30Days: analysesWindow.length,
        activeAnalystsLast30Days: analysts30,
        byType,
        byTool: byType,
        averageScore: scored.length
          ? Math.round(scored.reduce((sum, item) => sum + Number(item.score), 0) / scored.length)
          : null,
        averageDurationMs: durations.length
          ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
          : null,
        p95DurationMs: percentile(durations, 95),
        daily: bucketByDay(analyses, 'createdAt', 14),
        daily30: bucketByDay(analyses, 'createdAt', 30)
      },
      events: {
        consentBased: true,
        last30Days: eventWindow.length,
        byEvent: topEntries(eventCounts),
        byPath: topEntries(pathCounts),
        byCountry: topEntries(countryCounts),
        byDevice: topEntries(deviceCounts),
        daily: bucketByDay(eventWindow, 'at', 14),
        daily30: bucketByDay(eventWindow, 'at', 30)
      },
      geography: {
        consentBased: true,
        precision: 'Country only, from consent-gated analytics or the last sign-in record.',
        countries: topEntries(countryCounts, 16).map((entry) => ({
          ...entry,
          topPaths: topEntries(countryPaths.get(entry.label) || new Map(), 4)
        })),
        eventsByCountry: topEntries(countryCounts, 16),
        accountsByCountry: topEntries(signInCountries, 16)
      },
      devices: {
        eventsByType: topEntries(deviceCounts),
        accountsByPlatform: topEntries(signInPlatforms)
      },
      errors: {
        clientLast30Days: Array.from(errorNames.values()).reduce((sum, value) => sum + value, 0),
        byEvent: topEntries(errorNames),
        byPath: topEntries(errorPaths),
        recent: recentErrors
      },
      feedback: {
        total: feedback.length,
        open: openFeedback.length,
        statuses: feedbackStatusCounts,
        urgentOpen: feedback.filter(
          (item) =>
            normalizeStatus(item.status) !== 'resolved' &&
            normalizePriority(item.priority, normalizeCategory(item.category || item.topic)) === 'urgent'
        ).length,
        attachedReports: feedback.filter((item) => item.consentToAttach && item.analysisId).length,
        averageRating: avgRating,
        byCategory: topEntries(feedbackCategoryCounts, FEEDBACK_CATEGORIES.length),
        byPriority: topEntries(feedbackPriorityCounts, FEEDBACK_PRIORITIES.length),
        recent: feedback
          .slice()
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, 8)
          .map((item) => ({
            id: item.id,
            name: item.name || 'Anonymous',
            email: item.email || '',
            topic: item.topic,
            category: normalizeCategory(item.category || item.topic),
            priority: normalizePriority(item.priority, normalizeCategory(item.category || item.topic)),
            message: item.message,
            rating: item.rating,
            status: normalizeStatus(item.status),
            hasAttachment: Boolean(item.consentToAttach && item.analysisId),
            createdAt: item.createdAt
          }))
      },
      emails: {
        configured: emailConfigured(),
        loggedDeliveryEventsLast30Days: notificationWindow.length,
        byKind: topEntries(notificationKinds),
        lastLoggedAt: lastNotification?.at || null,
        trackingNote:
          'Delivery log covers security alerts, password-change notices and support acknowledgements. Verification and reset sends are not yet logged; see the documented contract.'
      },
      infrastructure: {
        storage,
        uptimeSeconds: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        node: process.version,
        emailConfigured: emailConfigured(),
        aiConfigured: ai.configured,
        adminEmailsConfigured: adminEmails().size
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
      audit: audit.map((entry) => ({
        id: entry.id,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        at: entry.at
      })),
      privacyNote:
        'Aggregates only. Analytics are consent-gated and stored without raw IP addresses, precise location, passwords, tokens, uploaded files or raw analysis inputs. Geography is country-level at most. Report text is visible only when a signed-in beta tester explicitly attaches an owned report to feedback.'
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
    const rawStatus = String(req.query.status || 'all');
    const status = rawStatus === 'all' ? 'all' : normalizeStatus(rawStatus);
    const category = FEEDBACK_CATEGORIES.includes(String(req.query.category))
      ? String(req.query.category)
      : 'all';
    const priority = FEEDBACK_PRIORITIES.includes(String(req.query.priority))
      ? String(req.query.priority)
      : 'all';
    const query = String(req.query.query || '').trim().slice(0, 120);
    const items = await listFeedback({
      status,
      category,
      priority,
      query,
      limit: Number(req.query.limit) || 100
    });
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.view_feedback',
      targetType: 'feedback',
      targetId: [status, category, priority].join(':'),
      details: { returned: items.length, query }
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      items,
      filters: {
        status,
        category,
        priority,
        query,
        categories: FEEDBACK_CATEGORIES,
        priorities: FEEDBACK_PRIORITIES,
        statuses: FEEDBACK_STATUSES
      }
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/feedback/:id', async (req, res, next) => {
  try {
    const updates = {};
    if ('status' in (req.body || {})) {
      if (!isFeedbackStatus(req.body.status)) {
        return res.status(400).json({ error: 'Unsupported feedback status.' });
      }
      updates.status = normalizeStatus(req.body.status);
    }
    if ('category' in (req.body || {})) {
      if (!isFeedbackCategory(req.body.category)) {
        return res.status(400).json({ error: 'Unsupported feedback category.' });
      }
      updates.category = normalizeCategory(req.body.category);
    }
    if ('priority' in (req.body || {})) {
      if (!isFeedbackPriority(req.body.priority)) {
        return res.status(400).json({ error: 'Unsupported feedback priority.' });
      }
      updates.priority = normalizePriority(req.body.priority);
    }
    if ('resolution' in (req.body || {})) {
      updates.resolution = String(req.body.resolution || '').slice(0, 2000);
    }

    if (!Object.keys(updates).length) {
      return res.status(400).json({ error: 'No supported feedback changes were supplied.' });
    }

    const updated = await updateFeedback(String(req.params.id || ''), updates);
    if (!updated) return res.status(404).json({ error: 'Feedback entry not found.' });
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.update_feedback',
      targetType: 'feedback',
      targetId: updated.id,
      details: {
        status: updated.status,
        category: updated.category,
        priority: updated.priority,
        hasResolution: Boolean(updated.resolution)
      }
    });
    res.json({
      message: 'Feedback updated.',
      item: {
        id: updated.id,
        status: normalizeStatus(updated.status),
        category: normalizeCategory(updated.category || updated.topic),
        priority: normalizePriority(updated.priority, normalizeCategory(updated.category || updated.topic)),
        resolution: updated.resolution || '',
        resolvedAt: updated.resolvedAt || null
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get('/summary', async (req, res, next) => {
  try {
    const summary = await buildFounderSummary();
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.view_summary',
      targetType: 'dashboard',
      targetId: 'founder-summary',
      details: { date: summary.date }
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ summary });
  } catch (error) {
    next(error);
  }
});

router.post('/summary/email', async (req, res, next) => {
  try {
    if (!emailConfigured()) {
      return res.status(503).json({ error: 'Email delivery is not configured on this deployment.' });
    }
    const recipients = [
      ...new Set(
        String(process.env.FOUNDER_SUMMARY_EMAILS || '')
          .split(',')
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email.includes('@'))
      )
    ];
    const fallback = [...adminEmails()];
    const to = recipients.length ? recipients : fallback;
    if (!to.length) {
      return res.status(400).json({
        error: 'Set FOUNDER_SUMMARY_EMAILS or ADMIN_EMAILS before sending a founder summary.'
      });
    }

    const summary = await buildFounderSummary();
    const results = await Promise.allSettled(
      to.map((email) => sendFounderSummaryEmail({ to: email, summary }))
    );
    const sent = results.filter(
      (result) => result.status === 'fulfilled' && result.value?.sent
    ).length;
    await recordAdminAudit({
      adminId: req.user._id,
      action: 'admin.send_summary',
      targetType: 'dashboard',
      targetId: 'founder-summary',
      details: { date: summary.date, recipients: to.length, sent }
    });
    res.json({ message: 'Founder summary processed.', date: summary.date, recipients: to.length, sent });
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
