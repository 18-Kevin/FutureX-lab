// A CPU renderer for the homepage glasswork. No remote textures or animation loop.
// Load this file as a same-origin worker where possible, with the same 2D math
// on the main thread for browsers without OffscreenCanvas support.
(() => {
  'use strict';

  const workerScope = typeof document === 'undefined';
  const surface = () => workerScope ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
  let ctx, bg;

  const clamp = x => Math.max(0, Math.min(1, x));
  const sq = x => x * x;
  const softMax = (a, b, k) => Math.max(a, b) + k * sq(Math.max(0, 1 - Math.abs(a - b) / k)) * .25;
  function shield(x, y) {
    // Smooth joins between the crown, the sides and the round lower arc.
    const u = Math.sqrt(x * x + .003);
    const crown = -.513 + u * .42 - y;
    const side = Math.abs(x) - .434;
    const base = Math.sqrt(sq(Math.sqrt(x * x + .0011) + .164) + sq(Math.max(0, y + .11))) - .61;
    return softMax(softMax(crown, side, .083), base, .08);
  }

  function sky(w, h, cx, cy, size, dark) {
    bg.fillStyle = dark ? '#07132c' : '#eaf4ff';
    bg.fillRect(0, 0, w, h);
    function bloom(x, y, radius, color) {
      const g = bg.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, color);
      g.addColorStop(1, color.slice(0, 7) + '00');
      bg.fillStyle = g;
      bg.fillRect(0, 0, w, h);
    }
    bloom(w * .1, 0, w * .8, dark ? '#16447788' : '#ffffff');
    bloom(cx + size * .52, cy - size * .14, size * 1.48, dark ? '#4037adcc' : '#c2a4ffeb');
    bloom(cx - size * .24, cy - size * .44, size * 1.24, dark ? '#016bbcb5' : '#72d9ffef');
    bloom(cx, cy + size * .21, size * .89, dark ? '#3047ef' : '#558bff');
    bloom(cx + size * .58, cy + size * .42, size * .7, dark ? '#9229ab94' : '#ffd7ec');

    // Layered wavelength bands pass through the lens, continuing to the page edge.
    bg.save();
    bg.translate(cx, cy);
    bg.scale(size, size);
    function band(points, colors, opacity) {
      const ramp = bg.createLinearGradient(-1.7, 0, 1.3, 0);
      colors.forEach((c, i) => ramp.addColorStop(i / (colors.length - 1), c));
      bg.strokeStyle = ramp;
      for (let i = 0; i <= 96; i++) {
        const t = i / 96;
        const p = points.map(([v, delta]) => v + delta * t);
        bg.beginPath();
        bg.moveTo(-3.6, p[0]);
        bg.bezierCurveTo(-2, p[1], -1.15, p[2], -.13, p[3]);
        bg.bezierCurveTo(.61, p[4], .72, p[5], 2.4, p[6]);
        const shine = Math.pow(1 - t, 5);
        bg.globalAlpha = opacity * (.018 + .23 * shine + (i % 7 === 0 ? .19 * (1 - t) : 0));
        bg.lineWidth = i % 7 === 0 ? .002 : .011;
        bg.stroke();
      }
    }
    band([[.38,.2],[1,.09],[.71,.5],[.05,.32],[-.43,.21],[-.72,.55],[-.85,.6]],
      dark ? ['#1566bb00','#2f8bff','#63dcff','#c1a6ff'] : ['#ffffff00','#ffffff','#82f9ff','#ffffff'], .85);
    band([[.35,.48],[1.15,0],[.9,.14],[.17,-.11],[-.36,-.26],[.67,-.75],[-.46,.52]],
      dark ? ['#0e67ff20','#136aff','#bda1ff','#564ae3'] : ['#dee2ff60','#70bfff','#ffffff','#f190ff'], .82);
    band([[1.1,-.58],[.1,.62],[.74,.15],[.46,-.32],[.26,-.52],[-.63,-.36],[-.14,-.21]],
      dark ? ['#40ceff10','#ab8bff','#5669ff','#ff7feb'] : ['#f2feff80','#ffffff','#588cff','#ffccf8'], .84);
    band([[.03,.43],[1.28,-.14],[.5,.18],[.38,.12],[.29,.13],[.2,-.52],[.7,-.24]],
      dark ? ['#0f379100','#46dfff','#8f72ff','#b644db'] : ['#bbe8ff55','#ffffff','#e4ebff','#f990cf'], .67);
    bg.restore();
    bloom(cx, cy + size * .59, size * .4, dark ? '#328aff59' : '#ffffff92');
    bg.save();
    bg.translate(cx, cy + size * .6);
    bg.scale(1, .105);
    const shadow = bg.createRadialGradient(0, 0, 0, 0, 0, size * .42);
    shadow.addColorStop(0, dark ? '#00022eb5' : '#3147c260');
    shadow.addColorStop(1, '#11125500');
    bg.fillStyle = shadow;
    bg.fillRect(-size, -size, size * 2, size * 2);
    bg.restore();
  }

  function glass(texture, cx, cy, scale, drop) {
    const { data, width: w, height: h } = texture;
    const size = Math.ceil(scale * 1.22);
    const x0 = Math.round(cx - size / 2);
    const y0 = Math.round(cy - size / 2);
    const out = ctx.createImageData(size, size);
    const pixels = out.data;
    const step = .001;
    function sample(x, y, channel) {
      const u = Math.max(0, Math.min(w - 1, Math.round(x)));
      const v = Math.max(0, Math.min(h - 1, Math.round(y)));
      return data[(v * w + u) * 4 + channel];
    }
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = (i - size / 2) / scale;
        const y = (j - size / 2) / scale;
        const u = drop ? x : (x - y * .073) * 1.07;
        const v = drop ? y : y + x * .13;
        let d = drop ? Math.sqrt(x * x + y * y) - .5 : shield(u, v);
        let back = false;
        if (!drop && d > 0) {
          d = shield(u - .038, v - .026);
          back = true;
        }
        if (d > .5 / scale) continue;
        const nx = drop ? 2 * x : (shield(u + step - (back ? .038 : 0), v - (back ? .026 : 0)) - d) / step;
        const ny = drop ? 2 * y : (shield(u - (back ? .038 : 0), v + step - (back ? .026 : 0)) - d) / step;
        const bevel = drop ? .22 : .062;
        const t = clamp(1 + d / bevel);
        // Snell's law at the curved edge, with a slight wavelength-dependent
        // difference in the path length of red, green and blue light.
        const bend = Math.tan(Math.asin(t) - Math.asin(t / 1.49)) * (drop ? .94 : .26);
        const dx = (nx * bend + x * (drop ? .4 : .22) - (drop ? 0 : .035)) * scale;
        const dy = (ny * bend + y * (drop ? .4 : .17) - (drop ? 0 : .04)) * scale;
        const dot = -.65 * nx - .76 * ny;
        const edge = Math.pow(t, 3);
        const line = Math.exp(-sq((t - .94) / .048));
        const echo = Math.exp(-sq((t - .19) / .057));
        const reflection = Math.pow(clamp(Math.abs(dot)), 4);
        const key = clamp(.55 - x * .65 - y * .98);
        const sheen = clamp((-.11 - y - .48 * x + .5 * x * x) * 90);
        const glint = drop ? Math.exp(-sq((x + .185) / .13) - sq((y + .304) / .072)) : 0;
        const light = (drop ? .04 + .87 * glint : .017 + key * .14 + sheen * .16) +
          line * .94 + echo * (.27 + reflection * .66) + reflection * edge * .92 +
          Math.pow(clamp(1 - Math.abs(t - .62) * 7), 2) * (.1 + .8 * Math.max(0, dot)) +
          Math.pow(clamp(1 - Math.abs(x + .23 + y * .3) * 3.5), 3) * .13;
        const tint = back ? .62 : .095 + .52 * t * (1 - reflection);
        const k = (j * size + i) * 4;
        for (let c = 0; c < 3; c++) {
          const dispersion = 1 + (c - 1) * (.026 + .11 * edge);
          const refracted = sample(x0 + i - dx * dispersion, y0 + j - dy * dispersion, c);
          const blue = c === 0 ? 20 : c === 1 ? 76 : 215;
          const base = refracted * (1 - tint) + blue * tint;
          const prism = Math.cos(10 * t + x * 15 + y * 11 + c * 1.9) * (drop ? 21 : 36) * t;
          pixels[k + c] = base + (255 - base) * light + prism;
        }
        pixels[k + 3] = 255 * clamp(.5 - d * scale);
      }
    }
    // Only composite this piece, preserving transparent pixels around the other lenses.
    const layer = surface();
    layer.width = layer.height = size;
    layer.getContext('2d').putImageData(out, 0, 0);
    ctx.drawImage(layer, x0, y0);
  }

  function finish(cx, cy, scale, dark) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.rotate(-.11);
    ctx.beginPath();
    ctx.moveTo(-.185, -.018);
    ctx.lineTo(-.049, .122);
    ctx.lineTo(.205, -.148);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = .095;
    ctx.shadowColor = dark ? '#051357cd' : '#1836afab';
    ctx.shadowBlur = scale * .05;
    ctx.shadowOffsetY = scale * .03;
    ctx.strokeStyle = '#4c80f7';
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.translate(-.007, -.012);
    const g = ctx.createLinearGradient(-.1, -.09, .11, .15);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(.48, '#f3ffff');
    g.addColorStop(1, '#9fd6ff');
    ctx.strokeStyle = g;
    ctx.stroke();
    ctx.lineWidth = .075;
    ctx.strokeStyle = '#ffffffe8';
    ctx.stroke();
    ctx.restore();
  }

  function glint(x, y, radius) {
    ctx.save();
    ctx.translate(x, y);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(.19, '#ddfaff80');
    glow.addColorStop(1, '#b8e9ff00');
    ctx.fillStyle = glow;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.scale(radius, radius);
    ctx.rotate(-.21);
    ctx.fillStyle = '#ffffffed';
    ctx.beginPath();
    ctx.moveTo(1, 0);
    for (let i = 0; i < 4; i++) {
      ctx.bezierCurveTo(.09, .022, .022, .09, 0, 1);
      ctx.rotate(Math.PI / 2);
    }
    ctx.fill();
    ctx.restore();
  }

  function render({ w, h, fw, fh, left, top, dark }, backdrop, front) {
    backdrop.width = w;
    backdrop.height = h;
    front.width = fw;
    front.height = fh;
    bg = backdrop.getContext('2d', { willReadFrequently: true });
    ctx = front.getContext('2d', { willReadFrequently: true });
    const cx = fw * .49;
    const cy = fh * .485;
    const size = Math.min(660, fw / 1.55, fh / 1.27);
    sky(w, h, left + cx, top + cy, size, dark);
    const texture = bg.getImageData(left, top, fw, fh);
    glass(texture, cx, cy, size, false);
    for (const [x, y, diameter] of [[-.62, .24, .195], [.56, -.41, .23], [.56, .31, .087], [-.51, -.37, .076]]) {
      glass(texture, cx + x * size, cy + y * size, size * diameter, true);
    }
    finish(cx, cy, size, dark);
    glint(cx - .414 * size, cy - .228 * size, size * .092);
    glint(cx + .354 * size, cy + .188 * size, size * .054);
    glint(cx + .495 * size, cy - .49 * size, size * .032);
  }

  if (workerScope) {
    self.onmessage = ({ data }) => {
      const sky = surface();
      const lens = surface();
      render(data, sky, lens);
      // Transfer owned RGBA buffers. A GPU-backed ImageBitmap can go blank
      // if a mobile compositor loses its worker surface during a resize.
      const layers = [
        bg.getImageData(0, 0, sky.width, sky.height),
        ctx.getImageData(0, 0, lens.width, lens.height)
      ];
      self.postMessage(layers, layers.map(layer => layer.data.buffer));
    };
    return;
  }

  const canvas = document.querySelector('.spectrum');
  const figure = document.querySelector('.signal-figure');
  if (!canvas || !figure) return;
  const lens = surface();
  const backdrop = canvas.getContext('2d', { willReadFrequently: true });
  const foreground = lens.getContext('2d', { willReadFrequently: true });
  if (!backdrop || !foreground) return;
  const url = document.currentScript.src;
  let worker, timer, lastSize;
  let canUseWorker = Boolean(window.Worker && window.OffscreenCanvas);
  const fallback = () => figure.classList.remove('pending');
  figure.classList.add('pending');
  setTimeout(fallback, 2400);

  function paint() {
    const bounds = canvas.getBoundingClientRect();
    // Offset geometry ignores the entrance animation and avoids a second render.
    const rect = figure.getBoundingClientRect();
    const layout = figure.offsetParent;
    if (!layout || !rect.width || !bounds.width || !bounds.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1650000 / (bounds.width * bounds.height)));
    const scene = {
      w: Math.round(bounds.width * ratio), h: Math.round(bounds.height * ratio),
      left: Math.round((layout.offsetLeft + figure.offsetLeft) * ratio),
      top: Math.round((layout.offsetTop + figure.offsetTop) * ratio),
      fw: Math.round(rect.width * ratio), fh: Math.round(rect.height * ratio),
      dark: document.documentElement.dataset.theme === 'dark'
    };
    const signature = JSON.stringify(scene);
    if (lastSize === signature) return;
    lastSize = signature;
    worker?.terminate();
    const ready = () => {
      if (!lens.isConnected) figure.append(lens);
      figure.classList.add('rendered');
      fallback();
    };
    const local = () => {
      canUseWorker = false;
      worker?.terminate();
      try {
        render(scene, canvas, lens);
        ready();
      } catch { fallback(); }
    };
    if (!canUseWorker) return local();
    try {
      const job = new Worker(url);
      worker = job;
      job.onmessage = ({ data: [background, shield] }) => {
        if (job !== worker) return;
        job.terminate();
        worker = null;
        try {
          canvas.width = background.width;
          canvas.height = background.height;
          lens.width = shield.width;
          lens.height = shield.height;
          backdrop.putImageData(background, 0, 0);
          foreground.putImageData(shield, 0, 0);
          ready();
        } catch { local(); }
      };
      job.onerror = job.onmessageerror = event => {
        event.preventDefault();
        if (job === worker) local();
      };
      job.postMessage(scene);
    } catch { local(); }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(paint, 140);
  }
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    observer.observe(figure);
  } else window.addEventListener('resize', schedule);
  function redraw() {
    lastSize = undefined;
    schedule();
  }
  canvas.addEventListener('contextrestored', redraw);
  lens.addEventListener('contextrestored', redraw);
  document.addEventListener('fx:theme', paint);
  if (document.fonts && document.fonts.status === 'loading') {
    Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 120))]).then(paint);
    document.fonts.ready.then(schedule);
  } else paint();
})();
