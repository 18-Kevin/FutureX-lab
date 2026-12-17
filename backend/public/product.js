(() => {
  'use strict';

  const routes = {
    '/tools/message': ['scanner', 'message', 'Message scanner', 'Check a suspicious text, email or SMS for social engineering, risky links and sender signals.'],
    '/tools/link': ['scanner', 'link', 'Link analysis', 'Inspect a URL for deceptive domains and suspicious patterns before you open it.'],
    '/tools/website': ['trust', 'website', 'Website credibility', 'Review the site’s public response, redirects, headers and possible policy links.'],
    '/tools/privacy': ['trust', 'privacy', 'Privacy policy', 'Find how a policy describes collection, sharing, retention and your rights.'],
    '/tools/terms': ['trust', 'terms', 'Terms & conditions', 'Find clauses about renewal, licensing, arbitration and other obligations.']
  };
  const currentPath = location.pathname.toLowerCase().replace(/\/$/, '') || '/';
  const returnPath = (value) => Object.hasOwn(routes, value) || ['/', '/dashboard', '/extension'].includes(value)
    ? value : '/dashboard';

  window.FutureXProduct = { returnPath };

  const menu = document.querySelector('.product-tools');
  if (menu) {
    const trigger = menu.querySelector('summary');
    const dropdown = menu.querySelector('.product-menu');
    let activationOffset;
    const positionMenu = () => {
      if (!menu.open) return;
      const bounds = trigger.getBoundingClientRect();
      const width = dropdown.offsetWidth;
      const left = Math.max(12, Math.min(bounds.left + (bounds.width - width) / 2,
        document.documentElement.clientWidth - width - 12));
      const origin = bounds.left + (activationOffset ?? bounds.width / 2) - left;
      dropdown.style.setProperty('--menu-left', `${left - bounds.left}px`);
      dropdown.style.setProperty('--menu-translate', '0px');
      dropdown.style.setProperty('--menu-origin', `${Math.max(0, Math.min(origin, width))}px`);
    };
    trigger.addEventListener('click', event => {
      const bounds = trigger.getBoundingClientRect();
      activationOffset = event.detail ? event.clientX - bounds.left : undefined;
    });
    menu.addEventListener('toggle', positionMenu);
    window.addEventListener('resize', positionMenu);
    document.addEventListener('click', (event) => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        trigger.focus();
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
    document.querySelectorAll('.product-menu a, .workspace-shortcuts nav a').forEach((link) => {
      if (link.getAttribute('href') === currentPath) link.setAttribute('aria-current', 'page');
    });
  }

  const cases = document.querySelector('[data-case-file]');
  if (cases) {
    const tabs = cases.querySelector('.case-tabs');
    const buttons = [...cases.querySelectorAll('[data-case]')];
    const panels = [...cases.querySelectorAll('[data-case-panel]')];
    const movePill = () => {
      const selected = tabs.querySelector('[aria-pressed="true"]');
      tabs.style.setProperty('--pill-x', `${selected.offsetLeft}px`);
      tabs.style.setProperty('--pill-width', `${selected.offsetWidth}px`);
      tabs.dataset.glide = '';
    };
    for (const button of buttons) {
      button.addEventListener('click', () => {
        buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        panels.forEach(panel => { panel.hidden = panel.id !== button.getAttribute('aria-controls'); });
        movePill();
      });
    }
    movePill();
    if ('ResizeObserver' in window) new ResizeObserver(movePill).observe(tabs);
    else window.addEventListener('resize', movePill);
  }

  const pointerMotion = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  const magnet = document.querySelector('[data-magnetic]');
  if (magnet) {
    const resetMagnet = () => {
      magnet.style.removeProperty('--magnet-x');
      magnet.style.removeProperty('--magnet-y');
    };
    magnet.addEventListener('pointermove', event => {
      if (!pointerMotion.matches || event.pointerType !== 'mouse') return;
      const bounds = magnet.getBoundingClientRect();
      const offsetX = (event.clientX - bounds.left) / bounds.width - .5;
      const offsetY = (event.clientY - bounds.top) / bounds.height - .5;
      magnet.style.setProperty('--magnet-x', `${offsetX * 10}px`);
      magnet.style.setProperty('--magnet-y', `${offsetY * 6}px`);
    }, { passive: true });
    magnet.addEventListener('pointerleave', resetMagnet);
    pointerMotion.addEventListener('change', resetMagnet);
  }

  const tilt = document.querySelector('[data-velocity-tilt]');
  if (tilt) {
    let previous;
    let settleTimer;
    const resetTilt = () => {
      previous = undefined;
      clearTimeout(settleTimer);
      tilt.style.removeProperty('--tilt-x');
      tilt.style.removeProperty('--tilt-y');
      delete tilt.dataset.tilting;
    };
    const angle = velocity => Math.max(-5, Math.min(5, velocity * 3));
    tilt.addEventListener('pointermove', event => {
      if (!pointerMotion.matches || event.pointerType !== 'mouse') return;
      if (previous) {
        const elapsed = Math.max(8, event.timeStamp - previous.timeStamp);
        tilt.style.setProperty('--tilt-x', `${angle((previous.clientY - event.clientY) / elapsed)}deg`);
        tilt.style.setProperty('--tilt-y', `${angle((event.clientX - previous.clientX) / elapsed)}deg`);
        tilt.dataset.tilting = '';
      }
      previous = event;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(resetTilt, 120);
    }, { passive: true });
    tilt.addEventListener('pointerleave', resetTilt);
    pointerMotion.addEventListener('change', resetTilt);
  }

  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    }, { threshold: .12 });
    for (const section of document.querySelectorAll('.problem-slide .case-file, .method-grid, .device-grid, .privacy-overview, .catalog-grid')) {
      section.classList.add('reveal-ready');
      observer.observe(section);
    }
  }

  if (currentPath === '/' || Object.hasOwn(routes, currentPath) || currentPath === '/dashboard') {
    import('/assistant-ui.mjs?v=2').then(({ mountAssistant }) => mountAssistant(returnPath(currentPath)));
  }
})();
