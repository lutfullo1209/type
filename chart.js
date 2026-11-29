// Dependency-free SVG line chart: wpm + raw lines, optional error dots.
const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs = {}) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

/**
 * @param {{t:number, wpm:number, raw:number, errors?:number}[]} samples
 */
export function lineChart(samples, { width = 760, height = 220 } = {}) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': 'Speed over time' });
  if (!samples.length) return svg;

  const pad = { l: 38, r: 14, t: 14, b: 26 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const maxY = Math.max(10, ...samples.map((s) => Math.max(s.wpm, s.raw))) * 1.15;
  const tMin = samples[0].t;
  const tMax = Math.max(samples[samples.length - 1].t, tMin + 1);
  const x = (t) => pad.l + ((t - tMin) / (tMax - tMin)) * iw;
  const y = (v) => pad.t + ih - (v / maxY) * ih;

  // grid + y labels
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    svg.append(el('line', { x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v), class: 'grid' }));
    const lab = el('text', { x: pad.l - 8, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' });
    lab.textContent = Math.round(v);
    svg.append(lab);
  }
  // x labels
  const steps = Math.min(6, samples.length);
  for (let i = 0; i < steps; i++) {
    const t = tMin + ((tMax - tMin) / Math.max(1, steps - 1)) * i;
    const lab = el('text', { x: x(t), y: height - 6, class: 'axis', 'text-anchor': 'middle' });
    lab.textContent = Math.round(t) + 's';
    svg.append(lab);
  }

  const path = (key) =>
    samples.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s[key]).toFixed(1)}`).join(' ');

  // soft area under wpm
  const area = `${path('wpm')} L${x(samples[samples.length - 1].t)} ${y(0)} L${x(samples[0].t)} ${y(0)} Z`;
  svg.append(el('path', { d: area, class: 'area' }));
  svg.append(el('path', { d: path('raw'), class: 'line raw' }));
  svg.append(el('path', { d: path('wpm'), class: 'line wpm' }));

  for (const s of samples) {
    if (s.errors > 0) {
      const c = el('circle', { cx: x(s.t), cy: y(0) - 8, r: 3 + Math.min(s.errors, 4), class: 'err' });
      svg.append(c);
    }
  }
  return svg;
}
