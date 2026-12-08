(() => {
  'use strict';

  const icon = document.getElementById('verifyIcon');
  const title = document.getElementById('verifyTitle');
  const text = document.getElementById('verifyText');
  const error = document.getElementById('verifyError');
  const links = document.getElementById('verifyLinks');

  const token = new URLSearchParams(location.search).get('token');

  function fail(message) {
    icon.textContent = '×';
    icon.style.background = 'rgba(255,109,131,.1)';
    icon.style.color = '#ff9eab';
    title.textContent = 'Verification failed';
    text.textContent = message;
    error.textContent = '';
    links.hidden = false;
  }

  if (!token) {
    fail('This page needs a verification token. Open the link from your email, or request a new one from your dashboard.');
  } else {
    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'The verification link could not be confirmed.');
        return data;
      })
      .then(() => {
        icon.textContent = '✓';
        title.textContent = 'Email verified';
        text.textContent = 'Your email address is confirmed. Saved analyses, password recovery and account alerts are now fully available.';
        error.textContent = '';
        links.hidden = false;
      })
      .catch((reason) => {
        fail(
          reason instanceof TypeError
            ? 'Could not reach the server. Make sure the backend is running and try the link again.'
            : reason.message
        );
      });
  }
})();
