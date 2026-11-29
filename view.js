// The Monkeytype-style typing test screen.
import { h, $ } from '../dom.js';
import { settings, set, onChange } from '../settings.js';
import { TypingEngine } from './engine.js';
import { generateWords } from './words.js';
import { createSurface } from './surface.js';
import { lineChart } from './chart.js';
import { addResult, personalBest } from './history.js';
import { playKey, playError, playDone, unlock } from '../sound.js';

const TIMES = [15, 30, 60, 120];
const WORD_COUNTS = [10, 25, 50, 100];
const QUOTE_LENGTHS = ['short', 'medium', 'long'];

export function mountTyping(outlet) {
  let engine, timerId, sampleId, finishedAt = 0;
  const root = h('div', { class: 'typing' });
  outlet.append(root);

  const surface = createSurface();
  const stage = surface.el;
  const live = h('div', { class: 'live' });
  const focusHint = h('div', { class: 'focus-hint' }, 'click here or press any key to focus');
  const modebar = h('div', { class: 'modebar glass' });
  const result = h('div', { class: 'result' });

  root.append(modebar, live, h('div', { class: 'stage-wrap' }, stage, focusHint), h('div', { class: 'restart-row' }, restartBtn()), result);

  function restartBtn() {
    return h(
      'button',
      { class: 'icon-btn restart', title: 'Restart (Tab)', 'aria-label': 'Restart', onclick: () => newTest() },
      h('span', { html: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>' }),
    );
  }

  // ---------- mode bar ----------
  function pillRow(options, current, onPick, label = String) {
    return h(
      'div',
      { class: 'pill-row plain' },
      options.map((o) => h('button', { class: 'pill' + (o === current ? ' on' : ''), onclick: () => onPick(o) }, label(o))),
    );
  }

  function renderModebar() {
    const toggles = h(
      'div',
      { class: 'pill-row plain' },
      h('button', { class: 'pill' + (settings.punctuation ? ' on' : ''), onclick: () => { set('punctuation', !settings.punctuation); newTest(); } }, '@ punctuation'),
      h('button', { class: 'pill' + (settings.numbers ? ' on' : ''), onclick: () => { set('numbers', !settings.numbers); newTest(); } }, '# numbers'),
    );
    const mode = pillRow(['time', 'words', 'quote'], settings.mode, (m) => { set('mode', m); newTest(); });
    let amount;
    if (settings.mode === 'time') amount = pillRow(TIMES, settings.time, (v) => { set('time', v); newTest(); }, (v) => v + 's');
    else if (settings.mode === 'words') amount = pillRow(WORD_COUNTS, settings.words, (v) => { set('words', v); newTest(); });
    else amount = pillRow(QUOTE_LENGTHS, settings.quote, (v) => { set('quote', v); newTest(); });
    modebar.replaceChildren(
      ...(settings.mode === 'quote' ? [] : [toggles, h('span', { class: 'pill-sep' })]),
      mode,
      h('span', { class: 'pill-sep' }),
      amount,
    );
  }

  const label = () => (settings.mode === 'time' ? `time ${settings.time}` : settings.mode === 'words' ? `words ${settings.words}` : `quote ${settings.quote}`);

  // ---------- rendering ----------
  const paintWord = (i) => surface.paintWord(i);
  const moveCaret = () => surface.moveCaret();

  function paintLive() {
    const now = Date.now();
    const parts = [];
    if (settings.mode === 'time') {
      const left = Math.max(0, settings.time - engine.elapsed(now));
      parts.push(h('span', { class: 'big' }, Math.ceil(left)));
    } else {
      parts.push(h('span', { class: 'big' }, `${Math.min(engine.index + 1, engine.words.length)}/${engine.words.length}`));
    }
    // the first second is too noisy to show a meaningful speed
    if (settings.liveStats !== 'off' && engine.started && engine.elapsed(now) >= 1) {
      parts.push(h('span', {}, `${Math.round(engine.wpm(now))} wpm`));
      if (settings.liveStats === 'all') parts.push(h('span', {}, `${Math.round(engine.accuracy())}% acc`));
    }
    live.replaceChildren(...parts);
  }

  // ---------- lifecycle ----------
  function newTest() {
    clearInterval(timerId);
    clearInterval(sampleId);
    result.replaceChildren();
    root.classList.remove('done', 'running');
    const timed = settings.mode === 'time';
    const words = generateWords({
      mode: settings.mode,
      count: timed ? 120 : settings.mode === 'words' ? settings.words : 0,
      punctuation: settings.punctuation && settings.mode !== 'quote',
      numbers: settings.numbers && settings.mode !== 'quote',
      quote: settings.quote,
    });
    engine = new TypingEngine(words);
    surface.load(engine);
    renderModebar();
    paintLive();
    requestAnimationFrame(() => {
      moveCaret();
      focusStage();
    });
  }

  function startTimers() {
    root.classList.add('running');
    timerId = setInterval(() => {
      paintLive();
      if (settings.mode === 'time' && engine.elapsed() >= settings.time) finish();
    }, 100);
    sampleId = setInterval(() => engine.sample(), 250);
  }

  function finish() {
    if (finishedAt && Date.now() - finishedAt < 50) return;
    clearInterval(timerId);
    clearInterval(sampleId);
    const now = Date.now();
    if (!engine.finished) {
      // time mode: clamp the clock at the limit so wpm isn't inflated by a late tick
      engine.finish(engine.startTime + (settings.mode === 'time' ? settings.time * 1000 : now - engine.startTime));
    }
    finishedAt = Date.now();
    root.classList.remove('running');
    root.classList.add('done');
    playDone();
    showResult();
  }

  function showResult() {
    const s = engine.summary();
    const lbl = label();
    const prevBest = personalBest(lbl);
    const isPb = s.wpm > prevBest && s.wpm > 0;
    addResult({ label: lbl, wpm: +s.wpm.toFixed(1), raw: +s.raw.toFixed(1), acc: +s.accuracy.toFixed(1), time: +s.time.toFixed(1), consistency: engine.consistency() });
    const stat = (name, val, sub) => h('div', { class: 'stat' }, h('div', { class: 'k' }, name), h('div', { class: 'v' }, val), sub && h('div', { class: 'sub' }, sub));
    result.replaceChildren(
      h(
        'div',
        { class: 'result-card glass', dataset: { tilt: '' } },
        h(
          'div',
          { class: 'result-head' },
          stat('wpm', Math.round(s.wpm), isPb ? 'new personal best' : prevBest ? `best ${Math.round(prevBest)}` : ''),
          stat('accuracy', Math.round(s.accuracy) + '%'),
          h('div', { class: 'result-chart' }, lineChart(engine.samples)),
        ),
        h(
          'div',
          { class: 'result-grid' },
          stat('test', lbl),
          stat('raw', Math.round(s.raw)),
          stat('characters', `${s.correct}/${s.incorrect}/${s.extra}/${s.missed}`, 'correct / wrong / extra / missed'),
          stat('consistency', engine.consistency() + '%'),
          stat('time', Math.round(s.time) + 's'),
        ),
        h('div', { class: 'result-actions' }, h('button', { class: 'btn primary', onclick: () => newTest() }, 'next test  (tab)'), h('button', { class: 'btn', onclick: () => $('#open-settings').click() }, 'settings')),
      ),
    );
    result.firstChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const focusStage = () => surface.focus();

  // ---------- input ----------
  function onKey(e) {
    if (!root.isConnected) return;
    if ($('#drawer').classList.contains('open')) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      newTest();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Backspace' && !engine.finished) {
        e.preventDefault();
        engine.backspace({ word: true });
        paintWord(engine.index);
        moveCaret();
      }
      return;
    }
    if (engine.finished) {
      if (e.key === 'Enter') newTest();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      const before = engine.index;
      engine.backspace();
      paintWord(before);
      if (engine.index !== before) paintWord(engine.index);
      moveCaret();
      playKey();
      return;
    }
    if (e.key.length !== 1) return;
    e.preventDefault();
    unlock();
    const wasStarted = engine.started;
    const idx = engine.index;
    const res = engine.type(e.key);
    if (res === 'ignored') return;
    if (!wasStarted) startTimers();
    res === 'error' ? playError() : playKey();
    paintWord(idx);
    if (engine.index !== idx) paintWord(engine.index);
    // endless time mode: top up the word list before the user runs out
    if (settings.mode === 'time' && engine.words.length - engine.index < 40) {
      const more = generateWords({ mode: 'time', count: 60, punctuation: settings.punctuation, numbers: settings.numbers });
      const start = engine.words.length;
      engine.addWords(more);
      surface.appendWords(start);
    }
    moveCaret();
    paintLive();
    if (engine.finished) finish();
  }

  const onBlur = () => root.classList.add('blurred');
  const onFocus = () => root.classList.remove('blurred');
  stage.addEventListener('blur', onBlur);
  stage.addEventListener('focus', onFocus);
  stage.addEventListener('click', focusStage);
  focusHint.addEventListener('click', focusStage);
  window.addEventListener('keydown', onKey);
  const onResize = () => {
    surface.resetMetrics();
    moveCaret();
  };
  window.addEventListener('resize', onResize);
  // web fonts can change glyph widths after first paint
  document.fonts?.ready.then(() => root.isConnected && onResize());
  const off = onChange((key) => {
    if (['fontSize', 'font', 'caret'].includes(key)) {
      surface.resetMetrics();
      requestAnimationFrame(moveCaret);
    }
  });

  newTest();

  return {
    destroy() {
      clearInterval(timerId);
      clearInterval(sampleId);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      off();
    },
  };
}
