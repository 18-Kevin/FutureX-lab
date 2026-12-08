import express from 'express';
import { optionalAuth } from '../middleware/auth.mjs';
import { chatLimiter } from '../middleware/rateLimiter.mjs';
import { aiComplete, aiStatus } from '../config/ai.mjs';
import { recordChat } from '../config/database.mjs';

const router = express.Router();

const SYSTEM_PROMPT = [
  'You are the FutureX Lab assistant, a careful guide to AI, technology, privacy, and digital trust.',
  'FutureX Lab offers four policy tools (privacy policy, terms and conditions, app/platform practices, and website credibility), provenance checks for text, documents, images and video, and an AI-assisted writing refinement tool.',
  'Policy scores come from deterministic clause matching with an optional AI-written explanation. Document checks extract selectable text locally; image and video checks read file metadata only and do not perform pixel or frame-level forensics.',
  'Be concise, warm, and concrete. Prefer short paragraphs or a few bullets.',
  'Never pretend to have run an analysis you did not run. If asked about a specific website, policy, or file,',
  'ask the user to use the relevant FutureX tool so the answer is based on real evidence.',
  'Do not give legal advice; explain concepts and suggest when to consult a professional.',
  'If you are unsure, say so. Do not invent FutureX features, prices, partnerships, metrics, or live-news claims.'
].join(' ');

function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant'))
    .map((item) => ({ role: item.role, content: String(item.content || '').slice(0, 2000) }))
    .filter((item) => item.content.trim())
    .slice(-6);
}

router.get('/chat/status', (req, res) => {
  const status = aiStatus();
  res.json({
    available: status.configured,
    provider: status.preferred,
    model: status.preferred ? status.models[status.preferred] : null
  });
});

router.post('/chat', optionalAuth, chatLimiter, async (req, res) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) return res.status(400).json({ error: 'Message is required.' });
    if (message.length > 4000) {
      return res.status(400).json({ error: 'Please keep messages under 4,000 characters.' });
    }

    const status = aiStatus();
    if (!status.configured) {
      return res.status(503).json({
        error:
          'No AI provider is configured. Add GROQ_API_KEY to backend/.env, or install Ollama for a local model.'
      });
    }

    const history = cleanHistory(req.body?.history);
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...history,
      { role: 'user', content: message }
    ];

    const result = await aiComplete(messages, { maxTokens: 650, temperature: 0.5, timeoutMs: 20000 });
    if (!result) {
      return res.status(503).json({
        error:
          'The AI provider did not respond. It may be rate-limited or offline. Try again in a moment.'
      });
    }

    if (req.user) await recordChat(req.user._id);

    res.json({
      reply: result.text,
      provider: result.provider,
      model: result.model
    });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'The AI service hit an unexpected error.' });
  }
});

export default router;
