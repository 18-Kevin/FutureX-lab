(() => {
  'use strict';

  const shell = document.querySelector('#tourShell');
  const steps = [...document.querySelectorAll('.tour-step')];
  const prev = document.querySelector('#tourPrev');
  const next = document.querySelector('#tourNext');
  const status = document.querySelector('#tourStatus');
  const progress = document.querySelector('#tourProgress');
  if (!shell || !steps.length) return;

  let index = 0;

  for (const step of steps) {
    const heading = step.querySelector('h2');
    if (heading) heading.tabIndex = -1;
  }

  function render(focus = false) {
    steps.forEach((step, position) => {
      const active = position === index;
      step.hidden = !active;
      step.classList.toggle('is-active', active);
      if (active) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    });

    if (prev) prev.disabled = index === 0;
    if (next) next.textContent = index === steps.length - 1 ? 'Open your dashboard' : 'Next step';
    if (status) status.textContent = `Step ${index + 1} of ${steps.length}`;
    if (progress) progress.style.width = `${((index + 1) / steps.length) * 100}%`;

    if (focus) {
      const heading = steps[index].querySelector('h2');
      if (heading) heading.focus({ preventScroll: false });
    }
  }

  function go(delta) {
    const target = index + delta;
    if (target < 0 || target >= steps.length) return;
    index = target;
    render(true);
  }

  prev?.addEventListener('click', () => go(-1));
  next?.addEventListener('click', () => {
    if (index === steps.length - 1) {
      location.href = '/dashboard';
      return;
    }
    go(1);
  });

  shell.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(-1);
    }
  });

  // Deep links like /onboarding#step-3 keep sharing simple without storage.
  const hash = Number((location.hash.match(/step-(\d+)/) || [])[1]);
  if (Number.isInteger(hash) && hash >= 1 && hash <= steps.length) index = hash - 1;

  render();
})();
