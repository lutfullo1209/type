// Key sounds are synthesised with WebAudio, so there are no audio files to ship.
import { settings } from './settings.js';

let ctx = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function blip({ freq, dur = 0.04, type = 'square', gain = 0.12, slide = 0 }) {
  if (settings.sound === 'off') return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  const vol = gain * settings.volume;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.01);
}

const PROFILES = {
  click: () => blip({ freq: 1800 + Math.random() * 300, dur: 0.025, type: 'square', gain: 0.08 }),
  soft: () => blip({ freq: 420 + Math.random() * 80, dur: 0.07, type: 'sine', gain: 0.2 }),
  typewriter: () => {
    blip({ freq: 150, dur: 0.05, type: 'sawtooth', gain: 0.12, slide: -60 });
    blip({ freq: 2400, dur: 0.015, type: 'square', gain: 0.05 });
  },
  beep: () => blip({ freq: 660 + Math.random() * 120, dur: 0.06, type: 'triangle', gain: 0.18 }),
};

export function playKey() {
  PROFILES[settings.sound]?.();
}

export function playError() {
  blip({ freq: 140, dur: 0.09, type: 'sawtooth', gain: 0.14, slide: -40 });
}

export function playDone() {
  if (settings.sound === 'off') return;
  [523, 659, 784].forEach((f, i) => setTimeout(() => blip({ freq: f, dur: 0.14, type: 'sine', gain: 0.2 }), i * 90));
}

/** Call from a user gesture so browsers allow audio. */
export function unlock() {
  audio();
}
