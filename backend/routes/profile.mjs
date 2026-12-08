import express from 'express';
import {
  toPublicUser,
  updateUser,
  recordActivity,
  analysisStats,
  getAllAnalyses,
  getAllActivity,
  deleteUser
} from '../config/database.mjs';
import { verifyPassword } from '../config/auth.mjs';
import { authenticateToken, clearAuthCookie } from '../middleware/auth.mjs';
import { validateName, sanitizeName } from '../middleware/validation.mjs';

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

router.get('/', authenticateToken, async (req, res) => {
  const stats = await analysisStats(req.user._id);
  res.json({
    user: toPublicUser(req.user),
    analysisStats: stats
  });
});

router.patch('/', authenticateToken, async (req, res, next) => {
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
      updates.preferences = {
        emailUpdates:
          typeof req.body.preferences.emailUpdates === 'boolean'
            ? req.body.preferences.emailUpdates
            : req.user.preferences.emailUpdates,
        productNews:
          typeof req.body.preferences.productNews === 'boolean'
            ? req.body.preferences.productNews
            : req.user.preferences.productNews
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

router.get('/export', authenticateToken, async (req, res, next) => {
  try {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: toPublicUser(req.user),
      analyses: await getAllAnalyses(req.user._id),
      activity: await getAllActivity(req.user._id),
      note:
        'Uploaded images and videos are not stored. Only their file metadata and analysis results are kept.'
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

router.delete('/', authenticateToken, async (req, res, next) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      return res.status(400).json({ error: 'Enter your password to delete the account.' });
    }
    if (!(await verifyPassword(password, req.user.passwordHash))) {
      return res.status(401).json({ error: 'Password is incorrect.' });
    }

    await deleteUser(req.user._id);
    clearAuthCookie(res);
    res.json({ message: 'Account and all stored analyses have been deleted.' });
  } catch (error) {
    next(error);
  }
});

export default router;
