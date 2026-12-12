/* Injected after "Analyse selected text" — shows an explicit confirmation
 * before any text leaves the browser.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
'use strict';

(async function futurexSelectionPrompt() {
  if (window.__futurexSelectionHost) {
    window.__futurexSelectionHost.remove();
    window.__futurexSelectionHost = null;
  }

  const stored = await chrome.storage.session.get({ pendingSelection: null });
  const pending = stored.pendingSelection;
  if (!pending?.text) return;
  await chrome.storage.session.remove('pendingSelection');

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';
  window.__futurexSelectionHost = host;

  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    .overlay {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: end center;
      padding: 22px;
      background: rgba(11, 23, 51, 0.36);
      backdrop-filter: blur(3px);
      pointer-events: auto;
      font-family: "Public Sans", "Segoe UI", system-ui, sans-serif;
    }
    .card {
      width: min(520px, 100%);
      max-height: min(78vh, 660px);
      overflow: auto;
      padding: 20px;
      border: 1px solid #c9d6eb;
      border-radius: 18px;
      background: #f7f8fc;
      color: #122141;
      box-shadow: 0 24px 70px rgba(11, 23, 51, 0.36);
      animation: rise 0.22s ease both;
    }
    @keyframes rise { from { transform: translateY(14px); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
    .eyebrow {
      margin: 0 0 6px;
      font: 500 10px Consolas, monospace;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #4d5c75;
    }
    h2 {
      margin: 0 0 8px;
      font: 700 22px/1.1 "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif;
      letter-spacing: -0.04em;
    }
    p { margin: 7px 0; color: #4d5c75; font-size: 12px; line-height: 1.6; }
    .preview {
      margin: 12px 0;
      padding: 11px 12px;
      border: 1px solid #c9d6eb;
      border-radius: 10px;
      background: #ffffff;
      font: 500 10.5px/1.6 Consolas, monospace;
      color: #122141;
      white-space: pre-wrap;
      max-height: 150px;
      overflow: auto;
    }
    .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    button {
      border: 1px solid #c9d6eb;
      border-radius: 9px;
      background: #f7f8fc;
      color: #122141;
      padding: 10px 15px;
      font: 600 11.5px "Public Sans", "Segoe UI", system-ui, sans-serif;
      cursor: pointer;
    }
    button.primary { background: #244bc5; border-color: #244bc5; color: #ffffff; }
    :focus-visible { outline: 2px solid #3864dc; outline-offset: 3px; }
    button:disabled { opacity: 0.55; cursor: wait; }
    .error { color: #a6321d; font-size: 11px; }
    .result { margin-top: 12px; padding-top: 10px; border-top: 1px solid #c9d6eb; }
    .score { display: flex; align-items: baseline; gap: 7px; }
    .score b { font: 700 17px/1 "Bricolage Grotesque", "Segoe UI", sans-serif; letter-spacing: -0.06em; }
    .score small { font: 500 10px Consolas, monospace; letter-spacing: 0.08em; text-transform: uppercase; color: #4d5c75; }
    .caveat { font: 500 11px/1.6 Consolas, monospace; color: #4d5c75; }
    a { color: #4d5c75; }
  `;

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'fxSelectTitle');

  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'FutureX Lab · Confirmation';

  const title = document.createElement('h2');
  title.id = 'fxSelectTitle';
  title.textContent = 'Check this selection?';

  const copy = document.createElement('p');
  copy.textContent =
    'FutureX Lab can assess this text locally for scam and manipulation signals. Nothing leaves your browser unless you choose to save a server analysis. Results are advisory, not proof.';

  const preview = document.createElement('div');
  preview.className = 'preview';
  preview.textContent = pending.text.slice(0, 600) + (pending.text.length > 600 ? '…' : '');

  const meta = document.createElement('p');
  meta.className = 'caveat';
  meta.textContent = `${pending.text.length.toLocaleString()} characters${pending.host ? ` from ${pending.host}` : ''} · local check needs no token or network.`;

  const error = document.createElement('p');
  error.className = 'error';
  error.setAttribute('role', 'alert');

  const row = document.createElement('div');
  row.className = 'row';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  const local = document.createElement('button');
  local.type = 'button';
  local.className = 'primary';
  local.textContent = 'Check locally';
  const send = document.createElement('button');
  send.type = 'button';
  send.textContent = 'Save to my account';
  send.hidden = true;
  row.append(cancel, local, send);

  const result = document.createElement('div');
  result.className = 'result';
  result.hidden = true;

  card.append(eyebrow, title, copy, preview, meta, error, row, result);
  overlay.appendChild(card);
  shadow.append(style, overlay);
  document.documentElement.appendChild(host);

  function close() {
    host.remove();
    window.__futurexSelectionHost = null;
    document.removeEventListener('keydown', onKey, true);
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  }

  document.addEventListener('keydown', onKey, true);
  cancel.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  function renderEngineResult(engineResult) {
    result.replaceChildren();
    const score = document.createElement('div');
    score.className = 'score';
    const value = document.createElement('b');
    value.textContent = Number.isFinite(engineResult.score) ? `${engineResult.score}` : '—';
    const unit = document.createElement('small');
    unit.textContent = '/100 risk index';
    score.append(value, unit);

    const verdict = document.createElement('h2');
    verdict.style.fontSize = '17px';
    verdict.style.marginTop = '8px';
    verdict.textContent = engineResult.label || 'Check complete';

    const summary = document.createElement('p');
    summary.textContent = engineResult.summary || '';

    const evidence = document.createElement('ul');
    evidence.style.margin = '6px 0 0';
    evidence.style.paddingLeft = '16px';
    for (const item of (engineResult.evidence || []).slice(0, 5)) {
      const li = document.createElement('li');
      li.style.fontSize = '11px';
      li.style.marginBottom = '4px';
      li.textContent = `${item.title}: ${item.detail}`;
      evidence.appendChild(li);
    }

    const caveat = document.createElement('p');
    caveat.className = 'caveat';
    caveat.textContent = `${engineResult.verdict === 'uncertain' || engineResult.confidence?.level === 'low' ? 'Limited evidence' : 'Local check'} · ${
      engineResult.caveat || 'Advisory only. Review the source and context before acting.'
    }`;

    result.append(verdict, summary, evidence, caveat, score);
    result.hidden = false;
    local.hidden = true;
    cancel.textContent = 'Close';
  }

  chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (response) => {
    if (!chrome.runtime.lastError && response?.ok && response.settings?.hasToken) {
      send.hidden = false;
    }
  });

  local.addEventListener('click', () => {
    local.disabled = true;
    cancel.disabled = true;
    local.textContent = 'Checking…';
    error.textContent = '';

    chrome.runtime.sendMessage(
      { type: 'ANALYZE_SELECTION_LOCAL', text: pending.text, host: pending.host },
      (response) => {
        local.disabled = false;
        cancel.disabled = false;
        local.textContent = 'Check locally';

        if (chrome.runtime.lastError) {
          error.textContent = chrome.runtime.lastError.message || 'The local check failed.';
          return;
        }
        if (!response?.ok) {
          error.textContent = response?.error || 'The local check could not be completed.';
          return;
        }

        renderEngineResult(response.result);
        send.textContent = 'Save to my account';
      }
    );
  });

  send.addEventListener('click', () => {
    send.disabled = true;
    cancel.disabled = true;
    local.disabled = true;
    send.textContent = 'Sending…';
    error.textContent = '';

    chrome.runtime.sendMessage(
      { type: 'ANALYZE_SELECTION', text: pending.text },
      (response) => {
        send.disabled = false;
        cancel.disabled = false;
        local.disabled = false;
        send.textContent = 'Save to my account';

        if (chrome.runtime.lastError) {
          error.textContent = chrome.runtime.lastError.message || 'The request failed.';
          return;
        }
        if (!response?.ok) {
          error.textContent = response?.error || 'The analysis could not be completed.';
          return;
        }

        const analysis = response.data.analysis || {};
        result.replaceChildren();
        const score = document.createElement('div');
        score.className = 'score';
        const value = document.createElement('b');
        value.textContent = Number.isFinite(analysis.score) ? `${analysis.score}` : '—';
        const unit = document.createElement('small');
        unit.textContent = '/100 risk index';
        score.append(value, unit);

        const verdict = document.createElement('h2');
        verdict.style.fontSize = '17px';
        verdict.style.marginTop = '8px';
        verdict.textContent = analysis.verdict || 'Analysis complete';

        const summary = document.createElement('p');
        summary.textContent = analysis.summary || '';

        const caveat = document.createElement('p');
        caveat.className = 'caveat';
        caveat.textContent = `${analysis.confidence === 'low' ? 'Limited evidence · ' : ''}Saved to your history · ${
          analysis.caveat || 'Advisory only. Review the source and context before acting.'
        }`;

        result.append(verdict, summary, caveat, score);
        result.hidden = false;
        local.hidden = true;
        send.hidden = true;
        cancel.textContent = 'Close';
      }
    );
  });

  cancel.focus();
})();
