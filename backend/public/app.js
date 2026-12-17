(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function authExpired(response) {
    if (response.status !== 401) return false;
    location.assign('/sign-in?next=' + encodeURIComponent(location.pathname));
    return true;
  }

  function publishReport(analysis) {
    if (analysis?.id) {
      document.dispatchEvent(new CustomEvent('futurex:report', { detail: analysis.id }));
    }
  }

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
  const resultCaveat = $('#resultCaveat');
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

  function renderTrustAnalysis(analysis) {
    publishReport(analysis);
    clearTrustView();
    trustResults?.classList.add('active');

    const config = trustConfig[analysis.type] || trustConfig.privacy;
    resultTitle.textContent = analysis.title || 'Analysis complete';
    resultDesc.textContent = analysis.summary || 'No summary was produced.';

    const meta = [config.label, analysis.verdict, analysis.confidence === 'low' ? 'Limited evidence' : 'Scope described below'];
    if (analysis.metrics?.wordCount) meta.push(`${analysis.metrics.wordCount.toLocaleString()} words`);
    if (analysis.metrics?.domain) meta.push(analysis.metrics.domain);
    if (analysis.metrics?.domainAge?.ageYears) meta.push(`domain age ${analysis.metrics.domainAge.ageYears}y`);
    meta.push(analysis.persisted ? 'Saved to your history' : 'Not saved');
    resultMeta.textContent = meta.filter(Boolean).join(' · ');
    resultCaveat.textContent = analysis.caveat || '';
    trustResults?.focus({ preventScroll: true });
    trustResults?.scrollIntoView({ block: 'nearest' });

    resultSignals.replaceChildren();
    for (const signal of analysis.signals || []) {
      const status = ['good', 'warn', 'bad', 'info'].includes(signal.status) ? signal.status : 'info';
      const card = document.createElement('div');
      card.className = `signal-card ${status}`;

      const icon = document.createElement('div');
      icon.className = 'signal-icon';
      icon.textContent = status === 'good' ? '✓' : status === 'warn' ? '!' : status === 'bad' ? '×' : '·';

      const body = document.createElement('div');
      const heading = document.createElement('h5');
      const coverageLabels = { 'insufficient-evidence': 'More context needed', 'ml-not-applied': 'Limited model coverage' };
      heading.textContent = Object.hasOwn(coverageLabels, signal.id) ? coverageLabels[signal.id] : signal.title || 'Signal';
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
      resultSummaryLabel.textContent = 'Key takeaways';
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

    clearTrustView();
    trustLoading?.classList.add('active');
    if (trustLoadingText) trustLoadingText.textContent = config.loading;

    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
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
        button.removeAttribute('aria-busy');
        button.innerHTML = original;
      }
    }
  }

  $$('.analyze-btn').forEach((button) => {
    button.addEventListener('click', () => runTrustAnalysis(button.dataset.type, button));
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
      channel: '#messageChannel',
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
    high: { text: 'High risk', tone: 'bad', title: 'Pause before you act.' },
    uncertain: { text: 'Uncertain', tone: 'warn', title: 'Verify before you act.' },
    low: { text: 'No significant risk detected', tone: 'good', title: 'Review what was checked.' }
  };

  function scanState(analysis) {
    const level = analysis?.metrics?.riskLevel;
    return Object.hasOwn(SCAN_STATES, level) ? SCAN_STATES[level] : SCAN_STATES.uncertain;
  }

  function signalStatus(signal) {
    if (signal.category === 'coverage' || signal.id === 'ml-not-applied') return 'info';
    return ['good', 'warn', 'bad'].includes(signal.status) ? signal.status : 'warn';
  }

  function signalIcon(status) {
    return { good: '✓', warn: '!', bad: '×', info: 'i' }[status];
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
      icon.setAttribute('aria-hidden', 'true');

      const body = document.createElement('div');
      const heading = document.createElement('h5');
      const coverageLabels = { 'insufficient-evidence': 'More context needed', 'ml-not-applied': 'Limited model coverage' };
      heading.textContent = Object.hasOwn(coverageLabels, signal.id) ? coverageLabels[signal.id] : signal.title || 'Signal';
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
    publishReport(analysis);
    const state = scanState(analysis);
    const score = Number.isFinite(analysis.score) ? Math.max(0, Math.min(100, Math.round(analysis.score))) : null;

    if (scanError) scanError.hidden = true;
    if (scanResults) scanResults.hidden = false;

    if (scanVerdictBox) scanVerdictBox.dataset.tone = state.tone;
    if (scanBadge) {
      scanBadge.textContent = state.text;
      scanBadge.className = `scan-badge ${state.tone}`;
    }
    if (scanLabel) {
      scanLabel.textContent = analysis.type === 'link' ? 'Link assessment' :
        analysis.metrics?.channel === 'email' ? 'Email assessment' : 'Message assessment';
    }
    if (scanTitle) scanTitle.textContent = state.title;
    if (scanSummary) scanSummary.textContent = analysis.summary || '';
    if (scanScore) {
      scanScore.closest('details').hidden = score === null;
      scanScore.textContent = score === null ? '—' : String(score);
    }

    const meta = [];
    if (analysis.metrics?.coverage === 'rules-only') meta.push('Rule-based check only');
    else if (analysis.metrics?.languageStatus === 'beta') meta.push('Limited language coverage');
    else if (analysis.confidence === 'low') meta.push('Limited evidence');
    if (analysis.metrics?.engineVersion) meta.push(`engine ${analysis.metrics.engineVersion}`);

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
    scanResults?.querySelector('.score-detail')?.removeAttribute('open');
    scanResults?.focus({ preventScroll: true });
    scanResults?.scrollIntoView({ block: 'nearest' });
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


    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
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
        payload.channel = $(config.channel)?.value || 'auto';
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
        button.removeAttribute('aria-busy');
        button.innerHTML = original;
      }
    }
  }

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

})();
