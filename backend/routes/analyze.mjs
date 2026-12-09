import express from 'express';
import { analyzePrivacyText, analyzeTermsText, analyzePlatformText, analyzeWebsite } from '../services/analyzers.mjs';
import {
  analyzeImageAuthenticity,
  analyzeTextAuthenticity,
  analyzeVideoAuthenticity
} from '../services/authenticity.mjs';
import { extractDocument, DocumentError, MAX_DOCUMENT_BYTES } from '../services/documents.mjs';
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
import { aiStatus, explainAnalysis, refineText } from '../config/ai.mjs';
import { createAnalysis } from '../config/database.mjs';

const router = express.Router();

const MAX_TEXT_CHARS = 60000;
const MAX_MESSAGE_CHARS = 20000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 18 * 1024 * 1024;

const MESSAGE_LANGUAGES = new Set(['auto', 'en', 'hi', 'de', 'ar']);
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

const TOOL_LABELS = {
  privacy: 'privacy policy',
  terms: 'terms and conditions',
  platform: 'app/platform policy',
  website: 'website credibility',
  document: 'uploaded document',
  message: 'message',
  link: 'link'
};

const REFINE_STYLES = new Set(['natural', 'professional', 'academic', 'simple', 'concise', 'engaging']);
const REFINE_TONES = new Set(['neutral', 'warm', 'confident', 'friendly', 'authoritative', 'empathetic']);
const REFINE_LENGTHS = new Set(['shorter', 'same', 'longer']);
const REFINE_INTENSITIES = new Set(['light', 'moderate', 'extensive']);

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

async function resolveTextSource(input, tool) {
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

    if (page.binary) {
      throw badRequest(
        'That URL points to a file this tool cannot read (for example a PDF). Paste the text directly instead.',
        422
      );
    }

    const text = htmlToText(page.text);
    const words = countWords(text);
    const minimum = tool === 'platform' ? 25 : 60;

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
        truncated: page.truncated
      }
    };
  }

  const words = countWords(input);
  const minimum = tool === 'platform' ? 25 : 60;
  if (words < minimum) {
    throw badRequest(
      `That is only ${words} word${words === 1 ? '' : 's'}. Add at least ${minimum} words so the analysis has enough evidence.`
    );
  }

  return {
    text: input,
    source: {
      kind: 'text',
      preview: input.slice(0, 300)
    }
  };
}

function decodeBase64(data, maxBytes, label) {
  const value = typeof data === 'string' ? data : '';
  if (!value) throw badRequest(`No ${label} file data was supplied.`);

  const cleaned = value.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length < 16) {
    throw badRequest(`The ${label} file data is not valid base64.`);
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (!buffer.length) throw badRequest(`The ${label} file is empty.`);
  if (buffer.length > maxBytes) {
    throw badRequest(
      `That ${label} is ${(buffer.length / 1024 / 1024).toFixed(1)} MB. The limit is ${Math.round(maxBytes / 1024 / 1024)} MB.`
    );
  }
  return buffer;
}

async function finalizeAnalysis(result, { req, source, sourceText, tool }) {
  let ai = null;
  const status = aiStatus();
  const aiConsent = req.body?.consent?.ai === true;

  if (status.configured && sourceText && aiConsent) {
    const explanation = await explainAnalysis({
      tool: TOOL_LABELS[tool] || tool,
      sourceText,
      result
    });
    if (explanation) {
      result.summary = explanation.summary;
      if (explanation.takeaways.length) result.takeaways = explanation.takeaways;
      ai = { provider: explanation.provider, model: explanation.model };
    } else {
      ai = { provider: status.preferred, model: status.models[status.preferred], unavailable: true };
    }
  }

  const durationMs = req.analysisStartedAt
    ? Math.max(0, Date.now() - req.analysisStartedAt)
    : undefined;

  const analysis = {
    ...result,
    metrics: {
      ...(result.metrics || {}),
      ...(Number.isFinite(durationMs) ? { durationMs } : {})
    },
    ai,
    source
  };
  delete analysis.sourceText;

  const stored = await createAnalysis({
    ...analysis,
    userId: req.user._id
  });
  const { userId, ...publicAnalysis } = stored;
  return { ...publicAnalysis, persisted: true };
}

router.use((req, res, next) => { req.analysisStartedAt = Date.now(); next(); });

router.post('/privacy', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input);
    const { text, source } = await resolveTextSource(input, 'privacy');
    const result = analyzePrivacyText(text);
    const analysis = await finalizeAnalysis(result, { req, source, sourceText: text, tool: 'privacy' });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/terms', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input);
    const { text, source } = await resolveTextSource(input, 'terms');
    const result = analyzeTermsText(text);
    const analysis = await finalizeAnalysis(result, { req, source, sourceText: text, tool: 'terms' });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/platform', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.input);
    const { text, source } = await resolveTextSource(input, 'platform');
    const result = analyzePlatformText(text);
    const analysis = await finalizeAnalysis(result, { req, source, sourceText: text, tool: 'platform' });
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
      source,
      sourceText: result.sourceText,
      tool: 'website'
    });
    delete analysis.metrics?.sourceText;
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
    const consent = req.body?.consent?.linkReputation === true;

    let result = scanMessage(input, { language, locale });
    if (!result.ok) throw badRequest(result.error || 'That message could not be analysed.');

    result = await optionalLinkReputation(result, input, { consent, locale });

    const analysis = await finalizeAnalysis(detectionToAnalysis(result), {
      req,
      source: { kind: 'message', preview: input.slice(0, 300) },
      sourceText: '',
      tool: 'message'
    });
    res.json({
      analysis,
      engine: {
        version: result.meta.engineVersion,
        model: result.meta.model?.version || null,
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
      sourceText: '',
      tool: 'link'
    });
    res.json({
      analysis,
      engine: {
        version: result.meta.engineVersion,
        model: result.meta.model?.version || null,
        threatIntel: result.meta.threatIntel || null
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/text', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const input = cleanInput(req.body?.text);
    if (!input) throw badRequest('Paste some text to inspect.');
    if (countWords(input) < 20) {
      throw badRequest('Add at least 20 words so the stylometric estimate has something to work with.');
    }

    const result = analyzeTextAuthenticity(input);
    const analysis = await finalizeAnalysis(result, {
      req,
      source: { kind: 'text', preview: input.slice(0, 300) },
      sourceText: '',
      tool: 'text'
    });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/image', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const fileName = cleanInput(req.body?.fileName, 200) || 'image';
    const mimeType = cleanInput(req.body?.mimeType, 100).toLowerCase();
    if (mimeType && !mimeType.startsWith('image/')) {
      throw badRequest('That file does not look like an image.');
    }

    const buffer = decodeBase64(req.body?.data, MAX_IMAGE_BYTES, 'image');
    const result = analyzeImageAuthenticity(buffer, { fileName, mimeType });
    const analysis = await finalizeAnalysis(result, {
      req,
      source: {
        kind: 'file',
        fileName,
        fileType: 'image',
        mimeType,
        bytes: buffer.length,
        preview: `${fileName} (${(buffer.length / 1024).toFixed(1)} KB)`
      },
      sourceText: '',
      tool: 'image'
    });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/document', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const fileName = cleanInput(req.body?.fileName, 200) || 'document';
    const mimeType = cleanInput(req.body?.mimeType, 120).toLowerCase();
    const buffer = decodeBase64(req.body?.data, MAX_DOCUMENT_BYTES, 'document');

    let extraction;
    try {
      extraction = extractDocument(buffer, { fileName, mimeType });
    } catch (error) {
      if (error instanceof DocumentError) throw badRequest(error.message, error.status || 422);
      throw error;
    }

    if (countWords(extraction.text) < 20) {
      throw badRequest(
        `Only ${countWords(extraction.text)} readable words were found in that document. Add at least 20 words of selectable text, or paste the text directly.`
      );
    }

    const result = analyzeTextAuthenticity(extraction.text, { kind: 'document', extraction });
    if (extraction.warnings.length) {
      result.takeaways = [...result.takeaways, ...extraction.warnings.slice(0, 2)];
    }
    result.caveat = [result.caveat, ...extraction.warnings].filter(Boolean).join(' ');

    const analysis = await finalizeAnalysis(result, {
      req,
      source: {
        kind: 'file',
        fileName,
        fileType: 'document',
        mimeType,
        format: extraction.kind,
        bytes: buffer.length,
        pages: extraction.stats.pages,
        preview: `${fileName} (${(buffer.length / 1024).toFixed(1)} KB, ${extraction.stats.words.toLocaleString()} words)`
      },
      sourceText: extraction.text,
      tool: 'document'
    });
    res.json({ analysis, extraction: { warnings: extraction.warnings, stats: extraction.stats } });
  } catch (error) {
    next(error);
  }
});

router.post('/video', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const fileName = cleanInput(req.body?.fileName, 200) || 'video';
    const mimeType = cleanInput(req.body?.mimeType, 100).toLowerCase();
    if (mimeType && !mimeType.startsWith('video/')) {
      throw badRequest('That file does not look like a video.');
    }

    const buffer = decodeBase64(req.body?.data, MAX_VIDEO_BYTES, 'video');
    const result = analyzeVideoAuthenticity(buffer, { fileName, mimeType });
    const analysis = await finalizeAnalysis(result, {
      req,
      source: {
        kind: 'file',
        fileName,
        fileType: 'video',
        mimeType,
        bytes: buffer.length,
        preview: `${fileName} (${(buffer.length / 1024 / 1024).toFixed(1)} MB)`
      },
      sourceText: '',
      tool: 'video'
    });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/refine', authenticateToken, analysisLimiter, async (req, res, next) => {
  try {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText) throw badRequest('Paste the text you want to refine.');
    if (rawText.length > 12000) {
      throw badRequest('Keep refinement requests under 12,000 characters. Split longer documents into sections.');
    }
    if (countWords(rawText) < 20) {
      throw badRequest('Add at least 20 words so the editor has enough context to work with.');
    }

    const style = REFINE_STYLES.has(req.body?.style) ? req.body.style : 'natural';
    const tone = REFINE_TONES.has(req.body?.tone) ? req.body.tone : 'neutral';
    const length = REFINE_LENGTHS.has(req.body?.length) ? req.body.length : 'same';
    const intensity = REFINE_INTENSITIES.has(req.body?.intensity) ? req.body.intensity : 'moderate';

    const result = await refineText({ text: rawText, style, tone, length, intensity });
    if (!result) {
      throw badRequest(
        'Writing refinement is unavailable because no AI provider is configured or the provider could not be reached. The deterministic analyzers still work.',
        503
      );
    }

    const originalWords = countWords(rawText);
    const revisedWords = countWords(result.revised);
    const refinement = {
      original: rawText,
      revised: result.revised,
      notes: result.notes,
      style,
      tone,
      length,
      intensity,
      originalWords,
      revisedWords,
      provider: result.provider,
      model: result.model,
      persisted: false,
      createdAt: new Date().toISOString()
    };

    const stored = await createAnalysis({
      userId: req.user._id,
      type: 'refine',
      title: 'Writing refinement',
      score: null,
      scoreLabel: 'Writing refinement',
      verdict: `${style} style · ${tone} tone`,
      confidence: 'n/a',
      summary: `AI-assisted revision of ${originalWords.toLocaleString()} words in a ${style} style. Review every change before use.`,
      takeaways: [
        `Word count: ${originalWords.toLocaleString()} → ${revisedWords.toLocaleString()}`,
        `Style: ${style}; tone: ${tone}; editing: ${intensity}`,
        ...result.notes
      ],
      signals: [],
      metrics: {
        originalWords,
        revisedWords,
        style,
        tone,
        length,
        intensity,
        durationMs: req.analysisStartedAt ? Math.max(0, Date.now() - req.analysisStartedAt) : undefined
      },
      ai: { provider: result.provider, model: result.model },
      source: { kind: 'text', preview: rawText.slice(0, 300) },
      caveat:
        'AI-assisted editing can change meaning or remove nuance. It does not guarantee any detector outcome and must not be used to misrepresent authorship where disclosure is required.'
    });
    refinement.persisted = true;
    refinement.id = stored.id;
    refinement.createdAt = stored.createdAt;

    res.json({ refinement });
  } catch (error) {
    next(error);
  }
});

export default router;
