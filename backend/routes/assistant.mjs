import express from 'express';
import { authenticateToken, requireSession } from '../middleware/auth.mjs';
import { analysisLimiter } from '../middleware/rateLimiter.mjs';
import { getAnalysis } from '../config/database.mjs';
import { aiComplete } from '../config/ai.mjs';

const router = express.Router();
const guidance = new Map([
  ['scams', {
    question: 'What should I do if I receive a suspicious message?',
    answer: 'Pause before responding, opening links or sending money. Contact the organization using a number or app you already trust. If you sent money or shared financial details, contact your bank or payment provider promptly.'
  }],
  ['privacy', {
    question: 'What privacy settings should I check on a new account?',
    answer: 'Review who can see your profile, which apps have access, and whether the service shares data for advertising. Disable permissions you do not need. Check how to export or delete your data.'
  }],
  ['accounts', {
    question: 'How can I protect my accounts from phishing?',
    answer: 'Use a different password for each account and turn on passkeys or multi-factor authentication where available. Go to the service directly to verify unusual requests. Treat unexpected requests for verification codes as suspicious.'
  }]
]);

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/', authenticateToken, requireSession, analysisLimiter, async (req, res, next) => {
  try {
    return await respond(req, res);
  } catch (error) {
    return next(error);
  }
});

async function respond(req, res) {
  const { topic, reportId, externalConsent } = req.body || {};
  if (topic === 'report') {
    if (typeof reportId !== 'string' || !/^[\w-]{1,100}$/.test(reportId)) {
      return res.status(400).json({ error: 'Choose a report to explain.' });
    }
    const report = await getAnalysis(req.user._id, reportId);
    if (!report) return res.status(404).json({ error: 'This report is unavailable.' });
    if (['authenticity', 'text', 'document', 'image', 'video', 'platform', 'refine'].includes(report.type)) {
      return res.json({ source: 'report', heading: report.title,
        answer: 'This report is archived. Its original details are available in account history.' });
    }
    const evidence = (report.signals || []).slice(0, 4).map(({ title, label, detail, description }) =>
      [title || label, detail || description].filter(Boolean).join(' — ')
    ).filter(Boolean);
    return res.json({
      source: 'report',
      heading: report.title,
      answer: report.summary,
      evidence,
      caveat: report.caveat
    });
  }

  const selected = guidance.get(topic);
  if (!selected) return res.status(400).json({ error: 'Choose one of the available security topics.' });
  // Only a published question can leave the service. Report data stays on FutureX.
  if (externalConsent === true) {
    const model = await aiComplete([
      { role: 'system', content: 'Give concise, defensive cybersecurity and privacy guidance for a general audience. Use plain text. Never ask for credentials, open links, assess a specific case or issue a security verdict.' },
      { role: 'user', content: selected.question }
    ], { maxTokens: 210, timeoutMs: 7000 });
    if (model) return res.json({ source: 'ai', answer: model.text.slice(0, 1600) });
  }
  return res.json({ source: 'guide', answer: selected.answer });
}

export default router;
