(() => {
  'use strict';

  const summary = document.querySelector('#statusSummary');
  const grid = document.querySelector('#statusGrid');
  if (!grid) return;

  function setCard(index, state, title, detail) {
    const card = grid.children[index];
    if (!card) return;
    card.classList.remove('is-pending', 'is-ok', 'is-warn', 'is-down');
    card.classList.add(state);
    const strong = card.querySelector('strong');
    const text = card.querySelector('p');
    if (strong) strong.textContent = title;
    if (text) text.textContent = detail;
  }

  function formatUptime(seconds) {
    const value = Number(seconds) || 0;
    const days = Math.floor(value / 86400);
    const hours = Math.floor((value % 86400) / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    if (days) return `${days}d ${hours}h`;
    if (hours) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }

  async function load() {
    let health = null;
    let version = null;
    try {
      const [healthResponse, versionResponse] = await Promise.all([
        fetch('/api/health', { headers: { Accept: 'application/json' } }),
        fetch('/api/version', { headers: { Accept: 'application/json' } })
      ]);
      health = await healthResponse.json().catch(() => null);
      version = await versionResponse.json().catch(() => null);
      if (!healthResponse.ok && health) health.reachable = true;
    } catch {
      if (summary) {
        summary.dataset.state = 'down';
        summary.textContent = 'The status endpoint could not be reached. Deterministic analysis may still be available.';
      }
      setCard(0, 'is-down', 'Storage', 'Status could not be read.');
      setCard(1, 'is-down', 'FTE analysis', 'Status could not be read.');
      setCard(2, 'is-down', 'X Lab AI', 'Status could not be read.');
      setCard(3, 'is-down', 'Email delivery', 'Status could not be read.');
      return;
    }

    const storage = health?.checks?.storage;
    const storageOk = Boolean(storage?.ok);
    setCard(
      0,
      storageOk ? 'is-ok' : 'is-warn',
      'Storage',
      `${health?.storage || storage?.driver || 'unknown'} · ${
        storageOk ? `healthy${Number.isFinite(storage?.latencyMs) ? ` (${storage.latencyMs} ms)` : ''}` : 'degraded'
      }`
    );
    setCard(
      1,
      health?.status === 'ok' ? 'is-ok' : 'is-warn',
      'FTE analysis',
      health?.status === 'ok' ? 'Deterministic engine available.' : 'Engine available while storage is degraded.'
    );
    setCard(
      2,
      health?.ai?.configured ? 'is-ok' : 'is-warn',
      'X Lab AI',
      health?.ai?.configured
        ? `Optional provider configured${health.ai.provider ? ` (${health.ai.provider})` : ''}; local guidance always available.`
        : 'Local help guidance available; no optional provider configured.'
    );
    setCard(
      3,
      health?.emailConfigured ? 'is-ok' : 'is-warn',
      'Email delivery',
      health?.emailConfigured
        ? 'Transactional email is configured.'
        : 'Not configured on this deployment; in-app notices still work.'
    );

    if (summary) {
      summary.dataset.state = health?.status === 'ok' ? 'ok' : 'warn';
      summary.textContent =
        health?.status === 'ok'
          ? 'Core services look healthy. Optional features are labelled individually.'
          : 'The deployment is degraded. Some actions may fail; evidence-first analysis remains the priority.';
    }

    const release = version || health?.release || {};
    const versionEl = document.querySelector('#releaseVersion');
    const channelEl = document.querySelector('#releaseChannel');
    const commitEl = document.querySelector('#releaseCommit');
    const timeEl = document.querySelector('#releaseTime');
    const uptimeEl = document.querySelector('#releaseUptime');
    if (versionEl) versionEl.textContent = release.appVersion || release.version || 'unknown';
    if (channelEl) channelEl.textContent = release.staging ? 'Public Beta · Staging' : 'Public Beta';
    const commit = String(release.commit || release.gitCommit || '').slice(0, 12);
    if (commitEl) commitEl.textContent = commit || 'not published';
    if (timeEl) timeEl.textContent = health?.time ? new Date(health.time).toLocaleString() : '—';
    if (uptimeEl) uptimeEl.textContent = Number.isFinite(health?.uptimeSeconds) ? formatUptime(health.uptimeSeconds) : '—';
  }

  load();
})();
