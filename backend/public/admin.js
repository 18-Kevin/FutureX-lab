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

  const state = {
    currentUser: null,
    overview: null,
    users: { total: 0, items: [], offset: 0, limit: 20, query: '' },
    feedbackStatus: 'all'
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

  function rankList(host, entries, emptyText = 'No data yet.') {
    if (!host) return;
    host.replaceChildren();
    const items = Array.isArray(entries) ? entries : [];
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'panel-note';
      p.textContent = emptyText;
      host.appendChild(p);
      return;
    }
    const max = Math.max(...items.map((item) => Number(item.count) || 0), 1);
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'rank-row';
      const label = document.createElement('span');
      label.textContent = item.label || 'Unknown';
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
    for (const [label, value] of facts) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      host.append(dt, dd);
    }
  }

  function renderGrowth(daily) {
    const host = $('#growthChart');
    const axis = $('#growthAxis');
    if (!host) return;
    host.replaceChildren();
    axis?.replaceChildren();
    const items = Array.isArray(daily) ? daily : [];
    if (!items.length) return;

    const max = Math.max(...items.map((item) => item.count), 1);
    for (const item of items) {
      const bar = document.createElement('i');
      bar.style.height = `${Math.max(4, (item.count / max) * 100)}%`;
      bar.title = `${item.date}: ${item.count}`;
      bar.setAttribute('aria-label', `${item.date}: ${item.count}`);
      host.appendChild(bar);
    }
    const first = document.createElement('span');
    first.textContent = items[0]?.date?.slice(5) || '';
    const last = document.createElement('span');
    last.textContent = items[items.length - 1]?.date?.slice(5) || '';
    axis?.append(first, last);
  }

  function renderOverview(data) {
    state.overview = data;
    $('#metricUsers').textContent = number(data.users.total);
    $('#metricUsersNote').textContent = `${number(data.users.verified)} verified · ${number(data.users.newLast30Days)} new in 30d`;
    $('#metricAnalyses').textContent = number(data.analyses.total);
    $('#metricAnalysesNote').textContent = `${number(data.analyses.last30Days)} in the last 30 days`;
    $('#metricEvents').textContent = number(data.events.last30Days);
    $('#metricEventsNote').textContent = 'Only from analytics consent';
    $('#metricFeedback').textContent = number(data.feedback.open);
    $('#metricFeedbackNote').textContent = data.feedback.averageRating
      ? `${data.feedback.averageRating}/5 average rating`
      : 'No ratings yet';
    $('#metricP95').textContent = data.analyses.p95DurationMs
      ? `${(data.analyses.p95DurationMs / 1000).toFixed(1)}s`
      : '—';
    $('#metricAi').textContent = number(data.ai.explainedAnalyses);
    $('#metricAiNote').textContent = data.ai.configured
      ? `${data.ai.preferred} · ${data.ai.model || 'configured'}`
      : 'AI not configured';

    renderGrowth(data.users.growth);

    const labels = {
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
    const types = Object.entries(data.analyses.byType || {})
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({ label: labels[label] || label, count }));
    rankList($('#analysisTypes'), types, 'No analyses stored yet.');
    $('#analysisTotal').textContent = `${number(data.analyses.total)} total`;

    rankList($('#eventPaths'), data.events.byPath, 'No consented page events yet.');
    rankList($('#eventCountries'), data.events.byCountry, 'No consented country data yet.');
    rankList($('#eventDevices'), data.events.byDevice, 'No consented device data yet.');

    const ai = data.ai;
    $('#aiStatusBadge').textContent = ai.configured ? `${ai.preferred} active` : 'not configured';
    factList($('#aiFacts'), [
      ['Preferred provider', ai.configured ? `${ai.preferred} · ${ai.model}` : 'Not configured'],
      ['Explained analyses', number(ai.explainedAnalyses)],
      ['Unavailable explanations', number(ai.unavailableAnalyses)],
      ['Average duration', data.analyses.averageDurationMs ? `${(data.analyses.averageDurationMs / 1000).toFixed(2)}s` : '—'],
      ['Uptime', `${Math.floor(data.performance.uptimeSeconds / 3600)}h ${Math.floor((data.performance.uptimeSeconds % 3600) / 60)}m`],
      ['Memory', `${data.performance.memoryMb} MB`],
      ['Runtime', data.performance.node],
      ['Email configured', data.performance.emailConfigured ? 'Yes' : 'No'],
      ['Admin emails set', number(data.performance.adminEmailsConfigured || 0)]
    ]);
    rankList($('#aiProviders'), ai.byProvider, 'No AI-explained analyses yet.');

    factList($('#retentionFacts'), [
      ['Analysis retention', `${data.retention.analysisRetentionDays} days`],
      ['Event retention', `${data.retention.eventRetentionDays} days`],
      ['Events stored', number(data.retention.eventsStored)],
      ['Analyses over 180 days', number(data.retention.analysesOlderThan180Days)],
      ['Analyses over 365 days', number(data.retention.analysesOlderThan365Days)],
      ['Unverified over 30 days', number(data.retention.unverifiedOver30Days)],
      ['Feedback stored', number(data.retention.feedbackStored)]
    ]);

    $('#privacyNote').textContent = data.privacyNote || '';
    renderAudit(data.audit || []);
    renderFeedback(data.feedback.recent || [], true);
    status(`Updated ${new Date(data.generatedAt).toLocaleTimeString()}. Admin views are written to the audit trail.`);
  }

  function renderAudit(items) {
    const host = $('#auditList');
    if (!host) return;
    host.replaceChildren();
    $('#auditCount').textContent = `${number(items.length)} shown`;
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'panel-note';
      p.textContent = 'No audit entries yet.';
      host.appendChild(p);
      return;
    }
    for (const entry of items) {
      const row = document.createElement('div');
      row.className = 'audit-row';
      const action = document.createElement('strong');
      action.textContent = entry.action.replace(/^admin\./, '').replaceAll('_', ' ');
      const detail = document.createElement('span');
      detail.textContent = `${entry.targetType || 'system'} · ${entry.targetId || '—'} · ${shortId(entry.adminId)} · ${formatDate(entry.at, true)}`;
      const time = document.createElement('small');
      time.textContent = ago(entry.at);
      row.append(action, detail, time);
      host.appendChild(row);
    }
  }

  function statusPill(value) {
    const span = document.createElement('span');
    span.className = `pill ${value === 'admin' || value === 'active' ? 'pill-good' : value === 'suspended' ? 'pill-bad' : ''}`;
    span.textContent = value;
    return span;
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
      role.appendChild(statusPill(user.role));

      const statusCell = document.createElement('td');
      statusCell.appendChild(statusPill(user.status));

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

  function renderFeedback(items, compact = false) {
    const host = $('#feedbackList');
    if (!host) return;
    host.replaceChildren();

    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'panel-note';
      p.textContent = 'No feedback in this view.';
      host.appendChild(p);
      return;
    }

    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'feedback-card';

      const head = document.createElement('div');
      head.className = 'feedback-head';
      const who = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = item.name || 'Anonymous';
      const email = document.createElement('small');
      email.textContent = item.email || 'No email';
      who.append(name, email);
      const meta = document.createElement('div');
      meta.className = 'feedback-meta';
      meta.append(statusPill(item.status));
      if (item.rating) {
        const rating = document.createElement('span');
        rating.className = 'pill';
        rating.textContent = `${item.rating}/5`;
        meta.appendChild(rating);
      }
      const date = document.createElement('small');
      date.textContent = formatDate(item.createdAt, true);
      meta.appendChild(date);
      head.append(who, meta);

      const message = document.createElement('p');
      message.textContent = item.message || '(No message)';

      const foot = document.createElement('div');
      foot.className = 'feedback-foot';
      const topic = document.createElement('span');
      topic.className = 'pill';
      topic.textContent = item.topic || 'other';
      foot.appendChild(topic);

      if (!compact) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-small';
        button.textContent = item.status === 'closed' ? 'Reopen' : 'Mark closed';
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            await api(`/api/admin/feedback/${encodeURIComponent(item.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ status: item.status === 'closed' ? 'open' : 'closed' })
            });
            toast('Feedback status updated.');
            await loadFeedback();
            await loadOverview();
          } catch (error) {
            toast(error.message);
            button.disabled = false;
          }
        });
        foot.appendChild(button);
      }

      card.append(head, message, foot);
      host.appendChild(card);
    }
  }

  async function loadFeedback() {
    const data = await api(`/api/admin/feedback?status=${encodeURIComponent(state.feedbackStatus)}&limit=100`);
    renderFeedback(data.items || []);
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
    if (!confirm('Run the retention pass now? Expired events, tokens, analyses and notification records will be removed.')) {
      return;
    }
    try {
      const data = await api('/api/admin/retention/run', { method: 'POST' });
      toast(`Retention complete: ${Object.values(data.removed || {}).reduce((sum, value) => sum + Number(value || 0), 0)} records removed.`);
      await refreshAll();
    } catch (error) {
      toast(error.message);
    }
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

  $('#feedbackFilter')?.addEventListener('change', (event) => {
    state.feedbackStatus = event.target.value;
    loadFeedback().catch((error) => status(error.message));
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
        showGate('This account is not an administrator. Ask an existing admin to grant access, or return to your dashboard.');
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
