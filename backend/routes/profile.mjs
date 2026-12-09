import express from 'express';
import {
  toPublicUser,
  updateUser,
  recordActivity,
  analysisStats,
  getAllAnalyses,
  getAllActivity,
  getConsent,
  listExtensionTokens,
  deleteUser
} from '../config/database.mjs';
import { verifyPassword } from '../config/auth.mjs';
import { authenticateToken, requireSession, clearAuthCookie } from '../middleware/auth.mjs';
import { validateName, sanitizeName } from '../middleware/validation.mjs';
import { loginContext } from '../services/security.mjs';
import { notifyAccountDeleted } from '../services/notifications.mjs';

const router = express.Router();

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function sanitizeProfile(input, current) {
  const profile = input && typeof input === 'object' ? input : {};
  const next = { ...current };

  if ('bio' in profile) next.bio = clean(profile.bio, 600);
  if ('role' in profile) next.role = clean(profile.role, 80);
  if ('company' in profile) next.company = clean(profile.company, 120);
  if ('location' in profile) next.location = clean(profile.location, 120);
  if ('timezone' in profile) next.timezone = clean(profile.timezone, 80);
  if ('avatarColor' in profile) {
    const color = clean(profile.avatarColor, 7);
    if (/^#[0-9a-f]{6}$/i.test(color)) next.avatarColor = color.toLowerCase();
  }
  if ('website' in profile) {
    const website = clean(profile.website, 300);
    if (!website) {
      next.website = '';
    } else {
      const candidate = /^https?:\/\//i.test(website) ? website : `https://${website}`;
      try {
        const url = new URL(candidate);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('bad protocol');
        next.website = url.toString().slice(0, 300);
      } catch {
        next.website = current.website;
      }
    }
  }

  return next;
}

router.use(authenticateToken, requireSession);

router.get('/', async (req, res) => {
  const stats = await analysisStats(req.user._id);
  res.json({
    user: toPublicUser(req.user),
    analysisStats: stats
  });
});

router.patch('/', async (req, res, next) => {
  try {
    const updates = {};

    if ('name' in (req.body || {})) {
      const name = sanitizeName(req.body.name);
      if (!validateName(name)) {
        return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      }
      updates.name = name;
    }

    if ('profile' in (req.body || {})) {
      updates.profile = sanitizeProfile(req.body.profile, req.user.profile);
    }

    if ('preferences' in (req.body || {}) && req.body.preferences && typeof req.body.preferences === 'object') {
      const current = req.user.preferences;
      updates.preferences = {
        securityEmails:
          typeof req.body.preferences.securityEmails === 'boolean'
            ? req.body.preferences.securityEmails
            : current.securityEmails,
        loginAlerts:
          typeof req.body.preferences.loginAlerts === 'boolean'
            ? req.body.preferences.loginAlerts
            : current.loginAlerts,
        productNews:
          typeof req.body.preferences.productNews === 'boolean'
            ? req.body.preferences.productNews
            : current.productNews
      };
    }

    if (!Object.keys(updates).length) {
      return res.status(400).json({ error: 'No profile changes were supplied.' });
    }

    const updated = await updateUser(req.user._id, updates);
    await recordActivity(req.user._id, 'account', 'Profile details updated');
    res.json({ message: 'Profile updated.', user: toPublicUser(updated) });
  } catch (error) {
    next(error);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: toPublicUser(req.user),
      consent: await getConsent(req.user._id),
      extensionTokens: await listExtensionTokens(req.user._id),
      analyses: await getAllAnalyses(req.user._id),
      activity: await getAllActivity(req.user._id),
      note:
        'Uploaded images and videos are not stored. Only their file metadata and analysis results are kept. Extension token secrets are never stored in plaintext and are not included in this export.'
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="futurex-account-${req.user._id}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  } catch (error) {
    next(error);
  }
});

router.delete('/', async (req, res, next) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      return res.status(400).json({ error: 'Enter your password to delete the account.' });
    }
    if (!(await verifyPassword(password, req.user.passwordHash))) {
      return res.status(401).json({ error: 'Password is incorrect.' });
    }

    const context = loginContext(req);
    await notifyAccountDeleted({ user: req.user, context }).catch(() => {});
    await deleteUser(req.user._id);
    clearAuthCookie(res);
    res.json({ message: 'Account and all stored analyses have been deleted.' });
  } catch (error) {
    next(error);
  }
});

export default router;
