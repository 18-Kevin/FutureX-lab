(() => {
  'use strict';

  const signedOut = document.querySelector('#extensionSignedOut');
  const signedIn = document.querySelector('#extensionSignedIn');
  const form = document.querySelector('#extensionTokenForm');
  const label = document.querySelector('#extensionTokenLabel');
  const create = document.querySelector('#extensionTokenCreate');
  const error = document.querySelector('#extensionTokenError');
  const result = document.querySelector('#extensionTokenResult');
  const value = document.querySelector('#extensionTokenValue');
  const copy = document.querySelector('#extensionTokenCopy');
  const list = document.querySelector('#extensionTokenList');

  if (!signedOut || !signedIn) return;

  function fail(text) {
    if (!error) return;
    error.textContent = text || '';
    error.hidden = !text;
  }

  function when(iso) {
    if (!iso) return 'never used';
    return `used ${new Date(iso).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    })}`;
  }

  async function loadTokens() {
    try {
      const response = await fetch('/api/extension/tokens');
      if (response.status === 401) {
        signedOut.hidden = false;
        signedIn.hidden = true;
        return;
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Token list unavailable.');

      if (!list) return;
      list.replaceChildren();
      const tokens = Array.isArray(data.tokens) ? data.tokens : [];
      if (!tokens.length) {
        const empty = document.createElement('li');
        empty.className = 'panel-note';
        empty.textContent = 'No active extension tokens. Create one above when you are ready.';
        list.appendChild(empty);
        return;
      }

      for (const token of tokens) {
        const item = document.createElement('li');
        const info = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = token.label || 'Browser extension';
        const small = document.createElement('small');
        small.textContent = `Created ${new Date(token.createdAt).toLocaleDateString()} · ${when(token.lastUsedAt)}`;
        info.append(strong, small);

        const revoke = document.createElement('button');
        revoke.type = 'button';
        revoke.className = 'btn btn-small';
        revoke.textContent = 'Revoke';
        revoke.addEventListener('click', async () => {
          if (!confirm('Revoke this extension token? That browser will be signed out.')) return;
          revoke.disabled = true;
          try {
            const response = await fetch(
              `/api/extension/tokens/${encodeURIComponent(token.id)}`,
              { method: 'DELETE' }
            );
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || 'Token could not be revoked.');
            await loadTokens();
          } catch (err) {
            fail(err.message);
            revoke.disabled = false;
          }
        });

        item.append(info, revoke);
        list.appendChild(item);
      }
    } catch (err) {
      fail(err.message);
    }
  }

  fetch('/api/auth/me')
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      const user = data?.user || null;
      signedOut.hidden = Boolean(user);
      signedIn.hidden = !user;
      if (user) loadTokens();
    })
    .catch(() => {
      signedOut.hidden = false;
      signedIn.hidden = true;
    });

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    fail('');
    create.disabled = true;
    create.textContent = 'Creating…';

    try {
      const response = await fetch('/api/extension/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.value.trim() || 'Browser extension' })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Token could not be created.');

      value.textContent = data.token;
      result.hidden = false;
      label.value = '';
      await loadTokens();
    } catch (err) {
      fail(
        err instanceof TypeError
          ? 'Could not reach FutureX Lab. Check your connection and try again.'
          : err.message
      );
    } finally {
      create.disabled = false;
      create.textContent = 'Create token';
    }
  });

  copy?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value.textContent || '');
      copy.textContent = 'Copied';
      setTimeout(() => {
        copy.textContent = 'Copy token';
      }, 1800);
    } catch {
      fail('Clipboard access was blocked. Select the token and copy it manually.');
    }
  });
})();
