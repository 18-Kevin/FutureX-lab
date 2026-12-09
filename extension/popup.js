/* FutureX Lab Trust Lens — popup controller. */
'use strict';

const DEFAULTS = {
  apiBase: 'http://localhost:3000',
  token: '',
  notify: true,
  sites: {}
};

const tokenDot = document.querySelector('#tokenDot');
const setupPanel = document.querySelector('#setupPanel');
const mainPanel = document.querySelector('#mainPanel');
const apiBaseInput = document.querySelector('#apiBase');
const tokenInput = document.querySelector('#tokenInput');
const saveTokenButton = document.querySelector('#saveToken');
const openWebsite = document.querySelector('#openWebsite');
const setupStatus = document.querySelector('#setupStatus');
const siteHost = document.querySelector('#siteHost');
const siteMode = document.querySelector('#siteMode');
const checkSite = document.querySelector('#checkSite');
const scanPolicies = document.querySelector('#scanPolicies');
const mainStatus = document.querySelector('#mainStatus');
const siteResult = document.querySelector('#siteResult');
const policyResults = document.querySelector('#policyResults');
const policyList = document.querySelector('#policyList');
const sitePrompt = document.querySelector('#sitePrompt');
const siteSelection = document.querySelector('#siteSelection');
const notifyToggle = document.querySelector('#notifyToggle');
const tokenStatus = document.querySelector('#tokenStatus');
const reauth = document.querySelector('#reauth');
const openExtensionPage = document.querySelector('#openExtensionPage');
const privacyLink = document.querySelector('#privacyLink');

let currentTab = null;
let currentHost = '';
let currentOrigin = '';
let config = { ...DEFAULTS, sites: {} };

function normaliseBase(value) {
  const raw = String(value || '').trim().replace(/\/+$/, '');
  if (!raw) throw new Error('Enter the FutureX Lab API address.');
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('The API address must start with http:// or https://.');
  }
  return url.origin;
}

function hostOf(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.host;
  } catch {
    return '';
  }
}

function setStatus(element, message, error = false) {
  if (!element) return;
  element.textContent = message || '';
  element.classList.toggle('error', Boolean(error));
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(DEFAULTS);
  config = {
    ...DEFAULTS,
    ...stored,
    sites: stored.sites && typeof stored.sites === 'object' ? stored.sites : {}
  };
  return config;
}

async function saveSettings(patch) {
  config = { ...config, ...patch };
  await chrome.storage.local.set(config);
  return config;
}

function send(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, error: 'No response from the extension worker.' });
    });
  });
}

async function validateToken() {
  if (!config.token) {
    tokenStatus.textContent = 'no token';
    tokenDot.classList.remove('on');
    return false;
  }
  const result = await send({ type: 'VALIDATE_TOKEN' });
  if (result.ok) {
    tokenStatus.textContent = `connected as ${result.user.email}`;
    tokenDot.classList.add('on');
    return true;
  }
  tokenStatus.textContent = result.error || 'token rejected';
  tokenDot.classList.remove('on');
  if (result.auth) {
    mainPanel.hidden = true;
    setupPanel.hidden = false;
    setStatus(setupStatus, 'The saved token is no longer valid. Create a new one on the website.', true);
  }
  return false;
}

function showMain() {
  setupPanel.hidden = true;
  mainPanel.hidden = false;
  apiBaseInput.value = config.apiBase;
  tokenInput.value = config.token;
  notifyToggle.checked = config.notify !== false;
  const site = config.sites[currentHost] || {};
  sitePrompt.checked = Boolean(site.prompt);
  siteSelection.checked = site.selection !== false;
  updateSiteMode();
}

function updateSiteMode() {
  if (!currentHost) {
    siteMode.textContent = 'unavailable';
    return;
  }
  const site = config.sites[currentHost] || {};
  siteMode.textContent = site.prompt ? 'prompt on' : site.selection === false ? 'selection off' : 'on demand';
}

function resultCard(analysis) {
  if (!siteResult) return;
  siteResult.replaceChildren();
  if (!analysis) return;

  const score = document.createElement('div');
  score.className = 'score';
  const value = document.createElement('b');
  value.textContent = Number.isFinite(Number(analysis.score)) ? `${analysis.score}` : '—';
  const unit = document.createElement('small');
  unit.textContent = analysis.type === 'text' ? '/100 synthetic-style signal' : '/100 credibility signal';
  score.append(value, unit);

  const verdict = document.createElement('h3');
  verdict.textContent = analysis.verdict || 'Analysis complete';

  const summary = document.createElement('p');
  summary.textContent = analysis.summary || 'No summary was produced.';

  const meta = document.createElement('p');
  meta.className = 'caveat';
  meta.textContent = `${analysis.confidence || 'unknown'} confidence · ${analysis.scoreLabel || ''} · advisory only`;

  const caveat = document.createElement('p');
  caveat.className = 'caveat';
  caveat.textContent =
    analysis.caveat ||
    'Automated evidence is not proof. Review the full report in FutureX Lab before acting.';

  siteResult.append(score, verdict, summary, meta, caveat);
  if (analysis.type !== 'text') {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'small';
    link.textContent = 'Open full report in FutureX Lab';
    link.addEventListener('click', () => {
      chrome.tabs.create({ url: `${config.apiBase}/dashboard` });
    });
    siteResult.appendChild(link);
  }
  siteResult.hidden = false;
}

async function checkWebsite() {
  if (!currentTab?.url) return;
  const confirmed = confirm(
    `Send this page URL to FutureX Lab for a credibility check?\n\n${currentTab.url}\n\nThe server will fetch the public page. No page content is read from this browser tab.`
  );
  if (!confirmed) return;

  checkSite.disabled = true;
  setStatus(mainStatus, 'Checking website credibility…');
  const result = await send({ type: 'CHECK_WEBSITE', url: currentTab.url });
  checkSite.disabled = false;

  if (!result.ok) {
    setStatus(mainStatus, result.error, true);
    return;
  }
  setStatus(mainStatus, 'Website check complete. Advisory result, not a certification.');
  resultCard(result.data.analysis);
}

function scanPage() {
  const anchors = [...document.querySelectorAll('a[href]')];
  const seen = new Set();
  const found = [];
  const keywords = /privacy|terms|conditions|cookie|legal|data policy/;

  for (const anchor of anchors) {
    let href = '';
    try {
      href = new URL(anchor.getAttribute('href'), location.href).href;
    } catch {
      continue;
    }
    if (!/^https?:/i.test(href) || seen.has(href)) continue;
    const text = (anchor.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!keywords.test(`${href} ${text}`.toLowerCase())) continue;
    seen.add(href);
    const kind = /cookie/i.test(`${href} ${text}`)
      ? 'Cookie'
      : /terms|conditions/i.test(`${href} ${text}`)
        ? 'Terms'
        : /privacy/i.test(`${href} ${text}`)
          ? 'Privacy'
          : 'Legal';
    found.push({ href, text: text || href, kind });
    if (found.length >= 8) break;
  }
  return found;
}

async function checkPolicies() {
  if (!currentTab?.id) return;
  scanPolicies.disabled = true;
  setStatus(mainStatus, 'Scanning this page locally…');
  try {
    const injection = await chrome.scripting.executeScript({
      target: { tabId: currentTab.id },
      func: scanPage
    });
    const found = injection?.[0]?.result || [];
    policyList.replaceChildren();
    policyResults.hidden = false;

    if (!found.length) {
      const item = document.createElement('li');
      item.textContent = 'No privacy, terms or cookie links found in the page HTML.';
      policyList.appendChild(item);
      setStatus(mainStatus, 'Nothing was sent. The scan stayed in this tab.');
      return;
    }

    for (const entry of found) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = entry.href;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = `${entry.kind} · ${entry.text}`;
      link.title = entry.href;

      const analyze = document.createElement('button');
      analyze.type = 'button';
      analyze.className = 'small primary';
      analyze.textContent = 'Analyse';
      analyze.addEventListener('click', async () => {
        const confirmed = confirm(
          `Send this policy URL to FutureX Lab for analysis?\n\n${entry.href}\n\nThe server will fetch the public page.`
        );
        if (!confirmed) return;
        analyze.disabled = true;
        setStatus(mainStatus, 'Analysing policy credibility…');
        const result = await send({ type: 'ANALYZE_POLICY_URL', url: entry.href });
        analyze.disabled = false;
        if (!result.ok) {
          setStatus(mainStatus, result.error, true);
          return;
        }
        setStatus(mainStatus, 'Policy analysis complete. Review the evidence before relying on it.');
        resultCard(result.data.analysis);
      });

      item.append(link, analyze);
      policyList.appendChild(item);
    }
    setStatus(mainStatus, `${found.length} link${found.length === 1 ? '' : 's'} found locally. Nothing has been sent.`);
  } catch {
    setStatus(
      mainStatus,
      'This page does not allow extension scanning. Try a normal public http(s) page.',
      true
    );
  } finally {
    scanPolicies.disabled = false;
  }
}

async function toggleSitePrompt() {
  if (!currentOrigin) {
    sitePrompt.checked = false;
    return;
  }

  if (!sitePrompt.checked) {
    const site = { ...(config.sites[currentHost] || {}), prompt: false };
    await saveSettings({ sites: { ...config.sites, [currentHost]: site } });
    await send({ type: 'SET_SITE_PROMPT', origin: currentOrigin, enabled: false });
    updateSiteMode();
    return;
  }

  const granted = await chrome.permissions.request({ origins: [`${currentOrigin}/*`] });
  if (!granted) {
    sitePrompt.checked = false;
    setStatus(mainStatus, 'Site access was not granted, so the prompt stays off.', true);
    return;
  }

  const site = { ...(config.sites[currentHost] || {}), prompt: true, promptDismissed: false };
  await saveSettings({ sites: { ...config.sites, [currentHost]: site } });
  const result = await send({ type: 'SET_SITE_PROMPT', origin: currentOrigin, enabled: true });
  if (!result.ok) {
    sitePrompt.checked = false;
    setStatus(mainStatus, result.error || 'The site prompt could not be enabled.', true);
    return;
  }
  updateSiteMode();
  setStatus(mainStatus, 'Policy prompt enabled for this site. Reload the page to see it.');
}

async function toggleSiteSelection() {
  const site = { ...(config.sites[currentHost] || {}), selection: siteSelection.checked };
  await saveSettings({ sites: { ...config.sites, [currentHost]: site } });
  updateSiteMode();
}

saveTokenButton?.addEventListener('click', async () => {
  saveTokenButton.disabled = true;
  setStatus(setupStatus, 'Checking the API and token…');
  try {
    const base = normaliseBase(apiBaseInput.value);
    const token = tokenInput.value.trim();
    if (!/^fx_ext_[A-Za-z0-9_-]{20,}$/.test(token)) {
      throw new Error('That does not look like a FutureX extension token.');
    }

    const granted = await chrome.permissions.request({ origins: [`${base}/*`] });
    if (!granted) {
      throw new Error('API access was not granted. The extension needs permission for the FutureX API address.');
    }

    await saveSettings({ apiBase: base, token });
    await loadSettings();
    const valid = await validateToken();
    if (!valid) {
      throw new Error('The token was rejected. Create a new token on the FutureX Lab website.');
    }

    setStatus(setupStatus, 'Connected. Choose a site action from the popup.');
    showMain();
  } catch (error) {
    setStatus(setupStatus, error.message, true);
  } finally {
    saveTokenButton.disabled = false;
  }
});

openWebsite?.addEventListener('click', async () => {
  try {
    const base = normaliseBase(apiBaseInput.value);
    chrome.tabs.create({ url: `${base}/extension` });
  } catch {
    chrome.tabs.create({ url: 'http://localhost:3000/extension' });
  }
});

checkSite?.addEventListener('click', checkWebsite);
scanPolicies?.addEventListener('click', checkPolicies);
sitePrompt?.addEventListener('change', toggleSitePrompt);
siteSelection?.addEventListener('change', toggleSiteSelection);

notifyToggle?.addEventListener('change', async () => {
  await saveSettings({ notify: notifyToggle.checked });
  setStatus(mainStatus, notifyToggle.checked ? 'Completion notifications on.' : 'Completion notifications off.');
});

reauth?.addEventListener('click', () => {
  mainPanel.hidden = true;
  setupPanel.hidden = false;
  tokenInput.value = '';
  setStatus(setupStatus, 'Paste a new token to reconnect.');
});

openExtensionPage?.addEventListener('click', () => {
  chrome.tabs.create({ url: `${config.apiBase}/extension` });
});

privacyLink?.addEventListener('click', (event) => {
  event.preventDefault();
  chrome.tabs.create({ url: `${config.apiBase}/privacy` });
});

(async function boot() {
  await loadSettings();
  apiBaseInput.value = config.apiBase;
  tokenInput.value = config.token;

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs?.[0] || null;
  currentHost = hostOf(currentTab?.url || '');
  currentOrigin = currentHost ? new URL(currentTab.url).origin : '';
  siteHost.textContent = currentHost || 'Unsupported page';
  siteHost.title = currentHost || '';

  if (!currentHost) {
    checkSite.disabled = true;
    scanPolicies.disabled = true;
    setStatus(mainStatus, 'Open a normal http(s) page to use the lens.', true);
  }

  if (!config.token) {
    setupPanel.hidden = false;
    mainPanel.hidden = true;
    setStatus(setupStatus, 'No token saved yet.');
    return;
  }

  const valid = await validateToken();
  if (valid) showMain();
})();
