import express from 'express';
import jwt from 'jsonwebtoken';
import { createHmac } from 'node:crypto';
import { authenticateToken, requireSession } from '../middleware/auth.mjs';
import { chatLimiter } from '../middleware/rateLimiter.mjs';
import { getAnalysis } from '../config/database.mjs';
import { rankGuide } from '../config/ai.mjs';
import { reportTurn } from '../services/assistant.mjs';
import { answerLanguage, getGuide, guideAnswer } from '../public/assistant-guides.mjs';

const router = express.Router();
const audience = 'futurex-assistant-context';
const reportIdPattern = /^[\w-]{1,100}$/;
const reportActions = /^(?:overview|actions|limits|evidence:[1-9]\d?)$/;

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(authenticateToken, requireSession, chatLimiter);

function contextKey() {
  return createHmac('sha256', process.env.JWT_SECRET).update(audience).digest();
}

function sessionBinding(req, key) {
  return createHmac('sha256', key).update(req.token).digest('base64url');
}

function readContext(req, value) {
  if (typeof value !== 'string' || value.length > 1400) return null;
  const key = contextKey();
  try {
    const state = jwt.verify(value, key, { audience, algorithms: ['HS256'] });
    return state.session === sessionBinding(req, key) ? state : null;
  } catch {
    return null;
  }
}

function writeContext(req, { reportId, guide, refs, language }) {
  const key = contextKey();
  return jwt.sign({ session: sessionBinding(req, key), reportId, guide, refs, language }, key, {
    audience, algorithm: 'HS256', expiresIn: '20m'
  });
}

async function generalReply({ guide, question, language, previous, consent }) {
  const result = guideAnswer({ guide, question, language, previous });
  if (guide && consent === true) {
    const selected = await rankGuide(getGuide(guide, language));
    if (selected === 3 && result.steps?.length > 2) {
      [result.steps[1], result.steps[2]] = [result.steps[2], result.steps[1]];
    }
    result.provider = selected ? 'ordered' : 'built-in';
  }
  return result;
}

router.post('/turn', async (req, res, next) => {
  try {
    const { context, reportId, suggestion, question, locale = 'auto', externalConsent } = req.body || {};
    const typed = typeof question === 'string' && !!question.trim();
    if (question !== undefined && (!typed || question.length > 500) ||
        suggestion !== undefined && (typeof suggestion !== 'string' || suggestion.length > 40 || typed) ||
        reportId !== undefined && (typeof reportId !== 'string' || !reportIdPattern.test(reportId)) ||
        !['auto', 'en', 'hi', 'hinglish'].includes(locale) || !typed && !suggestion && !reportId) {
      return res.status(400).json({ error: 'Use a suggestion or enter a question of up to 500 characters.' });
    }

    const previous = context === undefined ? null : readContext(req, context);
    if (context !== undefined && (!previous || previous.reportId !== reportId)) {
      return res.status(409).json({ error: 'This conversation expired or changed. Start a new one.' });
    }

    const language = answerLanguage(locale === 'auto' && !typed ? previous?.language || locale : locale, question);
    if (reportId) {
      if (suggestion && !reportActions.test(suggestion)) {
        return res.status(400).json({ error: 'Choose a report question.' });
      }
      const report = await getAnalysis(req.user._id, reportId);
      if (!report) return res.status(404).json({ error: 'This report is unavailable.' });
      const answer = reportTurn({
        report,
        question: question?.trim(),
        suggestion,
        previous,
        language: language === 'hinglish' ? 'en' : language
      });
      const refs = answer.evidence?.map(item => item.ref) || previous?.refs;
      return res.json({ ...answer, language, context: writeContext(req, { reportId, refs, language }) });
    }

    if (suggestion && !getGuide(suggestion, language)) {
      return res.status(400).json({ error: 'Choose an available guide.' });
    }
    const answer = await generalReply({ guide: suggestion, question: question?.trim(), language,
      previous: previous?.guide, consent: externalConsent });
    return res.json({ ...answer, language,
      context: writeContext(req, { guide: answer.guide, language }) });
  } catch (error) {
    return next(error);
  }
});

// Preserve the existing topic API for clients that have an older frontend bundle.
router.post('/', async (req, res, next) => {
  try {
    const { topic, reportId, externalConsent } = req.body || {};
    if (topic !== 'report') {
      if (!getGuide(topic)) return res.status(400).json({ error: 'Choose one of the available security topics.' });
      return res.json(await generalReply({ guide: topic, language: 'en', consent: externalConsent }));
    }
    if (typeof reportId !== 'string' || !reportIdPattern.test(reportId)) {
      return res.status(400).json({ error: 'Choose a report to explain.' });
    }
    const report = await getAnalysis(req.user._id, reportId);
    if (!report) return res.status(404).json({ error: 'This report is unavailable.' });
    const { heading, answer, evidence, caveat } = reportTurn({ report, suggestion: 'overview' });
    return res.json({ source: 'report', heading, answer, caveat,
      evidence: evidence?.map(({ title, detail }) => [title, detail].filter(Boolean).join(' — ')) });
  } catch (error) {
    return next(error);
  }
});

export default router;
