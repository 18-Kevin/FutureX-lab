(() => {
  'use strict';

  const input = document.querySelector('#helpSearch');
  const count = document.querySelector('#helpSearchCount');
  const empty = document.querySelector('#helpEmpty');
  const sections = [...document.querySelectorAll('.help-section')];
  if (!input || !sections.length) return;

  const items = sections.flatMap((section) =>
    [...section.querySelectorAll('.faq-item, .tutorial-card, .help-card')].map((item) => ({
      item,
      section,
      text: `${item.textContent} ${item.dataset.search || ''}`.toLowerCase()
    }))
  );

  function apply() {
    const query = input.value.trim().toLowerCase();
    let visible = 0;

    for (const section of sections) {
      const sectionMatches =
        !query || `${section.textContent} ${section.dataset.search || ''}`.toLowerCase().includes(query);
      const ownItems = items.filter((entry) => entry.section === section);
      let sectionVisible = false;

      for (const entry of ownItems) {
        const match = !query || sectionMatches || entry.text.includes(query);
        entry.item.hidden = !match;
        if (match) {
          sectionVisible = true;
          visible += 1;
        }
      }

      // Sections without cards still match on their own copy.
      section.hidden = Boolean(query) && !sectionVisible && !sectionMatches;
      if (!section.hidden && query && sectionMatches) sectionVisible = true;
      if (!section.hidden && !ownItems.length) visible += 1;
    }

    if (count) {
      count.textContent = query
        ? `${visible} match${visible === 1 ? '' : 'es'}`
        : 'Search guides, FAQs and tutorials';
    }
    if (empty) empty.hidden = !query || visible > 0;
  }

  input.addEventListener('input', apply);
  input.addEventListener('search', apply);
  apply();
})();
