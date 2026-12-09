(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarsePointer = matchMedia('(pointer: coarse)').matches;

  document.body.classList.toggle('cursor-ready', !coarsePointer);

  const progress = $('#pageProgress span');
  const navbar = $('#navbar');
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');
  const authModal = $('#authModal');
  const authButton = $('#authButton');
  const authUser = $('#authUser');
  const authUserName = $('#authUserName');
  const authLogout = $('#authLogout');
  const authClose = $('#authClose');
  const authForm = $('#authForm');
  const authName = $('#authName');
  const authEmail = $('#authEmail');
  const authPassword = $('#authPassword');
  const authPasswordToggle = $('#authPasswordToggle');
  const authError = $('#authError');
  const authTitle = $('#authTitle');
  const authDescription = $('#authDescription');
  const authSubmit = $('#authSubmit');
  const authSwitch = $('#authSwitch');
  const authSwitchText = $('#authSwitchText');
  const nameField = $('#nameField');
  const authTermsField = $('#authTermsField');
  const authTerms = $('#authTerms');
  const fxToast = $('#fxToast');
  let authMode = 'login';
  let toastTimer = null;
  let currentUser = null;
  let authLoaded = false;
  let pendingAction = null;
  let resolveAuthReady;
  const authReady = new Promise((resolve) => {
    resolveAuthReady = resolve;
  });

  function authExpired(response) {
    if (response.status !== 401) return false;
    updateAuth(null);
    openAuth('login');
    showToast('Your session expired. Sign in again to continue.');
    return true;
  }

  async function requireSignedIn(action) {
    if (!authLoaded) await authReady;
    if (currentUser) return true;
    pendingAction = typeof action === 'function' ? action : null;
    openAuth('login');
    showToast('Sign in to run scanners, analyzers and save your history.');
    return false;
  }

  function showToast(message, linkUrl, linkText, timeout = 10000) {
    if (!fxToast) return;
    fxToast.replaceChildren();

    const text = document.createElement('span');
    text.textContent = message;
    fxToast.appendChild(text);

    if (linkUrl) {
      const link = document.createElement('a');
      link.href = linkUrl;
      link.textContent = linkText || 'Open link';
      link.target = '_blank';
      link.rel = 'noopener';
      fxToast.appendChild(link);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss message');
    close.addEventListener('click', () => {
      fxToast.hidden = true;
    });
    fxToast.appendChild(close);

    fxToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      fxToast.hidden = true;
    }, timeout);
  }

  /* ------------------------------- auth ---------------------------------- */

  function setAuthMode(mode) {
    authMode = mode;
    const isLogin = mode === 'login';
    authTitle.textContent = isLogin ? 'Welcome back' : 'Join FutureX';
    authDescription.textContent = isLogin
      ? 'Sign in to keep your analyses, history and profile connected.'
      : 'Create an account to save analyses, build history and manage your profile.';
    authSubmit.textContent = isLogin ? 'Sign in' : 'Create account';
    authSwitchText.textContent = isLogin ? 'New to FutureX?' : 'Already have an account?';
    authSwitch.textContent = isLogin ? 'Create an account' : 'Sign in';
    nameField.hidden = isLogin;
    authName.required = !isLogin;
    if (authTermsField) authTermsField.hidden = isLogin;
    if (authTerms) authTerms.required = !isLogin;
    authPassword.autocomplete = isLogin ? 'current-password' : 'new-password';
    authError.textContent = '';
  }

  function openAuth(mode = 'login') {
    setAuthMode(mode);
    authModal.removeAttribute('inert');
    authModal.classList.add('open');
    authModal.setAttribute('aria-hidden', 'false');
    (mode === 'login' ? authEmail : authName).focus();
  }

  function closeAuth() {
    authModal.classList.remove('open');
    authModal.setAttribute('aria-hidden', 'true');
    authModal.setAttribute('inert', '');
    authForm.reset();
    authError.textContent = '';
    authPassword.type = 'password';
    authPasswordToggle.textContent = 'Show';
    authPasswordToggle.setAttribute('aria-label', 'Show password');
  }

  function updateAuth(user) {
    const signedIn = Boolean(user);
    currentUser = user || null;
    authLoaded = true;
    resolveAuthReady?.();
    authButton.hidden = signedIn;
    authUser.hidden = !signedIn;
    if (signedIn) authUserName.textContent = user.name;
  }

  authButton?.addEventListener('click', () => openAuth());
  authClose?.addEventListener('click', closeAuth);
  authPasswordToggle?.addEventListener('click', () => {
    const showing = authPassword.type === 'text';
    authPassword.type = showing ? 'password' : 'text';
    authPasswordToggle.textContent = showing ? 'Show' : 'Hide';
    authPasswordToggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });
  authSwitch?.addEventListener('click', () => setAuthMode(authMode === 'login' ? 'register' : 'login'));
  authModal?.addEventListener('click', (event) => {
    if (event.target === authModal) closeAuth();
  });

  authForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const mode = authMode;
    authSubmit.disabled = true;
    authError.textContent = '';

    try {
      if (mode === 'register' && !authTerms?.checked) {
        throw new Error('Please accept the Terms and Privacy Policy to create an account.');
      }

      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: authName.value,
          email: authEmail.value,
          password: authPassword.value,
          acceptTerms: mode === 'register' ? Boolean(authTerms?.checked) : undefined
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Authentication failed.');
      if (!data.user) throw new Error('The server did not return an account. Please try again.');

      updateAuth(data.user);
      closeAuth();

      const next = pendingAction;
      pendingAction = null;
      if (next) setTimeout(next, 60);

      if (mode === 'register') {
        if (data.verification?.devVerificationUrl) {
          showToast(
            'Account created. Email delivery is not configured, so use this development verification link:',
            data.verification.devVerificationUrl,
            'Verify email',
            15000
          );
        } else if (data.verification?.emailSent) {
          showToast('Account created. Check your inbox for the verification link.');
        } else {
          showToast('Account created. You can verify your email from the dashboard.');
        }
      } else {
        showToast(`Signed in as ${data.user.name}.`);
      }
    } catch (error) {
      authError.textContent =
        error instanceof TypeError
          ? 'Unable to reach FutureX. Make sure the server is running and try again.'
          : error.message;
    } finally {
      authSubmit.disabled = false;
    }
  });

  authLogout?.addEventListener('click', async () => {
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (!response.ok) return;
    updateAuth(null);
    showToast('Signed out.');
  });

  fetch('/api/auth/me')
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => updateAuth(data?.user || null))
    .catch(() => updateAuth(null));

  setAuthMode('login');

  const authParam = new URLSearchParams(location.search).get('auth');
  if (authParam === 'register' || authParam === 'login') {
    openAuth(authParam);
  }

  /* ---------------------------- page chrome ------------------------------ */

  function updatePage() {
    const height = document.documentElement.scrollHeight - innerHeight;
    if (progress) progress.style.width = `${height ? (scrollY / height) * 100 : 0}%`;
    navbar?.classList.toggle('scrolled', scrollY > 46);
  }

  addEventListener('scroll', updatePage, { passive: true });
  addEventListener('resize', updatePage);
  updatePage();

  const cursor = $('#cursorLens');
  const cursorCenter = $('#cursorCenter');
  const orbitA = $('.cursor-orbit-a');
  const orbitB = $('.cursor-orbit-b');
  const heroReveal = $('#heroReveal');

  const pointer = { x: innerWidth / 2, y: innerHeight / 2 };
  const smooth = { ...pointer };
  const slow = { ...pointer };

  addEventListener(
    'pointermove',
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    },
    { passive: true }
  );

  function moveElement(element, x, y) {
    if (element) {
      element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    }
  }

  function animateCursor() {
    if (coarsePointer || reduceMotion) return;

    smooth.x += (pointer.x - smooth.x) * 0.2;
    smooth.y += (pointer.y - smooth.y) * 0.2;
    slow.x += (pointer.x - slow.x) * 0.08;
    slow.y += (pointer.y - slow.y) * 0.08;

    moveElement(cursor, smooth.x, smooth.y);
    moveElement(orbitA, slow.x, slow.y);
    moveElement(orbitB, slow.x, slow.y);

    if (heroReveal) {
      const radius = Math.min(320, Math.max(180, innerWidth * 0.22));
      const mask = `radial-gradient(circle ${radius}px at ${slow.x}px ${slow.y}px, #000 0%, #000 40%, rgba(0,0,0,.8) 60%, transparent 100%)`;
      heroReveal.style.webkitMaskImage = mask;
      heroReveal.style.maskImage = mask;
    }

    requestAnimationFrame(animateCursor);
  }

  if (!coarsePointer && !reduceMotion) requestAnimationFrame(animateCursor);

  $$('a, button, input, textarea, select').forEach((element) => {
    element.addEventListener('mouseenter', () => {
      if (!cursor || coarsePointer) return;
      cursor.classList.add('is-hover');
    });

    element.addEventListener('mouseleave', () => {
      if (!cursor || coarsePointer) return;
      cursor.classList.remove('is-hover', 'is-ai', 'is-launch', 'is-brand');
      cursorCenter.textContent = '⌕';
    });
  });

  const navLinks = $$('.nav-link');

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;

          navLinks.forEach((link) => {
            link.classList.toggle('active', link.getAttribute('href') === `#${entry.target.id}`);
          });

          entry.target.classList.add('is-visible');
        });
      },
      { rootMargin: '-25% 0px -50% 0px', threshold: 0.1 }
    );

    $$('main[id], section[id], .reveal-on-scroll').forEach((item) => observer.observe(item));
  } else {
    $$('.reveal-on-scroll').forEach((item) => item.classList.add('is-visible'));
  }

  $$('.magnetic-card').forEach((card) => {
    if (coarsePointer || reduceMotion) return;

    card.addEventListener('pointermove', (event) => {
      const box = card.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;

      card.style.transform = `perspective(900px) rotateX(${(-y * 2.6).toFixed(2)}deg) rotateY(${(x * 3.2).toFixed(2)}deg) translateY(-7px)`;
    });

    card.addEventListener('pointerleave', () => {
      card.style.transform = '';
    });
  });

  /* --------------------------- trust intelligence ------------------------ */

  const trustConfig = {
    privacy: {
      input: '#policyInput',
      label: 'Privacy policy',
      loading: 'Fetching the policy, matching clause patterns and checking user rights…'
    },
    terms: {
      input: '#termsInput',
      label: 'Terms & conditions',
      loading: 'Scanning for arbitration, renewals, liability limits and licensing clauses…'
    },
    platform: {
      input: '#platformInput',
      label: 'App / platform',
      loading: 'Checking permissions, tracking, deletion controls and third-party sharing…'
    },
    website: {
      input: '#websiteInput',
      label: 'Website',
      loading: 'Fetching the homepage, security headers, links, domain age and trackers…'
    }
  };

  const trustLoading = $('#trustLoading');
  const trustLoadingText = $('#trustLoadingText');
  const trustResults = $('#trustResults');
  const trustError = $('#trustError');
  const resultTitle = $('#resultTitle');
  const resultDesc = $('#resultDesc');
  const resultMeta = $('#resultMeta');
  const resultScore = $('#resultScore');
  const resultCircle = $('#resultCircle');
  const resultSignals = $('#resultSignals');
  const resultSummary = $('#resultSummary');
  const resultSummaryLabel = $('#resultSummaryLabel');
  const resultTakeaways = $('#resultTakeaways');

  const demoText = {
    privacy: `FutureX Demo Privacy Policy

Last updated: March 4, 2026

We collect your name, email address, device information, and approximate location when you create an account. We use this information to provide the service, secure your account, and improve our features. We do not sell your personal data.

We share personal information with third-party service providers and advertising partners that help us operate the service. These partners may use cookies, pixels, and similar tracking technologies to measure advertising performance and show interest-based ads. We may also use your content to improve our AI and machine learning models.

We retain personal information for as long as necessary to provide the service and comply with legal obligations. You may request access to your data or ask us to delete your account by emailing privacy@futurex.example. You can opt out of marketing emails at any time, but you cannot opt out of essential service messages.

We use encryption and access controls to protect your information. We may disclose information to law enforcement when required by law. If we are involved in a merger or acquisition, your information may be transferred. We will notify you of material changes to this policy by email.

Our privacy officer can be reached at privacy@futurex.example.`,
    terms: `FutureX Demo Terms of Service

By using the service you agree to these terms. We may modify these terms at any time without notice. Your continued use means you accept the changes.

You must be at least 13 years old to use the service. You retain ownership of content you upload, but you grant us a worldwide, perpetual, irrevocable, royalty-free license to use, reproduce, and sublicense that content to operate and improve the service.

Payments are non-refundable. Subscriptions renew automatically unless you cancel before the renewal date. You may cancel your subscription at any time from account settings.

Any dispute will be resolved through binding arbitration, and you waive your right to participate in a class action or jury trial. We are not liable for indirect or consequential damages. You agree to indemnify us against claims arising from your use of the service. We may suspend or terminate your account at our sole discretion without notice.

Nothing in these terms limits your mandatory consumer rights. If any provision is unenforceable, the rest remains in effect.`,
    platform: `Demo App Privacy Summary

The app requests access to your precise location, camera, microphone, and contacts. Location may be collected in the background even when the app is closed. We use advertising identifiers to track you across other apps and show personalized ads.

We share data with third-party advertising partners and analytics providers. We collect device identifiers, usage data, and purchase history. Account deletion is available in settings and you can export your data at any time. You can revoke permissions in your device settings. Data is encrypted in transit and at rest. We offer two-factor authentication.`,
    website: 'example.com'
  };

  function clearTrustView() {
    trustLoading?.classList.remove('active');
    trustResults?.classList.remove('active');
    if (trustError) {
      trustError.hidden = true;
      trustError.textContent = '';
    }
  }

  function showTrustError(message) {
    trustLoading?.classList.remove('active');
    trustResults?.classList.remove('active');
    if (!trustError) return;
    trustError.textContent = message;
    trustError.hidden = false;
  }

  function animateScore(target, invert = false) {
    if (!resultScore || !resultCircle) return;
    const safeTarget = Math.max(0, Math.min(100, Number(target) || 0));
    const start = Number(resultScore.textContent) || 0;
    const started = performance.now();
    const duration = reduceMotion ? 0 : 750;
    const circumference = 314;

    function draw(now) {
      const progressValue = duration ? Math.min(1, (now - started) / duration) : 1;
      const eased = 1 - (1 - progressValue) ** 3;
      resultScore.textContent = Math.round(start + (safeTarget - start) * eased);
      if (progressValue < 1) requestAnimationFrame(draw);
    }

    requestAnimationFrame(draw);
    // rAF pauses in background tabs; guarantee the final value is shown.
    setTimeout(() => {
      resultScore.textContent = safeTarget;
    }, duration + 120);
    resultCircle.setAttribute(
      'stroke-dasharray',
      `${(safeTarget / 100) * circumference} ${circumference}`
    );

    const healthy = invert ? safeTarget < 40 : safeTarget >= 75;
    const mixed = invert ? safeTarget < 70 : safeTarget >= 55;
    resultCircle.style.stroke = healthy ? '#65e6c1' : mixed ? '#ffb36b' : '#ff6d83';
  }

  function renderTrustAnalysis(analysis) {
    clearTrustView();
    trustResults?.classList.add('active');

    const config = trustConfig[analysis.type] || trustConfig.privacy;
    resultTitle.textContent = analysis.title || 'Analysis complete';
    resultDesc.textContent = analysis.summary || 'No summary was produced.';
    animateScore(analysis.score, false);

    const meta = [config.label, analysis.verdict, `${analysis.confidence} confidence`];
    if (analysis.metrics?.wordCount) meta.push(`${analysis.metrics.wordCount.toLocaleString()} words`);
    if (analysis.metrics?.domain) meta.push(analysis.metrics.domain);
    if (analysis.metrics?.domainAge?.ageYears) meta.push(`domain age ${analysis.metrics.domainAge.ageYears}y`);
    meta.push(analysis.persisted ? 'Saved to your history' : 'Not saved');
    if (analysis.ai?.unavailable) meta.push('AI explanation unavailable');
    else if (analysis.ai?.provider) meta.push(`AI: ${analysis.ai.provider} · ${analysis.ai.model}`);
    resultMeta.textContent = meta.filter(Boolean).join(' · ');

    resultSignals.replaceChildren();
    for (const signal of analysis.signals || []) {
      const status = ['good', 'warn', 'bad'].includes(signal.status) ? signal.status : 'warn';
      const card = document.createElement('div');
      card.className = `signal-card ${status}`;

      const icon = document.createElement('div');
      icon.className = 'signal-icon';
      icon.textContent = status === 'good' ? '✓' : status === 'warn' ? '!' : '×';

      const body = document.createElement('div');
      const heading = document.createElement('h5');
      heading.textContent = signal.title || 'Signal';
      const detail = document.createElement('p');
      detail.textContent = signal.detail || '';
      body.append(heading, detail);

      if (signal.evidence) {
        const evidence = document.createElement('small');
        evidence.className = 'signal-evidence';
        evidence.textContent = signal.evidence;
        body.appendChild(evidence);
      }

      card.append(icon, body);
      resultSignals.appendChild(card);
    }

    const takeaways = Array.isArray(analysis.takeaways) ? analysis.takeaways : [];
    if (takeaways.length) {
      resultSummaryLabel.textContent = analysis.ai?.provider ? 'AI takeaways' : 'Key takeaways';
      resultTakeaways.replaceChildren(
        ...takeaways.map((item) => {
          const li = document.createElement('li');
          li.textContent = item;
          return li;
        })
      );
      resultSummary.hidden = false;
    } else {
      resultSummary.hidden = true;
    }
  }

  async function runTrustAnalysis(type, button) {
    const config = trustConfig[type];
    if (!config) return;

    const input = $(config.input);
    const value = input?.value.trim() || '';
    if (!value) {
      showTrustError(
        type === 'website'
          ? 'Enter a website address (for example example.com).'
          : 'Paste the text or a public URL first.'
      );
      input?.focus();
      return;
    }

    if (!(await requireSignedIn(() => runTrustAnalysis(type, button)))) return;

    clearTrustView();
    trustLoading?.classList.add('active');
    if (trustLoadingText) trustLoadingText.textContent = config.loading;

    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.innerHTML = 'Analyzing <span>…</span>';
    }

    try {
      const response = await fetch(`/api/analyze/${type}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: value })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (authExpired(response)) return;
        throw new Error(data.error || 'The analysis could not be completed.');
      }

      renderTrustAnalysis(data.analysis);
    } catch (error) {
      showTrustError(
        error instanceof TypeError
          ? 'Could not reach the analysis server. Check that the backend is running and try again.'
          : error.message
      );
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = original;
      }
    }
  }

  $$('.tool-tab[data-target]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.target;

      $$('.tool-tab[data-target]').forEach((item) => item.classList.toggle('active', item === tab));
      $$('#trust .tool-panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === target);
      });

      clearTrustView();
    });
  });

  $$('.analyze-btn').forEach((button) => {
    button.addEventListener('click', () => runTrustAnalysis(button.dataset.type, button));
  });

  $$('.fx-card[data-tool]').forEach((card) => {
    card.addEventListener('click', () => {
      $(`.tool-tab[data-target="${card.dataset.tool}"]`)?.click();
    });
  });

  $$('[data-fill]').forEach((hint) => {
    hint.addEventListener('click', () => {
      const type = hint.dataset.fill;
      const config = trustConfig[type];
      if (!config) return;
      const input = $(config.input);
      if (input) {
        input.value = demoText[type] || '';
        input.focus();
      }
    });
  });

  /* ------------------------------- scanner ------------------------------- */

  const scanConfig = {
    message: {
      input: '#messageInput',
      language: '#messageLanguage',
      consent: '#messageLinkConsent',
      button: '#scanMessageButton',
      empty: 'Paste a message, email or SMS to assess.'
    },
    link: {
      input: '#linkInput',
      consent: '#linkReputationConsent',
      button: '#scanLinkButton',
      empty: 'Enter a link to assess.'
    }
  };

  const scanError = $('#scanError');
  const scanLoading = $('#scanLoading');
  const scanLoadingText = $('#scanLoadingText');
  const scanResults = $('#scanResults');
  const scanVerdictBox = $('#scanVerdictBox');
  const scanBadge = $('#scanBadge');
  const scanLabel = $('#scanLabel');
  const scanTitle = $('#scanTitle');
  const scanSummary = $('#scanSummary');
  const scanMeta = $('#scanMeta');
  const scanScore = $('#scanScore');
  const scanActions = $('#scanActions');
  const scanEvidence = $('#scanEvidence');
  const scanCaveat = $('#scanCaveat');

  const SCAN_STATES = {
    high: { text: 'High risk', tone: 'bad' },
    uncertain: { text: 'Uncertain', tone: 'warn' },
    low: { text: 'No significant risk detected', tone: 'good' }
  };

  function scanState(analysis) {
    const level = analysis?.metrics?.riskLevel;
    if (SCAN_STATES[level]) return SCAN_STATES[level];
    const score = Number(analysis?.score) || 0;
    return score >= 70 ? SCAN_STATES.high : score >= 40 ? SCAN_STATES.uncertain : SCAN_STATES.low;
  }

  function signalStatus(signal) {
    return ['good', 'warn', 'bad'].includes(signal.status) ? signal.status : 'warn';
  }

  function signalIcon(status) {
    return status === 'good' ? '✓' : status === 'warn' ? '!' : '×';
  }

  function fillEvidence(container, signals, limit = 12) {
    if (!container) return;
    container.replaceChildren();
    for (const signal of (signals || []).slice(0, limit)) {
      const status = signalStatus(signal);
      const card = document.createElement('div');
      card.className = `signal-card ${status}`;

      const icon = document.createElement('div');
      icon.className = 'signal-icon';
      icon.textContent = signalIcon(status);

      const body = document.createElement('div');
      const heading = document.createElement('h5');
      heading.textContent = signal.title || 'Signal';
      const detail = document.createElement('p');
      detail.textContent = signal.detail || '';
      body.append(heading, detail);

      if (signal.evidence) {
        const evidence = document.createElement('small');
        evidence.className = 'signal-evidence';
        evidence.textContent = signal.evidence;
        body.appendChild(evidence);
      }

      card.append(icon, body);
      container.appendChild(card);
    }
  }

  function showScanError(message) {
    if (scanError) {
      scanError.textContent = message;
      scanError.hidden = false;
    }
    scanLoading?.classList.remove('active');
  }

  function setScanBusy(busy, copy) {
    scanLoading?.classList.toggle('active', Boolean(busy));
    if (busy && scanLoadingText && copy) scanLoadingText.textContent = copy;
    if (busy && scanError) scanError.hidden = true;
    if (busy && scanResults) scanResults.hidden = true;
  }

  function renderScanAnalysis(analysis) {
    const state = scanState(analysis);
    const score = Math.max(0, Math.min(100, Math.round(Number(analysis.score) || 0)));

    if (scanError) scanError.hidden = true;
    if (scanResults) scanResults.hidden = false;

    if (scanVerdictBox) scanVerdictBox.dataset.tone = state.tone;
    if (scanBadge) {
      scanBadge.textContent = state.text;
      scanBadge.className = `scan-badge ${state.tone}`;
    }
    if (scanLabel) {
      scanLabel.textContent = analysis.type === 'link' ? 'Link assessment' : 'Message assessment';
    }
    if (scanTitle) scanTitle.textContent = analysis.verdict || state.text;
    if (scanSummary) scanSummary.textContent = analysis.summary || '';
    if (scanScore) scanScore.textContent = String(score);

    const meta = [`Risk score ${score}/100`, `${analysis.confidence || 'low'} confidence`];
    if (analysis.metrics?.engineVersion) meta.push(`engine ${analysis.metrics.engineVersion}`);
    if (analysis.metrics?.model) meta.push(`model ${analysis.metrics.model}`);

    const intel = analysis.metrics?.externalChecks?.linkReputation;
    if (intel) {
      if (intel.used) {
        meta.push(
          intel.flagged
            ? `reputation provider flagged ${intel.flagged} URL${intel.flagged === 1 ? '' : 's'}`
            : 'reputation provider returned no match'
        );
      } else if (intel.consent) {
        meta.push(intel.configured ? 'reputation check unavailable' : 'reputation provider not configured');
      } else {
        meta.push('local checks only');
      }
    }
    if (analysis.persisted) meta.push('saved to history');
    if (scanMeta) scanMeta.textContent = meta.filter(Boolean).join(' · ');

    const actions = Array.isArray(analysis.takeaways) ? analysis.takeaways : [];
    if (scanActions) {
      scanActions.replaceChildren(
        ...actions.slice(0, 7).map((item) => {
          const li = document.createElement('li');
          li.textContent = item;
          return li;
        })
      );
      const block = scanActions.closest('.result-summary');
      if (block) block.hidden = actions.length === 0;
    }

    fillEvidence(scanEvidence, analysis.signals);
    if (scanCaveat) scanCaveat.textContent = analysis.caveat || '';
  }

  async function runScan(mode, button) {
    const config = scanConfig[mode];
    if (!config) return;

    const input = $(config.input);
    const value = input?.value.trim() || '';
    if (!value) {
      showScanError(config.empty);
      input?.focus();
      return;
    }

    if (!(await requireSignedIn(() => runScan(mode, button)))) return;

    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.innerHTML = 'Assessing <span>…</span>';
    }
    setScanBusy(true, mode === 'link' ? 'Checking the address, domain and URL structure…' : 'Checking language, links and sender signals…');

    try {
      const payload = {
        input: value,
        locale: 'en',
        consent: { linkReputation: Boolean($(config.consent)?.checked) }
      };
      if (mode === 'message') {
        payload.language = $(config.language)?.value || 'auto';
      }

      const response = await fetch(`/api/analyze/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (authExpired(response)) return;
        throw new Error(data.error || 'The assessment could not be completed.');
      }

      if (data.analysis) renderScanAnalysis(data.analysis);
    } catch (error) {
      showScanError(
        error instanceof TypeError
          ? 'Could not reach the analysis server. Check your connection and try again.'
          : error.message
      );
    } finally {
      setScanBusy(false);
      if (button) {
        button.disabled = false;
        button.innerHTML = original;
      }
    }
  }

  $$('[data-scan-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      $$('[data-scan-tab]').forEach((item) => item.classList.toggle('active', item === tab));
      $$('#scanner .tool-panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === tab.dataset.scanTab);
      });
      if (scanError) scanError.hidden = true;
    });
  });

  [['message', '#scanMessageButton'], ['link', '#scanLinkButton']].forEach(([mode, selector]) => {
    $(selector)?.addEventListener('click', () => runScan(mode, $(selector)));
  });

  $('#loadScamDemo')?.addEventListener('click', () => {
    const input = $('#messageInput');
    if (!input) return;
    input.value =
      'URGENT: Your parcel could not be delivered because the address is incomplete. ' +
      'Pay the redelivery fee within 24 hours at https://royalmail-redelivery.top/pay or the parcel will be returned. ' +
      'Reply STOP to opt out.';
    input.focus();
  });

  $('#loadPhishingDemo')?.addEventListener('click', () => {
    const input = $('#linkInput');
    if (!input) return;
    input.value = 'http://paypa1-secure-login.top/account/verify?session=482913';
    input.focus();
  });

  /* ---------------------------- authenticity ----------------------------- */

  const authenticityText = $('#detectText');
  const authenticityUpload = $('#authenticityUpload');
  const checkTextButton = $('#checkTextButton');
  const checkFileButton = $('#checkFileButton');
  const detectMeter = $('#detectMeter');
  const detectScore = $('#detectScore');
  const detectConfidence = $('#detectConfidence');
  const detectTitle = $('#detectTitle');
  const detectDesc = $('#detectDesc');
  const detectLabel = $('#detectLabel');
  const detectEvidence = $('#detectEvidence');
  const detectCaveat = $('#detectCaveat');

  function showAuthenticityError(message) {
    if (detectMeter) detectMeter.style.width = '0%';
    if (detectScore) detectScore.textContent = '—';
    if (detectConfidence) detectConfidence.textContent = 'Assessment failed';
    if (detectLabel) detectLabel.textContent = 'Could not inspect';
    if (detectTitle) detectTitle.textContent = 'Assessment unavailable';
    if (detectDesc) detectDesc.textContent = message;
    detectEvidence?.replaceChildren();
    if (detectCaveat) detectCaveat.textContent = '';
  }

  function setAuthenticityBusy(busy) {
    if (checkTextButton) checkTextButton.disabled = busy;
    if (checkFileButton) checkFileButton.disabled = busy;
  }

  function renderAuthenticity(analysis) {
    const score = Math.max(0, Math.min(100, Math.round(Number(analysis.score) || 0)));

    if (detectMeter) detectMeter.style.width = `${score}%`;
    if (detectScore) detectScore.textContent = `${score}/100`;
    if (detectLabel) detectLabel.textContent = analysis.scoreLabel || 'Authenticity concern score';
    if (detectConfidence) {
      detectConfidence.textContent = `${analysis.confidence || 'low'} confidence · descriptive signals only`;
    }
    if (detectTitle) detectTitle.textContent = analysis.verdict || 'Assessment complete';
    if (detectDesc) detectDesc.textContent = analysis.summary || '';

    fillEvidence(detectEvidence, analysis.signals, 20);

    const extras = [];
    if (analysis.metrics?.words) extras.push(`${analysis.metrics.words} words`);
    if (analysis.metrics?.formatLabel) extras.push(analysis.metrics.formatLabel);
    else if (analysis.metrics?.format) extras.push(String(analysis.metrics.format).toUpperCase());
    if (analysis.metrics?.width && analysis.metrics?.height) {
      extras.push(`${analysis.metrics.width}×${analysis.metrics.height}`);
    }
    if (analysis.metrics?.pages) {
      extras.push(`${analysis.metrics.pages} page${analysis.metrics.pages === 1 ? '' : 's'}`);
    }
    if (analysis.metrics?.bytes) extras.push(`${(analysis.metrics.bytes / 1024).toFixed(1)} KB`);

    const disabled = Object.entries(analysis.capabilities || {})
      .filter(([, capability]) => capability && capability.available === false)
      .map(([key]) => key.replace(/([A-Z])/g, ' $1').toLowerCase());
    if (disabled.length) extras.push(`not applied: ${disabled.join(', ')}`);

    if (detectCaveat) {
      detectCaveat.textContent = [analysis.caveat, extras.join(' · ')].filter(Boolean).join(' ');
    }
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('The file could not be read.'));
      reader.readAsDataURL(file);
    });
  }

  function authenticityKind(file) {
    if (file.type.startsWith('image/')) return 'image';
    if (file.type.startsWith('video/')) return 'video';
    const name = file.name.toLowerCase();
    if (/\.(png|jpe?g|webp|gif|avif|heic|bmp)$/.test(name)) return 'image';
    if (/\.(mp4|mov|webm|mkv|avi|mpe?g)$/.test(name)) return 'video';
    return 'document';
  }

  async function runAuthenticity(kind, button) {
    if (!(await requireSignedIn(() => runAuthenticity(kind, button)))) return;

    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.innerHTML = 'Inspecting <span>…</span>';
    }
    setAuthenticityBusy(true);

    try {
      let url = '/api/analyze/text';
      let body;

      if (kind === 'text') {
        const text = authenticityText?.value.trim() || '';
        if (!text) throw new Error('Paste some text to inspect.');
        body = { text };
      } else {
        const file = authenticityUpload?.files?.[0];
        if (!file) throw new Error('Choose a file to inspect first.');

        const type = authenticityKind(file);
        const limit = type === 'image' ? 8 : type === 'video' ? 18 : 12;
        if (file.size > limit * 1024 * 1024) {
          throw new Error(
            `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The ${type} limit is ${limit} MB.`
          );
        }

        url = `/api/analyze/${type}`;
        body = {
          fileName: file.name,
          mimeType: file.type,
          data: await readFileAsDataUrl(file)
        };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (authExpired(response)) return;
        throw new Error(data.error || 'The assessment could not be completed.');
      }

      renderAuthenticity(data.analysis);
    } catch (error) {
      showAuthenticityError(
        error instanceof TypeError
          ? 'Could not reach the analysis server. Check your connection and try again.'
          : error.message
      );
    } finally {
      setAuthenticityBusy(false);
      if (button) {
        button.disabled = false;
        button.innerHTML = original;
      }
    }
  }

  checkTextButton?.addEventListener('click', () => runAuthenticity('text', checkTextButton));
  checkFileButton?.addEventListener('click', () => runAuthenticity('file', checkFileButton));

  authenticityUpload?.addEventListener('change', () => {
    const file = authenticityUpload.files?.[0];
    if (!file) return;
    const zone = authenticityUpload.closest('.upload-zone');
    const label = zone?.querySelector('b');
    const detail = zone?.querySelector('small');
    if (label) label.textContent = file.name;
    if (detail) {
      detail.textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB · ready to inspect`;
    }
  });

  $$('.upload-zone').forEach((zone) => {
    ['dragenter', 'dragover'].forEach((eventName) => {
      zone.addEventListener(eventName, (event) => {
        event.preventDefault();
        zone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((eventName) => {
      zone.addEventListener(eventName, (event) => {
        event.preventDefault();
        zone.classList.remove('dragover');
      });
    });
    zone.addEventListener('drop', (event) => {
      const input = zone.querySelector('input[type="file"]');
      if (!input || !event.dataTransfer?.files?.length) return;
      input.files = event.dataTransfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  /* ------------------------------- news ---------------------------------- */

  let activeFilter = 'all';

  function filterNews() {
    const search = ($('#newsSearch')?.value || '').trim().toLowerCase();

    $$('.news-card').forEach((card) => {
      const categoryMatches = activeFilter === 'all' || card.dataset.category === activeFilter;
      const searchMatches = !search || card.textContent.toLowerCase().includes(search);
      card.classList.toggle('hidden', !(categoryMatches && searchMatches));
    });
  }

  $$('.filter-pill').forEach((filter) => {
    filter.addEventListener('click', () => {
      activeFilter = filter.dataset.filter;
      $$('.filter-pill').forEach((item) => item.classList.toggle('active', item === filter));
      filterNews();
    });
  });

  $('#newsSearch')?.addEventListener('input', filterNews);

  $('#newsSort')?.addEventListener('change', (event) => {
    const grid = $('#newsGrid');
    const key = event.target.value === 'impact' ? 'impact' : 'date';

    [...grid.children]
      .sort((a, b) => Number(b.dataset[key]) - Number(a.dataset[key]))
      .forEach((card) => grid.appendChild(card));
  });

  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeAuth();
    mobileMenu?.classList.remove('open');
    menuToggle?.classList.remove('open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  });
})();
