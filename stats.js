import { h } from './dom.js';
import { getHistory, clearHistory } from './typing/history.js';
import { lineChart } from './typing/chart.js';
import { load } from './storage.js';

export function mountStats(outlet) {
  const history = getHistory();
  const lessons = load('lessons', {});
  const done = Object.keys(lessons).length;

  const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  const best = history.reduce((m, r) => Math.max(m, r.wpm), 0);
  const last10 = history.slice(-10);

  const page = h('div', { class: 'stats-page' }, h('h1', {}, 'Your stats'), h('div', { class: 'eyebrow' }, 'stored only in this browser'));

  if (!history.length) {
    page.append(h('p', { class: 'muted' }, 'Nothing here yet. Finish a typing test and your results will show up.'), h('a', { class: 'btn primary', href: '#/type' }, 'start a test'));
    outlet.append(page);
    return;
  }

  const series = history.slice(-40).map((r, i) => ({ t: i + 1, wpm: r.wpm, raw: r.raw }));

  page.append(
    h(
      'div',
      { class: 'glass stats-card', dataset: { tilt: '' } },
      h(
        'div',
        { class: 'result-grid', style: { borderTop: 0, marginTop: 0, paddingTop: 0 } },
        stat('tests', history.length),
        stat('best wpm', Math.round(best)),
        stat('avg wpm (last 10)', Math.round(avg(last10.map((r) => r.wpm)))),
        stat('avg accuracy (last 10)', Math.round(avg(last10.map((r) => r.acc))) + '%'),
        stat('lessons done', done),
      ),
      h('div', { style: { marginTop: '20px' } }, lineChart(series, { width: 900, height: 240 })),
    ),
    h(
      'div',
      { class: 'glass stats-card' },
      h('div', { class: 'eyebrow', style: { marginBottom: '12px' } }, 'recent tests'),
      h(
        'table',
        { class: 'history' },
        h('thead', {}, h('tr', {}, ['when', 'test', 'wpm', 'raw', 'acc'].map((c) => h('th', {}, c)))),
        h(
          'tbody',
          {},
          history
            .slice(-15)
            .reverse()
            .map((r) =>
              h(
                'tr',
                {},
                h('td', {}, new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
                h('td', {}, r.label),
                h('td', { class: 'hl' }, Math.round(r.wpm)),
                h('td', {}, Math.round(r.raw)),
                h('td', {}, Math.round(r.acc) + '%'),
              ),
            ),
        ),
      ),
    ),
    h('button', { class: 'btn', onclick: () => confirm('Delete all saved results?') && (clearHistory(), location.reload()) }, 'clear history'),
  );
  outlet.append(page);
}
