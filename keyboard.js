// QWERTY layout, finger assignment and helpers for the on-screen keyboard.
import { h } from '../dom.js';

// Each row: [normal chars, shifted chars]. Finger ids: 0-3 left pinky->index, 4-7 right index->pinky, 8 thumb.
export const ROWS = [
  { keys: '`1234567890-=', shift: '~!@#$%^&*()_+', fingers: [0, 0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7] },
  { keys: 'qwertyuiop[]\\', shift: 'QWERTYUIOP{}|', fingers: [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7, 7], indent: 0.5 },
  { keys: "asdfghjkl;'", shift: 'ASDFGHJKL:"', fingers: [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7], indent: 0.85 },
  { keys: 'zxcvbnm,./', shift: 'ZXCVBNM<>?', fingers: [0, 1, 2, 3, 3, 4, 4, 5, 6, 7], indent: 1.3 },
];

export const FINGER_NAMES = [
  'left pinky',
  'left ring',
  'left middle',
  'left index',
  'right index',
  'right middle',
  'right ring',
  'right pinky',
  'thumb',
];

const byChar = new Map();
ROWS.forEach((row, r) => {
  [...row.keys].forEach((c, i) => byChar.set(c, { r, i, finger: row.fingers[i], shifted: false }));
  [...row.shift].forEach((c, i) => byChar.set(c, { r, i, finger: row.fingers[i], shifted: true }));
});

/** Info about the key that produces a character, or null (space has its own handling). */
export function keyInfo(ch) {
  if (ch === ' ') return { space: true, finger: 8, shifted: false };
  return byChar.get(ch) || null;
}

/** Which shift key to use: the one on the opposite hand to the typing finger. */
export function shiftSide(finger) {
  return finger <= 3 ? 'right' : 'left';
}

/** Builds the keyboard DOM. Returns {el, show(char), flashError(char)}. */
export function buildKeyboard() {
  const keyEls = new Map(); // base char -> element
  const rows = ROWS.map((row, r) => {
    const rowEl = h('div', { class: 'krow', style: { marginLeft: `${(row.indent || 0) * 2.2}em` } });
    [...row.keys].forEach((c, i) => {
      const el = h('div', { class: `key f${row.fingers[i]}`, dataset: { k: c } }, c.toUpperCase() === c ? c : c);
      // home-row bumps on F and J
      if (r === 2 && (c === 'f' || c === 'j')) el.classList.add('bump');
      keyEls.set(c, el);
      rowEl.append(el);
    });
    return rowEl;
  });

  const shiftL = h('div', { class: 'key wide shift f0', dataset: { k: 'shift-left' } }, 'shift');
  const shiftR = h('div', { class: 'key wide shift f7', dataset: { k: 'shift-right' } }, 'shift');
  const space = h('div', { class: 'key space f8', dataset: { k: ' ' } }, '');
  rows[3].prepend(shiftL);
  rows[3].append(shiftR);
  rows[3].style.marginLeft = '0';
  const spaceRow = h('div', { class: 'krow', style: { justifyContent: 'center' } }, space);

  const el = h('div', { class: 'keyboard' }, ...rows, spaceRow);
  let active = [];

  function clear() {
    active.forEach((n) => n.classList.remove('next', 'shift-next'));
    active = [];
  }

  return {
    el,
    /** Highlight the key(s) for the next character. */
    show(ch) {
      clear();
      if (!ch) return null;
      const info = keyInfo(ch);
      if (!info) return null;
      if (info.space) {
        space.classList.add('next');
        active.push(space);
        return info;
      }
      const base = ROWS[info.r].keys[info.i];
      const k = keyEls.get(base);
      k.classList.add('next');
      active.push(k);
      if (info.shifted) {
        const s = shiftSide(info.finger) === 'left' ? shiftL : shiftR;
        s.classList.add('shift-next');
        active.push(s);
      }
      return info;
    },
    flashError(ch) {
      const info = keyInfo(ch);
      const node = info ? (info.space ? space : keyEls.get(ROWS[info.r].keys[info.i])) : null;
      if (!node) return;
      node.classList.remove('err');
      void node.offsetWidth;
      node.classList.add('err');
    },
  };
}
