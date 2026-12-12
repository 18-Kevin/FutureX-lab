/*
 * FutureX Lab desktop renderer.
 * Everything here is presentation only: detection, clipboard, network
 * and notifications are handled by the main process through window.futurex.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const bridge = window.futurex;
const app = {
  state: null,
  scanMode: 'message',
  busy: false,
  accountEmail: ''
};

const VIEW_TITLES = {
  scan: 'Scan a message or link',
  history: 'Saved analysis history',
  settings: 'Settings and account'
};

const SCAN_COPY = {
  message: {
    heading: 'Check a suspicious message',
    hint: 'Paste the full message, including the sender line if you have it.',
    demo:
      'URGENT: Your parcel could not be delivered because the address is incomplete. ' +
      'Pay the redelivery fee within 24 hours at https://royalmail-redelivery.top/pay or the parcel will be returned. ' +
      'Reply STOP to opt out.'
  },
  link: {
    heading: 'Check a link before you click',
    hint: 'The link is parsed locally: look-alike domains, punycode, risky endings, credentials and pressure keywords.',
    demo: 'http://paypa1-secure-login.top/account/verify?session=482913'
  }
};

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

let toastTimer = null;
function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('visible'), 3200);
}

function setStatus(node, message, kind = '', action = null) {
  if (!node) return;
  node.replaceChildren();
  if (message) node.appendChild(document.createTextNode(message));
  node.classList.toggle('error', kind === 'error');
  node.classList.toggle('ok', kind === 'ok');

  if (action?.label && typeof action.onClick === 'function') {
    const button = el('button', 'status-action', action.label);
    button.type = 'button';
    button.addEventListener('click', action.onClick);
    node.appendChild(button);
  }
}

function confidenceText(confidence) {
  if (!confidence) return '';
  if (typeof confidence === 'string') return confidence;
  return confidence.level || confidence.label || '';
}

function riskClass(result) {
  if (result.verdict === 'high' || result.state === 'concerns') return 'high';
  if (result.verdict === 'low' || result.state === 'clear') return 'low';
  return 'uncertain';
}

function severityClass(severity) {
  if (severity === 'high' || severity === 'bad') return 'sev-high';
  if (severity === 'medium' || severity === 'warn') return 'sev-medium';
  return 'sev-low';
}

function actionText(action) {
  if (typeof action === 'string') return action;
  if (action && typeof action === 'object') return action.text || action.label || '';
  return '';
}

function renderAnalysis(result, target) {
  target.replaceChildren();
  const risk = riskClass(result);
  target.className = `result-panel risk-${risk}`;
  target.hidden = false;

  const head = el('div', 'result-head');

  const scoreWrap = el('div', 'result-score');
  const score = el('b', '', Number.isFinite(result.score) ? String(result.score) : '—');
  const scoreUnit = el('small', '', '/100 risk index');
  scoreWrap.title = 'This index summarizes the engine’s signals. It is not a probability.';
  scoreWrap.append(score, scoreUnit);

  const verdictWrap = el('div', 'result-verdict');
  const verdict = el('strong', '', result.label || result.verdict || 'Check complete');
  const confidence = confidenceText(result.confidence);
  const confidenceLine = el(
    'span',
    '',
    risk === 'uncertain' || !confidence || /low|limited/i.test(confidence) ? 'Limited evidence' : 'Advisory result'
  );
  verdictWrap.append(verdict, confidenceLine);
  head.append(verdictWrap, scoreWrap);

  const summary = el('p', 'result-summary', result.summary || '');

  const evidenceItems = Array.isArray(result.evidence) ? result.evidence : [];
  const signalItems = Array.isArray(result.signals) ? result.signals : [];
  const items = evidenceItems.length ? evidenceItems : signalItems;
  const actions = Array.isArray(result.actions) ? result.actions.map(actionText).filter(Boolean) : [];
  const notes = Array.isArray(result.takeaways) ? result.takeaways.filter(Boolean) : [];

  const grid = el('div', 'result-grid');

  const evidenceColumn = el('div');
  evidenceColumn.appendChild(el('h3', '', items.length ? 'Evidence' : 'Scope'));
  const evidenceList = el('ul');
  if (items.length) {
    for (const item of items.slice(0, 8)) {
      const li = el('li', severityClass(item.severity || item.status));
      li.appendChild(el('b', '', item.title || item.id || 'Signal'));
      if (item.detail) li.appendChild(el('span', '', item.detail));
      evidenceList.appendChild(li);
    }
  } else {
    evidenceList.appendChild(el('li', '', result.summary || 'No individual signals were returned.'));
  }
  evidenceColumn.appendChild(evidenceList);

  const actionColumn = el('div');
  actionColumn.appendChild(el('h3', '', actions.length ? 'Protective actions' : 'Notes'));
  const actionList = el('ul');
  const listItems = actions.length ? actions : notes;
  if (listItems.length) {
    for (const item of listItems.slice(0, 8)) {
      actionList.appendChild(el('li', '', item));
    }
  } else {
    actionList.appendChild(el('li', '', 'Treat automated findings as one input and verify through an official channel.'));
  }
  actionColumn.appendChild(actionList);

  grid.append(actionColumn, evidenceColumn);

  const caveat = el('p', 'result-caveat', result.caveat || 'Automated findings are advisory, not proof.');

  const meta = el('p', 'result-meta');
  const metaBits = [];
  if (result.kind) metaBits.push(`kind: ${result.kind}`);
  if (result.meta?.engineVersion) metaBits.push(`engine: ${result.meta.engineVersion}`);
  if (result.meta?.modelVersion) metaBits.push(`model: ${result.meta.modelVersion}`);
  if (result.metrics?.words) metaBits.push(`words: ${result.metrics.words}`);
  metaBits.push('local analysis');
  meta.textContent = metaBits.join(' · ');

  target.append(head, summary, grid, caveat, meta);
}

function appendSyncNote(target, sync) {
  if (!sync) return;
  const note = el('p', `sync-note ${sync.saved ? 'ok' : 'error'}`);
  note.textContent = sync.saved
    ? 'Saved to your account history.'
    : `Local result only. ${sync.error || 'The result was not saved.'}`;
  if (!sync.saved) {
    const settingsButton = el('button', '', 'Open settings');
    settingsButton.type = 'button';
    settingsButton.addEventListener('click', () => switchView('settings', { focus: true }));
    note.appendChild(settingsButton);
  }
  target.appendChild(note);
}

function switchView(view, { focus = false } = {}) {
  if (!VIEW_TITLES[view]) return;
  $$('.nav-item').forEach((item) => {
    const active = item.dataset.view === view;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  $$('.view').forEach((panel) => panel.classList.toggle('active', panel.dataset.viewPanel === view));
  $('#viewTitle').textContent = VIEW_TITLES[view];

  if (view === 'history') loadHistory();
  if (view === 'settings') syncSettingsForm();
  if (focus) $('#viewTitle').focus();
}

function loadExample() {
  const demo = SCAN_COPY[app.scanMode].demo;
  if (app.scanMode === 'message') {
    $('#messageInput').value = demo;
    $('#messageCount').textContent = demo.length.toLocaleString();
  } else {
    $('#linkInput').value = demo;
  }
  setStatus($('#scanStatus'), 'Example loaded. Run a local check when ready.');
}

function syncOnboarding() {
  const panel = $('#onboardingPanel');
  if (panel) panel.hidden = Boolean(app.state?.settings?.onboardingDone);
}

async function dismissOnboarding() {
  const panel = $('#onboardingPanel');
  if (panel) panel.hidden = true;
  try {
    app.state = await bridge.saveSettings({ onboardingDone: true });
  } catch {
    // The guide stays hidden for this session even if the preference cannot be written.
  }
}

function switchScanMode(mode) {
  if (!SCAN_COPY[mode]) return;
  app.scanMode = mode;
  $$('[data-scan-mode]').forEach((tab) => {
    const active = tab.dataset.scanMode === mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
  });
  $$('[data-scan-panel]').forEach((panel) => panel.classList.toggle('active', panel.dataset.scanPanel === mode));
  $('#scanHeading').textContent = SCAN_COPY[mode].heading;
  $('#scanHint').textContent = SCAN_COPY[mode].hint;
  $('#scanResult').hidden = true;
  setStatus($('#scanStatus'), '');
  $('#demoButton').textContent = mode === 'link' ? 'Load example link' : 'Load example message';
}

function currentScanInput() {
  if (app.scanMode === 'message') return { kind: 'message', value: $('#messageInput').value, channel: $('#messageChannel').value };
  return { kind: 'link', value: $('#linkInput').value };
}

async function runScan({ save = false } = {}) {
  if (app.busy) return;
  const { kind, value, channel } = currentScanInput();
  const status = $('#scanStatus');
  const target = $('#scanResult');
  const localButton = $('#scanLocalButton');
  const saveButton = $('#scanSaveButton');

  app.busy = true;
  localButton.disabled = true;
  saveButton.disabled = true;
  setStatus(status, save ? 'Checking locally, then saving to your account…' : 'Running the local engine…');

  try {
    let response;
    if (kind === 'message') response = await bridge.analyzeMessage({ text: value, channel, save });
    else response = await bridge.analyzeLink({ url: value, save });

    if (!response?.ok) {
      setStatus(status, response?.error || 'The check could not be completed.', 'error', {
        label: 'Try again',
        onClick: () => runScan({ save })
      });
      return;
    }

    renderAnalysis(response.result, target);
    appendSyncNote(target, response.sync);
    setStatus(status, save ? 'Analysis complete.' : 'Local analysis complete. Nothing was uploaded.', 'ok');
    target.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'nearest'
    });
  } catch {
    setStatus(status, 'The check failed unexpectedly. Your input is still here.', 'error', {
      label: 'Try again',
      onClick: () => runScan({ save })
    });
  } finally {
    app.busy = false;
    localButton.disabled = false;
    saveButton.disabled = !app.state?.hasToken;
  }
}

async function checkClipboard() {
  const response = await bridge.analyzeClipboard();
  if (!response?.ok) {
    toast(response?.error || 'The clipboard could not be checked.');
    return;
  }
  switchView('scan');
  switchScanMode('message');
  renderAnalysis(response.result, $('#scanResult'));
  setStatus($('#scanStatus'), 'Clipboard checked locally. Nothing was uploaded.', 'ok');
}

async function loadHistory() {
  const list = $('#historyList');
  const status = $('#historyStatus');
  if (!app.state?.hasToken) {
    list.replaceChildren(el('p', 'empty', 'Connect an account on the Settings page to load saved history.'));
    setStatus(status, '');
    return;
  }

  setStatus(status, 'Loading saved history…');
  try {
    const response = await bridge.listHistory({
      type: $('#historyType').value,
      limit: 30
    });
    if (!response?.ok) {
      setStatus(status, response?.error || 'History could not be loaded.', 'error', {
        label: 'Retry',
        onClick: loadHistory
      });
      return;
    }

    list.replaceChildren();
    if (!response.items?.length) {
      list.appendChild(el('p', 'empty', 'No saved analyses match this filter yet.'));
      setStatus(status, '');
      return;
    }

    for (const item of response.items) {
      const archived = ['authenticity', 'text', 'document', 'image', 'video', 'platform', 'refine'].includes(item.type);
      const risk = archived ? 'uncertain' : /high risk/i.test(item.verdict || '')
        ? 'high'
        : /uncertain|inconclusive|anomal/i.test(item.verdict || '')
          ? 'uncertain'
          : 'low';
      const row = el('div', `history-item risk-${risk}`);
      row.appendChild(el('span', 'history-type', item.type || 'analysis'));

      const main = el('div', 'history-main');
      main.appendChild(el('b', '', item.title || item.verdict || 'Analysis'));
      const detail = archived ? 'Archived result. Open your account history to review it.' : [item.verdict, item.summary].filter(Boolean).join(' · ');
      main.appendChild(el('span', '', detail.slice(0, 220)));
      row.appendChild(main);

      const score = el('div', 'history-score');
      score.textContent = item.score == null || !['message', 'link'].includes(item.type) ? '—' : String(item.score);
      score.appendChild(el('small', '', item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''));
      row.appendChild(score);

      list.appendChild(row);
    }
    setStatus(status, `${response.items.length} result(s) loaded.`, 'ok');
  } catch {
    setStatus(status, 'History could not be loaded. Local checks still work.', 'error', {
      label: 'Retry',
      onClick: loadHistory
    });
  }
}

function syncSettingsForm() {
  if (!app.state) return;
  const settings = app.state.settings;
  $('#apiBase').value = settings.apiBase || 'http://localhost:3000';
  $('#tokenInput').value = '';
  $('#notifyToggle').checked = Boolean(settings.notify);
  $('#localeSelect').value = settings.locale || 'en';
  $('#disconnectButton').hidden = !app.state.hasToken;
  $('#tokenStorageNote').textContent = app.state.encryptionAvailable
    ? 'The token is encrypted with the operating system credential store. It is never shown again after saving.'
    : 'OS credential encryption is unavailable on this system, so the token will be kept in memory for this session only.';
  renderAccountState();
}

function renderAccountState() {
  if (!app.state) return;
  const connected = Boolean(app.state.hasToken);
  const storage = app.state.encryptionAvailable ? 'OS credential store' : 'This session only';
  const pill = $('#accountPill');
  pill.classList.toggle('connected', connected);
  pill.title = connected
    ? 'Account connected. Saved history is available when the server is reachable.'
    : 'Offline checks only. Connect an account to save history.';
  $('#accountLabel').textContent = connected ? 'Account connected' : 'Offline only';
  $('#syncState').textContent = connected ? 'Save and history on' : 'Local checks only';
  $('#tokenState').textContent = storage;
  $('#accountSummary').textContent = connected
    ? `${app.accountEmail ? `Connected as ${app.accountEmail}. ` : 'Account connected. '}Saved history needs a reachable FutureX server.`
    : 'No account connected. Local scans, clipboard checks and link checks work without internet.';
  $('#testConnection').hidden = !connected;
  $('#scanSaveButton').disabled = !connected || app.busy;
  $('#disconnectButton').hidden = !connected;
  $('#appVersion').textContent = app.state.version || '—';
  $('#engineVersion').textContent = app.state.engineVersion || '—';
  $('#aboutVersion').textContent = app.state.version || '—';
  $('#aboutEngine').textContent = app.state.engineVersion || '—';
}

async function connectAccount(event) {
  event.preventDefault();
  const status = $('#accountStatus');
  const button = $('#connectButton');
  const token = $('#tokenInput').value.trim();

  if (!token) {
    setStatus(status, 'Paste an app token created on the FutureX Lab website.', 'error');
    return;
  }

  button.disabled = true;
  setStatus(status, 'Checking the token with your server…');
  try {
    const response = await bridge.connectAccount({ apiBase: $('#apiBase').value, token });
    if (!response?.ok) {
      setStatus(status, response?.error || 'The account could not be connected.', 'error');
      return;
    }
    app.state = response.state;
    app.accountEmail = response.user?.email || '';
    syncSettingsForm();
    setStatus(status, `Connected as ${response.user?.email || 'your account'}.`, 'ok');
    toast('Account connected. Save buttons are now available.');
  } catch {
    setStatus(status, 'The account could not be connected. Local checks still work.', 'error');
  } finally {
    button.disabled = false;
  }
}

async function disconnectAccount() {
  const status = $('#accountStatus');
  const encrypted = Boolean(app.state?.encryptionAvailable);
  const response = await bridge.disconnectAccount();
  app.state = response;
  app.accountEmail = '';
  syncSettingsForm();
  setStatus(
    status,
    encrypted
      ? 'Disconnected. The saved token was removed from this computer.'
      : 'Disconnected. The session token was cleared.',
    'ok'
  );
}

async function testConnection() {
  const status = $('#accountStatus');
  const button = $('#testConnection');
  button.disabled = true;
  setStatus(status, 'Testing the saved token…');
  try {
    const response = await bridge.listHistory({ type: 'all', limit: 1 });
    if (!response?.ok) {
      setStatus(status, response?.error || 'The saved token could not be verified.', 'error', {
        label: 'Reconnect',
        onClick: () => $('#tokenInput').focus()
      });
      return;
    }
    setStatus(status, 'Connection verified. Saved history is reachable.', 'ok');
  } catch {
    setStatus(status, 'Connection test failed. Local checks still work.', 'error');
  } finally {
    button.disabled = false;
  }
}

function openSitePage(path, statusNode = null) {
  try {
    const base = (app.state?.settings?.apiBase || 'http://localhost:3000').replace(/\/+$/, '');
    bridge.openExternal(`${base}${path}`).then((response) => {
      if (response?.ok === false) {
        setStatus(statusNode, 'The page could not be opened. Check the API address in Settings.', 'error');
      }
    }).catch(() => {
      setStatus(statusNode, 'The page could not be opened. Check the API address in Settings.', 'error');
    });
  } catch {
    setStatus(statusNode, 'The page could not be opened. Check the API address in Settings.', 'error');
  }
}

async function savePreference(patch, statusNode) {
  try {
    app.state = await bridge.saveSettings(patch);
    setStatus(statusNode, 'Preference saved.', 'ok');
  } catch {
    setStatus(statusNode, 'The preference could not be saved.', 'error');
  }
}

async function checkUpdates() {
  const status = $('#updateStatus');
  const button = $('#checkUpdates');
  button.disabled = true;
  setStatus(status, 'Checking the configured update feed…');
  try {
    const response = await bridge.checkUpdates();
    const failed = response?.status === 'failed';
    setStatus(
      status,
      response?.message || 'No update information was returned.',
      failed ? 'error' : '',
      failed ? { label: 'Try again', onClick: checkUpdates } : null
    );
  } catch {
    setStatus(status, 'The update check failed.', 'error', {
      label: 'Try again',
      onClick: checkUpdates
    });
  } finally {
    button.disabled = false;
  }
}

function bind() {
  $$('[data-view]').forEach((button) => {
    button.addEventListener('click', () => switchView(button.dataset.view, { focus: true }));
  });

  $$('[data-scan-mode]').forEach((tab) => {
    tab.addEventListener('click', () => switchScanMode(tab.dataset.scanMode));
    tab.addEventListener('keydown', (event) => {
      const tabKey = {
        ArrowLeft: app.scanMode === 'link' ? 'message' : 'link',
        ArrowRight: app.scanMode === 'link' ? 'message' : 'link',
        Home: 'message',
        End: 'link'
      }[event.key];
      if (!tabKey) return;
      event.preventDefault();
      switchScanMode(tabKey);
      $$('[data-scan-mode]').find((item) => item.dataset.scanMode === tabKey).focus();
    });
  });

  $('#demoButton').addEventListener('click', loadExample);

  $('#onboardingDismiss').addEventListener('click', dismissOnboarding);
  $('#onboardingExample').addEventListener('click', () => {
    switchScanMode('message');
    loadExample();
    $('#messageInput').focus();
  });
  $('#onboardingHelp').addEventListener('click', () => {
    const details = $('#offlineHelp');
    details.open = true;
    details.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'nearest'
    });
    details.querySelector('summary').focus();
  });

  $('#messageInput').addEventListener('input', () => {
    $('#messageCount').textContent = $('#messageInput').value.length.toLocaleString();
  });

  $('#messageInput').addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') runScan();
  });
  $('#linkInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') runScan();
  });

  $('#scanLocalButton').addEventListener('click', () => runScan());
  $('#scanSaveButton').addEventListener('click', () => runScan({ save: true }));
  $('#clipboardButton').addEventListener('click', checkClipboard);

  $('#offlineHelpSettings').addEventListener('click', () => {
    switchView('settings', { focus: true });
    $('#apiBase').focus();
  });
  $('#offlineHelpCentre').addEventListener('click', () => openSitePage('/help', $('#helpStatus')));
  $('#offlineHelpStatus').addEventListener('click', () => openSitePage('/status', $('#helpStatus')));

  $('#refreshHistory').addEventListener('click', loadHistory);
  $('#historyType').addEventListener('change', loadHistory);

  $('#accountForm').addEventListener('submit', connectAccount);
  $('#disconnectButton').addEventListener('click', disconnectAccount);
  $('#testConnection').addEventListener('click', testConnection);
  $('#notifyToggle').addEventListener('change', () => {
    savePreference({ notify: $('#notifyToggle').checked }, $('#preferencesStatus'));
  });
  $('#localeSelect').addEventListener('change', () => {
    savePreference({ locale: $('#localeSelect').value }, $('#preferencesStatus'));
  });
  $('#showOnboarding').addEventListener('click', () => {
    switchView('scan', { focus: true });
    $('#onboardingPanel').hidden = false;
    $('#onboardingDismiss').focus();
  });

  $('#checkUpdates').addEventListener('click', checkUpdates);
  $('#privacyLink').addEventListener('click', () => openSitePage('/privacy', $('#siteLinksStatus')));
  $('#settingsHelp').addEventListener('click', () => openSitePage('/help', $('#siteLinksStatus')));
  $('#settingsStatus').addEventListener('click', () => openSitePage('/status', $('#siteLinksStatus')));
  $('#githubLink').addEventListener('click', () => {
    bridge.openExternal('https://github.com/18-Kevin/FutureX-lab').catch(() => {
      setStatus($('#siteLinksStatus'), 'The project page could not be opened.', 'error');
    });
  });

  bridge.onClipboardResult((payload) => {
    if (!payload?.result) return;
    switchView('scan');
    switchScanMode('message');
    renderAnalysis(payload.result, $('#scanResult'));
    setStatus($('#scanStatus'), 'Clipboard checked locally from the shortcut.', 'ok');
  });

  bridge.onNavigate((view) => switchView(view, { focus: true }));
}

function renderFatal(message, detail = '') {
  const main = el('main', 'fatal');
  main.appendChild(el('h1', '', message));
  if (detail) main.appendChild(el('p', '', detail));
  const actions = el('div', 'actions');
  const retry = el('button', 'btn primary', 'Retry');
  retry.type = 'button';
  retry.addEventListener('click', () => location.reload());
  actions.appendChild(retry);
  main.appendChild(actions);
  document.body.replaceChildren(main);
}

async function init() {
  if (!bridge) {
    renderFatal(
      'Open FutureX Lab from the desktop app',
      'This window is missing the secure app bridge. Quit this window and relaunch the installed application.'
    );
    return;
  }

  try {
    app.state = await bridge.getState();
  } catch {
    renderFatal(
      'The local engine could not start',
      'Your saved settings were not changed. Retry once; if this continues, reinstall the app or review the desktop troubleshooting notes.'
    );
    return;
  }

  bind();
  renderAccountState();
  syncOnboarding();
  switchScanMode('message');
  const updateNote = app.state.updateFeedConfigured
    ? 'A signed update feed is configured for this build.'
    : 'No update feed is configured. Update checks will report that an installer is required.';
  $('#updateText').textContent = updateNote;
}

init();
