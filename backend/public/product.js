(() => {
  'use strict';

  const routes = {
    '/tools/message': ['scanner', 'message', 'Message scanner', 'Check a suspicious text, email or SMS for social engineering, risky links and sender signals.'],
    '/tools/link': ['scanner', 'link', 'Link analysis', 'Inspect a URL for deceptive domains and suspicious patterns before you open it.'],
    '/tools/website': ['trust', 'website', 'Website credibility', 'Review the public signals available for a website, including identity details and security headers.'],
    '/tools/privacy': ['trust', 'privacy', 'Privacy policy', 'Find how a policy describes collection, sharing, retention and your rights.'],
    '/tools/terms': ['trust', 'terms', 'Terms & conditions', 'Find clauses about renewal, licensing, arbitration and other obligations.'],
    '/tools/provenance': ['authenticity', null, 'Provenance inspector', 'Inspect observable metadata and writing patterns. These signals alone cannot establish authorship or prove authenticity.']
  };
  const currentPath = location.pathname.toLowerCase().replace(/\/$/, '') || '/';
  const returnPath = (value) => Object.hasOwn(routes, value) || ['/', '/dashboard', '/extension'].includes(value)
    ? value : '/dashboard';

  window.FutureXProduct = { returnPath };

  const menu = document.querySelector('.product-tools');
  if (menu) {
    document.addEventListener('click', (event) => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
  }

  if (document.querySelector('[data-workspace]') && Object.hasOwn(routes, currentPath)) {
    const [section, panel, title, description] = routes[currentPath];
    document.title = title + ' | FutureX Lab';
    document.querySelector('#workspace-title').textContent = title;
    document.querySelector('#workspace-description').textContent = description;
    const workspace = document.getElementById(section);
    workspace.hidden = false;
    for (const item of workspace.querySelectorAll('.tool-panel')) {
      item.classList.toggle('active', item.id === panel + '-panel');
    }
    document.querySelector('.product-menu a[href="' + currentPath + '"]')?.setAttribute('aria-current', 'page');
  }

  if (currentPath === '/' || Object.hasOwn(routes, currentPath)) mountAssistant();

  function mountAssistant() {
    const assistant = document.createElement('details');
    assistant.className = 'xlab-assistant';
    assistant.innerHTML = `
      <summary><span class="assistant-icon" aria-hidden="true">✦</span> X Lab AI</summary>
      <div class="assistant-card">
        <h2>How can I help?</h2>
        <p>Get guidance on scams, account security and privacy, or walk through a FutureX report.</p>
        <div class="assistant-topics">
          <button type="button" data-topic="scams">Suspicious messages</button>
          <button type="button" data-topic="privacy">Privacy settings</button>
          <button type="button" data-topic="accounts">Account security</button>
          <button type="button" data-topic="report" hidden>Explain this report</button>
        </div>
        <label class="assistant-consent"><input type="checkbox"> Let an AI provider answer selected general questions. Report details stay on FutureX.</label>
        <div class="assistant-answer" role="status" aria-live="polite"></div>
        <a class="assistant-signin" href="/sign-in" hidden>Sign in to continue ↗</a>
      </div>`;
    document.body.append(assistant);
    const topics = [...assistant.querySelectorAll('[data-topic]')];
    const report = assistant.querySelector('[data-topic="report"]');
    const output = assistant.querySelector('.assistant-answer');
    const signIn = assistant.querySelector('.assistant-signin');
    signIn.href = '/sign-in?next=' + encodeURIComponent(returnPath(currentPath));

    let reportId;
    document.addEventListener('futurex:report', (event) => {
      reportId = event.detail;
      report.hidden = false;
    });

    assistant.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        assistant.open = false;
        assistant.querySelector('summary').focus();
      }
    });

    for (const button of topics) {
      button.addEventListener('click', async () => {
        const topic = button.dataset.topic;
        signIn.hidden = true;
        output.textContent = 'Preparing your answer…';
        topics.forEach((item) => { item.disabled = true; });
        try {
          const response = await fetch('/api/assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              topic,
              reportId: topic === 'report' ? reportId : undefined,
              externalConsent: topic !== 'report' && assistant.querySelector('input').checked
            })
          });
          if (response.status === 401) {
            output.textContent = 'Sign in to use X Lab AI.';
            signIn.hidden = false;
            return;
          }
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'X Lab AI is unavailable.');
          output.replaceChildren();
          const source = document.createElement('strong');
          source.textContent = data.heading || (data.source === 'ai' ? 'AI guidance' : 'FutureX guide');
          output.append(source);
          for (const line of [data.answer, ...(data.evidence || []), data.caveat]) {
            if (!line) continue;
            const paragraph = document.createElement('p');
            paragraph.textContent = line;
            output.append(paragraph);
          }
        } catch (error) {
          output.textContent = error instanceof TypeError ? 'Could not connect. Try again shortly.' : error.message;
        } finally {
          topics.forEach((item) => { item.disabled = false; });
        }
      });
    }
  }
})();
