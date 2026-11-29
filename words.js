// Word lists and quotes + the generator that builds a test.
import { rand, pick } from '../dom.js';

export const COMMON = `the of and to a in is it you that he was for on are with as I his they be at one have this from or had by hot word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did number sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form sentence great think say help low line differ turn cause much mean before move right boy old too same tell does set three want air well also play small end put home read hand port large spell add even land here must big high such follow act why ask men change went light kind off need house picture try us again animal point mother world near build self earth father head stand own page should country found answer school grow study still learn plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left late run while press close night real life few north open seem together next white children begin got walk example ease paper group always music those both mark often letter until mile river car feet care second book carry took science eat room friend began idea fish mountain stop once base hear horse cut sure watch color face wood main enough plain girl usual young ready above ever red list though feel talk bird soon body dog family direct pose leave song measure door product black short numeral class wind question happen complete ship area half rock order fire south problem piece told knew pass since top whole king space heard best hour better true during hundred five remember step early hold west ground interest reach fast verb sing listen six table travel less morning ten simple several vowel toward war lay against pattern slow center love person money serve appear road map rain rule govern pull cold notice voice unit power town fine certain fly fall lead cry dark machine note wait plan figure star box noun field rest correct able pound done beauty drive stood contain front teach week final gave green oh quick develop ocean warm free minute strong special mind behind clear tail produce fact street inch multiply nothing course stay wheel full force blue object decide surface deep moon island foot system busy test record boat common gold possible plane stead dry wonder laugh thousand ago ran check game shape equate hot miss brought heat snow tire bring yes distant fill east paint language among`
  .split(/\s+/)
  .filter(Boolean);

export const QUOTES = {
  short: [
    'The only way to do great work is to love what you do.',
    'Simplicity is the ultimate sophistication.',
    'Stay hungry, stay foolish.',
    'Whatever you are, be a good one.',
    'Well done is better than well said.',
    'Fall seven times, stand up eight.',
    'The best way out is always through.',
    'Do or do not, there is no try.',
    'Action is the foundational key to all success.',
    'A journey of a thousand miles begins with a single step.',
  ],
  medium: [
    'It does not matter how slowly you go as long as you do not stop. Small steps, taken every single day, will carry you farther than any sudden burst of effort ever could.',
    'The quick brown fox jumps over the lazy dog, and then it sits down to think about how fast the world moves when nobody is watching the clock.',
    'Typing is a skill like any other. At first every key feels far away, but with patience your fingers learn the map, and one day you stop looking at all.',
    'Great things are not done by impulse, but by a series of small things brought together. Keep showing up, keep practising, and let the results follow.',
  ],
  long: [
    'We are what we repeatedly do. Excellence, then, is not an act but a habit. If you want to get faster at typing, do not chase speed first. Chase accuracy, keep your wrists relaxed, look at the screen and not at the keys, and speed will arrive on its own once your fingers trust the layout. The people who type fastest are usually not the ones who try hardest in a single session, but the ones who practise a little every day.',
    'In the beginning the keyboard is a wall of letters and every word is a small puzzle. Then something quiet happens. The home row becomes a place you know without looking, your index fingers find their bumps, and words begin to flow out of your hands before you have finished thinking them. That moment, when the keyboard disappears and only the idea is left, is what every typist is really practising for.',
  ],
};

const PUNCT_END = ['.', ',', '!', '?', ';', ':'];

/** Build a list of words for the given mode settings. */
export function generateWords({ mode, count = 50, punctuation = false, numbers = false, quote = 'short' }) {
  if (mode === 'quote') {
    const q = pick(QUOTES[quote] || QUOTES.short);
    return q.split(/\s+/);
  }
  const out = [];
  for (let i = 0; i < count; i++) {
    let w = pick(COMMON);
    if (numbers && Math.random() < 0.15) w = String(rand(1000));
    if (punctuation) {
      if (i === 0 || /[.!?]$/.test(out[i - 1] || '')) w = w[0].toUpperCase() + w.slice(1);
      if (Math.random() < 0.12) w += pick(PUNCT_END);
      else if (Math.random() < 0.03) w = `"${w}"`;
    }
    out.push(w);
  }
  return out;
}
