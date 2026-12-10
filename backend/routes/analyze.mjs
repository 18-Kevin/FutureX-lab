import express from 'express';
import { analyzePrivacyText, analyzeTermsText, analyzeWebsite } from '../services/analyzers.mjs';
import { countWords, fetchPage, htmlToText, isUrlLike, normalizeUrlInput, WebError } from '../services/web.mjs';
import {
  applyLinkReputation,
  detectionToAnalysis,
  scanLink,
  scanMessage
} from '../services/engine.mjs';
import { lookupUrls, threatIntelStatus } from '../services/threatIntel.mjs';
import { extractUrls } from '../../shared/detection/url.mjs';
import { authenticateToken } from '../middleware/auth.mjs';
import { analysisLimiter } from '../middleware/rateLimiter.mjs';
import { createAnalysis } from '../config/database.mjs';

const router = express.Router();

const MAX_TEXT_CHARS = 60000;
const MAX_MESSAGE_CHARS = 20000;

const MESSAGE_LANGUAGES = new Set(['auto', 'en', 'hi', 'de', 'ar']);
const MESSAGE_CHANNELS = new Set(['auto', 'sms', 'email']);
const ANALYSIS_LOCALES = new Set(['en', 'hi', 'de', 'ar']);

function optionValue(value, allowed, fallback) {
  const clean = typeof value === 'string' ? value.toLowerCase().split('-')[0] : '';
  return allowed.has(clean) ? clean : fallback;
}

async function optionalLinkReputation(result, input, { consent, locale }) {
  const urls = extractUrls(input);
  const configured = threatIntelStatus().configured;

  if (!consent || !urls.length) {
    result.meta.externalChecks = {
      linkReputation: {
        consent: Boolean(consent),
        configured,
        requested: consent ? urls.length : 0,
        used: false,
        reason: consent ? 'no-links' : 'not-requested'
      }
    };
    return result;
  }

  const intel = await lookupUrls(urls);
  const enriched = applyLinkReputation(result, intel, locale);
  enriched.meta.externalChecks = {
    linkReputation: {
      consent: true,
      configured: Boolean(intel.configured),
      requested: urls.length,
      used: Boolean(intel.checked),
      flagged: intel.matches?.length || 0,
      error: intel.error || null
    }
  };
  return enriched;
}

function badRequest(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function cleanInput(value, max = MAX_TEXT_CHARS) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function pageTitle(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '');
  return match ? htmlToText(match[1]).slice(0, 160) : null;
}

async function resolveTextSource(input) {
  if (!input) throw badRequest('Paste the text or provide a URL to analyse.');

  if (isUrlLike(input)) {
    let page;
    try {
      page = await fetchPage(normalizeUrlInput(input), { timeout: 14000 });
    } catch (error) {
      if (error instanceof WebError) {
        throw badRequest(
          `${error.message} You can paste the policy text directly instead.`,
          error.status || 422
        );
      }
      throw error;
    }

    if (!page.ok || page.bodyUnavailable) {
      throw badRequest(`The source page could not be read (HTTP ${page.status}). Paste the relevant text instead.`, 422);
    }

    if (page.binary || (page.contentType && !/^(?:text\/(?:html|plain)|application\/xhtml\+xml)/i.test(page.contentType))) {
      throw badRequest(
        'That URL points to a file this tool cannot read (for example a PDF). Paste the text directly instead.',
        422
      );
    }

    const extracted = htmlToText(page.text);
    const text = extracted.slice(0, MAX_TEXT_CHARS);
    const words = countWords(text);
    const minimum = 60;

    if (words < minimum) {
      throw badRequest(
        `Only ${words} readable words were found at that URL. The page may require JavaScript or block automated access. Open it in your browser and paste the relevant text instead.`,
        422
      );
    }

    return {
      text,
      source: {
        kind: 'url',
        url: page.finalUrl,
        title: pageTitle(page.text),
        preview: input.slice(0, 300),
        status: page.status,
        truncated: page.truncated || extracted.length > MAX_TEXT_CHARS
      }
    };
  }

  const text = input.slice(0, MAX_TEXT_CHARS);
  const words = countWords(text);
  const minimum = 60;
  if (words < minimum) {
    throw badRequest(
      `That is only ${words} word${words === 1 ? '' : 's'}. Add at least ${minimum} words so the analysis has enough evidence.`
    );
  }

  return {
    text,
    source: {
      kind: 'text',
      preview: text.slice(0, 300),
      truncated: input.length > MAX_TEXT_CHARS
    }
  };
}

async function finalizeAnalysis(result, { req, source }) {
  const durationMs = req.analysisStartedAt
    ? Math.max(0, Date.now() - req.analysisStartedAt)
    : undefined;

  const analysis = {
    ...result,
    metrics: {
      ...(result.metrics || {}),
      ...(source.truncated ? { sourceTruncated: true } : {}),
      ...(Number.isFinite(durationMs) ? { durationMs } : {})
    },
    source,
    ...(source.truncated ? { confidence: 'low', caveat: `${result.caveat} The fetched input was truncated.` } : {})
  };

  const stored = await createAnalysis({
    ...analysis,
    userId: req.user._id
  });
  const { userId, ...publicAnalysis } = stored;
  return {
    ...analysis,
    ...publicAnalysis,
    persisted: true
  };
}

router.use((req, res, next) => { req.analysisStartedAt = Date.now(); next(); });

router.post('/privacy', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input, MAX_TEXT_CHARS + 1);
    const { text, source } = await resolveTextSource(input);
    const result = analyzePrivacyText(text);
    const analysis = await finalizeAnalysis(result, { req, source });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/terms', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input, MAX_TEXT_CHARS + 1);
    const { text, source } = await resolveTextSource(input);
    const result = analyzeTermsText(text);
    const analysis = await finalizeAnalysis(result, { req, source });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/website', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input, 2048);
    if (!input) throw badRequest('Enter a website address to analyse.');

    const result = await analyzeWebsite(input);
    const source = {
      kind: 'url',
      url: result.metrics.finalUrl,
      preview: input.slice(0, 300),
      title: result.metrics.pageTitle || null
    };
    const analysis = await finalizeAnalysis(result, {
      req,
      source
    });
    res.json({ analysis });
  } catch (error) {
    if (error instanceof WebError) {
      return next(badRequest(error.message, error.status || 422));
    }
    next(error);
  }
});

router.post('/message', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input ?? req.body?.text, MAX_MESSAGE_CHARS);
    if (!input) throw badRequest('Paste a message, email or SMS to assess.');

    const locale = optionValue(req.body?.locale, ANALYSIS_LOCALES, 'en');
    const language = optionValue(req.body?.language, MESSAGE_LANGUAGES, 'auto');
    const channel = optionValue(req.body?.channel, MESSAGE_CHANNELS, 'auto');
    const consent = req.body?.consent?.linkReputation === true;

    let result = scanMessage(input, { language, locale, channel });
    if (!result.ok) throw badRequest(result.error || 'That message could not be analysed.');

    result = await optionalLinkReputation(result, input, { consent, locale });

    const analysis = await finalizeAnalysis(detectionToAnalysis(result), {
      req,
      source: { kind: 'message', preview: input.slice(0, 300) },
    });
    res.json({
      analysis,
      engine: {
        version: result.meta.engineVersion,
        model: result.meta.ml?.model || null,
        threatIntel: result.meta.threatIntel || null
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/link', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input ?? req.body?.url, 2048);
    if (!input) throw badRequest('Enter a link to assess.');
    const locale = optionValue(req.body?.locale, ANALYSIS_LOCALES, 'en');
    const consent = req.body?.consent?.linkReputation === true;

    let result = scanLink(input, { locale });
    result = await optionalLinkReputation(result, result.meta.url || input, { consent, locale });

    const analysis = await finalizeAnalysis(detectionToAnalysis(result), {
      req,
      source: { kind: 'url', url: result.meta.url || input, preview: input.slice(0, 300) },
    });
    res.json({
      analysis,
      engine: {
        version: result.meta.engineVersion,
        model: result.meta.ml?.model || null,
        threatIntel: result.meta.threatIntel || null
      }
    });
  } catch (error) {
    next(error);
  }
});

// Saved reports remain available through the account history API.
router.post(['/text', '/image', '/video', '/document', '/platform'], authenticateToken, (req, res) => {
  res.status(410).json({ error: 'This analyzer has been retired. Existing reports are available in your history.' });
});

export default router;
