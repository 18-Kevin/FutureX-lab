// Bend the live backdrop at a rounded pane's edge. Leave text and hit targets untouched.
(() => {
  'use strict';

  if (!window.ResizeObserver || !window.SVGFEDisplacementMapElement ||
      !CSS.supports('backdrop-filter', 'url("#edge") blur(3px)')) return;

  const simple = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
  const ns = 'http://www.w3.org/2000/svg';
  function svg(name, attrs) {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }
  const bank = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true', class: 'optical-filters' });
  document.body.append(bank);

  // Red and green encode x/y sample offsets. Use a bounded, low-resolution map:
  // only the narrow bevel varies. The normal is the gradient of a rounded box.
  function map(width, height, radius) {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 960 / width, 450 / height);
    const w = canvas.width = Math.ceil(width * ratio);
    const h = canvas.height = Math.ceil(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pixels = ctx.createImageData(w, h);
    const bevel = Math.min(radius, 14);
    const dx = width / w;
    const dy = height / h;
    for (let y = 0; y < h; y++) {
      const v = (y + .5) * dy - height / 2;
      const b = Math.max(0, Math.abs(v) - height / 2 + radius);
      for (let x = 0; x < w; x++) {
        const u = (x + .5) * dx - width / 2;
        const a = Math.max(0, Math.abs(u) - width / 2 + radius);
        const len = Math.sqrt(a * a + b * b);
        const i = 4 * (y * w + x);
        const depth = Math.max(0, radius - len);
        // Circular bevel, air to glass (index 1.48), parallel rays.
        const sin = Math.max(0, 1 - depth / bevel);
        const offset = sin && len ? 127 * Math.tan(Math.asin(sin) - Math.asin(sin / 1.48)) / len : 0;
        pixels.data[i] = 128 - offset * a * Math.sign(u);
        pixels.data[i + 1] = 128 - offset * b * Math.sign(v);
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL();
  }

  function enhance(element, index) {
    const id = 'fx-refraction-' + index;
    const filter = svg('filter', {
      id, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB'
    });
    const texture = svg('feImage', { width: '100%', height: '100%', preserveAspectRatio: 'none', result: 'normal' });
    const distort = svg('feDisplacementMap', {
      in: 'SourceGraphic', in2: 'normal', xChannelSelector: 'R', yChannelSelector: 'G', scale: 30
    });
    filter.append(texture, distort);
    bank.append(filter);
    let timeout;
    function resize() {
      clearTimeout(timeout);
      element.style.removeProperty('--refraction');
      if (simple.matches || !element.offsetWidth) return;
      timeout = setTimeout(() => {
        const width = element.offsetWidth;
        const height = element.offsetHeight;
        if (!width || !height) return;
        const radius = Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius), width / 2, height / 2);
        if (!(radius > 0)) return;
        try {
          const url = map(width, height, radius);
          if (url) {
            texture.setAttribute('href', url);
            element.style.setProperty('--refraction', 'url("#' + id + '")');
          }
        } catch { /* Retain the CSS blur when canvas export is restricted. */ }
      }, 100);
    }
    new ResizeObserver(resize).observe(element);
    simple.addEventListener('change', resize);
  }
  document.querySelectorAll('.product-nav, .header-inner, .account-panel, .case-file, .product-hero .text-button').forEach(enhance);
})();
