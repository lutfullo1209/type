// Pure typing logic (no DOM) so it can be unit-tested with `npm test`.
// Model is word based, like Monkeytype: you type a word, press space to commit it.

export const MAX_EXTRA = 10; // extra letters allowed past the end of a word

export class TypingEngine {
  /** @param {string[]} words */
  constructor(words) {
    this.words = words;
    this.inputs = words.map(() => ''); // what the user typed for each word
    this.index = 0; // current word
    this.startTime = null;
    this.endTime = null;
    this.keystrokes = 0; // every printable key pressed
    this.errors = 0; // keystrokes that were wrong at the time
    this.correctKeys = 0;
    this.samples = []; // per-second {t, wpm, raw, errors}
    this._errorsAtLastSample = 0;
    this.finished = false;
  }

  /** Append more words (used by endless time mode). */
  addWords(more) {
    for (const w of more) {
      this.words.push(w);
      this.inputs.push('');
    }
  }

  get current() {
    return this.inputs[this.index];
  }

  get started() {
    return this.startTime !== null;
  }

  /** Type one printable character. Returns 'ok' | 'error' | 'ignored'. */
  type(ch, now = Date.now()) {
    if (this.finished) return 'ignored';
    if (ch === ' ') return this.space(now);
    if (this.current.length >= this.words[this.index].length + MAX_EXTRA) return 'ignored';
    this._start(now);
    const pos = this.current.length;
    const ok = this.words[this.index][pos] === ch;
    this.inputs[this.index] += ch;
    this.keystrokes++;
    if (ok) this.correctKeys++;
    else this.errors++;
    // last word typed correctly -> done (no trailing space needed)
    if (this.index === this.words.length - 1 && this.current === this.words[this.index]) {
      this.finish(now);
    }
    return ok ? 'ok' : 'error';
  }

  space(now = Date.now()) {
    if (this.finished || this.current.length === 0) return 'ignored';
    this._start(now);
    const word = this.words[this.index];
    const correct = this.current === word;
    this.keystrokes++;
    if (correct) this.correctKeys++;
    else this.errors++;
    if (this.index === this.words.length - 1) {
      this.finish(now);
      return correct ? 'ok' : 'error';
    }
    this.index++;
    return correct ? 'ok' : 'error';
  }

  backspace({ word = false } = {}) {
    if (this.finished) return;
    if (this.current.length === 0) {
      // step back into the previous word only if it was wrong (Monkeytype behaviour)
      if (this.index > 0 && this.inputs[this.index - 1] !== this.words[this.index - 1]) {
        this.index--;
      }
      return;
    }
    this.inputs[this.index] = word ? '' : this.current.slice(0, -1);
  }

  _start(now) {
    if (this.startTime === null) this.startTime = now;
  }

  finish(now = Date.now()) {
    if (this.finished) return;
    this.finished = true;
    this.endTime = now;
    this.sample(now, true);
  }

  elapsed(now = Date.now()) {
    if (this.startTime === null) return 0;
    return ((this.endTime ?? now) - this.startTime) / 1000;
  }

  /** Characters that count toward WPM: fully correct words (+ their spaces) and the current word's correct letters. */
  correctChars() {
    let n = 0;
    for (let i = 0; i < this.index; i++) {
      if (this.inputs[i] === this.words[i]) n += this.words[i].length + 1;
    }
    const cur = this.inputs[this.index];
    const target = this.words[this.index];
    if (this.finished) {
      // a finished test only credits the last word if it was typed exactly
      if (cur === target) n += target.length;
    } else {
      for (let i = 0; i < cur.length; i++) if (cur[i] === target[i]) n++;
    }
    return n;
  }

  /** Every typed character that sits inside a committed/current word, right or wrong. */
  typedChars() {
    let n = 0;
    for (let i = 0; i < this.index; i++) n += this.inputs[i].length + 1;
    n += this.inputs[this.index].length;
    return n;
  }

  wpm(now = Date.now()) {
    const s = this.elapsed(now);
    return s > 0 ? (this.correctChars() / 5) / (s / 60) : 0;
  }

  raw(now = Date.now()) {
    const s = this.elapsed(now);
    return s > 0 ? (this.typedChars() / 5) / (s / 60) : 0;
  }

  accuracy() {
    return this.keystrokes ? (this.correctKeys / this.keystrokes) * 100 : 100;
  }

  /** Record a data point for the result chart. */
  sample(now = Date.now(), force = false) {
    if (this.startTime === null) return;
    const t = Math.max(1, Math.round(this.elapsed(now)));
    const last = this.samples[this.samples.length - 1];
    if (last && last.t === t && !force) return;
    const point = {
      t,
      wpm: this.wpm(now),
      raw: this.raw(now),
      errors: this.errors - this._errorsAtLastSample,
    };
    this._errorsAtLastSample = this.errors;
    if (last && last.t === t) this.samples[this.samples.length - 1] = point;
    else this.samples.push(point);
  }

  /** Breakdown used on the result screen. */
  summary(now = Date.now()) {
    let correct = 0,
      incorrect = 0,
      extra = 0,
      missed = 0;
    const upto = this.finished ? this.index : this.index - 1;
    for (let i = 0; i <= this.index; i++) {
      const w = this.words[i];
      const inp = this.inputs[i];
      if (i > upto && inp.length === 0) continue;
      for (let c = 0; c < Math.max(w.length, inp.length); c++) {
        if (c >= inp.length) {
          if (i < this.index) missed++;
        } else if (c >= w.length) extra++;
        else if (inp[c] === w[c]) correct++;
        else incorrect++;
      }
    }
    return {
      wpm: this.wpm(now),
      raw: this.raw(now),
      accuracy: this.accuracy(),
      time: this.elapsed(now),
      correct,
      incorrect,
      extra,
      missed,
    };
  }

  /** Consistency 0-100 from the spread of per-second raw speeds. */
  consistency() {
    const v = this.samples.map((s) => s.raw).filter((n) => n > 0);
    if (v.length < 2) return 100;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
    const cv = mean ? sd / mean : 0;
    return Math.max(0, Math.round((1 - cv) * 100));
  }
}
