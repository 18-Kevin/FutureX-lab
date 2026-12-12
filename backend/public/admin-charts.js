/*
 * Lightweight, dependency-free dashboard visuals for the Founder Command
 * Center. All charts are inline SVG so they scale with their container, work
 * offline and add no third-party licensing or tracking.
 */
(() => {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';
  const PALETTE = ['#1d3f78', '#e2522f', '#6f9136', '#8b6bd9', '#c2912b', '#3f8792', '#b4557e', '#52637a'];

  function node(name, attributes = {}) {
    const element = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) {
      if (value !== undefined && value !== null) element.setAttribute(key, String(value));
    }
    return element;
  }

  function empty(host, message) {
    const p = document.createElement('p');
    p.className = 'panel-note';
    p.textContent = message;
    host.appendChild(p);
  }

  function lineChart(host, items, options = {}) {
    if (!host) return;
    host.replaceChildren();
    const data = (Array.isArray(items) ? items : [])
      .map((item) => ({ date: String(item.date || ''), count: Number(item.count) || 0 }))
      .filter((item) => item.date);
    if (!data.length) {
      empty(host, options.emptyText || 'No data yet.');
      return;
    }

    const width = 640;
    const height = 180;
    const pad = { top: 16, right: 10, bottom: 10, left: 10 };
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    const max = Math.max(...data.map((item) => item.count), 1);
    const step = data.length > 1 ? plotWidth / (data.length - 1) : plotWidth;
    const x = (index) => pad.left + (data.length > 1 ? index * step : plotWidth / 2);
    const y = (value) => pad.top + plotHeight - (value / max) * plotHeight;

    const svg = node('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': options.label || 'Daily trend',
      preserveAspectRatio: 'none'
    });
    svg.classList.add('fx-chart-svg');

    for (let line = 0; line <= 3; line += 1) {
      const gridY = pad.top + (plotHeight / 3) * line;
      svg.appendChild(node('line', {
        x1: pad.left,
        x2: width - pad.right,
        y1: gridY,
        y2: gridY,
        class: 'fx-chart-grid'
      }));
    }

    const points = data.map((item, index) => `${x(index)},${y(item.count)}`);
    const area = [
      `M${x(0)},${pad.top + plotHeight}`,
      ...points.map((point) => `L${point}`),
      `L${x(data.length - 1)},${pad.top + plotHeight}`,
      'Z'
    ].join(' ');
    const line = points.map((point, index) => `${index ? 'L' : 'M'}${point}`).join(' ');

    svg.appendChild(node('path', { d: area, class: 'fx-chart-area' }));
    svg.appendChild(node('path', { d: line, class: 'fx-chart-line' }));

    const every = Math.ceil(data.length / 15);
    data.forEach((item, index) => {
      if (index % every !== 0 && index !== data.length - 1) return;
      const dot = node('circle', {
        cx: x(index),
        cy: y(item.count),
        r: 3,
        class: 'fx-chart-dot'
      });
      dot.appendChild(node('title', {})).textContent = `${item.date}: ${item.count}`;
      svg.appendChild(dot);
    });

    host.appendChild(svg);

    const axis = document.createElement('div');
    axis.className = 'chart-axis';
    const first = document.createElement('span');
    first.textContent = data[0].date.slice(5);
    const last = document.createElement('span');
    last.textContent = data[data.length - 1].date.slice(5);
    axis.append(first, last);
    host.appendChild(axis);

    if (options.summary !== false) {
      const summary = document.createElement('p');
      summary.className = 'chart-summary';
      const total = data.reduce((sum, item) => sum + item.count, 0);
      summary.textContent = `${total.toLocaleString()} in this window · peak ${max.toLocaleString()} per day`;
      host.appendChild(summary);
    }
  }

  function donutChart(host, items, options = {}) {
    if (!host) return;
    host.replaceChildren();
    const data = (Array.isArray(items) ? items : [])
      .map((item) => ({ label: String(item.label || 'Unknown'), count: Number(item.count) || 0 }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    if (!data.length) {
      empty(host, options.emptyText || 'No data yet.');
      return;
    }

    const total = data.reduce((sum, item) => sum + item.count, 0);
    const size = 168;
    const radius = 62;
    const stroke = 22;
    const circumference = 2 * Math.PI * radius;
    const svg = node('svg', {
      viewBox: `0 0 ${size} ${size}`,
      role: 'img',
      'aria-label': options.label || `Distribution across ${data.length} categories`
    });
    svg.classList.add('fx-donut-svg');

    svg.appendChild(node('circle', {
      cx: size / 2,
      cy: size / 2,
      r: radius,
      fill: 'none',
      stroke: '#e7ecf4',
      'stroke-width': stroke
    }));

    let offset = 0;
    data.forEach((item, index) => {
      const length = (item.count / total) * circumference;
      const arc = node('circle', {
        cx: size / 2,
        cy: size / 2,
        r: radius,
        fill: 'none',
        stroke: PALETTE[index % PALETTE.length],
        'stroke-width': stroke,
        'stroke-dasharray': `${Math.max(0, length - 2)} ${circumference}`,
        'stroke-dashoffset': -offset,
        transform: `rotate(-90 ${size / 2} ${size / 2})`
      });
      arc.appendChild(node('title', {})).textContent =
        `${item.label}: ${item.count} (${Math.round((item.count / total) * 100)}%)`;
      svg.appendChild(arc);
      offset += length;
    });

    const value = node('text', {
      x: size / 2,
      y: size / 2 + 2,
      'text-anchor': 'middle',
      class: 'fx-donut-value'
    });
    value.textContent = total.toLocaleString();
    const caption = node('text', {
      x: size / 2,
      y: size / 2 + 20,
      'text-anchor': 'middle',
      class: 'fx-donut-caption'
    });
    caption.textContent = options.caption || 'total';
    svg.append(value, caption);
    host.appendChild(svg);

    const legend = document.createElement('ul');
    legend.className = 'fx-donut-legend';
    data.forEach((item, index) => {
      const li = document.createElement('li');
      const swatch = document.createElement('i');
      swatch.style.background = PALETTE[index % PALETTE.length];
      const label = document.createElement('span');
      label.textContent = item.label;
      const count = document.createElement('b');
      count.textContent = `${Math.round((item.count / total) * 100)}%`;
      li.append(swatch, label, count);
      legend.appendChild(li);
    });
    host.appendChild(legend);
  }

  // Approximate country centroids for an equirectangular bubble map. These
  // are intentionally coarse: the chart communicates country-level volume,
  // not precise locations.
  const CENTROIDS = {
    IN: [22, 79], US: [39, -98], GB: [54, -2], CA: [56, -106], AU: [-25, 134],
    DE: [51, 10], FR: [46, 2], BR: [-10, -55], RU: [61, 105], CN: [35, 103],
    JP: [36, 138], KR: [36, 128], SG: [1.3, 103.8], AE: [24, 54], SA: [24, 45],
    PK: [30, 70], BD: [24, 90], NP: [28, 84], LK: [7, 81], ID: [-2, 118],
    MY: [4, 102], PH: [13, 122], TH: [15, 101], VN: [16, 106], NG: [10, 8],
    ZA: [-29, 24], KE: [0, 38], EG: [27, 30], TR: [39, 35], IT: [42, 12],
    ES: [40, -4], NL: [52, 5], SE: [62, 15], NO: [61, 9], DK: [56, 10],
    FI: [64, 26], PL: [52, 20], UA: [49, 32], RO: [46, 25], GR: [39, 22],
    PT: [39, -8], IE: [53, -8], CH: [47, 8], AT: [47, 14], BE: [50, 4],
    CZ: [50, 15], HU: [47, 20], IL: [31, 35], IR: [32, 53], IQ: [33, 44],
    QA: [25, 51], KW: [29, 48], OM: [21, 57], BH: [26, 50], JO: [31, 36],
    LB: [34, 36], NZ: [-41, 174], MX: [23, -102], AR: [-34, -64], CL: [-33, -71],
    CO: [4, -72], PE: [-10, -76], VE: [7, -66], EC: [-2, -77], UY: [-33, -56],
    CR: [10, -84], PA: [9, -80], DO: [19, -70], JM: [18, -77], TT: [11, -61],
    GH: [8, -1], ET: [9, 40], TZ: [-6, 35], UG: [1, 32], ZW: [-20, 30],
    ZM: [-15, 28], BW: [-22, 24], NA: [-22, 17], MZ: [-18, 35], CM: [6, 12],
    CI: [8, -5], SN: [14, -14], MA: [32, -6], DZ: [28, 3], TN: [34, 9],
    LY: [27, 17], SD: [15, 30], AO: [-12, 18], MM: [22, 96], KH: [13, 105],
    LA: [18, 103], MN: [47, 103], KZ: [48, 67], UZ: [41, 64], AZ: [40, 48],
    GE: [42, 43], AM: [40, 45], RS: [44, 21], HR: [45, 16], SI: [46, 15],
    SK: [49, 19], BG: [43, 25], LT: [55, 24], LV: [57, 25], EE: [59, 25],
    IS: [65, -18], LU: [50, 6], MT: [36, 14], CY: [35, 33], TW: [24, 121],
    HK: [22, 114], PR: [18, -66], GU: [13, 145], FJ: [-18, 178], BN: [4, 114]
  };

  function geoBubbleMap(host, items, options = {}) {
    if (!host) return { unmapped: [] };
    host.replaceChildren();
    const data = (Array.isArray(items) ? items : [])
      .map((item) => ({
        label: String(item.label || '').toUpperCase(),
        count: Number(item.count) || 0,
        topPaths: item.topPaths || []
      }))
      .filter((item) => item.label && item.count > 0);

    const mapped = data.filter((item) => CENTROIDS[item.label]);
    const unmapped = data.filter((item) => !CENTROIDS[item.label]);
    if (!mapped.length) {
      empty(host, options.emptyText || 'No country-level analytics yet.');
      return { unmapped };
    }

    const width = 720;
    const height = 340;
    const svg = node('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': options.label || 'Country-level activity bubbles on a world grid'
    });
    svg.classList.add('fx-geo-svg');

    svg.appendChild(node('rect', {
      x: 0, y: 0, width, height, rx: 10, class: 'fx-geo-background'
    }));
    for (let lon = -150; lon <= 150; lon += 30) {
      const x = ((lon + 180) / 360) * width;
      svg.appendChild(node('line', {
        x1: x, x2: x, y1: 6, y2: height - 6, class: 'fx-geo-grid'
      }));
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * height;
      svg.appendChild(node('line', {
        x1: 6, x2: width - 6, y1: y, y2: y, class: 'fx-geo-grid'
      }));
    }
    svg.appendChild(node('line', {
      x1: 6, x2: width - 6, y1: height / 2, y2: height / 2, class: 'fx-geo-equator'
    }));

    const max = Math.max(...mapped.map((item) => item.count), 1);
    const total = mapped.reduce((sum, item) => sum + item.count, 0);
    const top = mapped.slice(0, 5);

    mapped
      .slice()
      .sort((a, b) => b.count - a.count)
      .forEach((item, index) => {
        const [lat, lon] = CENTROIDS[item.label];
        const cx = ((lon + 180) / 360) * width;
        const cy = ((90 - lat) / 180) * height;
        const radius = 4 + Math.sqrt(item.count / max) * 22;
        const group = node('g', {
          class: 'fx-geo-point',
          tabindex: 0,
          role: 'button',
          'aria-label': `${item.label}: ${item.count} consented events. ${item.topPaths.map((path) => path.label).join(', ')}`,
          'data-country': item.label
        });
        const circle = node('circle', {
          cx,
          cy,
          r: radius,
          class: index === 0 ? 'fx-geo-bubble is-top' : 'fx-geo-bubble'
        });
        const title = node('title', {});
        title.textContent =
          `${item.label}: ${item.count} events (${Math.round((item.count / total) * 100)}%)`;
        circle.appendChild(title);
        group.appendChild(circle);
        if (index < 5 && radius >= 10) {
          const label = node('text', {
            x: cx,
            y: cy - radius - 5,
            'text-anchor': 'middle',
            class: 'fx-geo-label'
          });
          label.textContent = item.label;
          group.appendChild(label);
        }
        group.addEventListener('click', () => {
          host.dispatchEvent(new CustomEvent('geo:select', {
            bubbles: true,
            detail: item
          }));
        });
        group.addEventListener('focus', () => {
          host.dispatchEvent(new CustomEvent('geo:select', {
            bubbles: true,
            detail: item
          }));
        });
        svg.appendChild(group);
      });

    host.appendChild(svg);
    return { unmapped, mapped };
  }

  window.FXAdminCharts = { lineChart, donutChart, geoBubbleMap };
})();
