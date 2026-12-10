/* FutureX Lab Trust Lens — MV3 service worker.
 * No browsing-history collection. Network requests happen only after an
 * explicit click or confirmation in the page, and always use a Bearer token.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
'use strict';

importScripts('vendor/futurex-engine.js');
importScripts('api-origin.js');

const DEFAULTS = {
  apiBase: 'http://localhost:3000',
  token: '',
  notify: true,
  sites: {}
};

async function settings() {
  const stored = await chrome.storage.local.get(DEFAULTS);
  return {
    ...DEFAULTS,
    ...stored,
    sites: stored.sites && typeof stored.sites === 'object' ? stored.sites : {}
  };
}

function apiUrl(base, path) {
  return `${globalThis.FutureXApiOrigin(base)}${path}`;
}

function hostOf(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.host : '';
  } catch {
    return '';
  }
}

async function request(path, body) {
  const config = await settings();
  if (!config.token) {
    return { ok: false, auth: true, error: 'Create an extension token on the FutureX Lab website first.' };
  }

  try {
    const response = await fetch(apiUrl(config.apiBase, path), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(18000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.token}`
      },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        auth: true,
        error: data.error || 'The extension token is invalid or was revoked.'
      };
    }
    if (!response.ok) {
      return { ok: false, error: data.error || 'FutureX Lab could not complete the request.' };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: 'Could not reach FutureX Lab. Check the API address in the extension popup.'
    };
  }
}

function notify(title, message) {
  chrome.notifications.create(
    {
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title,
      message: String(message || '').slice(0, 220)
    },
    () => void chrome.runtime.lastError
  );
}

function engineReady() {
  return Boolean(globalThis.FutureXEngine?.detectMessage && globalThis.FutureXEngine?.detectLink);
}

function localMessageAnalysis(text) {
  if (!engineReady()) return { ok: false, error: 'The local detection engine did not load. Reload the extension.' };
  const result = globalThis.FutureXEngine.detectMessage(text, { locale: 'en' });
  if (!result.ok) return { ok: false, error: result.error || 'The message could not be analysed locally.' };
  return { ok: true, result };
}

function localLinkAnalysis(url) {
  if (!engineReady()) return { ok: false, error: 'The local detection engine did not load. Reload the extension.' };
  const result = globalThis.FutureXEngine.detectLink(url, { locale: 'en' });
  if (!result.ok) return { ok: false, error: result.error || 'The link could not be analysed locally.' };
  return { ok: true, result };
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create(
      {
        id: 'futurex-analyse-selection',
        title: 'Check selected text with FutureX Lab (local)',
        contexts: ['selection']
      },
      () => void chrome.runtime.lastError
    );
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'futurex-analyse-selection' || !tab?.id) return;
  const text = String(info.selectionText || '').trim();

  if (text.length < 12) {
    notify('Selection too short', 'Select at least 12 characters for a useful scam-risk check.');
    return;
  }
  if (text.length > 20000) {
    notify('Selection too long', 'Select up to 20,000 characters. Split longer text into sections.');
    return;
  }

  const host = hostOf(tab.url || '');
  const config = await settings();
  if (host && config.sites[host]?.selection === false) {
    notify('Disabled for this site', 'Selected-text analysis is switched off for this site in the extension popup.');
    return;
  }

  await chrome.storage.session.set({ pendingSelection: { text, host, tabId: tab.id } });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['selection.js'] }).catch(() => {
    notify('Could not open the prompt', 'This page does not allow extension prompts. Open the extension popup instead.');
  });
});

async function registerPolicyScript(origin, enabled) {
  const id = `fx-policy-${origin.replace(/[^a-z0-9]/gi, '-')}`.slice(0, 90);
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
    if (existing.length) {
      await chrome.scripting.unregisterContentScripts({ ids: [id] });
    }
    if (!enabled) return { ok: true };
    await chrome.scripting.registerContentScripts([
      {
        id,
        matches: [`${origin}/*`],
        js: ['policy.js'],
        css: ['policy.css'],
        runAt: 'document_idle',
        persistAcrossSessions: true
      }
    ]);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message || 'Could not register the site prompt.' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message?.type === 'ENGINE_INFO') {
      sendResponse({
        ok: engineReady(),
        version: engineReady() ? globalThis.FutureXEngine.version : null
      });
      return;
    }

    if (message?.type === 'CHECK_LINK_LOCAL') {
      sendResponse(localLinkAnalysis(message.url));
      return;
    }

    if (message?.type === 'ANALYZE_SELECTION_LOCAL') {
      const host = message.host || hostOf(sender?.tab?.url || '');
      const config = await settings();
      if (host && config.sites[host]?.selection === false) {
        sendResponse({ ok: false, error: 'Selected-text analysis is switched off for this site.' });
        return;
      }
      sendResponse(localMessageAnalysis(message.text));
      return;
    }

    if (message?.type === 'CHECK_WEBSITE') {
      const result = await request('/api/analyze/website', { input: message.url });
      if (result.ok && (await settings()).notify) {
        notify('Website check ready', result.data.analysis?.verdict || result.data.analysis?.summary || 'Open the extension to review the result.');
      }
      sendResponse(result);
      return;
    }

    if (message?.type === 'ANALYZE_SELECTION') {
      const result = await request('/api/analyze/message', { input: message.text });
      if (result.ok && (await settings()).notify) {
        const analysis = result.data.analysis || {};
        notify(
          'Selected text analysed',
          `${analysis.verdict || 'Result ready'} — risk score ${analysis.score ?? '—'}/100. Advisory only.`
        );
      }
      sendResponse(result);
      return;
    }

    if (message?.type === 'ANALYZE_POLICY_URL') {
      const result = await request('/api/analyze/website', { input: message.url });
      sendResponse(result);
      return;
    }

    if (message?.type === 'VALIDATE_TOKEN') {
      const config = await settings();
      if (!config.token) {
        sendResponse({ ok: false, auth: true, error: 'No token saved.' });
        return;
      }
      try {
        const response = await fetch(apiUrl(config.apiBase, '/api/auth/me'), {
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
          headers: { Authorization: `Bearer ${config.token}` }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.user) {
          sendResponse({ ok: false, auth: true, error: data.error || 'Token rejected.' });
          return;
        }
        sendResponse({ ok: true, user: data.user });
      } catch {
        sendResponse({ ok: false, error: 'Could not reach FutureX Lab.' });
      }
      return;
    }

    if (message?.type === 'SET_SITE_PROMPT') {
      sendResponse(await registerPolicyScript(message.origin, Boolean(message.enabled)));
      return;
    }

    if (message?.type === 'GET_SETTINGS') {
      const config = await settings();
      let apiBase;
      try { apiBase = globalThis.FutureXApiOrigin(config.apiBase); } catch { /* reconfigure the origin */ }
      sendResponse({ ok: true, settings: { apiBase, hasToken: Boolean(apiBase && config.token) } });
      return;
    }

    sendResponse({ ok: false, error: 'Unknown request.' });
  })();

  return true;
});
