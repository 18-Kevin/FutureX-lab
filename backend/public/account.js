(() => {
  'use strict';

  const form = document.querySelector('#account-form');
  if (!form) return;
  const registering = form.dataset.mode === 'register';
  const password = document.querySelector('#account-password');
  const toggle = document.querySelector('#password-toggle');
  const errorText = document.querySelector('#account-error');
  const submit = document.querySelector('#account-submit');
  const next = window.FutureXProduct.returnPath(new URLSearchParams(location.search).get('next'));

  for (const link of document.querySelectorAll('[data-auth-alternate]')) {
    link.href += '?next=' + encodeURIComponent(next);
  }

  toggle.addEventListener('click', () => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    toggle.textContent = show ? 'Hide' : 'Show';
    toggle.setAttribute('aria-pressed', String(show));
  });

  form.addEventListener('input', () => { errorText.hidden = true; });

  async function sessionReady(userId) {
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!response.ok) return false;
      return (await response.json()).user?.id === userId;
    } catch {
      return false;
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    errorText.hidden = true;
    const fields = new FormData(form);
    const payload = { email: fields.get('email').trim(), password: fields.get('password') };

    if (registering) {
      payload.name = fields.get('name').trim();
      payload.acceptTerms = fields.has('acceptTerms');
      if (new TextEncoder().encode(payload.password).length > 72 ||
          !/[A-Z]/.test(payload.password) || !/[a-z]/.test(payload.password) ||
          !/[0-9]/.test(payload.password)) {
        errorText.textContent = 'Use uppercase and lowercase letters and a number. The password must be at most 72 UTF-8 bytes.';
        errorText.hidden = false;
        password.focus();
        return;
      }
    }

    const label = [...submit.childNodes];
    form.setAttribute('aria-busy', 'true');
    submit.disabled = true;
    submit.textContent = registering ? 'Creating account…' : 'Signing in…';
    try {
      const response = await fetch('/api/auth/' + form.dataset.mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.user?.id !== 'string' || !result.user.id) {
        throw new Error(result.error || 'The account service did not confirm this request. Try again shortly.');
      }

      const sessionConfirmed = await sessionReady(result.user.id);
      if (!registering) {
        if (!sessionConfirmed) {
          throw new Error('The sign-in session could not be confirmed. Check that essential cookies are enabled and try again.');
        }
        location.replace(next);
        return;
      }
      form.hidden = true;
      form.reset();
      document.querySelector('#account-message').textContent = result.message;
      const continuation = document.querySelector('#account-continue');
      continuation.href = sessionConfirmed ? next : '/sign-in?next=' + encodeURIComponent(next);
      if (!sessionConfirmed) continuation.textContent = 'Sign in to continue';
      if (result.verification?.devVerificationUrl) {
        const verification = new URL(result.verification.devVerificationUrl);
        if (verification.pathname === '/verify-email') {
          const link = document.querySelector('#account-verify');
          link.href = verification.pathname + verification.search;
          link.hidden = false;
        }
      }
      document.querySelector('#account-confirmation').hidden = false;
      continuation.focus();
    } catch (error) {
      errorText.textContent = error instanceof TypeError ? 'Could not connect. Check your connection and try again.' : error.message;
      errorText.hidden = false;
      errorText.focus();
    } finally {
      submit.disabled = false;
      submit.replaceChildren(...label);
      form.removeAttribute('aria-busy');
    }
  });
})();
