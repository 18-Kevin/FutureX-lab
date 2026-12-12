import { answerLanguage, getGuide, guideAnswer, guideSuggestions, tools } from './assistant-guides.mjs?v=2';

const initialGuides = ['scams', 'links', 'accounts', 'privacy'];
const toolLinks = new Set(Object.values(tools).map(tool => tool.href));
const idleMs = 20 * 60 * 1000;

export function mountAssistant(returnPath) {
  const panel = document.createElement('details');
  panel.className = 'xlab-assistant';
  panel.innerHTML = `
    <summary><span class="assistant-icon" aria-hidden="true"><svg class="ui-icon" width="17" height="17" viewBox="0 0 24 24"><use href="/brand/interface.svg#spark"/></svg></span> X Lab AI</summary>
    <section class="assistant-card" aria-labelledby="assistant-title">
      <header class="assistant-header">
        <div><h2 id="assistant-title">Digital trust assistant</h2><p class="assistant-scope">General guidance</p></div>
        <button class="assistant-clear" type="button">Clear</button>
      </header>
      <div class="assistant-controls">
        <label>Answer language
          <select id="assistant-language"><option value="auto">Auto</option><option value="en">English</option><option value="hi">हिन्दी</option><option value="hinglish">Hinglish</option></select>
        </label>
        <button class="assistant-attach" type="button" hidden>Explain this report</button>
        <button class="assistant-general" type="button" hidden>General guidance</button>
      </div>
      <div class="assistant-log" role="log" aria-label="Conversation"></div>
      <div class="assistant-status" role="status"></div>
      <div class="assistant-topics" role="group" aria-label="Suggested questions"></div>
      <form class="assistant-form">
        <label class="assistant-question-label" for="assistant-question">Ask a security question</label>
        <textarea id="assistant-question" name="question" rows="2" maxlength="500" required placeholder="E.g. What should I verify first? / Mera OTP kisi ko bata diya, kya karun?" aria-describedby="assistant-privacy"></textarea>
        <button type="submit">Send</button>
      </form>
      <p class="assistant-privacy" id="assistant-privacy">Local knowledge base. No chat history is saved. Keep passwords and verification codes out of questions.</p>
      <p class="assistant-help-links"><a href="/help">Help centre</a> · <a href="/dashboard#feedbackPanel">Send beta feedback</a></p>
      <label class="assistant-consent"><input type="checkbox"> For the next selected guide, let a provider prioritize published tips. Only the published question and tips are sent.</label>
      <a class="assistant-signin" href="/sign-in" hidden>Sign in to use X Lab AI</a>
    </section>`;
  document.body.append(panel);

  const find = selector => panel.querySelector(selector);
  const summary = find('summary');
  const scope = find('.assistant-scope');
  const log = find('.assistant-log');
  const status = find('.assistant-status');
  const suggestions = find('.assistant-topics');
  const consent = find('.assistant-consent');
  const consentToggle = consent.querySelector('input');
  const attachButton = find('.assistant-attach');
  const generalButton = find('.assistant-general');
  const form = find('.assistant-form');
  const input = find('#assistant-question');
  const language = find('#assistant-language');
  const sendButton = find('button[type=submit]');
  const signIn = find('.assistant-signin');
  signIn.href = '/sign-in?next=' + encodeURIComponent(returnPath);

  let availableReport;
  let attachedReport;
  let contextToken;
  let previousGuide;
  let pending;
  let idleTimer;
  let recentLanguage = 'en';
  let sessionLost = false;
  let sessionCheck;
  function confirmSession() {
    sessionCheck ||= fetch('/api/auth/me', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(result => Boolean(result?.user?.id))
      .catch(() => {
        sessionCheck = undefined;
        return false;
      });
    return sessionCheck;
  }

  function showSignIn() {
    status.textContent = 'Sign in before starting a conversation.';
    signIn.hidden = false;
  }

  panel.addEventListener('toggle', async () => {
    if (panel.open && (!(await confirmSession()) || sessionLost) && panel.open && !pending) showSignIn();
  });

  function showSuggestions(items) {
    const hadFocus = suggestions.contains(document.activeElement);
    suggestions.replaceChildren();
    if (hadFocus) input.focus({ preventScroll: true });
    for (const item of items || []) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = item.label;
      control.disabled = Boolean(pending);
      control.addEventListener('click', () => send({ suggestion: item.id }, item.label));
      suggestions.append(control);
    }
  }

  function setBusy(value) {
    sendButton.disabled = value;
    log.setAttribute('aria-busy', String(value));
    for (const button of suggestions.querySelectorAll('button')) button.disabled = value;
  }

  function reset({ report = attachedReport, note = '' } = {}) {
    clearTimeout(idleTimer);
    pending?.abort();
    pending = undefined;
    contextToken = undefined;
    previousGuide = undefined;
    attachedReport = report;
    recentLanguage = answerLanguage(language.value);
    input.value = '';
    consentToggle.checked = false;
    scope.textContent = report ? 'Attached FutureX report' : 'General guidance';
    attachButton.hidden = !availableReport || report === availableReport;
    generalButton.hidden = !report;
    consent.hidden = Boolean(report);
    signIn.hidden = true;
    log.replaceChildren();
    status.textContent = note;
    setBusy(false);
    showSuggestions(report ? [] : guideSuggestions(initialGuides, recentLanguage));
  }

  function addLine(parent, tag, value, className) {
    if (!value) return;
    const line = document.createElement(tag);
    if (className) line.className = className;
    line.textContent = value;
    parent.append(line);
  }

  function pushToLog(element) {
    log.append(element);
    while (log.children.length > 20) log.firstElementChild.remove();
    log.scrollTop += element.getBoundingClientRect().top - log.getBoundingClientRect().top;
  }

  function renderAnswer(data) {
    const answer = document.createElement('article');
    answer.className = 'assistant-answer';
    answer.lang = data.language === 'hi' ? 'hi' : 'en';
    addLine(answer, 'strong', data.heading);
    if (data.matched) {
      addLine(answer, 'small', `Local knowledge base · ${data.confidence || 'reviewed'} match`, 'assistant-source');
    }
    if (data.verdict) {
      const label = answer.lang === 'hi' ? 'रिपोर्ट का निष्कर्ष' : 'Saved report verdict';
      addLine(answer, 'p', `${label} · ${data.verdict}`, 'assistant-verdict');
    }
    addLine(answer, 'p', data.answer);
    if (data.steps?.length) {
      const list = document.createElement('ul');
      for (const step of data.steps) addLine(list, 'li', step);
      answer.append(list);
    }
    for (const item of data.evidence || []) {
      const citation = document.createElement('div');
      citation.className = 'assistant-citation';
      addLine(citation, 'b', `[${item.ref}] ${item.title}`);
      addLine(citation, 'p', item.detail);
      addLine(citation, 'blockquote', item.quote);
      answer.append(citation);
    }
    addLine(answer, 'p', data.caveat, 'assistant-caveat');
    if (data.tool && toolLinks.has(data.tool.href)) {
      const link = document.createElement('a');
      link.href = data.tool.href;
      link.textContent = data.tool.label;
      answer.append(link);
    } else if (data.link?.href) {
      const link = document.createElement('a');
      link.href = data.link.href;
      link.textContent = data.link.label || 'Open guide';
      answer.append(link);
    }
    if (data.scope?.title) scope.textContent = data.scope.title;
    pushToLog(answer);
    showSuggestions(data.followUps);
  }

  async function send(choice, display) {
    if (pending) return;
    const reportId = attachedReport;
    const externalConsent = !reportId && Boolean(choice.suggestion) && consentToggle.checked;
    consentToggle.checked = false;
    const request = new AbortController();
    pending = request;
    if (form.contains(document.activeElement) || suggestions.contains(document.activeElement)) {
      input.focus({ preventScroll: true });
    }
    status.textContent = 'Preparing your answer…';
    setBusy(true);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => reset({ report: null, note: 'Conversation cleared after inactivity.' }), idleMs);

    function useBuiltIn() {
      recentLanguage = answerLanguage(language.value === 'auto' && !choice.question ? recentLanguage : language.value, choice.question);
      const guide = getGuide(choice.suggestion, recentLanguage) ? choice.suggestion : undefined;
      const data = guideAnswer({ guide, question: choice.question, previous: previousGuide, language: recentLanguage });
      previousGuide = data.guide;
      // An offline turn may have changed its guide context.
      contextToken = undefined;
      renderAnswer(data);
    }

    try {
      const signedIn = await confirmSession();
      if (pending !== request) return;
      if (!signedIn || sessionLost) {
        showSignIn();
        return;
      }
      signIn.hidden = true;
      if (display) {
        const prompt = document.createElement('p');
        prompt.className = 'assistant-question';
        prompt.textContent = display;
        pushToLog(prompt);
      }
      if (!reportId && !externalConsent) {
        useBuiltIn();
        status.textContent = navigator.onLine ? 'Local knowledge base' : 'Local knowledge base · offline';
        return;
      }
      const response = await fetch('/api/assistant/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...choice, reportId, context: contextToken, locale: language.value, externalConsent }),
        signal: request.signal
      });
      const data = await response.json().catch(() => ({}));
      if (pending !== request) return;
      if (response.status === 401 || response.status === 403) {
        sessionLost = true;
        availableReport = undefined;
        reset({ report: null });
        showSignIn();
        return;
      }
      if (response.status === 404 && reportId) {
        availableReport = undefined;
        reset({ report: null, note: 'This report is unavailable.' });
        return;
      }
      if (response.status === 409) {
        reset({ note: 'This conversation expired. Ask your question again.' });
        return;
      }
      if (!response.ok) {
        if (!reportId && (response.status === 429 || response.status >= 500)) {
          useBuiltIn();
          status.textContent = 'Local knowledge base · service unavailable';
          return;
        }
        throw new Error(data.error || 'The assistant is temporarily unavailable.');
      }
      if (!data.heading) throw new Error('The assistant returned an incomplete response.');
      contextToken = data.context;
      previousGuide = data.guide;
      recentLanguage = data.language || 'en';
      status.textContent = data.provider === 'ordered' ? 'Tips ordered with provider assistance'
        : data.provider === 'built-in' ? 'Built-in guidance · provider unavailable' : '';
      renderAnswer(data);
    } catch (error) {
      if (pending !== request) return;
      if (error instanceof TypeError && !reportId) {
        useBuiltIn();
        status.textContent = 'Local knowledge base · offline';
      } else {
        status.textContent = error instanceof TypeError
          ? 'Reconnect to retrieve and verify access to this report.' : error.message;
      }
    } finally {
      if (pending === request) {
        pending = undefined;
        setBusy(false);
      }
    }
  }

  function openReport() {
    if (!availableReport) return;
    panel.open = true;
    reset({ report: availableReport });
    summary.focus();
    send({ suggestion: 'overview' });
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || pending) return;
    input.value = '';
    send({ question }, question);
  });
  language.addEventListener('change', () => {
    if (!attachedReport && !log.childElementCount) reset();
  });
  find('.assistant-clear').addEventListener('click', () => {
    reset({ note: 'Conversation cleared.' });
    input.focus();
  });
  attachButton.addEventListener('click', openReport);
  generalButton.addEventListener('click', () => {
    reset({ report: null });
    input.focus();
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      panel.open = false;
      summary.focus();
    }
  });
  document.addEventListener('futurex:report', event => {
    if (typeof event.detail !== 'string') return;
    availableReport = event.detail;
    if (attachedReport && attachedReport !== availableReport) {
      reset({ report: null, note: 'A different report is ready to discuss.' });
    }
    attachButton.hidden = attachedReport === availableReport;
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-explain-report]');
    if (!button || !availableReport) return;
    button.closest('dialog')?.close();
    openReport();
  });
  window.addEventListener('pagehide', () => {
    availableReport = undefined;
    reset({ report: null });
  });
  reset();
}
