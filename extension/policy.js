/* Optional per-site policy prompt. Runs only on sites the user explicitly
 * granted. Detection is local; nothing is transmitted without a click.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
'use strict';

(async function futurexPolicyPrompt() {
  if (window.__futurexPolicyHost || location.protocol === 'chrome-extension:') return;

  const host = location.host;
  if (!host) return;

  function findPolicies() {
    const seen = new Set();
    const found = [];
    const keywords = /privacy|terms|conditions|cookie|legal|data policy/i;
    for (const anchor of document.querySelectorAll('a[href]')) {
      let href = '';
      try {
        href = new URL(anchor.getAttribute('href'), location.href).href;
      } catch {
        continue;
      }
      if (!/^https?:/i.test(href) || seen.has(href)) continue;
      const text = (anchor.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      if (!keywords.test(`${href} ${text}`)) continue;
      seen.add(href);
      const kind = /cookie/i.test(`${href} ${text}`)
        ? 'Cookie'
        : /terms|conditions/i.test(`${href} ${text}`)
          ? 'Terms'
          : /privacy/i.test(`${href} ${text}`)
            ? 'Privacy'
            : 'Legal';
      found.push({ href, text: text || href, kind });
    }
    return found;
  }

  const found = findPolicies();
  if (!found.length) return;
  found.sort((a, b) => {
    const rank = { Privacy: 0, Terms: 1, Cookie: 2, Legal: 3 };
    return (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4);
  });

  const stored = await chrome.storage.local.get({ sites: {} });
  const site = stored.sites?.[host] || {};
  if (!site.prompt || site.promptDismissed) return;
  if (site.lastPromptAt && Date.now() - new Date(site.lastPromptAt).getTime() < 7 * 24 * 60 * 60 * 1000) {
    return;
  }

  async function remember(patch) {
    const current = await chrome.storage.local.get({ sites: {} });
    const sites = current.sites && typeof current.sites === 'object' ? current.sites : {};
    sites[host] = { ...(sites[host] || {}), ...patch };
    await chrome.storage.local.set({ sites });
  }

  await remember({ lastPromptAt: new Date().toISOString() });

  const policy = found[0];
  const extra = found.length - 1;

  const hostEl = document.createElement('div');
  hostEl.style.position = 'fixed';
  hostEl.style.right = '18px';
  hostEl.style.bottom = '18px';
  hostEl.style.zIndex = '2147483646';
  window.__futurexPolicyHost = hostEl;

  const shadow = hostEl.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    .card {
      width: 300px;
      padding: 14px;
      border: 1px solid #d7d1c2;
      border-radius: 14px;
      background: #f2efe6;
      color: #101512;
      box-shadow: 0 16px 44px rgba(8, 12, 10, 0.18);
      font-family: "Public Sans", "Segoe UI", system-ui, sans-serif;
      animation: enter 0.24s ease both;
    }
    @keyframes enter { from { opacity: 0; transform: translateY(8px); } }
    @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
    .eyebrow {
      margin: 0 0 5px;
      font: 500 7.5px Consolas, monospace;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: #8d9690;
    }
    h2 {
      margin: 0 0 5px;
      font: 700 16px/1.15 "Bricolage Grotesque", "Segoe UI", sans-serif;
      letter-spacing: -0.03em;
    }
    p { margin: 5px 0; font-size: 10.5px; line-height: 1.5; color: #59635c; }
    .url {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font: 500 8.5px Consolas, monospace;
      color: #101512;
    }
    .row { display: flex; gap: 6px; margin-top: 9px; flex-wrap: wrap; }
    button {
      border: 1px solid #d7d1c2;
      border-radius: 999px;
      background: #f2efe6;
      color: #101512;
      padding: 7px 11px;
      font: 600 10px "Public Sans", "Segoe UI", sans-serif;
      cursor: pointer;
    }
    button.primary { background: #101512; border-color: #101512; color: #f2efe6; }
    button:disabled { opacity: 0.55; cursor: wait; }
    .close {
      position: absolute;
      top: 8px;
      right: 9px;
      width: 20px;
      height: 20px;
      padding: 0;
      border: 0;
      background: none;
      color: #8d9690;
      font-size: 14px;
      cursor: pointer;
    }
    .card { position: relative; }
    .error { color: #a6321d; font-size: 9.5px; }
    .score { display: flex; align-items: baseline; gap: 6px; margin-top: 6px; }
    .score b { font: 700 28px/1 "Bricolage Grotesque", "Segoe UI", sans-serif; letter-spacing: -0.06em; }
    .score small { font: 500 7.5px Consolas, monospace; letter-spacing: 0.08em; text-transform: uppercase; color: #8d9690; }
    .caveat { font: 500 7.5px/1.5 Consolas, monospace; color: #8d9690; }
    a { color: #59635c; }
  `;

  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'complementary');
  card.setAttribute('aria-label', 'FutureX Lab policy prompt');

  const close = document.createElement('button');
  close.className = 'close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss');
  close.textContent = '×';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'FutureX Lab · Local scan';

  const title = document.createElement('h2');
  title.textContent = `A ${policy.kind.toLowerCase()} policy is on this page.`;

  const body = document.createElement('p');
  body.textContent = 'Check its credibility or open the link yourself. Nothing is sent until you confirm.';

  const url = document.createElement('p');
  url.className = 'url';
  url.textContent = policy.href;
  url.title = policy.href;

  const extraLine = document.createElement('p');
  extraLine.textContent = extra > 0 ? `Plus ${extra} more policy link${extra === 1 ? '' : 's'} found locally.` : '';

  const error = document.createElement('p');
  error.className = 'error';
  error.setAttribute('role', 'alert');

  const row = document.createElement('div');
  row.className = 'row';
  const analyze = document.createElement('button');
  analyze.type = 'button';
  analyze.className = 'primary';
  analyze.textContent = 'Check this policy';
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Not now';
  const open = document.createElement('a');
  open.href = policy.href;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  open.textContent = 'Open link';
  open.style.fontSize = '10px';
  open.style.alignSelf = 'center';
  open.style.marginLeft = 'auto';
  row.append(analyze, dismiss, open);

  card.append(close, eyebrow, title, body, url, extraLine, error, row);
  shadow.append(style, card);
  document.documentElement.appendChild(hostEl);

  function remove() {
    hostEl.remove();
    window.__futurexPolicyHost = null;
  }

  close.addEventListener('click', remove);
  dismiss.addEventListener('click', async () => {
    await remember({ promptDismissed: true });
    remove();
  });

  analyze.addEventListener('click', () => {
    analyze.disabled = true;
    analyze.textContent = 'Checking…';
    error.textContent = '';

    chrome.runtime.sendMessage(
      { type: 'ANALYZE_POLICY_URL', url: policy.href },
      (response) => {
        analyze.disabled = false;
        analyze.textContent = 'Check this policy';

        if (chrome.runtime.lastError) {
          error.textContent = chrome.runtime.lastError.message || 'The request failed.';
          return;
        }
        if (!response?.ok) {
          error.textContent = response?.error || 'The policy could not be analysed.';
          return;
        }

        const analysis = response.data.analysis || {};
        title.textContent = analysis.verdict || 'Policy analysis complete';
        body.textContent = analysis.summary || 'Open FutureX Lab to review the full evidence.';
        url.textContent = `${analysis.confidence || 'unknown'} confidence · advisory only`;
        extraLine.textContent = '';

        const score = document.createElement('div');
        score.className = 'score';
        const value = document.createElement('b');
        value.textContent = Number.isFinite(Number(analysis.score)) ? `${analysis.score}` : '—';
        const unit = document.createElement('small');
        unit.textContent = '/100 policy-credibility signal';
        score.append(value, unit);

        const caveat = document.createElement('p');
        caveat.className = 'caveat';
        caveat.textContent = analysis.caveat || 'Not legal advice. Review the policy itself before relying on it.';

        row.replaceChildren();
        const dashboard = document.createElement('a');
        dashboard.href = 'http://localhost:3000/dashboard';
        dashboard.target = '_blank';
        dashboard.rel = 'noopener noreferrer';
        dashboard.textContent = 'Open FutureX Lab';
        dashboard.style.fontSize = '10px';
        chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (settingsResponse) => {
          const base = settingsResponse?.settings?.apiBase;
          if (base) dashboard.href = `${base}/dashboard`;
        });
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', remove);
        row.append(closeButton, dashboard);

        card.insertBefore(score, error);
        card.insertBefore(caveat, error);
      }
    );
  });
})();
