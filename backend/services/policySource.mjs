import { countWords, fetchPage, htmlToText, isUrlLike, normalizeUrlInput, WebError } from './web.mjs';

const MAX_TEXT_CHARS = 60000;
const POLICY_MEDIA_TYPES = new Set(['text/html', 'text/plain', 'application/xhtml+xml']);

function badRequest(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function pageTitle(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '');
  return match ? htmlToText(match[1]).slice(0, 160) : null;
}

export async function resolvePolicySource(raw, { readPage = fetchPage } = {}) {
  const input = typeof raw === 'string' ? raw.trim().slice(0, MAX_TEXT_CHARS + 1) : '';
  if (!input) throw badRequest('Paste the text or provide a URL to analyse.');

  if (isUrlLike(input)) {
    let page;
    try {
      page = await readPage(normalizeUrlInput(input), { timeout: 14000 });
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

    const mediaType = (page.contentType || '').split(';', 1)[0].trim().toLowerCase();
    if (page.binary || (mediaType && !POLICY_MEDIA_TYPES.has(mediaType))) {
      throw badRequest(
        'That URL points to a file this tool cannot read (for example a PDF). Paste the text directly instead.',
        422
      );
    }

    const extracted = mediaType === 'text/plain' ? page.text : htmlToText(page.text);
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
        title: mediaType === 'text/plain' ? null : pageTitle(page.text),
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
