/* FutureX Lab shared runtime: CSRF, cookie consent, navigation and motion. */
(() => {
  'use strict';

  const CONSENT_KEY = 'fx_consent_v1';
  const CURSOR_KEY = 'fx_cursor_v1';
  const CONSENT_VERSION = 1;
  const nativeFetch = window.fetch.bind(window);

  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&')}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : '';
  }

  function setCookie(name, value, days = 180) {
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax; Max-Age=${days * 86400}`;
  }

  function sameOriginApi(input) {
    try {
      const raw = typeof input === 'string' ? input : input?.url;
      const url = new URL(raw, location.href);
      return url.origin === location.origin && url.pathname.startsWith('/api/');
    } catch {
      return false;
    }
  }

  /* Add the double-submit CSRF header to every same-origin API mutation. */
  let pendingCsrf;
  function fetchCsrf() {
    pendingCsrf ||= nativeFetch('/api/csrf', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => readCookie('fx_csrf') || data?.csrfToken || '')
      .catch(() => '')
      .finally(() => { pendingCsrf = null; });
    return pendingCsrf;
  }

  window.fetch = async function futurexFetch(input, init = {}) {
    const method = String(
      init.method || (typeof input === 'object' && input?.method) || 'GET'
    ).toUpperCase();
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (mutation && sameOriginApi(input)) {
      const csrfToken = readCookie('fx_csrf') || await fetchCsrf();
      const headers = new Headers(init.headers || (typeof input === 'object' ? input.headers : undefined));
      if (csrfToken && !headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', csrfToken);
      init = { credentials: 'same-origin', ...init, headers };
    }

    return nativeFetch(input, init);
  };

  /* ------------------------------- consent ------------------------------- */

  function defaultConsent() {
    return {
      version: CONSENT_VERSION,
      essential: true,
      analytics: false,
      preferences: false,
      marketing: false,
      updatedAt: null
    };
  }

  function readLocalConsent() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null');
      if (!parsed || parsed.version !== CONSENT_VERSION) return null;
      return {
        ...defaultConsent(),
        analytics: Boolean(parsed.analytics),
        preferences: Boolean(parsed.preferences),
        marketing: Boolean(parsed.marketing),
        updatedAt: parsed.updatedAt || null
      };
    } catch {
      return null;
    }
  }

  let consent = readLocalConsent();
  let consentModal = null;
  let modalTrigger = null;
  let consentBanner = null;
  let bannerSize = null;
  let serverConsentKnown = false;

  function analyticsAllowed() {
    return Boolean(consent?.analytics);
  }

  function applyConsentCookie() {
    setCookie('fx_analytics', analyticsAllowed() ? '1' : '0', 180);
  }

  function saveConsent(next, sync = true) {
    consent = {
      ...defaultConsent(),
      ...next,
      version: CONSENT_VERSION,
      updatedAt: new Date().toISOString()
    };
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify(consent)); } catch { /* in-memory preference */ }
    applyConsentCookie();
    closeBanner();
    closeModal();
    document.dispatchEvent(new CustomEvent('fx:consent', { detail: { ...consent } }));

    if (sync) {
      fetch('/api/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          analytics: consent.analytics,
          preferences: consent.preferences,
          marketing: consent.marketing
        })
      }).catch(() => {});
    }

    if (consent.analytics) track('consent_granted');
  }

  function track(event, meta = {}) {
    if (!analyticsAllowed() || !event) return;
    fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        event: String(event).slice(0, 64),
        path: location.pathname.slice(0, 180),
        meta: meta && typeof meta === 'object' ? meta : {}
      })
    }).catch(() => {});
  }

  window.fxTrack = track;
  window.fxConsent = () => ({ ...(consent || defaultConsent()) });

  // Error telemetry is intentionally coarse: the event name and current page
  // only, never messages, stack traces, form values or report content.
  window.addEventListener('error', () => track('client_error', { kind: 'runtime' }));
  window.addEventListener('unhandledrejection', () => track('client_error', { kind: 'promise' }));

  function bannerHtml() {
    return `
      <section class="consent-banner" aria-labelledby="consentTitle" aria-describedby="consentCopy">
        <h2 id="consentTitle">Cookie preferences</h2>
        <p id="consentCopy">Essential storage keeps you signed in and protects forms. Optional analytics start only if you allow them. <a href="/cookies">Read the cookie notice</a>.</p>
        <div class="consent-actions">
          <button class="btn consent-choice" type="button" data-consent="all">Accept all</button>
          <button class="btn consent-choice" type="button" data-consent="essential">Reject optional</button>
          <button class="btn" type="button" data-consent="custom">Customize</button>
        </div>
      </section>`;
  }

  function closeBanner() {
    consentBanner?.remove();
    consentBanner = null;
    bannerSize?.disconnect();
    bannerSize = null;
    document.body.style.removeProperty('--cookie-offset');
  }

  function showBanner() {
    if (consent || consentBanner) return;
    const host = document.createElement('div');
    host.innerHTML = bannerHtml();
    consentBanner = host.firstElementChild;
    document.body.appendChild(consentBanner);
    const syncSize = () => {
      if (consentBanner) document.body.style.setProperty('--cookie-offset', `${consentBanner.offsetHeight + 26}px`);
    };
    syncSize();
    if ('ResizeObserver' in window) {
      bannerSize = new ResizeObserver(syncSize);
      bannerSize.observe(consentBanner);
    }
  }

  function modalHtml() {
    const current = consent || defaultConsent();
    return `
      <dialog class="consent-modal" aria-labelledby="consentSettingsTitle">
        <div class="consent-card">
          <p class="eyebrow no-rule">Cookie settings</p>
          <h2 id="consentSettingsTitle" tabindex="-1">Manage your preferences</h2>
          <p>You can change these choices at any time from the footer. Rejecting optional storage does not block the analyzers or your account.</p>
          <div class="consent-group">
            <div><h3>Essential</h3><p>Session cookie, CSRF protection and your consent choice. Always on because the service cannot work without them.</p></div>
            <span class="consent-required">Always on</span>
          </div>
          <div class="consent-group">
            <div><h3>Analytics</h3><p>First-party page and feature counts used in aggregate to improve the product. No advertising, cross-site tracking, precise location or raw analysis content.</p></div>
            <label class="switch"><input id="consentAnalytics" type="checkbox" aria-label="Optional analytics" ${current.analytics ? 'checked' : ''} /><span></span></label>
          </div>
          <div class="consent-group">
            <div><h3>Preferences</h3><p>Remember your light or dark theme on this device. Your choice stays in this browser.</p></div>
            <label class="switch"><input id="consentPreferences" type="checkbox" aria-label="Interface preferences" ${current.preferences ? 'checked' : ''} /><span></span></label>
          </div>
          <div class="consent-group">
            <div><h3>Product updates</h3><p>Optional marketing email about new tools or research. You can unsubscribe at any time; security and account emails are separate.</p></div>
            <label class="switch"><input id="consentMarketing" type="checkbox" aria-label="Product updates" ${current.marketing ? 'checked' : ''} /><span></span></label>
          </div>
          <div class="consent-group">
            <div><h3>Custom cursor</h3><p>A small optional pointer effect on desktop. It is off by default and never appears on touch devices or with reduced motion enabled.</p></div>
            <label class="switch"><input id="consentCursor" type="checkbox" aria-label="Custom cursor" ${cursorEnabled() ? 'checked' : ''} /><span></span></label>
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" type="button" data-consent-save>Save choices</button>
            <button class="btn" type="button" data-consent-reject>Reject optional</button>
            <button class="btn" type="button" data-consent-close>Cancel</button>
          </div>
        </div>
      </dialog>`;
  }

  function openModal() {
    if (consentModal) return;
    modalTrigger = document.activeElement;
    const host = document.createElement('div');
    host.innerHTML = modalHtml();
    consentModal = host.firstElementChild;
    document.body.appendChild(consentModal);
    consentModal.classList.add('open');
    consentModal.showModal();
    document.body.classList.add('no-scroll');
    consentModal.querySelector('#consentSettingsTitle')?.focus();
  }

  function closeModal() {
    if (!consentModal) return;
    consentModal.close();
    consentModal.remove();
    consentModal = null;
    document.body.classList.remove('no-scroll');
    if (modalTrigger?.isConnected) modalTrigger.focus();
    modalTrigger = null;
    if (!consent) showBanner();
  }

  function cursorEnabled() {
    try {
      return localStorage.getItem(CURSOR_KEY) === 'on';
    } catch {
      return false;
    }
  }

  function applyCursor(enabled) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = matchMedia('(pointer: fine)').matches;
    document.body.classList.toggle('cursor-on', Boolean(enabled && fine && !reduced));
    try {
      localStorage.setItem(CURSOR_KEY, enabled ? 'on' : 'off');
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new CustomEvent('fx:cursor', { detail: { enabled } }));
  }

  document.addEventListener('click', (event) => {
    const setting = event.target.closest('[data-cookie-settings]');
    if (setting) {
      event.preventDefault();
      openModal();
      return;
    }

    if (!consentBanner) return;
    const choice = event.target.closest('[data-consent]')?.dataset.consent;
    if (choice === 'all') saveConsent({ analytics: true, preferences: true, marketing: true });
    if (choice === 'essential') saveConsent({ analytics: false, preferences: false, marketing: false });
    if (choice === 'custom') openModal();
  });

  document.addEventListener('click', (event) => {
    if (!consentModal) return;
    if (event.target === consentModal) {
      closeModal();
      return;
    }
    if (event.target.closest('[data-consent-close]')) {
      closeModal();
      return;
    }
    if (event.target.closest('[data-consent-reject]')) {
      applyCursor(false);
      saveConsent({ analytics: false, preferences: false, marketing: false });
      return;
    }
    if (event.target.closest('[data-consent-save]')) {
      applyCursor(Boolean(consentModal.querySelector('#consentCursor')?.checked));
      saveConsent({
        analytics: Boolean(consentModal.querySelector('#consentAnalytics')?.checked),
        preferences: Boolean(consentModal.querySelector('#consentPreferences')?.checked),
        marketing: Boolean(consentModal.querySelector('#consentMarketing')?.checked)
      });
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!consentModal) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    } else if (event.key === 'Tab') {
      const items = consentModal.querySelectorAll('button:not([disabled]), input:not([disabled])');
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !consentModal.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !consentModal.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  async function syncConsent() {
    try {
      const response = await fetch('/api/consent', { credentials: 'same-origin' });
      if (!response.ok) return;
      const data = await response.json();
      serverConsentKnown = Boolean(data.consent);
      if (data.consent) {
        consent = {
          ...defaultConsent(),
          ...data.consent,
          version: CONSENT_VERSION
        };
        try { localStorage.setItem(CONSENT_KEY, JSON.stringify(consent)); } catch { /* in-memory preference */ }
        applyConsentCookie();
        document.dispatchEvent(new CustomEvent('fx:consent', { detail: { ...consent } }));
        closeBanner();
      } else if (data.authenticated && consent) {
        await fetch('/api/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            analytics: consent.analytics,
            preferences: consent.preferences,
            marketing: consent.marketing
          })
        }).catch(() => {});
      }
    } catch {
      /* offline or unauthenticated */
    }
  }

  applyConsentCookie();

  if (cursorEnabled()) applyCursor(true);

  async function showRelease() {
    try {
      const response = await fetch('/api/version');
      if (!response.ok) return;
      const release = await response.json();
      if (!release.appVersion || !release.engineVersion) return;

      const label = document.createElement('small');
      label.className = 'release-label';
      label.append(`FutureX Lab ${release.appVersion} · FTE ${release.engineVersion} · `);
      if (/^[0-9a-f]{40}$/.test(release.commit || '')) {
        const source = document.createElement('a');
        source.href = `https://github.com/18-Kevin/FutureX-lab/commit/${release.commit}`;
        source.textContent = `Commit ${release.commit.slice(0, 12)}`;
        source.title = release.commit;
        label.append(source);
      } else {
        label.append('Commit unavailable');
      }
      (document.querySelector('footer') || document.querySelector('main'))?.after(label);

      if (release.staging) {
        const notice = document.createElement('p');
        notice.className = 'staging-notice';
        notice.textContent = 'Staging preview. Use a test account and sample content only.';
        document.querySelector('main')?.before(notice);
      }
    } catch {
      // Release information does not block navigation or the analyzers.
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    showRelease();
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data?.user) return;
        document.querySelectorAll('[data-auth-link]').forEach((link) => {
          const label = link.querySelector('span');
          if (label) label.textContent = 'Dashboard';
          else link.textContent = 'Dashboard';
          link.href = '/dashboard';
        });
        document.querySelectorAll('[data-signin]').forEach((link) => {
          link.hidden = true;
        });
      })
      .catch(() => {});

    if (!consent) setTimeout(showBanner, 700);
    syncConsent().then(() => {
      if (!consent && !consentBanner && !serverConsentKnown) setTimeout(showBanner, 400);
    });

    if (analyticsAllowed()) track('page_view');

    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
              }
            },
            { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
          )
        : null;

    const observe = () => {
      document.querySelectorAll('.reveal-on-scroll:not(.is-visible)').forEach((item) => {
        if (observer) observer.observe(item);
        else item.classList.add('is-visible');
      });
    };
    observe();

    const header = document.querySelector('.site-header');
    const onScroll = () => header?.classList.toggle('scrolled', scrollY > 12);
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const menuButton = document.querySelector('#menuToggle');
    const mobileMenu = document.querySelector('#mobileMenu');
    menuButton?.addEventListener('click', () => {
      const open = mobileMenu?.classList.toggle('open');
      menuButton.setAttribute('aria-expanded', String(Boolean(open)));
    });
    mobileMenu?.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.remove('open');
        menuButton?.setAttribute('aria-expanded', 'false');
      });
    });
  });
})();
