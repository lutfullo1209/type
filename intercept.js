// Intercept: canvas renderer + input for InterceptGame. Minimal line-art look, follows the theme.
import { h, cssVar } from '../dom.js';
import { load, save } from '../storage.js';
import { InterceptGame, FIELD, CORE } from './intercept-logic.js';
import { settings } from '../settings.js';
import { playKey, playError, playDone, unlock } from '../sound.js';

export function mountIntercept(outlet) {
  const game = new InterceptGame();
  let state = 'ready'; // ready | playing | over
  let raf, last = 0, scale = 1, dpr = 1;
  const particles = [];
  const rings = [];
  const lasers = [];
  let flash = 0;
  let banner = null; // {text, t}
  const best = () => load('intercept-best', 0);

  const canvas = h('canvas', { class: 'game-canvas' });
  const ctx = canvas.getContext('2d');
  const hud = h('div', { class: 'hud' });
  const overlay = h('div', { class: 'overlay' });
  const wrap = h('div', { class: 'game-wrap glass' }, canvas, hud, overlay);
  wrap.game = game; // handy for debugging in the console: $('.game-wrap').game
  outlet.append(
    h(
      'div',
      { class: 'game-page' },
      h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '< games'), h('div', {}, h('div', { class: 'eyebrow' }, 'solo'), h('h2', {}, 'Intercept'))),
      wrap,
      h('p', { class: 'muted game-help' }, 'Words drift toward your core. Start typing a word to lock on, finish it to destroy it. Esc releases the lock.'),
    ),
  );

  function resize() {
    const r = wrap.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(r.width * dpr);
    canvas.height = Math.floor(r.width * (FIELD.h / FIELD.w) * dpr);
    canvas.style.height = `${r.width * (FIELD.h / FIELD.w)}px`;
    scale = canvas.width / FIELD.w;
  }

  // ---------- overlays / hud
  function showOverlay(kind) {
    overlay.className = 'overlay show';
    if (kind === 'ready') {
      overlay.replaceChildren(
        h('h3', {}, 'Ready?'),
        h('p', { class: 'muted' }, best() ? `best score ${best()}` : 'defend the core'),
        h('button', { class: 'btn primary', onclick: start }, 'press any key to start'),
      );
    } else {
      const isBest = game.score > best();
      if (isBest) save('intercept-best', game.score);
      overlay.replaceChildren(
        h('h3', {}, 'Core lost'),
        h('div', { class: 'result-grid', style: { justifyContent: 'center', borderTop: 0, marginTop: 0 } },
          stat('score', game.score), stat('wave', game.wave), stat('wpm', Math.round(game.wpm())), stat('accuracy', Math.round(game.accuracy()) + '%'), stat('best combo', game.bestCombo)),
        isBest ? h('p', { class: 'pb' }, 'new best score') : h('p', { class: 'muted' }, `best ${best()}`),
        h('button', { class: 'btn primary', onclick: start }, 'play again  (enter)'),
      );
    }
  }

  const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));

  function paintHud() {
    // (replaceChildren would print a literal "null", so only pass real nodes)
    hud.replaceChildren(
      ...[
        h('span', { class: 'big' }, game.score),
        h('span', {}, `wave ${game.wave}`),
        game.combo > 2 ? h('span', { class: 'combo' }, `x${game.combo}`) : null,
        h('span', { class: 'lives' }, Array.from({ length: 6 }, (_, i) => h('i', { class: i < game.lives ? 'on' : '' }))),
      ].filter(Boolean),
    );
  }

  function start() {
    game.reset();
    state = 'playing';
    overlay.className = 'overlay';
    overlay.replaceChildren();
    particles.length = rings.length = lasers.length = 0;
    banner = { text: 'wave 1', t: 1.6 };
    last = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  // ---------- effects
  function burst(x, y, n = 18) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 160;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.4, max: 1 });
    }
    rings.push({ x, y, r: 6, life: 0.5 });
  }

  function handleEvents() {
    for (const ev of game.drainEvents()) {
      if (ev.type === 'shot') {
        lasers.push({ x: ev.x, y: ev.y, life: 0.12 });
        playKey();
      } else if (ev.type === 'kill') {
        burst(ev.x, ev.y);
        playDone();
      } else if (ev.type === 'miss') {
        playError();
        flash = 0.25;
      } else if (ev.type === 'leak') {
        burst(ev.x, ev.y, 26);
        flash = 0.6;
        playError();
      } else if (ev.type === 'wave') banner = { text: `wave ${ev.wave}`, t: 1.6 };
      else if (ev.type === 'clear') banner = { text: 'wave cleared', t: 1.6 };
      else if (ev.type === 'over') {
        state = 'over';
        setTimeout(() => state === 'over' && showOverlay('over'), 600);
      }
    }
  }

  // ---------- drawing
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === 'playing') game.update(dt);
    handleEvents();
    draw(dt);
    paintHud();
    if (state !== 'ready') raf = requestAnimationFrame(frame);
  }

  function draw(dt) {
    const main = cssVar('--main') || '#6ff2d1';
    const text = cssVar('--text') || '#fff';
    const sub = cssVar('--sub') || '#667';
    const err = cssVar('--error') || '#f55';
    const font = cssVar('--font-typing') || 'monospace';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // faint orbit rings around the core
    ctx.lineWidth = 1;
    ctx.strokeStyle = sub;
    for (let i = 1; i <= 4; i++) {
      ctx.globalAlpha = 0.16 / i;
      ctx.beginPath();
      ctx.arc(CORE.x, CORE.y, CORE.r + i * 120, Math.PI, 0);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // core
    const pulse = 1 + Math.sin(performance.now() / 500) * 0.04;
    ctx.strokeStyle = main;
    ctx.lineWidth = 2;
    ctx.shadowColor = main;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(CORE.x, CORE.y, CORE.r * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CORE.x, CORE.y, CORE.r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = main;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;

    // laser from the core to the locked target
    if (game.target) {
      const t = game.target;
      ctx.strokeStyle = main;
      ctx.globalAlpha = 0.25;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(CORE.x, CORE.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    for (const l of lasers) {
      ctx.strokeStyle = main;
      ctx.lineWidth = 3;
      ctx.globalAlpha = Math.max(0, l.life / 0.12);
      ctx.beginPath();
      ctx.moveTo(CORE.x, CORE.y);
      ctx.lineTo(l.x, l.y);
      ctx.stroke();
      l.life -= dt;
    }
    ctx.globalAlpha = 1;
    for (let i = lasers.length - 1; i >= 0; i--) if (lasers[i].life <= 0) lasers.splice(i, 1);

    // enemies: a small diamond and its word
    ctx.font = `500 26px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of game.enemies) {
      const locked = e === game.target;
      ctx.strokeStyle = locked ? main : sub;
      ctx.lineWidth = locked ? 2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 11);
      ctx.lineTo(e.x + 9, e.y);
      ctx.lineTo(e.x, e.y + 11);
      ctx.lineTo(e.x - 9, e.y);
      ctx.closePath();
      ctx.stroke();

      const done = e.word.slice(0, e.typed);
      const rest = e.word.slice(e.typed);
      const w = ctx.measureText(e.word).width;
      const ty = e.y - 34;
      // soft plate behind the word so it stays readable over anything
      ctx.fillStyle = cssVar('--bg') || '#000';
      ctx.globalAlpha = 0.72;
      ctx.fillRect(e.x - w / 2 - 8, ty - 17, w + 16, 34);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
      ctx.fillStyle = main;
      ctx.fillText(done, e.x - w / 2, ty);
      ctx.fillStyle = locked ? text : sub;
      ctx.fillText(rest, e.x - w / 2 + ctx.measureText(done).width, ty);
      ctx.textAlign = 'center';
    }

    // particles + rings
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = main;
      ctx.fillRect(p.x, p.y, 3, 3);
    }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
    for (const r of rings) {
      r.r += 140 * dt;
      r.life -= dt;
      ctx.globalAlpha = Math.max(0, r.life * 2);
      ctx.strokeStyle = main;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = rings.length - 1; i >= 0; i--) if (rings[i].life <= 0) rings.splice(i, 1);
    ctx.globalAlpha = 1;

    // red edge flash on mistakes and hits
    if (flash > 0) {
      const g = ctx.createRadialGradient(FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.3, FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.9);
      g.addColorStop(0, 'transparent');
      g.addColorStop(1, err);
      ctx.globalAlpha = flash * 0.5;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, FIELD.w, FIELD.h);
      ctx.globalAlpha = 1;
      flash -= dt * 1.6;
    }

    if (banner && banner.t > 0) {
      ctx.globalAlpha = Math.min(1, banner.t);
      ctx.fillStyle = text;
      ctx.font = `300 54px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText(banner.text, FIELD.w / 2, FIELD.h * 0.36);
      ctx.globalAlpha = 1;
      banner.t -= dt;
    }
  }

  // ---------- input
  function onKey(e) {
    if (!wrap.isConnected) return;
    if (document.getElementById('drawer').classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state === 'ready' && (e.key.length === 1 || e.key === 'Enter')) {
      e.preventDefault();
      unlock();
      start();
      return;
    }
    if (state === 'over' && e.key === 'Enter') {
      start();
      return;
    }
    if (state !== 'playing') return;
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation(); // Esc releases the lock here instead of opening settings
      game.release();
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      game.input(e.key);
    }
  }

  const onVisibility = () => {
    last = performance.now(); // don't let a background tab dump a huge dt into the game
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  resize();
  showOverlay('ready');
  draw(0);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
