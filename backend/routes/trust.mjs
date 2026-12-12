import express from 'express';
import {
  getConsent,
  saveConsent,
  recordEvent,
  createFeedback,
  getAnalysis,
  recordActivity
} from '../config/database.mjs';
import { normalizeCategory } from '../config/feedback.mjs';
import { authenticateToken, optionalAuth } from '../middleware/auth.mjs';
import {
  eventLimiter,
  contactLimiter,
  analysisLimiter
} from '../middleware/rateLimiter.mjs';
import { sanitizeEmail, validateEmail } from '../middleware/validation.mjs';
import { deviceSummary } from '../services/security.mjs';
import { notifyContact, notifyFeedbackReceived } from '../services/notifications.mjs';

const router = express.Router();

const EVENT_NAME = /^[a-z0-9_]{1,64}$/;
const TOPICS = new Set(['privacy', 'security', 'analysis', 'billing', 'accessibility', 'other']);
const FEEDBACK_TOPICS = new Set(['analysis', 'feature', 'accuracy', 'interface', 'other']);
const FEEDBACK_CATEGORIES = new Set(['usability', 'feature', 'bug', 'detection', 'other']);

function countryCode(req) {
  const value =
    req.headers['cf-ipcountry'] ||
    req.headers['x-vercel-ip-country'] ||
    req.headers['x-country-code'] ||
    '';
  return String(value).slice(0, 8).toUpperCase() || 'Unknown';
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  const cleanMeta = {};
  let count = 0;
  for (const [key, value] of Object.entries(meta)) {
    if (count >= 8) break;
    if (!/^[a-z0-9_]{1,32}$/i.test(key)) continue;
    if (typeof value === 'string') {
      cleanMeta[key] = value.slice(0, 120);
      count += 1;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      cleanMeta[key] = value;
      count += 1;
    } else if (typeof value === 'boolean') {
      cleanMeta[key] = value;
      count += 1;
    }
  }
  return cleanMeta;
}

router.get('/consent', optionalAuth, async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      authenticated: Boolean(req.user),
      consent: req.user ? await getConsent(req.user._id) : null
    });
  } catch (error) {
    next(error);
  }
});

router.post('/consent', optionalAuth, async (req, res, next) => {
  try {
    const input = req.body || {};
    const consent = {
      analytics: input.analytics === true,
      preferences: input.preferences === true,
      marketing: input.marketing === true,
      version: Number(input.version) || 1
    };

    // Anonymous visitors keep their choice in local storage; only signed-in
    // choices are attached to an account.
    if (!req.user) {
      return res.json({ consent, persisted: false });
    }

    const saved = await saveConsent(req.user._id, consent);
    await recordActivity(req.user._id, 'consent', 'Cookie and storage preferences updated', {
      analytics: saved.analytics,
      preferences: saved.preferences,
      marketing: saved.marketing
    });
    res.json({ consent: saved, persisted: true });
  } catch (error) {
    next(error);
  }
});

router.post('/events', optionalAuth, eventLimiter, async (req, res, next) => {
  try {
    const event = clean(req.body?.event, 64);
    if (!EVENT_NAME.test(event)) return res.status(204).end();

    let allowed = req.cookies?.fx_analytics === '1';
    if (req.user) {
      const stored = await getConsent(req.user._id);
      allowed = Boolean(stored?.analytics);
    }
    if (!allowed) return res.status(204).end();

    const path = clean(req.body?.path, 180);
    await recordEvent({
      userId: req.user?._id || null,
      event,
      path: path.startsWith('/') ? path.split('?')[0] : '/',
      country: countryCode(req),
      device: deviceSummary(req).type,
      meta: sanitizeMeta(req.body?.meta)
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.post('/feedback', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const topic = FEEDBACK_TOPICS.has(req.body?.topic) ? req.body.topic : 'other';
    const requestedCategory = String(req.body?.category || '').trim().toLowerCase();
    const category = FEEDBACK_CATEGORIES.has(requestedCategory)
      ? requestedCategory
      : normalizeCategory(topic);
    const message = clean(req.body?.message, 1200);
    const rating = Number(req.body?.rating);
    const consentToAttach = req.body?.consentToAttach === true;
    const requestedAnalysisId = clean(req.body?.analysisId, 100);

    if (!message && !Number.isFinite(rating)) {
      return res.status(400).json({ error: 'Add a rating or a short comment.' });
    }

    let analysisId = '';
    let analysisContext = null;
    if (consentToAttach && requestedAnalysisId) {
      // Only an owned report can be attached, and the summary is rebuilt from
      // the stored record instead of trusting client-provided analysis text.
      const report = await getAnalysis(req.user._id, requestedAnalysisId);
      if (!report) {
        return res.status(404).json({ error: 'That saved report is unavailable.' });
      }
      analysisId = report.id;
      analysisContext = {
        analysisId: report.id,
        type: clean(report.type, 40),
        title: clean(report.title, 180),
        verdict: clean(report.verdict, 220),
        score: Number.isFinite(Number(report.score)) ? Number(report.score) : null,
        riskLevel: clean(report.scoreLabel, 40) || null,
        createdAt: clean(report.createdAt, 40),
        signals: (Array.isArray(report.signals) ? report.signals : [])
          .slice(0, 5)
          .map((signal) => ({
            title: clean(signal?.title, 160),
            detail: clean(signal?.detail, 300)
          }))
          .filter((signal) => signal.title || signal.detail)
      };
    }

    const feedback = await createFeedback({
      userId: req.user._id,
      name: req.user.name,
      email: req.user.email,
      topic,
      category,
      message,
      rating: Number.isFinite(rating) ? Math.max(1, Math.min(5, Math.round(rating))) : null,
      analysisId,
      analysisContext,
      consentToAttach: consentToAttach && Boolean(analysisId),
      page: clean(req.body?.page, 180)
    });

    await recordActivity(req.user._id, 'feedback', 'Product feedback submitted', {
      feedbackId: feedback.id,
      topic,
      category: feedback.category
    });
    notifyFeedbackReceived({ user: req.user, feedback }).catch(() => {});
    res.status(201).json({
      message: 'Thank you. Your feedback was recorded.',
      id: feedback.id,
      category: feedback.category,
      attachedReport: Boolean(feedback.analysisId)
    });
  } catch (error) {
    next(error);
  }
});

router.post('/contact', contactLimiter, async (req, res, next) => {
  try {
    // Honeypot field for simple bots.
    if (clean(req.body?.website, 100)) {
      return res.status(201).json({ message: 'Thank you. Your message was received.' });
    }

    const name = clean(req.body?.name, 80);
    const email = sanitizeEmail(req.body?.email);
    const topic = TOPICS.has(req.body?.topic) ? req.body.topic : 'other';
    const message = clean(req.body?.message, 4000);
    const page = clean(req.body?.page, 180);
    const accepted = req.body?.privacyAcknowledged === true;

    if (name.length < 2) return res.status(400).json({ error: 'Enter your name.' });
    if (!validateEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (message.length < 20) {
      return res.status(400).json({ error: 'Please add at least 20 characters so we can help.' });
    }
    if (!accepted) {
      return res.status(400).json({
        error: 'Please confirm that you understand how support messages are handled.'
      });
    }

    const feedback = await createFeedback({
      name,
      email,
      topic,
      category: normalizeCategory(topic),
      source: 'contact',
      message,
      page,
      rating: null,
      analysisId: ''
    });

    notifyContact({ name, email, topic, message, page }).catch(() => {});

    res.status(201).json({
      message:
        'Thank you. Your message reached the lab. We reply by email; never send passwords, keys or private documents.',
      id: feedback.id
    });
  } catch (error) {
    next(error);
  }
});

export default router;
