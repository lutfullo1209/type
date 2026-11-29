// Intercept: game rules with no DOM or canvas, so it can be unit-tested.
// Words drift toward your core. Type a word to lock on and destroy it.
// Tuned to be gentler than a typical arcade typing shooter: slow drift, few enemies, generous lives.
import { COMMON } from '../typing/words.js';

export const FIELD = { w: 1000, h: 640 };
export const CORE = { x: FIELD.w / 2, y: FIELD.h - 54, r: 34 };

const START_LIVES = 6;

export class InterceptGame {
  /** @param {{rng?: () => number, words?: string[]}} opts */
  constructor({ rng = Math.random, words = COMMON } = {}) {
    this.rng = rng;
    this.pool = words.filter((w) => /^[a-z]+$/.test(w));
    this.reset();
  }

  reset() {
    this.enemies = [];
    this.target = null;
    this.score = 0;
    this.lives = START_LIVES;
    this.wave = 1;
    this.combo = 0;
    this.bestCombo = 0;
    this.keys = 0;
    this.errors = 0;
    this.kills = 0;
    this.time = 0;
    this.typedChars = 0;
    this.spawned = 0;
    this.spawnTimer = 1;
    this.breakTimer = 0;
    this.over = false;
    this.nextId = 1;
    this.events = []; // drained by the renderer: {type, ...}
  }

  // ----- wave tuning
  waveSize() {
    return 5 + this.wave * 2;
  }
  spawnGap() {
    return Math.max(1.5, 3.4 - this.wave * 0.18);
  }
  speed() {
    return 16 + this.wave * 2.6; // px/s in field units; the core is ~550px away
  }
  wordLength() {
    const min = 3 + Math.floor((this.wave - 1) / 3);
    return [Math.min(min, 6), Math.min(min + 2, 9)];
  }

  pickWord() {
    const [lo, hi] = this.wordLength();
    const taken = new Set(this.enemies.map((e) => e.word[0]));
    const ok = this.pool.filter((w) => w.length >= lo && w.length <= hi && !taken.has(w[0]));
    const src = ok.length ? ok : this.pool.filter((w) => !taken.has(w[0]));
    if (!src.length) return null; // 26 letters all in play - wait
    return src[Math.floor(this.rng() * src.length)];
  }

  spawn() {
    const word = this.pickWord();
    if (!word) return false;
    const x = 90 + this.rng() * (FIELD.w - 180);
    this.enemies.push({ id: this.nextId++, word, typed: 0, x, y: -20, spd: this.speed() * (0.85 + this.rng() * 0.3) });
    this.spawned++;
    return true;
  }

  update(dt) {
    if (this.over) return;
    this.time += dt;

    if (this.breakTimer > 0) {
      this.breakTimer -= dt;
      if (this.breakTimer <= 0) {
        this.wave++;
        this.spawned = 0;
        this.spawnTimer = 0.6;
        this.events.push({ type: 'wave', wave: this.wave });
      }
    } else if (this.spawned < this.waveSize()) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.spawn()) this.spawnTimer = this.spawnGap();
      else if (this.spawnTimer <= 0) this.spawnTimer = 0.3;
    } else if (this.enemies.length === 0) {
      this.breakTimer = 2.4;
      this.lives = Math.min(START_LIVES, this.lives + 1); // small reward for clearing a wave
      this.events.push({ type: 'clear', wave: this.wave });
    }

    for (const e of this.enemies) {
      // glide straight at the core
      const dx = CORE.x - e.x;
      const dy = CORE.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.x += (dx / d) * e.spd * dt;
      e.y += (dy / d) * e.spd * dt;
      e.dist = Math.hypot(CORE.x - e.x, CORE.y - e.y);
    }

    for (const e of this.enemies.slice()) {
      if (e.dist <= CORE.r + 8) {
        this.removeEnemy(e);
        this.lives--;
        this.combo = 0;
        this.events.push({ type: 'leak', x: e.x, y: e.y });
        if (this.lives <= 0) {
          this.over = true;
          this.events.push({ type: 'over' });
          return;
        }
      }
    }
  }

  removeEnemy(e) {
    this.enemies = this.enemies.filter((x) => x !== e);
    if (this.target === e) this.target = null;
  }

  /** Release the current lock (Escape / Tab). */
  release() {
    this.target = null;
  }

  /** @returns {'lock'|'hit'|'kill'|'miss'|'ignored'} */
  input(ch) {
    if (this.over) return 'ignored';
    ch = ch.toLowerCase();
    if (!/^[a-z]$/.test(ch)) return 'ignored';
    this.keys++;

    if (!this.target) {
      // lock the closest enemy that starts with this letter
      const cands = this.enemies.filter((e) => e.word[0] === ch);
      if (!cands.length) {
        this.errors++;
        this.combo = 0;
        this.events.push({ type: 'miss' });
        return 'miss';
      }
      cands.sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
      this.target = cands[0];
    }

    const t = this.target;
    if (t.word[t.typed] !== ch) {
      this.errors++;
      this.combo = 0;
      this.events.push({ type: 'miss' });
      return 'miss';
    }

    const first = t.typed === 0;
    t.typed++;
    this.typedChars++;
    this.events.push({ type: 'shot', x: t.x, y: t.y });

    if (t.typed >= t.word.length) {
      this.kills++;
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.score += Math.round(t.word.length * 10 * (1 + Math.min(this.combo, 20) * 0.05));
      this.events.push({ type: 'kill', x: t.x, y: t.y, word: t.word });
      this.removeEnemy(t);
      return 'kill';
    }
    return first ? 'lock' : 'hit';
  }

  accuracy() {
    return this.keys ? ((this.keys - this.errors) / this.keys) * 100 : 100;
  }

  wpm() {
    return this.time > 3 ? (this.typedChars / 5) / (this.time / 60) : 0;
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
