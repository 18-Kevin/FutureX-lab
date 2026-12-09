import express from 'express';
import crypto from 'node:crypto';
import {
  createExtensionToken,
  listExtensionTokens,
  revokeExtensionToken,
  recordActivity
} from '../config/database.mjs';
import { authenticateToken, requireSession } from '../middleware/auth.mjs';
import { extensionTokenLimiter } from '../middleware/rateLimiter.mjs';
import { hashToken } from '../services/security.mjs';

const router = express.Router();

router.use(authenticateToken, requireSession);

router.get('/tokens', async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ tokens: await listExtensionTokens(req.user._id) });
  } catch (error) {
    next(error);
  }
});

router.post('/tokens', extensionTokenLimiter, async (req, res, next) => {
  try {
    const existing = await listExtensionTokens(req.user._id);
    if (existing.length >= 10) {
      return res.status(400).json({
        error: 'Revoke an older extension token before creating another (maximum 10).'
      });
    }

    const label =
      typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim().slice(0, 60)
        : 'Browser extension';
    const token = `fx_ext_${crypto.randomBytes(32).toString('base64url')}`;
    const record = await createExtensionToken({
      userId: req.user._id,
      label,
      tokenHash: hashToken(token)
    });

    await recordActivity(req.user._id, 'security', 'Browser extension token created', {
      tokenId: record.id,
      label
    });

    res.status(201).json({
      message: 'Extension token created. Copy it now; it is only shown once.',
      token,
      record: {
        id: record.id,
        label: record.label,
        createdAt: record.createdAt,
        lastUsedAt: record.lastUsedAt
      }
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/tokens/:id', async (req, res, next) => {
  try {
    const removed = await revokeExtensionToken(req.user._id, String(req.params.id || ''));
    if (!removed) return res.status(404).json({ error: 'Extension token not found.' });
    await recordActivity(req.user._id, 'security', 'Browser extension token revoked');
    res.json({ message: 'Extension token revoked.' });
  } catch (error) {
    next(error);
  }
});

export default router;
