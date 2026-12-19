// This small same-origin script runs in <head> so the first frame has the right palette.
(() => {
  'use strict';

  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const key = 'fx_theme_v1';
  const consentKey = 'fx_consent_v1';
  const meta = document.querySelector('meta[name="theme-color"]');
  let button;
  let manual;
  let remember = false;

  function readPreference() {
    try {
      const consent = JSON.parse(localStorage.getItem(consentKey) || 'null');
      remember = consent?.version === 1 && consent.preferences === true;
      const value = remember && localStorage.getItem(key);
      manual = value === 'light' || value === 'dark' ? value : undefined;
    } catch { /* Private windows can disable storage entirely. */ }
  }

  function persist() {
    try {
      if (!remember) localStorage.removeItem(key);
      else if (manual) localStorage.setItem(key, manual);
    } catch { /* Keep the control usable in memory. */ }
  }

  function apply() {
    const theme = manual || (system.matches ? 'dark' : 'light');
    if (root.dataset.theme !== theme) {
      root.dataset.theme = theme;
      if (meta) meta.content = theme === 'dark' ? '#091329' : '#eaf4ff';
      document.dispatchEvent(new CustomEvent('fx:theme'));
    }
    if (button) {
      button.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', button.title);
    }
  }

  readPreference();
  apply();
  system.addEventListener('change', apply);
  document.addEventListener('fx:consent', ({ detail }) => {
    remember = detail.preferences === true;
    persist();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === consentKey || event.key === null) {
      readPreference();
      apply();
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      readPreference();
      apply();
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    const account = document.querySelector('.product-account');
    const actions = document.querySelector('.nav-actions');
    if (!account && !actions) return;

    button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-switch';
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
      <path class="moon" d="M21 13.2A9.1 9.1 0 0 1 10.8 3a9.1 9.1 0 1 0 10.2 10.2Z"/>
      <g class="sun"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></g>
    </svg>`;
    button.addEventListener('click', () => {
      manual = root.dataset.theme === 'dark' ? 'light' : 'dark';
      apply();
      persist();
    });
    apply();
    if (account) {
      const group = document.createElement('div');
      group.className = 'product-actions';
      account.before(group);
      group.append(button, account);
    } else actions.prepend(button);
  });
})();
