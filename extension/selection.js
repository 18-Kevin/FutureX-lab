/* Injected after "Analyse selected text" — shows an explicit confirmation
 * before any text leaves the browser. */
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
      background: rgba(8, 12, 10, 0.28);
      backdrop-filter: blur(3px);
      pointer-events: auto;
      font-family: "Public Sans", "Segoe UI", system-ui, sans-serif;
    }
    .card {
      width: min(520px, 100%);
      max-height: min(78vh, 660px);
      overflow: auto;
      padding: 20px;
      border: 1px solid #d7d1c2;
      border-radius: 18px;
      background: #f2efe6;
      color: #101512;
      box-shadow: 0 24px 70px rgba(8, 12, 10, 0.28);
      animation: rise 0.22s ease both;
    }
    @keyframes rise { from { transform: translateY(14px); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
    .eyebrow {
      margin: 0 0 6px;
      font: 500 8px Consolas, monospace;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #8d9690;
    }
    h2 {
      margin: 0 0 8px;
      font: 700 22px/1.1 "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif;
      letter-spacing: -0.04em;
    }
    p { margin: 7px 0; color: #59635c; font-size: 12px; line-height: 1.6; }
    .preview {
      margin: 12px 0;
      padding: 11px 12px;
      border: 1px solid #d7d1c2;
      border-radius: 10px;
      background: #faf8f2;
      font: 500 10.5px/1.6 Consolas, monospace;
      color: #101512;
      white-space: pre-wrap;
      max-height: 150px;
      overflow: auto;
    }
    .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    button {
      border: 1px solid #d7d1c2;
      border-radius: 999px;
      background: #f2efe6;
      color: #101512;
      padding: 10px 15px;
      font: 600 11.5px "Public Sans", "Segoe UI", system-ui, sans-serif;
      cursor: pointer;
    }
    button.primary { background: #101512; border-color: #101512; color: #f2efe6; }
    button:disabled { opacity: 0.55; cursor: wait; }
    .error { color: #a6321d; font-size: 11px; }
    .result { margin-top: 12px; padding-top: 10px; border-top: 1px solid #d7d1c2; }
    .score { display: flex; align-items: baseline; gap: 7px; }
    .score b { font: 700 34px/1 "Bricolage Grotesque", "Segoe UI", sans-serif; letter-spacing: -0.06em; }
    .score small { font: 500 8px Consolas, monospace; letter-spacing: 0.08em; text-transform: uppercase; color: #8d9690; }
    .caveat { font: 500 8.5px/1.6 Consolas, monospace; color: #8d9690; }
    a { color: #59635c; }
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
  title.textContent = 'Send this selection?';

  const copy = document.createElement('p');
  copy.textContent =
    'This text will be sent to FutureX Lab for a stylometric provenance estimate. Nothing has been sent yet. The result is advisory, not proof of authorship.';

  const preview = document.createElement('div');
  preview.className = 'preview';
  preview.textContent = pending.text.slice(0, 600) + (pending.text.length > 600 ? '…' : '');

  const meta = document.createElement('p');
  meta.className = 'caveat';
  meta.textContent = `${pending.text.length.toLocaleString()} characters${pending.host ? ` from ${pending.host}` : ''} · saved to your FutureX analysis history if the token is valid.`;

  const error = document.createElement('p');
  error.className = 'error';
  error.setAttribute('role', 'alert');

  const row = document.createElement('div');
  row.className = 'row';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  const send = document.createElement('button');
  send.type = 'button';
  send.className = 'primary';
  send.textContent = 'Send and analyse';
  row.append(cancel, send);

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

  send.addEventListener('click', () => {
    send.disabled = true;
    cancel.disabled = true;
    send.textContent = 'Analysing…';
    error.textContent = '';

    chrome.runtime.sendMessage(
      { type: 'ANALYZE_SELECTION', text: pending.text },
      (response) => {
        send.disabled = false;
        cancel.disabled = false;
        send.textContent = 'Send and analyse';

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
        value.textContent = Number.isFinite(Number(analysis.score)) ? `${analysis.score}` : '—';
        const unit = document.createElement('small');
        unit.textContent = '/100 synthetic-style signal';
        score.append(value, unit);

        const verdict = document.createElement('h2');
        verdict.style.fontSize = '17px';
        verdict.style.marginTop = '8px';
        verdict.textContent = analysis.verdict || 'Analysis complete';

        const summary = document.createElement('p');
        summary.textContent = analysis.summary || '';

        const caveat = document.createElement('p');
        caveat.className = 'caveat';
        caveat.textContent = `${analysis.confidence || 'unknown'} confidence · ${
          analysis.caveat || 'Advisory only. Review the source and context before acting.'
        }`;

        result.append(score, verdict, summary, caveat);
        result.hidden = false;
        send.hidden = true;
        cancel.textContent = 'Close';
      }
    );
  });

  cancel.focus();
})();
