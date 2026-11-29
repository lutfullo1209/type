// Race room state. Pure logic: the host owns one RaceState, everyone else renders snapshots of it.

export const MAX_PLAYERS = 8;
export const COLORS = ['#6ff2d1', '#ff7a90', '#ffd27a', '#6aa8ff', '#c28bff', '#ff9a4d', '#7dffa8', '#ff8ae0'];

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion

export function makeCode(rng = Math.random, len = 5) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return s;
}

/** Normalise what a user typed into a room code. */
export function cleanCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .slice(0, 5);
}

export function cleanName(raw, fallback = 'player') {
  const n = String(raw || '').replace(/[<>&"']/g, '').trim().slice(0, 14);
  return n || fallback;
}

export class RaceState {
  constructor() {
    this.players = new Map();
    this.phase = 'lobby'; // lobby | countdown | racing | results
    this.words = [];
    this.startedAt = null;
    this.finishedCount = 0;
    this.settings = { mode: 'words', count: 25 };
  }

  addPlayer(id, name, { host = false } = {}) {
    if (this.players.has(id)) return this.players.get(id);
    if (this.players.size >= MAX_PLAYERS) return null;
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[this.players.size % COLORS.length];
    const p = { id, name: cleanName(name, `player ${this.players.size + 1}`), color, host, progress: 0, wpm: 0, acc: 100, finished: false, time: 0, place: 0, connected: true };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'results') this.players.delete(id);
    else p.connected = false; // keep their lane during a race
  }

  rename(id, name) {
    const p = this.players.get(id);
    if (p) p.name = cleanName(name, p.name);
  }

  /** Lobby -> countdown. Resets every player's progress. */
  start(words) {
    this.words = words;
    this.phase = 'countdown';
    this.finishedCount = 0;
    for (const p of this.players.values()) Object.assign(p, { progress: 0, wpm: 0, acc: 100, finished: false, time: 0, place: 0 });
  }

  begin(now = Date.now()) {
    this.phase = 'racing';
    this.startedAt = now;
  }

  /** A player's progress report. progress is 0..1. Returns true if this report finished them. */
  report(id, { progress, wpm, acc, done, time }) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'racing' || p.finished) return false;
    p.progress = Math.max(p.progress, Math.min(1, Number(progress) || 0));
    p.wpm = Math.max(0, Number(wpm) || 0);
    p.acc = Math.min(100, Math.max(0, Number(acc) || 0));
    if (done || p.progress >= 1) {
      p.finished = true;
      p.progress = 1;
      p.time = Number(time) || (this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0);
      p.place = ++this.finishedCount;
      return true;
    }
    return false;
  }

  allDone() {
    const active = [...this.players.values()].filter((p) => p.connected);
    return active.length > 0 && active.every((p) => p.finished);
  }

  endRace() {
    this.phase = 'results';
  }

  backToLobby() {
    this.phase = 'lobby';
    for (const [id, p] of this.players) if (!p.connected) this.players.delete(id);
  }

  /** Plain-object snapshot that is safe to send over the wire. */
  snapshot() {
    return {
      phase: this.phase,
      settings: this.settings,
      players: [...this.players.values()].map((p) => ({ ...p })),
    };
  }

  /** Results order: finishers by place, then the rest by progress. */
  ranking() {
    return [...this.players.values()].sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }
}
