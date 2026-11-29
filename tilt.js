// Subtle 3D parallax tilt on any element with [data-tilt]. Delegated, so it works for dynamic content.
import { settings } from './settings.js';

const MAX = 6; // degrees

export function initTilt() {
  document.addEventListener('pointermove', (e) => {
    if (!settings.tilt) return;
    const el = e.target.closest?.('[data-tilt]');
    document.querySelectorAll('[data-tilt].tilting').forEach((n) => {
      if (n !== el) reset(n);
    });
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.classList.add('tilting');
    el.style.transform = `perspective(900px) rotateX(${(-py * MAX).toFixed(2)}deg) rotateY(${(px * MAX).toFixed(2)}deg) translateZ(0)`;
  });
  document.addEventListener('pointerleave', () => {
    document.querySelectorAll('[data-tilt].tilting').forEach(reset);
  });
}

function reset(el) {
  el.classList.remove('tilting');
  el.style.transform = '';
}
