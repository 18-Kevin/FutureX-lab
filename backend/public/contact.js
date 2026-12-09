(() => {
  'use strict';

  const form = document.querySelector('#contactForm');
  if (!form) return;

  const name = document.querySelector('#contactName');
  const email = document.querySelector('#contactEmail');
  const topic = document.querySelector('#contactTopic');
  const message = document.querySelector('#contactMessage');
  const website = document.querySelector('#contactWebsite');
  const privacy = document.querySelector('#contactPrivacy');
  const submit = document.querySelector('#contactSubmit');
  const error = document.querySelector('#contactError');
  const status = document.querySelector('#contactStatus');

  function fail(text) {
    if (error) {
      error.textContent = text;
      error.hidden = false;
    }
    if (status) status.textContent = '';
  }

  function clear() {
    if (error) {
      error.textContent = '';
      error.hidden = true;
    }
    if (status) status.textContent = '';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clear();

    if (!name.value.trim() || name.value.trim().length < 2) {
      return fail('Enter your name.');
    }
    if (!email.value.trim()) {
      return fail('Enter your email address so we can reply.');
    }
    if (message.value.trim().length < 20) {
      return fail('Please add at least 20 characters so we can help.');
    }
    if (!privacy.checked) {
      return fail('Please acknowledge how support messages are handled.');
    }

    submit.disabled = true;
    submit.textContent = 'Sending…';

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.value.trim(),
          email: email.value.trim(),
          topic: topic.value,
          message: message.value.trim(),
          website: website.value,
          privacyAcknowledged: privacy.checked,
          page: location.pathname
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The message could not be sent.');

      form.reset();
      if (status) {
        status.textContent =
          'Message received. A person will review it; replies are sent by email. Do not send passwords or private documents.';
      }
    } catch (err) {
      fail(
        err instanceof TypeError
          ? 'Could not reach the support service. Check your connection and try again.'
          : err.message
      );
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send message';
    }
  });
})();
