import { applySettings, settings } from './settings.js';
import { initBackground } from './background.js';
import { initTilt } from './tilt.js';
import { initDrawer } from './drawer.js';
import { route, startRouter } from './router.js';
import { $, $$ } from './dom.js';
import { mountTyping } from './typing/view.js';
import { mountLearn } from './learn/view.js';
import { mountGames } from './games/view.js';
import { mountStats } from './stats.js';

applySettings();
initBackground();
initTilt();
initDrawer();
playIntro();

route('/type', mountTyping);
route('/learn', mountLearn);
route('/learn/:id', mountLearn);
route('/games', mountGames);
route('/games/:game', mountGames);
route('/games/:game/:code', mountGames);
route('/stats', mountStats);

startRouter($('#view'), (path) => {
  $$('#links a').forEach((a) => a.classList.toggle('active', path.startsWith(a.dataset.r)));
  window.scrollTo(0, 0);
});

function playIntro() {
  const intro = $('#intro');
  if (!settings.intro) {
    intro.remove();
    return;
  }
  const word = $('#intro-word');
  [...'unitype'].forEach((ch, i) => {
    const s = document.createElement('span');
    s.textContent = ch;
    s.style.setProperty('--i', i);
    word.append(s);
  });
  setTimeout(() => intro.classList.add('out'), 2100);
  setTimeout(() => intro.remove(), 2900);
}
