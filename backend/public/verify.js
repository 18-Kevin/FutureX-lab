(() => {
  'use strict';

  const icon = document.getElementById('verifyIcon');
  const title = document.getElementById('verifyTitle');
  const text = document.getElementById('verifyText');
  const error = document.getElementById('verifyError');
  const links = document.getElementById('verifyLinks');
  const form = document.getElementById('verifyForm');
  const submit = document.getElementById('verifySubmit');
  const token = new URLSearchParams(location.search).get('token');

  if (!token) {
    title.textContent = 'Open your verification link';
    text.textContent = 'Use the link from your email, or request a new one from your dashboard.';
    links.hidden = false;
    return;
  }

  form.hidden = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    error.textContent = '';
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.user?.isVerified !== true) {
        throw new Error(data.error || 'The verification link could not be confirmed.');
      }
      icon.textContent = '✓';
      title.textContent = 'Email verified';
      text.textContent = 'Your email address is confirmed.';
      form.hidden = true;
      links.hidden = false;
      history.replaceState(null, '', location.pathname);
    } catch (reason) {
      error.textContent = reason instanceof TypeError ? 'Could not connect. Please try again.' : reason.message;
      links.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
})();
