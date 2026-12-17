(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);

  const els = {
    loading: $('#loadingWrap'),
    gate: $('#gateWrap'),
    app: $('#dashApp'),
    navUser: $('#navUser'),
    navAvatar: $('#navAvatar'),
    navName: $('#navName'),
    navEmail: $('#navEmail'),
    navLogout: $('#navLogout'),
    adminLink: $('#adminLink'),
    sessionSignOutAll: $('#sessionSignOutAll'),
    sessionBadge: $('#sessionBadge'),
    firstName: $('#firstName'),
    statTotal: $('#statTotal'),
    statRecent: $('#statRecent'),
    statEmail: $('#statEmail'),
    historyList: $('#historyList'),
    historySkeleton: $('#historySkeleton'),
    historyFilter: $('#historyFilter'),
    historySearch: $('#historySearch'),
    historyPrev: $('#historyPrev'),
    historyNext: $('#historyNext'),
    historyPageLabel: $('#historyPageLabel'),
    clearHistory: $('#clearHistory'),
    historyConfirm: $('#historyConfirm'),
    historyConfirmForm: $('#historyConfirmForm'),
    historyCancel: $('#historyCancel'),
    historyHold: $('#historyHold'),
    activityList: $('#activityList'),
    notificationList: $('#notificationList'),
    onboardingPanel: $('#onboardingPanel'),
    onboardingSteps: $('#onboardingSteps'),
    feedbackForm: $('#feedbackForm'),
    feedbackCategory: $('#feedbackCategory'),
    feedbackRating: $('#feedbackRating'),
    feedbackHeart: $('#feedbackHeart'),
    feedbackMessage: $('#feedbackMessage'),
    feedbackReport: $('#feedbackReport'),
    feedbackConsent: $('#feedbackConsent'),
    feedbackSubmit: $('#feedbackSubmit'),
    feedbackError: $('#feedbackError'),
    feedbackStatus: $('#feedbackStatus'),
    accountFacts: $('#accountFacts'),
    verificationState: $('#verificationState'),
    resendVerification: $('#resendVerification'),
    profileForm: $('#profileForm'),
    profileName: $('#profileName'),
    profileRole: $('#profileRole'),
    profileCompany: $('#profileCompany'),
    profileLocation: $('#profileLocation'),
    profileWebsite: $('#profileWebsite'),
    profileTimezone: $('#profileTimezone'),
    profileColor: $('#profileColor'),
    profileBio: $('#profileBio'),
    prefEmail: $('#prefEmail'),
    prefSecurity: $('#prefSecurity'),
    prefNews: $('#prefNews'),
    profileSave: $('#profileSave'),
    profileMessage: $('#profileMessage'),
    passwordForm: $('#passwordForm'),
    currentPassword: $('#currentPassword'),
    newPassword: $('#newPassword'),
    confirmPassword: $('#confirmPassword'),
    passwordSave: $('#passwordSave'),
    passwordMessage: $('#passwordMessage'),
    deleteForm: $('#deleteForm'),
    deletePassword: $('#deletePassword'),
    deleteConfirm: $('#deleteConfirm'),
    deleteAccount: $('#deleteAccount'),
    deleteMessage: $('#deleteMessage'),
    exportButton: $('#exportButton'),
    gateForm: $('#gateForm'),
    gateEmail: $('#gateEmail'),
    gatePassword: $('#gatePassword'),
    gateSubmit: $('#gateSubmit'),
    gateError: $('#gateError'),
    dialog: $('#detailDialog'),
    detailTitle: $('#detailTitle'),
    detailMeta: $('#detailMeta'),
    detailSummary: $('#detailSummary'),
    detailTakeaways: $('#detailTakeaways'),
    detailSignals: $('#detailSignals'),
    detailMetrics: $('#detailMetrics'),
    detailSource: $('#detailSource'),
    detailCaveat: $('#detailCaveat'),
    detailClose: $('#detailClose'),
    toast: $('#toast')
  };

  const TYPE_LABELS = {
    message: 'Message scan',
    link: 'Link scan',
    authenticity: 'Archived authenticity',
    privacy: 'Privacy policy',
    terms: 'Terms & conditions',
    platform: 'App / platform',
    website: 'Website trust',
    text: 'Text authenticity (legacy)',
    document: 'Document authenticity (legacy)',
    image: 'Image authenticity (legacy)',
    video: 'Video authenticity (legacy)',
    refine: 'Writing refinement (legacy)'
  };


  let currentUser = null;
  let stats = null;
  let historyOffset = 0;
  const historyLimit = 8;
  let historyTotal = 0;
  let historyType = 'all';
  let historyQuery = '';
  let historyRequest;
  let toastTimer = null;

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  }

  function toast(message, linkUrl, linkText) {
    if (!els.toast) return;
    els.toast.replaceChildren();

    const text = document.createElement('span');
    text.textContent = message;
    els.toast.appendChild(text);

    if (linkUrl) {
      const link = document.createElement('a');
      link.href = linkUrl;
      link.textContent = linkText || 'Open link';
      link.target = '_blank';
      link.rel = 'noopener';
      els.toast.appendChild(link);
    }

    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 12000);
  }

  function message(element, text, success = false) {
    if (!element) return;
    element.textContent = text;
    element.style.color = success ? 'var(--mint)' : '#ffc3cc';
  }

  function initials(name) {
    return String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || '')
      .join('')
      .toUpperCase() || '?';
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  const ARCHIVED_TYPES = new Set(['authenticity', 'text', 'document', 'image', 'video', 'platform', 'refine']);
  const RISK_TYPES = new Set(['message', 'link']);

  function scoreTone(item) {
    if (!RISK_TYPES.has(item.type)) return 'muted';
    const riskLevel = item.metrics?.riskLevel;
    if (riskLevel === 'high') return 'bad';
    if (riskLevel === 'uncertain') return 'warn';
    if (riskLevel === 'low') return 'good';
    if (/high risk/i.test(item.verdict || '')) return 'bad';
    if (/uncertain/i.test(item.verdict || '')) return 'warn';
    if (/no significant risk detected|low risk/i.test(item.verdict || '')) return 'good';
    return 'muted';
  }

  function showGate() {
    els.loading.hidden = true;
    els.app.hidden = true;
    els.gate.hidden = false;
  }

  function enter(user, analysisStats) {
    currentUser = user;
    stats = analysisStats;
    els.loading.hidden = true;
    els.gate.hidden = true;
    els.app.hidden = false;

    els.navUser.hidden = false;
    els.navName.textContent = user.name;
    els.navEmail.textContent = user.email;
    els.navAvatar.textContent = initials(user.name);
    els.navAvatar.style.setProperty('--profile-color', user.profile?.avatarColor || '#9bb6ff');
    els.firstName.textContent = user.name.split(/\s+/)[0];
    if (els.adminLink) els.adminLink.hidden = user.role !== 'admin';
    if (els.sessionBadge) {
      els.sessionBadge.textContent = user.isVerified ? 'Verified account' : 'Verification pending';
      els.sessionBadge.className = `badge ${user.isVerified ? 'good' : 'warn'}`;
    }

    fillProfile(user);
    renderStats(analysisStats, user);
    renderVerification(user);
    renderOnboarding(user, analysisStats);
  }

  function onboardingStep(done, title, text, href, cta) {
    const li = document.createElement('li');
    li.className = done ? 'is-done' : '';
    const mark = document.createElement('span');
    mark.className = 'onboarding-mark';
    mark.textContent = done ? '✓' : '·';
    mark.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = title;
    const detail = document.createElement('small');
    detail.textContent = text;
    body.append(heading, detail);
    const link = document.createElement('a');
    link.href = href;
    link.textContent = done ? 'Review' : cta;
    link.className = 'btn btn-small';
    li.append(mark, body, link);
    return li;
  }

  function renderOnboarding(user, analysisStats) {
    if (!els.onboardingPanel || !els.onboardingSteps) return;
    const verified = Boolean(user.isVerified);
    const analysed = Number(analysisStats?.total || 0) > 0;
    els.onboardingPanel.hidden = verified && analysed;
    if (els.onboardingPanel.hidden) return;

    els.onboardingSteps.replaceChildren(
      onboardingStep(
        verified,
        'Verify your email address',
        'Recovery and security notices need a verified address. The link expires in 24 hours.',
        '#securityPanel',
        'Verify email'
      ),
      onboardingStep(
        analysed,
        'Run your first analysis',
        'Paste a suspicious message or inspect a link. Every saved result stays in your private history.',
        '/tools/message',
        'Scan a message'
      ),
      onboardingStep(
        false,
        'Read the evidence, not just the score',
        'The help centre explains confidence, caveats and how to report a suspected detection error.',
        '/help',
        'Open the help centre'
      ),
      onboardingStep(
        false,
        'Meet X Lab AI',
        'Ask a follow-up about privacy, scams or a saved report. FTE verdicts are never overridden.',
        '/help#xlab',
        'How X Lab AI works'
      )
    );
  }

  function factRow(label, value, badge) {
    const wrapper = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    if (badge) {
      const span = document.createElement('span');
      span.className = `badge ${badge.className}`;
      span.textContent = badge.text;
      dd.appendChild(span);
    } else {
      dd.textContent = value ?? '—';
    }
    wrapper.append(dt, dd);
    return wrapper;
  }

  function renderStats(analysisStats, user) {
    els.statTotal.textContent = analysisStats?.total ?? 0;
    els.statRecent.textContent = analysisStats?.last30Days ?? 0;
    els.statEmail.textContent = user.isVerified ? 'Verified' : 'Pending';

    els.accountFacts.replaceChildren(
      factRow('Email', user.email),
      factRow('Member since', formatDate(user.createdAt)),
      factRow('Last sign-in', formatDateTime(user.stats?.lastLoginAt)),
      factRow('Sign-in count', user.stats?.loginCount ?? 0),
      factRow('Analyses', analysisStats?.total ?? 0)
    );
  }

  function renderVerification(user) {
    els.verificationState.replaceChildren(
      factRow('Email address', user.email),
      factRow(
        'Email status',
        null,
        user.isVerified
          ? { className: 'good', text: 'Verified' }
          : { className: 'warn', text: 'Not verified' }
      )
    );

    if (user.isVerified) {
      els.resendVerification.disabled = true;
      els.resendVerification.textContent = 'Email verified';
    } else {
      els.resendVerification.disabled = false;
      els.resendVerification.textContent = 'Resend verification email';
    }
  }

  function fillProfile(user) {
    els.profileName.value = user.name || '';
    els.profileRole.value = user.profile?.role || '';
    els.profileCompany.value = user.profile?.company || '';
    els.profileLocation.value = user.profile?.location || '';
    els.profileWebsite.value = user.profile?.website || '';
    els.profileTimezone.value = user.profile?.timezone || '';
    els.profileColor.value = user.profile?.avatarColor || '#d9ff57';
    els.profileBio.value = user.profile?.bio || '';
    els.prefEmail.checked = user.preferences?.securityEmails !== false;
    els.prefSecurity.checked = user.preferences?.loginAlerts !== false;
    els.prefNews.checked = Boolean(user.preferences?.productNews);
  }

  function renderActivity(items) {
    const host = els.notificationList || els.activityList;
    if (!host) return;
    host.replaceChildren();

    if (!items.length) {
      const li = document.createElement('li');
      li.textContent = 'No account activity yet. Run your first analysis to start a history.';
      host.appendChild(li);
      return;
    }

    const kinds = {
      security: 'Security',
      account: 'Account',
      profile: 'Profile',
      consent: 'Privacy',
      feedback: 'Feedback',
      analysis: 'Analysis'
    };

    for (const item of items) {
      const li = document.createElement('li');
      const badge = document.createElement('span');
      badge.className = 'notification-kind';
      badge.textContent = kinds[item.type] || 'Activity';
      const body = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = item.label;
      const time = document.createElement('time');
      time.dateTime = item.at;
      time.textContent = formatDateTime(item.at);
      body.append(label, time);
      li.append(badge, body);
      host.appendChild(li);
    }
  }

  function renderHistory(items) {
    els.historyList.replaceChildren();

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      if (historyQuery) {
        empty.append(`No saved analyses match “${historyQuery}”. `);
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'text-button';
        clear.textContent = 'Clear search';
        clear.addEventListener('click', () => {
          historyQuery = '';
          if (els.historySearch) els.historySearch.value = '';
          historyOffset = 0;
          loadHistory();
        });
        empty.append(clear, ' ');
      } else {
        empty.append('No saved analyses');
        if (historyType !== 'all') empty.append(` of type "${TYPE_LABELS[historyType] || historyType}"`);
        empty.append(' yet. ');
      }
      const link = document.createElement('a');
      link.href = '/tools/message';
      link.textContent = 'Run a scan';
      empty.append(link, ' and it will appear here automatically.');
      els.historyList.appendChild(empty);
      return;
    }

    for (const item of items) {
      const row = document.createElement('article');
      row.className = 'history-item';

      const score = document.createElement('div');
      const tone = scoreTone(item);
      score.className = `score-dot ${tone}`;
      score.textContent = { bad: 'High', warn: 'Review', good: 'Low' }[tone] || '—';

      const body = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = item.title;
      const summary = document.createElement('p');
      summary.textContent = ARCHIVED_TYPES.has(item.type) ? 'Archived result' : item.summary || item.verdict || '';
      const meta = document.createElement('div');
      meta.className = 'history-meta';

      const typeBadge = document.createElement('span');
      typeBadge.className = 'badge';
      typeBadge.textContent = TYPE_LABELS[item.type] || item.type;
      const date = document.createElement('span');
      date.textContent = formatDateTime(item.createdAt);
      meta.append(
        typeBadge,
        date,
        document.createTextNode(
          item.confidence === 'low' ? 'Limited evidence' : ''
        )
      );

      body.append(title, summary, meta);

      const actions = document.createElement('div');
      actions.className = 'history-actions';
      const view = document.createElement('button');
      view.className = 'btn small';
      view.type = 'button';
      view.textContent = 'View';
      view.addEventListener('click', () => openDetail(item.id));
      const remove = document.createElement('button');
      remove.className = 'btn small danger';
      remove.type = 'button';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => removeAnalysis(item.id));
      actions.append(view, remove);

      row.append(score, body, actions);
      els.historyList.appendChild(row);
    }
  }

  function renderPager() {
    const pages = Math.max(1, Math.ceil(historyTotal / historyLimit));
    const current = Math.floor(historyOffset / historyLimit) + 1;
    els.historyPageLabel.textContent = `Page ${current} of ${pages}`;
    els.historyPrev.disabled = historyOffset <= 0;
    els.historyNext.disabled = historyOffset + historyLimit >= historyTotal;
  }

  async function loadHistory() {
    historyRequest?.abort();
    const request = new AbortController();
    historyRequest = request;
    els.historyList.setAttribute('aria-busy', 'true');
    els.historyList.replaceChildren(els.historySkeleton.content.cloneNode(true));
    els.historyPrev.disabled = true;
    els.historyNext.disabled = true;
    const query = new URLSearchParams({
      type: historyType,
      q: historyQuery,
      limit: String(historyLimit),
      offset: String(historyOffset)
    });
    try {
      const result = await api(`/api/history?${query}`, { signal: request.signal });
      if (request.signal.aborted) return;
      if (result.status === 401) return showGate();
      if (!result.ok) throw new Error(result.data.error || 'History could not be loaded.');
      historyTotal = result.data.total || 0;
      renderHistory(result.data.items || []);
      renderPager();
      els.historyList.setAttribute('data-ready', '');
    } catch (failure) {
      if (request.signal.aborted) return;
      const error = document.createElement('div');
      error.className = 'empty';
      error.textContent = failure instanceof TypeError ? 'Could not load history. Check your connection and try again.' : failure.message;
      els.historyList.replaceChildren(error);
    } finally {
      if (historyRequest === request) {
        historyRequest = undefined;
        els.historyList.setAttribute('aria-busy', 'false');
      }
    }
  }

  async function loadStats() {
    const result = await api('/api/dashboard/stats');
    if (!result.ok) {
      if (result.status === 401) showGate();
      return;
    }
    stats = result.data.stats;
    if (currentUser) renderStats(stats, currentUser);
    if (currentUser) renderOnboarding(currentUser, stats);
    renderActivity(result.data.activity || []);
  }

  async function removeAnalysis(id) {
    if (!confirm('Delete this saved analysis? This cannot be undone.')) return;
    const result = await api(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!result.ok) {
      toast(result.data.error || 'The analysis could not be deleted.');
      return;
    }
    toast('Analysis deleted.');
    if (historyOffset > 0 && historyOffset >= historyTotal - 1) historyOffset -= historyLimit;
    await Promise.all([loadHistory(), loadStats()]);
  }

  function metricValue(value) {
    if (value === null || value === undefined || value === '') return '—';
    if (Array.isArray(value)) return value.length ? value.join(', ') : 'none';
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value);
      } catch {
        return '—';
      }
    }
    return String(value);
  }

  function labelFromKey(key) {
    return key
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (character) => character.toUpperCase());
  }

  async function openDetail(id) {
    const result = await api(`/api/history/${encodeURIComponent(id)}`);
    if (!result.ok) {
      toast(result.data.error || 'The analysis could not be loaded.');
      return;
    }

    const analysis = result.data.analysis;
    const meta = [
      TYPE_LABELS[analysis.type] || analysis.type,
      formatDateTime(analysis.createdAt)
    ];
    const archived = ARCHIVED_TYPES.has(analysis.type);
    if (archived) meta.push('Archived tool');
    if (analysis.confidence === 'low') meta.push('Limited evidence');
    if (analysis.metrics?.coverage === 'rules-only') meta.push('Rule-based check only');
    if (analysis.metrics?.engineVersion) meta.push(`Engine ${analysis.metrics.engineVersion}`);
    if (analysis.ai?.provider) meta.push(`AI: ${analysis.ai.provider} / ${analysis.ai.model}`);

    const verdict = $('#detailVerdict');
    verdict.hidden = archived || !analysis.verdict;
    verdict.textContent = analysis.verdict || '';
    verdict.dataset.tone = scoreTone(analysis);

    document.dispatchEvent(new CustomEvent('futurex:report', { detail: analysis.id }));
    els.detailTitle.textContent = analysis.title;
    els.detailMeta.textContent = meta.join(' · ');

    els.detailSummary.textContent = archived
      ? `Historical result from a retired analyzer. ${analysis.summary || ''}`
      : analysis.summary || '';
    els.detailTakeaways.replaceChildren(
      ...(analysis.takeaways?.length
        ? analysis.takeaways.map((text) => {
            const li = document.createElement('li');
            li.textContent = text;
            return li;
          })
        : [Object.assign(document.createElement('li'), { textContent: 'No takeaways stored.' })])
    );

    els.detailSignals.replaceChildren();
    for (const signal of analysis.signals || []) {
      const card = document.createElement('div');
      const coverage = signal.category === 'coverage' || signal.id === 'ml-not-applied';
      card.className = coverage ? 'info' : ['good', 'warn', 'bad'].includes(signal.status) ? signal.status : 'warn';
      const title = document.createElement('b');
      title.textContent = `${signal.title}: `;
      card.append(title, document.createTextNode(signal.detail || ''));
      if (signal.evidence) {
        const evidence = document.createElement('div');
        evidence.style.marginTop = '6px';
        evidence.style.fontSize = '10px';
        evidence.style.color = 'var(--faint)';
        evidence.textContent = signal.evidence;
        card.appendChild(evidence);
      }
      els.detailSignals.appendChild(card);
    }

    els.detailMetrics.replaceChildren();
    els.detailMetrics.closest('details').open = false;
    const metrics = analysis.metrics && typeof analysis.metrics === 'object' ? analysis.metrics : {};
    for (const [key, value] of Object.entries(metrics).slice(0, 18)) {
      if (value === null || value === undefined) continue;
      const cell = document.createElement('div');
      const label = document.createElement('b');
      label.textContent = labelFromKey(key);
      cell.append(label, document.createTextNode(metricValue(value)));
      els.detailMetrics.appendChild(cell);
    }

    els.detailSource.replaceChildren();
    if (analysis.source?.url) {
      const link = document.createElement('a');
      link.href = analysis.source.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.style.color = 'var(--ink)';
      link.style.wordBreak = 'break-all';
      link.textContent = analysis.source.url;
      els.detailSource.append('URL: ', link);
    } else if (analysis.source?.fileName) {
      els.detailSource.textContent = `File: ${analysis.source.fileName}${analysis.source.bytes ? ` (${(analysis.source.bytes / 1024).toFixed(1)} KB)` : ''}`;
    } else {
      els.detailSource.textContent = analysis.source?.preview || 'Text or URL supplied directly in the tool.';
    }

    els.detailCaveat.textContent = analysis.caveat || '';
    els.dialog.showModal();
  }

  els.detailClose?.addEventListener('click', () => els.dialog.close());
  els.dialog?.addEventListener('click', (event) => {
    if (event.target === els.dialog) els.dialog.close();
  });

  els.historyFilter?.addEventListener('change', () => {
    historyType = els.historyFilter.value;
    historyOffset = 0;
    loadHistory();
  });

  let historySearchTimer = null;
  els.historySearch?.addEventListener('input', (event) => {
    clearTimeout(historySearchTimer);
    historySearchTimer = setTimeout(() => {
      historyQuery = event.target.value.trim();
      historyOffset = 0;
      loadHistory();
    }, 300);
  });

  els.historyPrev?.addEventListener('click', () => {
    historyOffset = Math.max(0, historyOffset - historyLimit);
    loadHistory();
  });

  els.historyNext?.addEventListener('click', () => {
    if (historyOffset + historyLimit >= historyTotal) return;
    historyOffset += historyLimit;
    loadHistory();
  });

  els.clearHistory?.addEventListener('click', () => els.historyConfirm.showModal());
  els.historyCancel?.addEventListener('click', () => els.historyConfirm.close());

  const holdDuration = 1000;
  let confirmationPress;
  function cancelHistoryHold() {
    if (!confirmationPress) return;
    clearTimeout(confirmationPress.timer);
    confirmationPress = undefined;
    delete els.historyHold.dataset.holding;
    delete els.historyHold.dataset.armed;
  }

  function withinHoldButton(event) {
    const rect = els.historyHold.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
  }

  els.historyHold?.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || confirmationPress) return;
    els.historyHold.setPointerCapture(event.pointerId);
    els.historyHold.style.setProperty('--hold-duration', `${holdDuration}ms`);
    els.historyHold.dataset.holding = '';
    confirmationPress = {
      id: event.pointerId,
      started: performance.now(),
      timer: setTimeout(() => { els.historyHold.dataset.armed = ''; }, holdDuration)
    };
  });
  els.historyHold?.addEventListener('pointermove', event => {
    if (confirmationPress?.id === event.pointerId && !withinHoldButton(event)) cancelHistoryHold();
  });
  els.historyHold?.addEventListener('pointerup', event => {
    if (confirmationPress?.id !== event.pointerId) return;
    const confirmed = performance.now() - confirmationPress.started >= holdDuration && withinHoldButton(event);
    cancelHistoryHold();
    if (confirmed) els.historyConfirmForm.requestSubmit();
  });
  for (const event of ['pointercancel', 'lostpointercapture', 'blur']) {
    els.historyHold?.addEventListener(event, cancelHistoryHold);
  }
  els.historyHold?.addEventListener('contextmenu', event => event.preventDefault());
  els.historyHold?.addEventListener('click', event => {
    if (event.detail === 0) els.historyConfirmForm.requestSubmit();
  });
  els.historyConfirm?.addEventListener('close', cancelHistoryHold);

  els.historyConfirmForm?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!els.historyConfirm.open || els.clearHistory.disabled) return;
    els.historyConfirm.close();
    els.clearHistory.disabled = true;
    try {
      const result = await api('/api/history', { method: 'DELETE' });
      if (result.status === 401) return showGate();
      if (!result.ok) throw new Error(result.data.error || 'History could not be cleared.');
      historyOffset = 0;
      toast(result.data.message || 'History cleared.');
      await Promise.all([loadHistory(), loadStats()]);
    } catch (error) {
      toast(error instanceof TypeError ? 'Could not connect. Reload your history before trying again.' : error.message);
    } finally {
      els.clearHistory.disabled = false;
      if (document.activeElement === document.body) els.clearHistory.focus();
    }
  });

  els.profileForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    els.profileSave.disabled = true;
    message(els.profileMessage, 'Saving…', true);

    const payload = {
      name: els.profileName.value,
      profile: {
        role: els.profileRole.value,
        company: els.profileCompany.value,
        location: els.profileLocation.value,
        website: els.profileWebsite.value,
        timezone: els.profileTimezone.value,
        avatarColor: els.profileColor.value,
        bio: els.profileBio.value
      },
      preferences: {
        securityEmails: els.prefEmail.checked,
        loginAlerts: els.prefSecurity.checked,
        productNews: els.prefNews.checked
      }
    };

    const result = await api('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });

    els.profileSave.disabled = false;
    if (!result.ok) {
      message(els.profileMessage, result.data.error || 'Profile could not be saved.');
      return;
    }

    currentUser = result.data.user;
    els.navName.textContent = currentUser.name;
    els.navAvatar.textContent = initials(currentUser.name);
    els.navAvatar.style.setProperty('--profile-color', currentUser.profile.avatarColor);
    els.firstName.textContent = currentUser.name.split(/\s+/)[0];
    message(els.profileMessage, 'Profile saved.', true);
    toast('Profile updated.');
  });

  els.passwordForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (els.newPassword.value !== els.confirmPassword.value) {
      message(els.passwordMessage, 'The new passwords do not match.');
      return;
    }
    els.passwordSave.disabled = true;
    message(els.passwordMessage, 'Updating…', true);

    const result = await api('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: els.currentPassword.value,
        newPassword: els.newPassword.value,
        confirmPassword: els.confirmPassword.value
      })
    });

    els.passwordSave.disabled = false;
    if (!result.ok) {
      message(els.passwordMessage, result.data.error || 'Password could not be changed.');
      return;
    }

    els.passwordForm.reset();
    message(els.passwordMessage, result.data.message || 'Password changed.', true);
    toast(result.data.message || 'Password changed.');
  });

  els.resendVerification?.addEventListener('click', async () => {
    els.resendVerification.disabled = true;
    const result = await api('/api/auth/resend-verification', { method: 'POST' });
    els.resendVerification.disabled = false;

    if (!result.ok) {
      toast(result.data.error || 'Verification email could not be sent.');
      return;
    }

    const devUrl = result.data.verification?.devVerificationUrl;
    if (devUrl) {
      toast(result.data.message || 'Use this development verification link:', devUrl, 'Verify email');
    } else {
      toast(result.data.message || 'Verification email sent.');
    }
  });

  els.deleteForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (els.deleteConfirm.value.trim().toUpperCase() !== 'DELETE') {
      message(els.deleteMessage, 'Type DELETE exactly to confirm.');
      return;
    }
    if (!confirm('Permanently delete your account, profile and all saved analyses?')) return;

    els.deleteAccount.disabled = true;
    message(els.deleteMessage, 'Deleting…', true);
    const result = await api('/api/profile', {
      method: 'DELETE',
      body: JSON.stringify({ password: els.deletePassword.value })
    });
    els.deleteAccount.disabled = false;

    if (!result.ok) {
      message(els.deleteMessage, result.data.error || 'Account could not be deleted.');
      return;
    }

    location.href = '/';
  });

  els.exportButton?.addEventListener('click', () => {
    location.href = '/api/profile/export';
  });

  els.sessionSignOutAll?.addEventListener('click', async () => {
    if (!confirm('Sign out every other session, including this one? You will need to sign in again.')) {
      return;
    }
    const result = await api('/api/auth/logout-all', { method: 'POST' });
    if (!result.ok) {
      toast(result.data.error || 'Sessions could not be signed out.');
      return;
    }
    location.href = '/';
  });

  els.navLogout?.addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    location.href = '/';
  });

  els.gateForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    els.gateSubmit.disabled = true;
    els.gateError.textContent = '';

    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: els.gateEmail.value,
        password: els.gatePassword.value
      })
    });

    els.gateSubmit.disabled = false;
    if (!result.ok) {
      els.gateError.textContent = result.data.error || 'Sign in failed.';
      return;
    }

    location.reload();
  });

  let feedbackReportsLoaded = false;

  async function loadFeedbackReports() {
    if (!els.feedbackReport || feedbackReportsLoaded) return;
    const result = await api('/api/history?type=all&limit=100&offset=0');
    if (!result.ok) return;
    feedbackReportsLoaded = true;
    const list = Array.isArray(result.data.items) ? result.data.items : [];
    for (const item of list) {
      const option = document.createElement('option');
      option.value = item.id;
      const label = TYPE_LABELS[item.type] || item.type || 'Report';
      option.textContent = `${label} · ${String(item.title || 'Untitled').slice(0, 70)} · ${item.createdAt ? formatDateTime(item.createdAt) : ''}`;
      els.feedbackReport.appendChild(option);
    }
    if (!list.length) {
      els.feedbackReport.disabled = true;
      const option = els.feedbackReport.querySelector('option');
      if (option) option.textContent = 'No saved reports yet';
      if (els.feedbackConsent) els.feedbackConsent.disabled = true;
    }
  }

  els.feedbackReport?.addEventListener('change', () => {
    const hasReport = Boolean(els.feedbackReport.value);
    if (!hasReport && els.feedbackConsent) els.feedbackConsent.checked = false;
  });

  function syncFeedbackHeart() {
    els.feedbackHeart?.setAttribute('aria-pressed', String(els.feedbackRating?.value === '5'));
  }
  els.feedbackRating?.addEventListener('change', syncFeedbackHeart);
  els.feedbackHeart?.addEventListener('click', () => {
    els.feedbackRating.value = els.feedbackRating.value === '5' ? '' : '5';
    syncFeedbackHeart();
  });

  els.feedbackForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (els.feedbackError) {
      els.feedbackError.textContent = '';
      els.feedbackError.hidden = true;
    }
    if (els.feedbackStatus) els.feedbackStatus.textContent = '';

    const messageText = els.feedbackMessage?.value.trim() || '';
    const rating = els.feedbackRating?.value || '';
    if (messageText.length < 10 && !rating) {
      if (els.feedbackError) {
        els.feedbackError.textContent = 'Add a rating or at least 10 characters so the note is actionable.';
        els.feedbackError.hidden = false;
      }
      return;
    }

    const analysisId = els.feedbackReport?.value || '';
    const consentToAttach = Boolean(els.feedbackConsent?.checked && analysisId);
    if (els.feedbackConsent?.checked && !analysisId) {
      if (els.feedbackError) {
        els.feedbackError.textContent = 'Choose a saved report, or clear the attachment permission.';
        els.feedbackError.hidden = false;
      }
      return;
    }

    if (els.feedbackSubmit) {
      els.feedbackSubmit.disabled = true;
      els.feedbackSubmit.setAttribute('aria-busy', 'true');
      els.feedbackSubmit.textContent = 'Sending…';
    }

    try {
      const result = await api('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          category: els.feedbackCategory?.value || 'other',
          rating: rating ? Number(rating) : undefined,
          message: messageText,
          analysisId: consentToAttach ? analysisId : undefined,
          consentToAttach,
          page: location.pathname
        })
      });
      if (!result.ok) {
        if (result.status === 401) return showGate();
        throw new Error(result.data.error || 'Feedback could not be sent.');
      }

      els.feedbackForm.reset();
      syncFeedbackHeart();
      if (els.feedbackConsent) els.feedbackConsent.checked = false;
      if (els.feedbackStatus) {
        els.feedbackStatus.textContent = result.data.attachedReport
          ? 'Feedback received with the report summary you allowed. A person will review it.'
          : 'Feedback received. A person will review it.';
      }
      feedbackReportsLoaded = false;
      if (els.feedbackReport) {
        els.feedbackReport.replaceChildren();
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'Do not attach a report';
        els.feedbackReport.appendChild(option);
        els.feedbackReport.disabled = false;
      }
      if (els.feedbackConsent) els.feedbackConsent.disabled = false;
      loadFeedbackReports();
      loadStats();
    } catch (error) {
      if (els.feedbackError) {
        els.feedbackError.textContent =
          error instanceof TypeError
            ? 'Could not reach the feedback service. Check your connection and try again.'
            : error.message;
        els.feedbackError.hidden = false;
      }
    } finally {
      if (els.feedbackSubmit) {
        els.feedbackSubmit.disabled = false;
        els.feedbackSubmit.removeAttribute('aria-busy');
        els.feedbackSubmit.textContent = 'Send feedback';
      }
    }
  });

  async function init() {
    const result = await api('/api/profile');
    if (!result.ok) {
      showGate();
      return;
    }

    enter(result.data.user, result.data.analysisStats);
    await Promise.all([loadStats(), loadHistory(), loadFeedbackReports()]);
  }

  init().catch(() => {
    els.loading.hidden = true;
    els.gate.hidden = false;
    els.gateError.textContent = 'Could not load the dashboard. Check that the server is running.';
  });
})();
