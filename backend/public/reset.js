(() => {
  'use strict';

  const token = new URLSearchParams(location.search).get('token');
  const title = document.getElementById('resetTitle');
  const text = document.getElementById('resetText');
  const eyebrow = document.getElementById('resetEyebrow');
  const resetForm = document.getElementById('resetForm');
  const requestForm = document.getElementById('requestForm');
  const resetPassword = document.getElementById('resetPassword');
  const resetConfirm = document.getElementById('resetConfirm');
  const resetError = document.getElementById('resetError');
  const resetSubmit = document.getElementById('resetSubmit');
  const requestEmail = document.getElementById('requestEmail');
  const requestError = document.getElementById('requestError');
  const requestSuccess = document.getElementById('requestSuccess');
  const requestSend = document.getElementById('requestSend');
  const toast = document.getElementById('toast');

  function showToast(message, linkUrl) {
    toast.replaceChildren();
    const span = document.createElement('span');
    span.textContent = message;
    toast.appendChild(span);
    if (linkUrl) {
      const link = document.createElement('a');
      link.href = linkUrl;
      link.textContent = 'Open reset link';
      link.style.color = 'var(--cyan)';
      link.style.marginLeft = '8px';
      toast.appendChild(link);
    }
    toast.hidden = false;
  }

  if (token) {
    resetForm.hidden = false;
  } else {
    eyebrow.textContent = 'Forgot password';
    title.textContent = 'Reset your password';
    text.textContent = 'Enter the email address attached to your account. If it exists, we will prepare a reset link.';
    requestForm.hidden = false;
  }

  resetForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    resetError.textContent = '';

    if (resetPassword.value !== resetConfirm.value) {
      resetError.textContent = 'The passwords do not match.';
      return;
    }

    resetSubmit.disabled = true;
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          password: resetPassword.value,
          confirmPassword: resetConfirm.value
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.message !== 'string' || !data.message.trim()) {
        throw new Error(data.error || 'The password could not be reset.');
      }

      resetForm.hidden = true;
      resetForm.reset();
      history.replaceState(null, '', location.pathname);
      title.textContent = 'Password updated';
      text.textContent = 'Your password has been changed and other sessions were signed out. You can now sign in with the new password.';
      eyebrow.textContent = 'Recovery complete';
    } catch (error) {
      resetError.textContent =
        error instanceof TypeError
          ? 'Could not reach the server. Check that the backend is running.'
          : error.message;
    } finally {
      resetSubmit.disabled = false;
    }
  });

  requestForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    requestError.textContent = '';
    requestSuccess.textContent = '';
    requestSend.disabled = true;

    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: requestEmail.value })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.message !== 'string' || !data.message.trim()) {
        throw new Error(data.error || 'The request could not be completed.');
      }

      requestSuccess.textContent = data.message || 'If an account exists, a reset link has been prepared.';
      const devUrl = data.reset?.devResetUrl;
      if (devUrl) {
        showToast('Email delivery is not configured. Use the development reset link:', devUrl);
      }
    } catch (error) {
      requestError.textContent =
        error instanceof TypeError
          ? 'Could not reach the server. Check that the backend is running.'
          : error.message;
    } finally {
      requestSend.disabled = false;
    }
  });
})();
