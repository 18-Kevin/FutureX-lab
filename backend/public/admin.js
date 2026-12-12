(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const loadingWrap = $('#loadingWrap');
  const gateWrap = $('#gateWrap');
  const adminApp = $('#adminApp');
  const gateForm = $('#gateForm');
  const gateError = $('#gateError');
  const gateMessage = $('#gateMessage');
  const gateSubmit = $('#gateSubmit');
  const navUser = $('#navUser');
  const navName = $('#navName');
  const navAvatar = $('#navAvatar');
  const navLogout = $('#navLogout');
  const toastEl = $('#toast');
  const statusEl = $('#adminStatus');
  const charts = window.FXAdminCharts || {};

  const CATEGORY_LABELS = {
    usability: 'Usability',
    feature: 'Feature request',
    bug: 'Technical problem',
    detection: 'Detection concern',
    other: 'Other'
  };
  const PRIORITY_LABELS = {
    urgent: 'Urgent',
    high: 'High',
    medium: 'Medium',
    low: 'Low'
  };
  const STATUS_LABELS = {
    open: 'Open',
    in_progress: 'In review',
    resolved: 'Resolved'
  };
  const TYPE_LABELS = {
    privacy: 'Privacy policy',
    terms: 'Terms',
    platform: 'Platform',
    website: 'Website',
    text: 'Text provenance',
    document: 'Document',
    image: 'Image',
    video: 'Video',
    refine: 'Writing refinement'
  };

  const state = {
    currentUser: null,
    overview: null,
    users: { total: 0, items: [], offset: 0, limit: 20, query: '' },
    feedback: { status: 'all', category: 'all', priority: 'all', query: '' },
    growthMode: 'daily',
    geoMode: 'events',
    feedbackItems: []
  };

  let toastTimer = null;

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 6000);
  }

  function status(message) {
    if (statusEl) statusEl.textContent = message || '';
  }

  function initials(name) {
    return String(name || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }

  function number(value) {
    return Number(value || 0).toLocaleString();
  }

  function percent(part, total) {
    if (!total) return '—';
    return `${Math.round((Number(part || 0) / Number(total)) * 100)}%`;
  }

  function duration(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
    return `${hours}h ${minutes}m`;
  }

  function formatDate(value, withTime = false) {
    if (!value) return 'Never';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Unknown';
    return date.toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {})
    });
  }

  function shortId(value) {
    return String(value || '').replace(/^usr_/, '').slice(-8);
  }

  function ago(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
    return `${Math.round(seconds / 86400)}d ago`;
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });

    if (response.status === 401) {
      showGate('Your session expired. Sign in again with an administrator account.');
      throw new Error('Sign in required.');
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'The request failed.');
    return data;
  }

  function showGate(message) {
    loadingWrap.hidden = true;
    adminApp.hidden = true;
    gateWrap.hidden = false;
    if (message) gateMessage.textContent = message;
  }

  function showAdmin(user) {
    state.currentUser = user;
    loadingWrap.hidden = true;
    gateWrap.hidden = true;
    adminApp.hidden = false;
    navUser.hidden = false;
    navName.textContent = user.name;
    navAvatar.textContent = initials(user.name);
    navAvatar.style.setProperty('--profile-color', user.profile?.avatarColor || '#9bb6ff');
  }

  function notice(host, message) {
    if (!host) return;
    const p = document.createElement('p');
    p.className = 'panel-note';
    p.textContent = message;
    host.appendChild(p);
  }

  function rankList(host, entries, emptyText = 'No data yet.') {
    if (!host) return;
    host.replaceChildren();
    const items = Array.isArray(entries) ? entries : [];
    if (!items.length) {
      notice(host, emptyText);
      return;
    }
    const max = Math.max(...items.map((item) => Number(item.count) || 0), 1);
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'rank-row';
      const label = document.createElement('span');
      label.textContent = item.label || 'Unknown';
      label.title = item.label || 'Unknown';
      const track = document.createElement('i');
      const fill = document.createElement('b');
      fill.style.width = `${Math.max(3, ((Number(item.count) || 0) / max) * 100)}%`;
      track.appendChild(fill);
      const count = document.createElement('strong');
      count.textContent = number(item.count);
      row.append(label, track, count);
      host.appendChild(row);
    }
  }

  function factList(host, facts) {
    if (!host) return;
    host.replaceChildren();
    for (const [label, value, badge] of facts) {
      const wrapper = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      if (badge) {
        const span = document.createElement('span');
        span.className = `pill ${badge.className || ''}`.trim();
        span.textContent = badge.text ?? value;
        dd.appendChild(span);
      } else {
        dd.textContent = value;
      }
      wrapper.append(dt, dd);
      host.appendChild(wrapper);
    }
  }

  function renderLine(host, items, options = {}) {
    if (!host) return;
    if (typeof charts.lineChart === 'function') {
      charts.lineChart(host, items, options);
      return;
    }
    rankList(host, (items || []).slice(-8).map((item) => ({ label: item.date, count: item.count })));
  }

  function renderDonut(host, items, options = {}) {
    if (!host) return;
    if (typeof charts.donutChart === 'function') {
      charts.donutChart(host, items, options);
      return;
    }
    rankList(host, items, options.emptyText || 'No data yet.');
  }

  function feedbackStatus(item) {
    const raw = String(item.status || 'open').toLowerCase();
    if (raw === 'closed') return 'resolved';
    if (raw === 'in-progress' || raw === 'in progress') return 'in_progress';
    return STATUS_LABELS[raw] ? raw : 'open';
  }

  function feedbackCategory(item) {
    const raw = String(item.category || item.topic || 'other').toLowerCase();
    const aliases = {
      accuracy: 'detection',
      interface: 'usability',
      technical: 'bug',
      bug: 'bug',
      feature: 'feature',
      detection: 'detection',
      usability: 'usability'
    };
    return CATEGORY_LABELS[aliases[raw] || raw] ? aliases[raw] || raw : 'other';
  }

  function feedbackPriority(item) {
    const raw = String(item.priority || '').toLowerCase();
    if (PRIORITY_LABELS[raw]) return raw;
    return feedbackCategory(item) === 'bug' || feedbackCategory(item) === 'detection'
      ? 'high'
      : feedbackCategory(item) === 'other'
        ? 'low'
        : 'medium';
  }

  function pill(text, className = '') {
    const span = document.createElement('span');
    span.className = `pill ${className}`.trim();
    span.textContent = text;
    return span;
  }

  function statusPill(value) {
    const normalized = STATUS_LABELS[value] ? value : String(value || '').toLowerCase();
    const className =
      normalized === 'admin' || normalized === 'active' || normalized === 'resolved'
        ? 'pill-good'
        : normalized === 'suspended'
          ? 'pill-bad'
          : '';
    return pill(STATUS_LABELS[normalized] || value, className);
  }

  function renderGrowth() {
    const users = state.overview?.users;
    if (!users) return;
    const daily = state.growthMode === 'cumulative' ? users.growthCumulative : users.growthDaily;
    renderLine($('#growthChart'), daily, {
      label:
        state.growthMode === 'cumulative'
          ? 'Total registered accounts over the last 30 days'
          : 'New registrations per day over the last 30 days',
      emptyText: 'No registrations in this window.'
    });
    $('#growthDailyButton')?.classList.toggle('is-active', state.growthMode === 'daily');
    $('#growthCumulativeButton')?.classList.toggle('is-active', state.growthMode === 'cumulative');
    factList($('#growthFacts'), [
      ['Total accounts', number(users.total)],
      ['New · 24 hours', number(users.newLast24Hours)],
      ['New · 7 days', number(users.newLast7Days)],
      ['New · 30 days', number(users.newLast30Days)],
      ['Verified', `${number(users.verified)} · ${users.verifiedRate == null ? '—' : `${users.verifiedRate}%`}`],
      ['Active · 24 hours', number(users.activeLast24Hours)],
      ['Active · 7 days', number(users.activeLast7Days)],
      ['Active · 30 days', number(users.activeLast30Days)],
      ['Never signed in', number(users.neverSignedIn)]
    ]);
  }

  function renderUsage() {
    const analyses = state.overview?.analyses;
    if (!analyses) return;
    renderLine($('#usageChart'), analyses.daily30 || analyses.daily, {
      label: 'Analyses per day over the last 30 days',
      emptyText: 'No analyses yet.'
    });
    const types = Object.entries(analyses.byType || {})
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({ label: TYPE_LABELS[label] || label, count }));
    rankList($('#analysisTypes'), types, 'No analyses stored yet.');
    $('#analysisTotal').textContent = `${number(analyses.total)} total`;
    factList($('#usageFacts'), [
      ['Analyses · total', number(analyses.total)],
      ['Analyses · 24 hours', number(analyses.last24Hours)],
      ['Analyses · 30 days', number(analyses.last30Days)],
      ['Active analysts · 30 days', number(analyses.activeAnalystsLast30Days)],
      ['Average risk score', analyses.averageScore == null ? '—' : analyses.averageScore],
      [
        'Average duration',
        analyses.averageDurationMs == null ? '—' : `${(analyses.averageDurationMs / 1000).toFixed(2)}s`
      ],
      [
        'P95 duration',
        analyses.p95DurationMs == null ? '—' : `${(analyses.p95DurationMs / 1000).toFixed(2)}s`
      ]
    ]);
  }

  function renderLive() {
    const live = state.overview?.live;
    if (!live) return;
    $('#liveEvents').textContent = number(live.eventsLastHour);
    $('#liveEventsDay').textContent = number(live.eventsLast24Hours);
    $('#liveAnalyses').textContent = number(live.analysesLast24Hours);
    $('#liveSignups').textContent = number(live.signupsLast24Hours);
    $('#liveActive').textContent = number(live.activeAccountsLast24Hours);

    const host = $('#liveFeed');
    if (!host) return;
    host.replaceChildren();
    const items = Array.isArray(live.recentEvents) ? live.recentEvents : [];
    if (!items.length) {
      host.appendChild(Object.assign(document.createElement('li'), {
        className: 'panel-note',
        textContent: 'No consented events in the last 30 days.'
      }));
      return;
    }
    for (const item of items) {
      const row = document.createElement('li');
      const dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      const body = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = String(item.event || 'event').replaceAll('_', ' ');
      const detail = document.createElement('span');
      detail.textContent = `${item.path || '/'} · ${item.country || 'Unknown'} · ${item.device || 'unknown'}`;
      const time = document.createElement('small');
      time.textContent = ago(item.at);
      body.append(title, detail);
      row.append(dot, body, time);
      host.appendChild(row);
    }
  }

  function renderGeo() {
    const geo = state.overview?.geography;
    if (!geo) return;
    const eventsMode = state.geoMode === 'events';
    const source = eventsMode
      ? geo.countries || geo.eventsByCountry || []
      : geo.accountsByCountry || [];
    $('#geoEventsButton')?.classList.toggle('is-active', eventsMode);
    $('#geoAccountsButton')?.classList.toggle('is-active', !eventsMode);

    const host = $('#geoMap');
    const detail = $('#geoDetail');
    if (detail) {
      detail.textContent = eventsMode
        ? 'Focus or select a country bubble to see its top paths.'
        : 'Focus or select a country bubble to see sign-in volume.';
    }
    if (host) {
      host.replaceChildren();
      if (typeof charts.geoBubbleMap === 'function') {
        const result = charts.geoBubbleMap(host, source, {
          label: eventsMode
            ? 'Consented event volume by country on a world grid'
            : 'Account sign-in volume by country on a world grid',
          emptyText: eventsMode
            ? 'No consent-based country analytics yet.'
            : 'No country-level sign-in records yet.'
        });
        if (result?.unmapped?.length) {
          const note = document.createElement('p');
          note.className = 'panel-note';
          note.textContent = `${result.unmapped.length} country code${
            result.unmapped.length === 1 ? '' : 's'
          } without a map centroid are listed below.`;
          host.appendChild(note);
        }
      } else {
        rankList(host, source, 'Country visualization is unavailable.');
      }
    }
    rankList(
      $('#geoCountries'),
      source,
      eventsMode ? 'No consented country data yet.' : 'No sign-in countries yet.'
    );
  }

  function renderDevices() {
    const devices = state.overview?.devices;
    if (!devices) return;
    renderDonut($('#deviceChart'), devices.eventsByType, {
      label: 'Consented events by device type',
      caption: 'events',
      emptyText: 'No device analytics yet.'
    });
    rankList($('#accountPlatforms'), devices.accountsByPlatform, 'No sign-in platforms yet.');
    rankList($('#eventDevices'), devices.eventsByType, 'No consented device data yet.');
  }

  function renderAuth() {
    const auth = state.overview?.auth;
    if (!auth) return;
    $('#authBadge').textContent = 'Cookie sessions';
    factList($('#authFacts'), [
      ['Sign-ins recorded · total', number(auth.totalSignInsRecorded)],
      ['Signed in · 24 hours', number(auth.signedInLast24Hours)],
      ['Signed in · 7 days', number(auth.signedInLast7Days)],
      ['Signed in · 30 days', number(auth.signedInLast30Days)],
      ['Suspicious · 30 days', number(auth.suspiciousLoginsLast30Days)],
      ['Active extension tokens', number(auth.activeExtensionTokens)],
      ['Extension tokens used · 30 days', number(auth.activeExtensionTokensLast30Days)]
    ]);
    renderLine($('#authChart'), auth.latestSignInsDaily, {
      label: 'Recorded last sign-ins per day, approximate',
      emptyText: 'No sign-ins recorded yet.',
      summary: false
    });
    const host = $('#suspiciousList');
    if (host) {
      host.replaceChildren();
      const items = Array.isArray(auth.recentSuspicious) ? auth.recentSuspicious : [];
      if (!items.length) {
        notice(host, 'No suspicious sign-ins recorded in the last 30 days.');
      } else {
        for (const item of items) {
          const row = document.createElement('div');
          row.className = 'audit-row';
          const action = document.createElement('strong');
          action.textContent = 'new device';
          const detail = document.createElement('span');
          detail.textContent = `${item.country || 'Unknown'} · ${item.device || 'Unknown device'}`;
          const time = document.createElement('small');
          time.textContent = ago(item.at);
          row.append(action, detail, time);
          host.appendChild(row);
        }
      }
    }
    const note = $('#sessionNote');
    if (note && auth.sessionModel) note.textContent = auth.sessionModel;
  }

  function renderFeedbackHealth() {
    const feedback = state.overview?.feedback;
    if (!feedback) return;
    $('#feedbackBadge').textContent = `${number(feedback.open)} open`;
    factList($('#feedbackFacts'), [
      ['Total submissions', number(feedback.total)],
      ['Open / in review', number(feedback.open)],
      ['Urgent open', number(feedback.urgentOpen), feedback.urgentOpen ? { text: 'Needs attention', className: 'pill-bad' } : null],
      ['Attached reports', number(feedback.attachedReports)],
      ['Average rating', feedback.averageRating ? `${feedback.averageRating}/5` : 'No ratings'],
      ['Resolved', number(feedback.statuses?.resolved)]
    ]);
    rankList(
      $('#feedbackCategories'),
      (feedback.byCategory || []).map((item) => ({
        label: CATEGORY_LABELS[item.label] || item.label,
        count: item.count
      })),
      'No feedback yet.'
    );
    rankList(
      $('#feedbackPriorities'),
      (feedback.byPriority || []).map((item) => ({
        label: PRIORITY_LABELS[item.label] || item.label,
        count: item.count
      })),
      'No priorities yet.'
    );
  }

  function renderErrors() {
    const errors = state.overview?.errors;
    if (!errors) return;
    $('#errorBadge').textContent = `${number(errors.clientLast30Days)} · 30d`;
    rankList($('#errorPaths'), errors.byPath, 'No client errors recorded.');
    const host = $('#errorRecent');
    if (host) {
      host.replaceChildren();
      const items = Array.isArray(errors.recent) ? errors.recent : [];
      if (!items.length) {
        notice(host, 'No recent client errors.');
      } else {
        for (const item of items) {
          const row = document.createElement('div');
          row.className = 'audit-row';
          const action = document.createElement('strong');
          action.textContent = String(item.event || 'error').replaceAll('_', ' ');
          const detail = document.createElement('span');
          detail.textContent = `${item.path || '/'} · ${item.device || 'unknown'}`;
          const time = document.createElement('small');
          time.textContent = ago(item.at);
          row.append(action, detail, time);
          host.appendChild(row);
        }
      }
    }
  }

  function renderInfrastructure() {
    const infrastructure = state.overview?.infrastructure;
    const emails = state.overview?.emails;
    if (!infrastructure || !emails) return;
    const storage = infrastructure.storage || {};
    $('#infraBadge').textContent = storage.ok ? 'Storage healthy' : 'Storage degraded';
    factList($('#infraFacts'), [
      ['Storage driver', String(storage.driver || 'unknown')],
      ['Storage health', storage.ok ? `Healthy · ${number(storage.latencyMs)} ms` : 'Unavailable'],
      ['Server uptime', duration(infrastructure.uptimeSeconds)],
      ['Process memory', `${number(infrastructure.memoryMb)} MB`],
      ['Node runtime', infrastructure.node || 'unknown'],
      ['Email configured', infrastructure.emailConfigured ? 'Yes' : 'No'],
      ['AI provider configured', infrastructure.aiConfigured ? 'Yes' : 'No'],
      ['Admin addresses', number(infrastructure.adminEmailsConfigured)]
    ]);
    rankList(
      $('#emailKinds'),
      (emails.byKind || []).map((item) => ({
        label: String(item.label || '').replaceAll('-', ' '),
        count: item.count
      })),
      'No delivery events logged yet.'
    );
    const note = $('#emailNote');
    if (note) {
      note.textContent = `${emails.trackingNote || ''} Last logged ${
        emails.lastLoggedAt ? formatDate(emails.lastLoggedAt, true) : 'never'
      }.`;
    }
  }

  function renderAi() {
    const ai = state.overview?.ai;
    const retention = state.overview?.retention;
    if (!ai || !retention) return;
    $('#aiStatusBadge').textContent = ai.configured ? `${ai.preferred} active` : 'not configured';
    factList($('#aiFacts'), [
      ['Preferred provider', ai.configured ? `${ai.preferred} · ${ai.model || 'configured'}` : 'Not configured'],
      ['Explained analyses', number(ai.explainedAnalyses)],
      ['Unavailable explanations', number(ai.unavailableAnalyses)]
    ]);
    rankList($('#aiProviders'), ai.byProvider, 'No AI-explained analyses yet.');
    factList($('#retentionFacts'), [
      ['Analysis retention', `${number(retention.analysisRetentionDays)} days`],
      ['Event retention', `${number(retention.eventRetentionDays)} days`],
      ['Events stored', number(retention.eventsStored)],
      ['Analyses over 180 days', number(retention.analysesOlderThan180Days)],
      ['Analyses over 365 days', number(retention.analysesOlderThan365Days)],
      ['Unverified over 30 days', number(retention.unverifiedOver30Days)],
      ['Feedback stored', number(retention.feedbackStored)]
    ]);
  }

  function renderOverview(data) {
    state.overview = data;
    const users = data.users || {};
    const analyses = data.analyses || {};
    const feedback = data.feedback || {};
    const emails = data.emails || {};

    $('#metricUsers').textContent = number(users.total);
    $('#metricUsersNote').textContent = `${number(users.verified)} verified · ${number(
      users.newLast30Days
    )} new in 30d`;
    $('#metricActive').textContent = number(users.activeLast30Days);
    $('#metricActiveNote').textContent = `${number(users.activeLast24Hours)} in the last 24h`;
    $('#metricAnalyses').textContent = number(analyses.total);
    $('#metricAnalysesNote').textContent = `${number(analyses.last30Days)} in the last 30 days`;
    $('#metricFeedback').textContent = number(feedback.open);
    $('#metricFeedbackNote').textContent = feedback.urgentOpen
      ? `${number(feedback.urgentOpen)} urgent · ${number(feedback.attachedReports)} with reports`
      : `${number(feedback.attachedReports)} with attached reports`;
    $('#metricP95').textContent =
      analyses.p95DurationMs == null ? '—' : `${(analyses.p95DurationMs / 1000).toFixed(1)}s`;
    $('#metricEmails').textContent = number(emails.loggedDeliveryEventsLast30Days);
    $('#metricEmailsNote').textContent = emails.configured ? 'Delivery log · 30 days' : 'Email not configured';

    renderLive();
    renderGrowth();
    renderUsage();
    renderGeo();
    renderDevices();
    renderAuth();
    renderFeedbackHealth();
    renderErrors();
    renderInfrastructure();
    renderAi();

    $('#privacyNote').textContent = data.privacyNote || '';
    renderAudit(data.audit || []);
    status(
      `Updated ${new Date(data.generatedAt).toLocaleTimeString()}. Admin views are written to the audit trail.`
    );
  }

  function renderAudit(items) {
    const host = $('#auditList');
    if (!host) return;
    host.replaceChildren();
    $('#auditCount').textContent = `${number(items.length)} shown`;
    if (!items.length) {
      notice(host, 'No audit entries yet.');
      return;
    }
    for (const entry of items) {
      const row = document.createElement('div');
      row.className = 'audit-row';
      const action = document.createElement('strong');
      action.textContent = entry.action.replace(/^admin\./, '').replaceAll('_', ' ');
      const detail = document.createElement('span');
      detail.textContent = `${entry.targetType || 'system'} · ${entry.targetId || '—'} · ${shortId(
        entry.adminId
      )} · ${formatDate(entry.at, true)}`;
      const time = document.createElement('small');
      time.textContent = ago(entry.at);
      row.append(action, detail, time);
      host.appendChild(row);
    }
  }

  function renderUsers(data) {
    state.users = { ...state.users, ...data };
    const body = $('#userRows');
    if (!body) return;
    body.replaceChildren();

    if (!data.items.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.className = 'panel-note';
      td.textContent = 'No accounts match that search.';
      tr.appendChild(td);
      body.appendChild(tr);
    }

    for (const user of data.items) {
      const tr = document.createElement('tr');
      const self = user.id === state.currentUser?._id || user.id === state.currentUser?.id;

      const account = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'table-person';
      const avatar = document.createElement('span');
      avatar.className = 'avatar';
      avatar.textContent = initials(user.name);
      const meta = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = user.name || 'Unnamed';
      const email = document.createElement('small');
      email.textContent = user.email || '';
      const id = document.createElement('small');
      id.className = 'mono-faint';
      id.textContent = `ID ${user.id}`;
      meta.append(name, email, id);
      wrap.append(avatar, meta);
      account.appendChild(wrap);

      const role = document.createElement('td');
      role.appendChild(pill(user.role));

      const statusCell = document.createElement('td');
      statusCell.appendChild(pill(user.status, user.status === 'suspended' ? 'pill-bad' : 'pill-good'));

      const analyses = document.createElement('td');
      analyses.textContent = number(user.analyses);

      const login = document.createElement('td');
      login.textContent = formatDate(user.lastLoginAt, true);

      const consent = document.createElement('td');
      consent.textContent = user.analyticsConsent ? 'Analytics' : 'Essential only';

      const actions = document.createElement('td');
      actions.className = 'table-actions';
      if (!self) {
        const toggleStatus = document.createElement('button');
        toggleStatus.type = 'button';
        toggleStatus.className = 'btn btn-small';
        toggleStatus.textContent = user.status === 'suspended' ? 'Activate' : 'Suspend';
        toggleStatus.addEventListener('click', () => {
          updateUser(user, {
            status: user.status === 'suspended' ? 'active' : 'suspended'
          });
        });

        const toggleRole = document.createElement('button');
        toggleRole.type = 'button';
        toggleRole.className = 'btn btn-small';
        toggleRole.textContent = user.role === 'admin' ? 'Remove admin' : 'Make admin';
        toggleRole.addEventListener('click', () => {
          if (
            user.role !== 'admin' &&
            !confirm(`Give ${user.email} full administrator access? Admins can see account and feedback records.`)
          ) {
            return;
          }
          updateUser(user, { role: user.role === 'admin' ? 'user' : 'admin' });
        });

        actions.append(toggleStatus, toggleRole);
      } else {
        const badge = document.createElement('span');
        badge.className = 'panel-note';
        badge.textContent = 'You';
        actions.appendChild(badge);
      }

      tr.append(account, role, statusCell, analyses, login, consent, actions);
      body.appendChild(tr);
    }

    const offset = Number(data.offset) || 0;
    const limit = Number(data.limit) || 20;
    $('#userPageLabel').textContent = `Page ${Math.floor(offset / limit) + 1} · ${number(data.total)} accounts`;
    const prev = $('#userPrev');
    const next = $('#userNext');
    if (prev) prev.disabled = offset <= 0;
    if (next) next.disabled = offset + limit >= data.total;
  }

  async function updateUser(user, changes) {
    status(`Updating ${user.email}…`);
    try {
      await api(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes)
      });
      toast(`Updated ${user.email}.`);
      await loadUsers();
      await loadOverview();
    } catch (error) {
      toast(error.message);
      status(error.message);
    }
  }

  async function loadOverview() {
    const data = await api('/api/admin/overview');
    renderOverview(data);
  }

  async function loadUsers() {
    const params = new URLSearchParams({
      query: state.users.query,
      limit: String(state.users.limit),
      offset: String(state.users.offset)
    });
    const data = await api(`/api/admin/users?${params}`);
    renderUsers(data);
  }

  function feedbackContext(item) {
    const context = item.analysisContext;
    if (!context) {
      if (item.consentToAttach && item.analysisId) {
        return pill('Report linked with consent', 'pill-good');
      }
      return null;
    }
    const details = document.createElement('details');
    details.className = 'feedback-context';
    const summary = document.createElement('summary');
    summary.textContent = `Attached report · ${context.verdict || 'Verdict unavailable'}${
      Number.isFinite(Number(context.score)) ? ` · ${context.score}/100` : ''
    }`;
    const meta = document.createElement('p');
    meta.className = 'panel-note';
    meta.textContent = `${context.type || 'analysis'} · ${formatDate(
      context.createdAt,
      true
    )} · shared by the tester with explicit permission.`;
    details.append(summary, meta);
    if (context.title) {
      const title = document.createElement('p');
      title.className = 'feedback-context-title';
      title.textContent = context.title;
      details.appendChild(title);
    }
    const signals = Array.isArray(context.signals) ? context.signals : [];
    if (signals.length) {
      const list = document.createElement('ul');
      list.className = 'feedback-signals';
      for (const signal of signals) {
        const li = document.createElement('li');
        const strong = document.createElement('strong');
        strong.textContent = signal.title || 'Signal';
        const span = document.createElement('span');
        span.textContent = signal.detail || '';
        li.append(strong, span);
        list.appendChild(li);
      }
      details.appendChild(list);
    }
    return details;
  }

  function feedbackCard(item) {
    const card = document.createElement('article');
    card.className = 'feedback-card';
    const category = feedbackCategory(item);
    const priority = feedbackPriority(item);
    const currentStatus = feedbackStatus(item);

    const head = document.createElement('div');
    head.className = 'feedback-head';
    const who = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = item.name || 'Anonymous';
    const email = document.createElement('small');
    email.textContent = item.email || 'No email';
    const hiddenId = document.createElement('small');
    hiddenId.className = 'mono-faint';
    hiddenId.textContent = `ID ${item.id || 'unknown'}`;
    who.append(name, email, hiddenId);

    const meta = document.createElement('div');
    meta.className = 'feedback-meta';
    meta.append(
      pill(CATEGORY_LABELS[category], `pill-category-${category}`),
      pill(PRIORITY_LABELS[priority], `pill-priority-${priority}`),
      statusPill(currentStatus)
    );
    if (item.rating) meta.appendChild(pill(`${item.rating}/5`));
    const date = document.createElement('small');
    date.textContent = formatDate(item.createdAt, true);
    meta.appendChild(date);
    head.append(who, meta);

    const message = document.createElement('p');
    message.textContent = item.message || '(No message)';

    const context = feedbackContext(item);
    card.append(head, message);
    if (context) card.appendChild(context);

    const triage = document.createElement('div');
    triage.className = 'feedback-triage';

    const statusSelect = document.createElement('select');
    statusSelect.setAttribute('aria-label', `Status for feedback from ${item.name || 'anonymous'}`);
    for (const [value, label] of Object.entries(STATUS_LABELS)) {
      statusSelect.appendChild(new Option(label, value, false, value === currentStatus));
    }

    const categorySelect = document.createElement('select');
    categorySelect.setAttribute('aria-label', `Category for feedback from ${item.name || 'anonymous'}`);
    for (const [value, label] of Object.entries(CATEGORY_LABELS)) {
      categorySelect.appendChild(new Option(label, value, false, value === category));
    }

    const prioritySelect = document.createElement('select');
    prioritySelect.setAttribute('aria-label', `Priority for feedback from ${item.name || 'anonymous'}`);
    for (const [value, label] of Object.entries(PRIORITY_LABELS)) {
      prioritySelect.appendChild(new Option(label, value, false, value === priority));
    }

    const resolution = document.createElement('textarea');
    resolution.rows = 2;
    resolution.maxLength = 2000;
    resolution.placeholder = 'Resolution notes (visible only to admins)';
    resolution.setAttribute('aria-label', `Resolution notes for feedback from ${item.name || 'anonymous'}`);
    resolution.value = item.resolution || '';

    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-small btn-primary';
    save.textContent = 'Save triage';
    save.addEventListener('click', async () => {
      save.disabled = true;
      status(`Saving feedback ${item.id}…`);
      try {
        await api(`/api/admin/feedback/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: statusSelect.value,
            category: categorySelect.value,
            priority: prioritySelect.value,
            resolution: resolution.value
          })
        });
        toast('Feedback triage saved.');
        await loadFeedback();
        await loadOverview();
        status('Feedback triage saved.');
      } catch (error) {
        toast(error.message);
        status(error.message);
        save.disabled = false;
      }
    });

    triage.append(statusSelect, categorySelect, prioritySelect, resolution, save);
    card.appendChild(triage);

    const foot = document.createElement('div');
    foot.className = 'feedback-foot';
    const facts = document.createElement('span');
    facts.className = 'panel-note';
    facts.textContent = [
      `Source ${item.source || 'beta'}`,
      item.page ? `Page ${item.page}` : '',
      item.resolvedAt ? `Resolved ${formatDate(item.resolvedAt, true)}` : '',
      item.consentToAttach ? 'Report consent given' : 'No report attached'
    ]
      .filter(Boolean)
      .join(' · ');
    foot.appendChild(facts);
    card.appendChild(foot);

    return card;
  }

  function renderFeedback(items, filters) {
    state.feedbackItems = items;
    const host = $('#feedbackList');
    if (!host) return;
    host.replaceChildren();
    const summary = $('#feedbackSummary');
    if (summary) {
      const active = [];
      if (filters.status !== 'all') active.push(STATUS_LABELS[filters.status] || filters.status);
      if (filters.category !== 'all') active.push(CATEGORY_LABELS[filters.category] || filters.category);
      if (filters.priority !== 'all') active.push(PRIORITY_LABELS[filters.priority] || filters.priority);
      if (filters.query) active.push(`“${filters.query}”`);
      const urgent = items.filter(
        (item) => feedbackStatus(item) !== 'resolved' && feedbackPriority(item) === 'urgent'
      ).length;
      summary.textContent = `${number(items.length)} feedback entr${
        items.length === 1 ? 'y' : 'ies'
      } · ${urgent} urgent · ${active.length ? active.join(' · ') : 'all statuses'}`;
    }

    if (!items.length) {
      notice(host, 'No feedback matches these filters.');
      return;
    }

    for (const item of items) host.appendChild(feedbackCard(item));
  }

  async function loadFeedback() {
    const params = new URLSearchParams({
      status: state.feedback.status,
      category: state.feedback.category,
      priority: state.feedback.priority,
      query: state.feedback.query,
      limit: '100'
    });
    const data = await api(`/api/admin/feedback?${params}`);
    if (data.filters) {
      state.feedback = {
        status: data.filters.status || state.feedback.status,
        category: data.filters.category || state.feedback.category,
        priority: data.filters.priority || state.feedback.priority,
        query: data.filters.query ?? state.feedback.query
      };
    }
    renderFeedback(data.items || [], state.feedback);
  }

  async function refreshAll() {
    status('Refreshing…');
    try {
      await Promise.all([loadOverview(), loadUsers(), loadFeedback()]);
    } catch (error) {
      status(error.message);
    }
  }

  gateForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    gateSubmit.disabled = true;
    gateError.textContent = '';
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('#gateEmail').value,
          password: $('#gatePassword').value
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Sign-in failed.');
      location.reload();
    } catch (error) {
      gateError.textContent =
        error instanceof TypeError
          ? 'Could not reach FutureX Lab. Check your connection and try again.'
          : error.message;
    } finally {
      gateSubmit.disabled = false;
    }
  });

  navLogout?.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    location.href = '/';
  });

  $('#refreshButton')?.addEventListener('click', refreshAll);

  $('#retentionButton')?.addEventListener('click', async () => {
    if (
      !confirm(
        'Run the retention pass now? Expired events, tokens, analyses and notification records will be removed.'
      )
    ) {
      return;
    }
    try {
      const data = await api('/api/admin/retention/run', { method: 'POST' });
      toast(
        `Retention complete: ${Object.values(data.removed || {}).reduce(
          (sum, value) => sum + Number(value || 0),
          0
        )} records removed.`
      );
      await refreshAll();
    } catch (error) {
      toast(error.message);
    }
  });

  $('#growthDailyButton')?.addEventListener('click', () => {
    state.growthMode = 'daily';
    renderGrowth();
  });
  $('#growthCumulativeButton')?.addEventListener('click', () => {
    state.growthMode = 'cumulative';
    renderGrowth();
  });

  $('#geoEventsButton')?.addEventListener('click', () => {
    state.geoMode = 'events';
    renderGeo();
  });
  $('#geoAccountsButton')?.addEventListener('click', () => {
    state.geoMode = 'accounts';
    renderGeo();
  });

  $('#geoMap')?.addEventListener('geo:select', (event) => {
    const item = event.detail;
    const detail = $('#geoDetail');
    if (!detail || !item) return;
    const paths = Array.isArray(item.topPaths) && item.topPaths.length
      ? item.topPaths.map((path) => `${path.label} (${number(path.count)})`).join(' · ')
      : '';
    detail.textContent = `${item.label}: ${number(item.count)} ${
      state.geoMode === 'events' ? 'consented events' : 'accounts by last sign-in'
    }${paths ? ` · top paths: ${paths}` : ''}.`;
  });

  let searchTimer = null;
  $('#userSearch')?.addEventListener('input', (event) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.users.query = event.target.value.trim();
      state.users.offset = 0;
      loadUsers().catch((error) => status(error.message));
    }, 320);
  });
  $('#userSearchButton')?.addEventListener('click', () => {
    state.users.query = $('#userSearch').value.trim();
    state.users.offset = 0;
    loadUsers().catch((error) => status(error.message));
  });

  $('#userPrev')?.addEventListener('click', () => {
    state.users.offset = Math.max(0, state.users.offset - state.users.limit);
    loadUsers().catch((error) => status(error.message));
  });
  $('#userNext')?.addEventListener('click', () => {
    state.users.offset += state.users.limit;
    loadUsers().catch((error) => status(error.message));
  });

  function applyFeedbackFilters() {
    state.feedback.status = $('#feedbackStatusFilter')?.value || 'all';
    state.feedback.category = $('#feedbackCategoryFilter')?.value || 'all';
    state.feedback.priority = $('#feedbackPriorityFilter')?.value || 'all';
    state.feedback.query = $('#feedbackQuery')?.value.trim() || '';
    loadFeedback().catch((error) => status(error.message));
  }

  $('#feedbackStatusFilter')?.addEventListener('change', applyFeedbackFilters);
  $('#feedbackCategoryFilter')?.addEventListener('change', applyFeedbackFilters);
  $('#feedbackPriorityFilter')?.addEventListener('change', applyFeedbackFilters);
  $('#feedbackSearchButton')?.addEventListener('click', applyFeedbackFilters);
  $('#feedbackQuery')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyFeedbackFilters();
    }
  });

  async function boot() {
    try {
      const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
      const data = await response.json().catch(() => ({}));
      const user = data?.user || null;
      if (!user) {
        showGate('Sign in with an administrator account to continue.');
        return;
      }
      if (user.role !== 'admin') {
        showGate(
          'This account is not an administrator. Ask an existing admin to grant access, or return to your dashboard.'
        );
        return;
      }
      showAdmin(user);
      await refreshAll();
    } catch {
      showGate('Could not check administrator access. Check the server and try again.');
    }
  }

  boot();
})();
