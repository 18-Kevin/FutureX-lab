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
    document.querySelectorAll('.product-menu a, .workspace-shortcuts nav a').forEach((link) => {
      if (link.getAttribute('href') === currentPath) link.setAttribute('aria-current', 'page');
    });
  }

  const cases = document.querySelector('[data-case-file]');
  if (cases) {
    const buttons = [...cases.querySelectorAll('[data-case]')];
    const panels = [...cases.querySelectorAll('[data-case-panel]')];
    for (const button of buttons) {
      button.addEventListener('click', () => {
        buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        panels.forEach(panel => { panel.hidden = panel.id !== button.getAttribute('aria-controls'); });
      });
    }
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
    import('/assistant-ui.mjs?v=1').then(({ mountAssistant }) => mountAssistant(returnPath(currentPath)));
  }
})();
