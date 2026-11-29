// The words + caret display, shared by the typing test and the race game.
import { h } from '../dom.js';
import { settings } from '../settings.js';

export function createSurface() {
  const wordsEl = h('div', { class: 'words' });
  const caret = h('div', { class: 'caret' });
  const inner = h('div', { class: 'words-inner' }, wordsEl, caret);
  const el = h('div', { class: 'stage', tabindex: '0' }, inner);
  let engine = null;
  let lineHeight = 0;

  const buildWord = (i) => {
    const w = engine.words[i];
    return h('div', { class: 'word', dataset: { i } }, [...w].map((c) => h('span', { class: 'l' }, c)));
  };

  return {
    el,
    focus: () => el.focus({ preventScroll: true }),

    /** Show a new engine's words and reset scroll. */
    load(e) {
      engine = e;
      lineHeight = 0;
      wordsEl.style.transform = '';
      caret.style.marginTop = '';
      wordsEl.replaceChildren(...engine.words.map((_, i) => buildWord(i)));
    },

    /** Append DOM for words the engine just received via addWords(). */
    appendWords(from) {
      for (let i = from; i < engine.words.length; i++) wordsEl.append(buildWord(i));
    },

    resetMetrics() {
      lineHeight = 0;
    },

    paintWord(i) {
      const node = wordsEl.children[i];
      if (!node) return;
      const target = engine.words[i];
      const typed = engine.inputs[i];
      node.querySelectorAll('.extra').forEach((n) => n.remove());
      node.querySelectorAll('.l').forEach((el, c) => {
        el.className = 'l' + (c < typed.length ? (typed[c] === target[c] ? ' ok' : ' bad') : '');
      });
      for (let c = target.length; c < typed.length; c++) node.append(h('span', { class: 'l extra bad' }, typed[c]));
      node.classList.toggle('wrong', i < engine.index && typed !== target);
    },

    moveCaret() {
      const node = wordsEl.children[engine.index];
      if (!node) return;
      const typed = engine.current;
      const letters = node.children;
      const past = typed.length >= letters.length;
      const ref = letters[Math.min(typed.length, letters.length - 1)];
      const x = ref.offsetLeft + wordsEl.offsetLeft + (past ? ref.offsetWidth : 0);
      const y = ref.offsetTop + wordsEl.offsetTop;
      caret.style.height = ref.offsetHeight + 'px';
      caret.style.width =
        settings.caret === 'block' || settings.caret === 'outline'
          ? ref.offsetWidth + 'px'
          : Math.max(2, Math.round(ref.offsetHeight * 0.12)) + 'px';
      caret.style.transform = `translate(${x}px, ${y}px)`;

      // keep the active line in the middle row of three
      if (!lineHeight) lineHeight = wordsEl.children[0]?.offsetHeight || 40;
      const first = wordsEl.children[0].offsetTop;
      const line = Math.round((node.offsetTop - first) / lineHeight);
      const shift = Math.max(0, line - 1) * lineHeight;
      wordsEl.style.transform = `translateY(${-shift}px)`;
      caret.style.marginTop = `${-shift}px`;
    },
  };
}
