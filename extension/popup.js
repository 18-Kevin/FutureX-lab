/* FutureX Lab Trust Lens — popup controller.
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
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
const checkLinkLocal = document.querySelector('#checkLinkLocal');
const checkSelectionLocal = document.querySelector('#checkSelectionLocal');
const scanPolicies = document.querySelector('#scanPolicies');
const mainStatus = document.querySelector('#mainStatus');
const siteResult = document.querySelector('#siteResult');
const policyResults = document.querySelector('#policyResults');
const policyList = document.querySelector('#policyList');
const siteSelection = document.querySelector('#siteSelection');
const notifyToggle = document.querySelector('#notifyToggle');
const tokenStatus = document.querySelector('#tokenStatus');
const reauth = document.querySelector('#reauth');
const backToLens = document.querySelector('#backToLens');
let connectedToApi = false;
const openExtensionPage = document.querySelector('#openExtensionPage');
const helpLink = document.querySelector('#helpLink');
const statusLink = document.querySelector('#statusLink');
const privacyLink = document.querySelector('#privacyLink');

let currentTab = null;
let currentHost = '';
let config = { ...DEFAULTS, sites: {} };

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
    tokenDot.setAttribute('aria-label', 'Account not connected');
    return false;
  }
  const result = await send({ type: 'VALIDATE_TOKEN' });
  if (result.ok) {
    tokenStatus.textContent = `connected as ${result.user.email}`;
    tokenDot.classList.add('on');
    tokenDot.setAttribute('aria-label', `Account connected as ${result.user.email}`);
    return true;
  }
  tokenStatus.textContent = result.error || 'token rejected';
  tokenDot.classList.remove('on');
  tokenDot.setAttribute('aria-label', 'Account token rejected');
  if (result.auth) {
    setStatus(mainStatus, 'The saved token is no longer valid. Local checks still work; create a new token to save reports.', true);
  }
  return false;
}

function showMain(connected = false) {
  connectedToApi = connected;
  setupPanel.hidden = true;
  reauth.textContent = connected ? 'Change token' : 'Connect account';
  mainPanel.hidden = false;
  apiBaseInput.value = config.apiBase;
  tokenInput.value = config.token;
  notifyToggle.checked = config.notify !== false;
  const site = config.sites[currentHost] || {};
  siteSelection.checked = site.selection !== false;
  checkSite.disabled = !currentHost || !connected;
  checkLinkLocal.disabled = !currentHost;
  checkSelectionLocal.disabled = !currentHost;
  siteSelection.disabled = !currentHost;
  updateSiteMode();
}

function updateSiteMode() {
  if (!currentHost) {
    siteMode.textContent = 'unavailable';
    return;
  }
  const site = config.sites[currentHost] || {};
  siteMode.textContent = site.selection === false ? 'selection off' : 'on demand';
}

function resultCard(analysis) {
  if (!siteResult) return;
  siteResult.replaceChildren();
  if (!analysis) return;
  delete siteResult.dataset.verdict;

  const verdict = document.createElement('h3');
  verdict.textContent = analysis.verdict || 'Analysis complete';

  const summary = document.createElement('p');
  summary.textContent = analysis.summary || 'No summary was produced.';

  const meta = document.createElement('p');
  meta.className = 'caveat';
  meta.textContent = ['low', 'unknown'].includes(analysis.confidence || 'unknown') ? 'Limited evidence' : 'Advisory result';

  const caveat = document.createElement('p');
  caveat.className = 'caveat';
  caveat.textContent =
    analysis.caveat ||
    'Automated evidence is not proof. Review the full report in FutureX Lab before acting.';

  const evidence = document.createElement('ul');
  for (const signal of (analysis.signals || []).slice(0, 5)) {
    const item = document.createElement('li');
    item.textContent = [signal.title, signal.evidence || signal.detail].filter(Boolean).join(' — ');
    evidence.append(item);
  }
  siteResult.append(verdict, summary, evidence, meta, caveat);
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'small';
  link.textContent = 'Open saved report in FutureX Lab';
  link.addEventListener('click', () => chrome.tabs.create({ url: `${config.apiBase}/dashboard` }));
  siteResult.appendChild(link);
  siteResult.hidden = false;
}

function renderEngineResult(engineResult) {
  if (!siteResult) return;
  siteResult.replaceChildren();
  siteResult.dataset.verdict = engineResult.verdict || 'uncertain';

  const score = document.createElement('div');
  score.className = 'score';
  const value = document.createElement('b');
  value.textContent = Number.isFinite(engineResult.score) ? `${engineResult.score}` : '—';
  const unit = document.createElement('small');
  unit.textContent = '/100 risk index';
  score.append(value, unit);
  const scoring = document.createElement('details');
  const scoringTitle = document.createElement('summary');
  scoringTitle.textContent = 'About the risk index';
  const scoreExplanation = document.createElement('p');
  scoreExplanation.textContent = 'The index summarizes detected signals. It is not a probability.';
  scoring.append(scoringTitle, score, scoreExplanation);

  const verdict = document.createElement('h3');
  verdict.textContent = engineResult.label || 'Check complete';

  const summary = document.createElement('p');
  summary.textContent = engineResult.summary || '';

  const list = document.createElement('ul');
  list.className = 'result-evidence';
  for (const item of (engineResult.evidence || []).slice(0, 5)) {
    const li = document.createElement('li');
    const strong = document.createElement('b');
    strong.textContent = `${item.title}: `;
    li.append(strong, document.createTextNode(item.detail || ''));
    list.appendChild(li);
  }

  const meta = document.createElement('p');
  meta.className = 'caveat';
  const coverage = engineResult.verdict === 'uncertain' || engineResult.confidence?.level === 'low' ? 'Limited evidence' : 'Local check';
  meta.textContent = `${coverage} · engine ${
    engineResult.meta?.engineVersion || globalThis.FutureXEngine?.version || '—'
  } · no network request`;

  const caveat = document.createElement('p');
  caveat.className = 'caveat';
  caveat.textContent = engineResult.caveat || 'Automated evidence is not proof. Verify through an official channel.';

  siteResult.append(verdict, summary, list, caveat, meta, scoring);
  siteResult.hidden = false;
}

async function checkLinkOffline() {
  if (!currentTab?.url) return;
  checkLinkLocal.disabled = true;
  setStatus(mainStatus, 'Running the shared engine locally…');
  const result = await send({ type: 'CHECK_LINK_LOCAL', url: currentTab.url });
  checkLinkLocal.disabled = false;

  if (!result.ok) {
    setStatus(mainStatus, result.error, true);
    return;
  }
  setStatus(mainStatus, 'Local link check complete. Nothing left this browser.');
  renderEngineResult(result.result);
}

async function checkSelectionOffline() {
  if (!currentTab?.id) return;
  checkSelectionLocal.disabled = true;
  setStatus(mainStatus, 'Reading the current selection locally…');
  try {
    const injection = await chrome.scripting.executeScript({
      target: { tabId: currentTab.id },
      func: () => String(window.getSelection()?.toString() || '')
    });
    const text = String(injection?.[0]?.result || '').trim();
    if (!text) {
      setStatus(mainStatus, 'Select some text on the page first.', true);
      return;
    }
    if (text.length < 12) {
      setStatus(mainStatus, 'Select at least 12 characters for a useful check.', true);
      return;
    }
    if (text.length > 20000) {
      setStatus(mainStatus, 'Select up to 20,000 characters. Split longer text into sections.', true);
      return;
    }
    const result = await send({ type: 'ANALYZE_SELECTION_LOCAL', text, host: currentHost });
    if (!result.ok) {
      setStatus(mainStatus, result.error, true);
      return;
    }
    setStatus(mainStatus, 'Local selected-text check complete. Nothing left this browser.');
    renderEngineResult(result.result);
  } catch {
    setStatus(mainStatus, 'This page does not allow extension scanning.', true);
  } finally {
    checkSelectionLocal.disabled = false;
  }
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
    const url = new URL(href);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || seen.has(href)) continue;
    const text = (anchor.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const descriptor = `${url.pathname} ${text}`;
    if (!keywords.test(descriptor.toLowerCase())) continue;
    seen.add(href);
    const kind = /cookie/i.test(descriptor)
      ? 'Cookie'
      : /terms|conditions/i.test(descriptor)
        ? 'Terms'
        : /privacy/i.test(descriptor)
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
        setStatus(mainStatus, 'Finding clauses in the policy…');
        const result = await send({ type: 'ANALYZE_POLICY_URL', url: entry.href, kind: entry.kind });
        analyze.disabled = false;
        if (!result.ok) {
          setStatus(mainStatus, result.error, true);
          return;
        }
        setStatus(mainStatus, 'Policy analysis complete. Review the evidence before relying on it.');
        resultCard(result.data.analysis);
      });

      item.append(link);
      if (['Privacy', 'Terms'].includes(entry.kind)) item.append(analyze);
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

async function toggleSiteSelection() {
  const site = { ...(config.sites[currentHost] || {}), selection: siteSelection.checked };
  await saveSettings({ sites: { ...config.sites, [currentHost]: site } });
  updateSiteMode();
}

saveTokenButton?.addEventListener('click', async () => {
  saveTokenButton.disabled = true;
  backToLens.disabled = true;
  setStatus(setupStatus, 'Checking the API and token…');
  try {
    const base = globalThis.FutureXApiOrigin(apiBaseInput.value);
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
    connectedToApi = false;
    const valid = await validateToken();
    if (!valid) {
      throw new Error('The token was rejected. Create a new token on the FutureX Lab website.');
    }

    setStatus(setupStatus, 'Connected. Choose a site action from the popup.');
    showMain(true);
    mainPanel.focus();
  } catch (error) {
    setStatus(setupStatus, error.message, true);
  } finally {
    saveTokenButton.disabled = false;
    backToLens.disabled = false;
  }
});

openWebsite?.addEventListener('click', async () => {
  try {
    const base = globalThis.FutureXApiOrigin(apiBaseInput.value);
    chrome.tabs.create({ url: `${base}/extension` });
  } catch {
    setStatus(setupStatus, 'Enter a valid HTTPS API address to open FutureX.', true);
  }
});

checkSite?.addEventListener('click', checkWebsite);
checkLinkLocal?.addEventListener('click', checkLinkOffline);
checkSelectionLocal?.addEventListener('click', checkSelectionOffline);
scanPolicies?.addEventListener('click', checkPolicies);
siteSelection?.addEventListener('change', toggleSiteSelection);

notifyToggle?.addEventListener('change', async () => {
  await saveSettings({ notify: notifyToggle.checked });
  setStatus(mainStatus, notifyToggle.checked ? 'Completion notifications on.' : 'Completion notifications off.');
});

reauth?.addEventListener('click', () => {
  mainPanel.hidden = true;
  setupPanel.hidden = false;
  tokenInput.value = '';
  setStatus(setupStatus, connectedToApi ? 'Paste a new token to reconnect.' : '');
  tokenInput.focus();
});

backToLens?.addEventListener('click', () => {
  showMain(connectedToApi);
  reauth.focus();
});

openExtensionPage?.addEventListener('click', () => {
  openConfiguredPage('/extension');
});

privacyLink?.addEventListener('click', (event) => {
  event.preventDefault();
  openConfiguredPage('/privacy');
});

helpLink?.addEventListener('click', (event) => {
  event.preventDefault();
  openConfiguredPage('/help');
});

statusLink?.addEventListener('click', (event) => {
  event.preventDefault();
  openConfiguredPage('/status');
});

function openConfiguredPage(path) {
  try {
    chrome.tabs.create({ url: globalThis.FutureXApiOrigin(config.apiBase) + path });
  } catch (error) {
    setStatus(setupPanel.hidden ? mainStatus : setupStatus, error.message, true);
  }
}

(async function boot() {
  await loadSettings();
  apiBaseInput.value = config.apiBase;
  tokenInput.value = config.token;

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs?.[0] || null;
  currentHost = hostOf(currentTab?.url || '');
  siteHost.textContent = currentHost || 'Unsupported page';
  siteHost.title = currentHost || '';

  if (!currentHost) {
    checkSite.disabled = true;
    checkLinkLocal.disabled = true;
    checkSelectionLocal.disabled = true;
    scanPolicies.disabled = true;
    setStatus(mainStatus, 'Open a normal http(s) page to use the lens.', true);
  }

  showMain();
  connectedToApi = await validateToken();
  if (setupPanel.hidden) showMain(connectedToApi);
})();
