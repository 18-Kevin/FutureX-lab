import express from 'express';
import {
  listAnalyses,
  getAnalysis,
  deleteAnalysis,
  clearAnalyses,
  analysisStats,
  listActivity
} from '../config/database.mjs';
import { authenticateToken } from '../middleware/auth.mjs';

const router = express.Router();

const VALID_TYPES = new Set([
  'all',
  'privacy',
  'terms',
  'platform',
  'website',
  'message',
  'link',
  'authenticity',
  'text',
  'document',
  'image',
  'video',
  'refine'
]);

router.get('/history', authenticateToken, async (req, res, next) => {
  try {
    const type = VALID_TYPES.has(String(req.query.type)) ? String(req.query.type) : 'all';
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const result = await listAnalyses(req.user._id, { type, limit, offset });
    res.json({ ...result, type, limit, offset });
  } catch (error) {
    next(error);
  }
});

router.get('/history/:id', authenticateToken, async (req, res, next) => {
  try {
    const analysis = await getAnalysis(req.user._id, req.params.id);
    if (!analysis) return res.status(404).json({ error: 'Analysis not found.' });
    const { userId, ...publicAnalysis } = analysis;
    res.json({ analysis: publicAnalysis });
  } catch (error) {
    next(error);
  }
});

router.delete('/history/:id', authenticateToken, async (req, res, next) => {
  try {
    const removed = await deleteAnalysis(req.user._id, req.params.id);
    if (!removed) return res.status(404).json({ error: 'Analysis not found.' });
    res.json({ message: 'Analysis deleted.' });
  } catch (error) {
    next(error);
  }
});

router.delete('/history', authenticateToken, async (req, res, next) => {
  try {
    const removed = await clearAnalyses(req.user._id);
    res.json({ message: `Deleted ${removed} analys${removed === 1 ? 'is' : 'es'}.`, removed });
  } catch (error) {
    next(error);
  }
});

router.get('/dashboard/stats', authenticateToken, async (req, res, next) => {
  try {
    const [stats, activity, recent] = await Promise.all([
      analysisStats(req.user._id),
      listActivity(req.user._id, 12),
      listAnalyses(req.user._id, { limit: 5 })
    ]);

    res.json({
      stats,
      activity,
      recent: recent.items,
      account: {
        memberSince: req.user.createdAt,
        lastLoginAt: req.user.stats.lastLoginAt,
        loginCount: req.user.stats.loginCount,
        chatCount: req.user.stats.chatCount,
        isVerified: req.user.isVerified
      }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
