// Animated background: a slow perspective grid or floating particles. Follows the theme colours.
import { settings, onChange } from './settings.js';
import { cssVar } from './dom.js';

let canvas, ctx, w, h, raf, t = 0;
let particles = [];
let mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

export function initBackground() {
  canvas = document.getElementById('bg');
  ctx = canvas.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', (e) => {
    mouse.tx = e.clientX / window.innerWidth;
    mouse.ty = e.clientY / window.innerHeight;
  });
  onChange((key) => {
    if (key === 'background') start();
  });
  start();
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  w = canvas.width = Math.floor(window.innerWidth * dpr);
  h = canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  particles = Array.from({ length: 70 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    z: Math.random() * 0.8 + 0.2,
    r: Math.random() * 1.6 + 0.4,
  }));
}

function start() {
  cancelAnimationFrame(raf);
  if (settings.background === 'off') {
    ctx.clearRect(0, 0, w, h);
    return;
  }
  loop();
}

function loop() {
  t += 0.004;
  mouse.x += (mouse.tx - mouse.x) * 0.04;
  mouse.y += (mouse.ty - mouse.y) * 0.04;
  ctx.clearRect(0, 0, w, h);
  if (settings.background === 'grid') drawGrid();
  else drawParticles();
  raf = requestAnimationFrame(loop);
}

function drawGrid() {
  const main = cssVar('--main') || '#6ff2d1';
  const horizon = h * (0.46 + (mouse.y - 0.5) * 0.06);
  const cx = w * (0.5 + (mouse.x - 0.5) * 0.12);
  ctx.save();
  ctx.lineWidth = Math.max(1, w / 1400);
  ctx.strokeStyle = main;

  // vertical lines converge toward the vanishing point
  ctx.globalAlpha = 0.1;
  const cols = 22;
  for (let i = -cols; i <= cols; i++) {
    const x = cx + i * (w / cols) * 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + i * 6, horizon);
    ctx.lineTo(x * 1.0 + (x - cx) * 1.5, h);
    ctx.stroke();
  }

  // horizontal lines scroll toward the viewer
  for (let i = 0; i < 16; i++) {
    const p = ((i + (t * 6) % 1) / 16) ** 2.4;
    const y = horizon + p * (h - horizon);
    ctx.globalAlpha = 0.04 + p * 0.14;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // soft glow at the horizon
  const g = ctx.createRadialGradient(cx, horizon, 0, cx, horizon, w * 0.5);
  g.addColorStop(0, main);
  g.addColorStop(1, 'transparent');
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawParticles() {
  const main = cssVar('--main') || '#6ff2d1';
  ctx.save();
  ctx.fillStyle = main;
  for (const p of particles) {
    p.y -= 0.25 * p.z;
    p.x += Math.sin(t * 3 + p.y * 0.004) * 0.15;
    if (p.y < -10) {
      p.y = h + 10;
      p.x = Math.random() * w;
    }
    const px = p.x + (mouse.x - 0.5) * 60 * p.z;
    const py = p.y + (mouse.y - 0.5) * 60 * p.z;
    ctx.globalAlpha = 0.12 + p.z * 0.35;
    ctx.beginPath();
    ctx.arc(px, py, p.r * p.z * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
