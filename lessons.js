// The touch-typing course: stages -> lessons, plus the drill generator.
// To add a lesson, add an entry to STAGES. Everything else (unlocking, stars, keyboard hints) is automatic.
import { COMMON } from '../typing/words.js';

const BONUS_WORDS = `ask add all dad fad gas has lad sad flag glad hall salad shall dash flash slash half fall hash gash lash sash jag lag sag hag gal jak ska alas flask glass stall skill spill still shall silk sill kill fill hill dill gill jill lid kid did aid ail fail hail jail mail nail pail rail sail tail wail flail
red led fed bed wed her per set let get met net pet wet yet jet vet ten hen men pen den fen eye ear era err ere tree three free flee reed seed feed deed need weed heed lee see tee fee knee
sir fir stir skit kit sit fit hit lit pit wit bit tip rip dip hip lip nip sip zip rip tie lie pie die vie
you your yours yo toy joy boy coy soy ploy pour tour sour four hour our out pout rout tout gout
mom mum man can fan ban pan ran tan van clan plan scan span than that this then they them there these those thus
cab cob cub crab club curb cube cute cut cat cot cap cop cup cap came come cove care core cure
ax box fox mix six fix wax tax lax next text exit exam excel exact
zoo zip zap zen zone zeal buzz fizz jazz fuzz size prize seize
nab nib nub bun ban bin bat bet bit bot but bag beg big bug bog bad bed bid bud bus buy bay boy`
  .split(/\s+/)
  .filter(Boolean);

const SENTENCES_BASIC = [
  'The sun is up and the day is new.',
  'Take a deep breath and start again.',
  'Small steps every day lead to big results.',
  'She sells sea shells by the sea shore.',
  'Look at the screen, not at your hands.',
  'Keep your fingers on the home row.',
  'A good typist is calm, steady and accurate.',
  'Practice a little every day and you will improve.',
];

const SENTENCES_PUNCT = [
  'Hello, my name is Sam. I like to type.',
  'Yes, we can. No, we should not. Maybe, but later.',
  'Wait, what is that? It is a bird! It is a plane!',
  "Don't stop now, you're doing great.",
  'She said, "Keep going." So I did.',
  "It's easy, isn't it? Well, it's getting easier.",
];

const SENTENCES_SPEED = [
  'The quick brown fox jumps over the lazy dog.',
  'Pack my box with five dozen liquor jugs.',
  'How vexingly quick daft zebras jump!',
  'Sphinx of black quartz, judge my vow.',
  'Jackdaws love my big sphinx of quartz.',
  'The five boxing wizards jump quickly.',
  'We promptly judged antique ivory buckles for the next prize.',
  'Typing fast is simply typing accurately, again and again.',
  'When the keyboard disappears, only the idea is left.',
  'Every expert was once a beginner who refused to quit.',
];

const SENTENCES_LONG = [
  'Learning to type without looking is a quiet kind of magic. At first every key is a small decision, but slowly your fingers begin to remember the map and your mind is free to think about the words.',
  'Speed is a side effect. Focus on rhythm, keep your hands relaxed and let each finger return to the home row after every stroke. Accuracy first, and the numbers will follow.',
];

/** Stages. `add` = new keys introduced (also the focus of the drill). `known` accumulates automatically. */
export const STAGES = [
  {
    id: 'home',
    title: 'Home row',
    blurb: 'Rest your fingers on A S D F and J K L ;. Feel the bumps on F and J - they are your anchors.',
    lessons: [
      { title: 'F and J', add: 'fj', kind: 'keys', tip: 'Left index on F, right index on J. Use your thumbs for the space bar.' },
      { title: 'D and K', add: 'dk', kind: 'keys', tip: 'Middle fingers: D on the left, K on the right.' },
      { title: 'S and L', add: 'sl', kind: 'keys', tip: 'Ring fingers take S and L. Keep the other fingers resting on their keys.' },
      { title: 'A and ;', add: 'a;', kind: 'keys', tip: 'Pinkies: A on the left, semicolon on the right.' },
      { title: 'G and H', add: 'gh', kind: 'keys', tip: 'Index fingers stretch one key inward. Come straight back to F and J after.' },
      { title: 'Home row words', add: '', kind: 'words', tip: 'Real words now. Stay slow and smooth.' },
    ],
  },
  {
    id: 'top',
    title: 'Top row',
    blurb: 'Reach up from the home row and come straight back down. Never move your whole hand.',
    lessons: [
      { title: 'E and I', add: 'ei', kind: 'keys', tip: 'Middle fingers reach up: E (left) and I (right).' },
      { title: 'R and U', add: 'ru', kind: 'keys', tip: 'Index fingers reach up: R (left) and U (right).' },
      { title: 'T and Y', add: 'ty', kind: 'keys', tip: 'Index fingers stretch up and inward for T and Y.' },
      { title: 'W and O', add: 'wo', kind: 'keys', tip: 'Ring fingers: W (left) and O (right).' },
      { title: 'Q and P', add: 'qp', kind: 'keys', tip: 'Pinkies reach the corners: Q (left) and P (right).' },
      { title: 'Top row words', add: '', kind: 'words', tip: 'Home row and top row together.' },
    ],
  },
  {
    id: 'bottom',
    title: 'Bottom row',
    blurb: 'Curl your fingers down. The bottom row is the hardest, so be patient.',
    lessons: [
      { title: 'V and M', add: 'vm', kind: 'keys', tip: 'Index fingers curl down: V (left) and M (right).' },
      { title: 'C and ,', add: 'c,', kind: 'keys', tip: 'Middle fingers: C and comma.' },
      { title: 'X and .', add: 'x.', kind: 'keys', tip: 'Ring fingers: X and period.' },
      { title: 'Z and /', add: 'z/', kind: 'keys', tip: 'Pinkies: Z and slash.' },
      { title: 'B and N', add: 'bn', kind: 'keys', tip: 'Index fingers stretch inward: B (left) and N (right).' },
      { title: 'All letters', add: '', kind: 'words', tip: 'The whole alphabet. You can now type any word.', length: 110 },
    ],
  },
  {
    id: 'caps',
    title: 'Capitals & punctuation',
    blurb: 'Hold Shift with the pinky on the opposite hand to the letter you are capitalising.',
    lessons: [
      { title: 'Shift and capitals', kind: 'caps', letters: true, tip: 'Opposite-hand rule: left letters use the right Shift, right letters use the left Shift.' },
      { title: 'Sentences', kind: 'text', sentences: SENTENCES_BASIC, tip: 'Capital at the start, full stop at the end.' },
      { title: 'Commas and questions', kind: 'text', sentences: SENTENCES_PUNCT, add: ",.?!", tip: 'Question and exclamation marks need Shift too.' },
      { title: 'Apostrophe and quotes', kind: 'text', sentences: SENTENCES_PUNCT.slice(3), add: `'"`, tip: 'The apostrophe sits next to the semicolon, under your right pinky.' },
    ],
  },
  {
    id: 'numbers',
    title: 'Numbers',
    blurb: 'Same rule: reach up, strike, return. Index fingers take two columns each.',
    lessons: [
      { title: '1 2 3 4 5', add: '12345', kind: 'keys', letters: true, tip: 'Left hand: pinky 1, ring 2, middle 3, index 4 and 5.' },
      { title: '6 7 8 9 0', add: '67890', kind: 'keys', letters: true, tip: 'Right hand: index 6 and 7, middle 8, ring 9, pinky 0.' },
      { title: 'Number mix', add: '', kind: 'keys', letters: true, digitsOnly: true, tip: 'All ten digits. Great for passwords, phone numbers and spreadsheets.', length: 100 },
      { title: 'Numbers in words', add: '', kind: 'mixed', tip: 'Letters and numbers together.' },
    ],
  },
  {
    id: 'symbols',
    title: 'Symbols',
    blurb: 'Handy for writing, coding and everyday messages.',
    lessons: [
      { title: '- _ = +', add: '-_=+', kind: 'keys', letters: true, tip: 'Right pinky reaches the top-right corner.' },
      { title: '( ) [ ] { }', add: '()[]{}', kind: 'keys', letters: true, tip: 'Brackets live under the right ring and pinky fingers.' },
      { title: '@ # $ % & *', add: '@#$%&*', kind: 'keys', letters: true, tip: 'Number-row symbols: hold Shift, reach up, return.' },
    ],
  },
  {
    id: 'speed',
    title: 'Speed & flow',
    blurb: 'Pangrams and real sentences. Three stars needs 97% accuracy and a target speed.',
    lessons: [
      { title: 'Pangrams', kind: 'text', sentences: SENTENCES_SPEED.slice(0, 5), minWpm: 20, tip: 'Sentences containing every letter. Rhythm over speed.' },
      { title: 'Everyday sentences', kind: 'text', sentences: SENTENCES_SPEED.slice(5), minWpm: 25, tip: 'Look ahead one word, let your fingers catch up.' },
      { title: 'Long text', kind: 'text', sentences: SENTENCES_LONG, minWpm: 28, tip: 'Endurance. Breathe and keep your shoulders loose.' },
      { title: 'Final challenge', kind: 'text', sentences: [...SENTENCES_SPEED, ...SENTENCES_PUNCT], minWpm: 35, tip: 'Everything you learned, one more time.', length: 200 },
    ],
  },
];

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

/** Flat lesson list with ids and the accumulated set of known characters. */
export const LESSONS = (() => {
  const out = [];
  let known = ' ';
  let id = 1;
  for (const stage of STAGES) {
    for (const l of stage.lessons) {
      if (l.add) known += l.add;
      if (l.letters) known = ensure(known, LETTERS);
      // stages after the letters are done assume all letters
      if (['caps', 'numbers', 'symbols', 'speed'].includes(stage.id)) known = ensure(known, LETTERS);
      out.push({ ...l, id, stage: stage.id, stageTitle: stage.title, known, focus: l.add || '' });
      id++;
    }
  }
  return out;
})();

function ensure(set, chars) {
  let s = set;
  for (const c of chars) if (!s.includes(c)) s += c;
  return s;
}

export const lessonById = (id) => LESSONS.find((l) => l.id === +id);

const rnd = (n) => Math.floor(Math.random() * n);
const pickOne = (a) => a[rnd(a.length)];

function pseudoToken(known, focus) {
  const len = 2 + rnd(3);
  let s = '';
  const pool = [...known].filter((c) => c !== ' ');
  const f = [...focus].filter((c) => c !== ' ');
  for (let i = 0; i < len; i++) {
    const useFocus = f.length && Math.random() < 0.65;
    s += pickOne(useFocus ? f : pool);
  }
  // make sure each token contains at least one focus char
  if (f.length && ![...s].some((c) => f.includes(c))) s = s.slice(0, -1) + pickOne(f);
  return s;
}

function joinTo(tokens, length) {
  let out = '';
  for (const t of tokens) {
    if (out.length >= length) break;
    out += (out ? ' ' : '') + t;
  }
  return out;
}

/** Build the practice text for a lesson. */
export function makeDrill(lesson) {
  const length = lesson.length || (lesson.kind === 'keys' && lesson.focus ? 70 : 90);
  const known = lesson.known;
  const focus = lesson.focus || '';

  if (lesson.kind === 'text') {
    const pool = lesson.sentences.slice();
    // shuffle, then join sentences until long enough
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let out = '';
    for (const s of pool) {
      if (out.length >= Math.min(length, 140) && out) break;
      out += (out ? ' ' : '') + s;
    }
    return out;
  }

  if (lesson.kind === 'caps') {
    const words = realWords(known, '', 40).map((w) => (Math.random() < 0.6 ? w[0].toUpperCase() + w.slice(1) : w));
    return joinTo(words, length);
  }

  if (lesson.kind === 'mixed') {
    const words = realWords(known, '', 40);
    const toks = [];
    for (let i = 0; i < 30; i++) toks.push(Math.random() < 0.35 ? String(1 + rnd(999)) : pickOne(words));
    return joinTo(toks, length);
  }

  if (lesson.kind === 'words') {
    const words = realWords(known, focus, 60);
    if (words.length >= 8) return joinTo(words, length);
  }

  // 'keys' drills (and fallback): pseudo-words biased toward the focus keys
  const f = lesson.digitsOnly ? DIGITS : focus;
  const k = lesson.digitsOnly ? DIGITS + ' ' : lesson.letters ? known : known;
  const tokens = [];
  for (let i = 0; i < 60; i++) tokens.push(pseudoToken(k, f));
  return joinTo(tokens, length);
}

function realWords(known, focus, count) {
  const lower = known.toLowerCase();
  const ok = (w) => [...w].every((c) => lower.includes(c));
  const all = [...new Set([...COMMON, ...BONUS_WORDS])].filter((w) => w.length >= 2 && w.length <= 8 && ok(w));
  const withFocus = focus ? all.filter((w) => [...w].some((c) => focus.includes(c))) : all;
  const out = [];
  for (let i = 0; i < count; i++) {
    const useFocus = withFocus.length >= 4 && Math.random() < 0.7;
    const src = useFocus ? withFocus : all;
    if (!src.length) break;
    out.push(pickOne(src));
  }
  return out;
}
