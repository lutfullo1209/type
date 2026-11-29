// Race: create a room code, friends enter it, everyone types the same words. Host-authoritative.
import { h } from '../dom.js';
import { load, save } from '../storage.js';
import { TypingEngine } from '../typing/engine.js';
import { generateWords } from '../typing/words.js';
import { createSurface } from '../typing/surface.js';
import { RaceState, makeCode, cleanCode, cleanName } from './race-state.js';
import { createHost, joinRoom } from './net.js';
import { playKey, playError, playDone, unlock } from '../sound.js';

const COUNTDOWN = 3;
const RACE_TIMEOUT = 180; // seconds; a safety net so a stuck player can't block the results
const COUNTS = [10, 25, 50];

export function mountRace(outlet, params = {}) {
  const root = h('div', { class: 'race' });
  outlet.append(
    h(
      'div',
      { class: 'game-page' },
      h('div', { class: 'lesson-head' }, h('a', { class: 'btn', href: '#/games' }, '< games'), h('div', {}, h('div', { class: 'eyebrow' }, 'multiplayer'), h('h2', {}, 'Race'))),
      root,
    ),
  );

  // ---- session state
  let role = null; // 'host' | 'client'
  let host = null; // transport host
  let conn = null; // transport client
  let rs = null; // RaceState (host only)
  let snap = null; // latest snapshot (everyone)
  let myId = null;
  let transport = null;
  let engine = null;
  let surface = null;
  let phaseShown = '';
  let countdown = 0;
  let notice = '';
  const timers = new Set();
  let reportTimer = null;
  let lastProgress = '';

  const myName = () => cleanName(load('race-name', ''), 'player');
  const later = (fn, ms) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
    return t;
  };

  // =============================================================== entry screen
  function showEntry(msg = '') {
    teardownSession();
    phaseShown = 'entry';
    const name = h('input', { class: 'input', maxlength: 14, placeholder: 'your name', value: load('race-name', '') });
    const code = h('input', { class: 'input code', maxlength: 5, placeholder: 'ROOM CODE', autocapitalize: 'characters', spellcheck: 'false' });
    const err = h('p', { class: 'err-text' }, msg);
    code.addEventListener('input', () => (code.value = cleanCode(code.value)));
    const saveName = () => save('race-name', cleanName(name.value, ''));

    const create = async (btn) => {
      saveName();
      btn.disabled = true;
      err.textContent = '';
      try {
        await createRoom();
      } catch (e) {
        console.error(e);
        showEntry('Could not create a room. Check your connection and try again.');
      }
    };
    const join = async (btn, c = cleanCode(code.value)) => {
      saveName();
      if (c.length !== 5) {
        err.textContent = 'Room codes have 5 characters.';
        return;
      }
      btn.disabled = true;
      err.textContent = 'connecting...';
      try {
        await joinAs(c);
      } catch (e) {
        showEntry(e.message === 'room-not-found' ? `No room "${c}" found. Check the code, or ask the host to keep the room open.` : 'Could not connect. Try again.');
      }
    };

    const createBtn = h('button', { class: 'btn primary', onclick: (e) => create(e.target) }, 'create room');
    const joinBtn = h('button', { class: 'btn', onclick: (e) => join(e.target) }, 'join');
    code.addEventListener('keydown', (e) => e.key === 'Enter' && join(joinBtn));
    root.replaceChildren(
      h(
        'div',
        { class: 'race-entry' },
        h(
          'div',
          { class: 'glass entry-card', dataset: { tilt: '' } },
          h('div', { class: 'eyebrow' }, 'your name'),
          name,
          h('div', { class: 'entry-split' },
            h('div', {}, h('h3', {}, 'Host a race'), h('p', { class: 'muted' }, 'Get a 5-letter code and share it with your team.'), createBtn),
            h('div', { class: 'vline' }),
            h('div', {}, h('h3', {}, 'Join a race'), h('p', { class: 'muted' }, 'Enter the code you were given.'), h('div', { class: 'join-row' }, code, joinBtn)),
          ),
          err,
        ),
        h('p', { class: 'muted game-help' }, 'Up to 8 players. Connects directly between browsers (peer-to-peer) - no account needed.'),
      ),
    );
    return { join };
  }

  // =============================================================== sessions
  async function createRoom() {
    rs = new RaceState();
    let code;
    for (let i = 0; i < 6; i++) {
      code = makeCode();
      try {
        host = await createHost(code);
        break;
      } catch (e) {
        if (e.type !== 'unavailable-id' || i === 5) throw e;
      }
    }
    role = 'host';
    myId = 'host';
    transport = host.transport;
    rs.addPlayer(myId, myName(), { host: true });
    host.onJoin((id) => {
      const p = rs.addPlayer(id, `player ${rs.players.size + 1}`);
      if (!p) return host.send(id, { t: 'full' });
      host.send(id, { t: 'you', id });
      broadcastSnap();
    });
    host.onLeave((id) => {
      rs.removePlayer(id);
      if (rs.phase === 'racing' && rs.allDone()) finishRace();
      broadcastSnap();
    });
    host.onMessage((id, m) => onClientMessage(id, m));
    history.replaceState(null, '', `#/games/race/${code}`);
    snap = rs.snapshot();
    render();
  }

  async function joinAs(code) {
    conn = await joinRoom(code);
    role = 'client';
    transport = conn.transport;
    snap = { phase: 'lobby', players: [], settings: {}, code }; // placeholder until the host's snapshot arrives
    conn.onMessage(onHostMessage);
    conn.onClose(() => {
      if (role === 'client') showEntry('The host closed the room.');
    });
    conn.send({ t: 'name', name: myName() });
    history.replaceState(null, '', `#/games/race/${code}`);
    render();
  }

  function teardownSession() {
    clearInterval(reportTimer);
    timers.forEach(clearTimeout);
    timers.clear();
    try {
      host?.broadcast({ t: 'closed' });
      host?.close();
      conn?.close();
    } catch {
      /* already closed */
    }
    host = conn = rs = snap = engine = surface = null;
    role = myId = null;
    phaseShown = '';
  }

  // =============================================================== host logic
  function broadcastSnap() {
    snap = { ...rs.snapshot(), code: host.code };
    host.broadcast({ t: 'snap', snap });
    render();
  }

  function onClientMessage(id, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'name') {
      rs.rename(id, m.name);
      broadcastSnap();
    } else if (m.t === 'prog' && rs.phase === 'racing') {
      const finished = rs.report(id, m);
      if (finished && rs.allDone()) finishRace();
      else if (finished) broadcastSnap();
    }
  }

  function startRace() {
    if (role !== 'host' || rs.phase !== 'lobby') return;
    const { mode, count } = rs.settings;
    const words = generateWords(mode === 'quote' ? { mode: 'quote', quote: 'medium' } : { mode: 'words', count });
    rs.start(words);
    host.broadcast({ t: 'start', words });
    broadcastSnap();
    runCountdown(COUNTDOWN, words, true);
  }

  function runCountdown(n, words, isHost) {
    countdown = n;
    beginLocalRace(words);
    renderCountdown();
    if (isHost) {
      host.broadcast({ t: 'count', n });
      if (n > 0) later(() => runCountdown(n - 1, words, true), 1000);
      else {
        rs.begin();
        host.broadcast({ t: 'go' });
        goRace();
        later(() => rs.phase === 'racing' && finishRace(), RACE_TIMEOUT * 1000);
      }
    }
  }

  function finishRace() {
    if (rs.phase === 'results') return;
    rs.endRace();
    clearInterval(reportTimer);
    host.broadcast({ t: 'end' });
    broadcastSnap();
  }

  function backToLobby() {
    if (role !== 'host') return;
    rs.backToLobby();
    host.broadcast({ t: 'lobby' });
    broadcastSnap();
  }

  // =============================================================== client logic
  function onHostMessage(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'you':
        myId = m.id;
        break;
      case 'full':
        showEntry('That room is full (8 players).');
        break;
      case 'snap':
        snap = m.snap;
        render();
        break;
      case 'start':
        snap = { ...snap, phase: 'countdown' };
        countdown = COUNTDOWN;
        beginLocalRace(m.words);
        break;
      case 'closed':
        showEntry('The host closed the room.');
        break;
      case 'count':
        countdown = m.n;
        if (phaseShown !== 'countdown') renderCountdown();
        else updateCountdown();
        break;
      case 'go':
        goRace();
        break;
      case 'end':
      case 'lobby':
        clearInterval(reportTimer);
        break;
    }
  }

  // =============================================================== racing (both roles)
  function beginLocalRace(words) {
    engine = new TypingEngine(words.slice());
    surface = createSurface();
    surface.load(engine);
    lastProgress = '';
  }

  const totalChars = () => engine.words.reduce((n, w) => n + w.length, 0) + engine.words.length - 1;

  function currentReport() {
    const now = Date.now();
    return {
      progress: Math.min(1, engine.correctChars() / totalChars()),
      wpm: engine.wpm(now),
      acc: engine.accuracy(),
      done: engine.finished,
      time: engine.elapsed(now),
    };
  }

  function sendReport(force = false) {
    if (!engine || !engine.started) return;
    const r = currentReport();
    const key = `${r.progress.toFixed(3)}|${r.done}`;
    if (!force && key === lastProgress) return;
    lastProgress = key;
    if (role === 'host') {
      const finished = rs.report(myId, r);
      if (finished && rs.allDone()) finishRace();
      else if (finished) broadcastSnap();
    } else conn.send({ t: 'prog', ...r });
  }

  function goRace() {
    phaseShown = '';
    countdown = 0;
    if (snap) snap = { ...snap, phase: 'racing' };
    render();
    surface.focus();
    surface.moveCaret();
    clearInterval(reportTimer);
    reportTimer = setInterval(() => {
      sendReport();
      if (role === 'host' && rs.phase === 'racing') broadcastSnap(); // also repaints the lanes
      else paintLanes();
    }, 200);
  }

  function onKey(e) {
    if (!root.isConnected || !engine || !snap || snap.phase !== 'racing' || engine.finished) return;
    if (document.getElementById('drawer').classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        engine.backspace({ word: true });
        surface.paintWord(engine.index);
        surface.moveCaret();
      }
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      const before = engine.index;
      engine.backspace();
      surface.paintWord(before);
      if (engine.index !== before) surface.paintWord(engine.index);
      surface.moveCaret();
      return;
    }
    if (e.key.length !== 1) return;
    e.preventDefault();
    unlock();
    const idx = engine.index;
    const res = engine.type(e.key);
    if (res === 'ignored') return;
    res === 'error' ? playError() : playKey();
    surface.paintWord(idx);
    if (engine.index !== idx) surface.paintWord(engine.index);
    surface.moveCaret();
    if (engine.finished) {
      playDone();
      sendReport(true);
      renderRace();
    } else sendReport();
  }

  // =============================================================== rendering
  const me = () => snap?.players?.find((p) => p.id === myId);

  function laneList() {
    const players = snap?.players || [];
    return players.map((p) =>
      h(
        'div',
        { class: 'lane' + (p.id === myId ? ' me' : '') + (p.connected === false ? ' gone' : ''), dataset: { id: p.id } },
        h('div', { class: 'lane-name' }, h('i', { style: { background: p.color } }), p.name + (p.host ? ' (host)' : '') + (p.id === myId ? ' - you' : '')),
        h('div', { class: 'lane-track' }, h('div', { class: 'lane-fill', style: { width: `${p.progress * 100}%`, background: p.color } }), h('div', { class: 'lane-dot', style: { left: `${p.progress * 100}%`, background: p.color } })),
        h('div', { class: 'lane-stat' }, p.finished ? `#${p.place}` : `${Math.round(p.wpm)} wpm`),
      ),
    );
  }

  function paintLanes() {
    const box = root.querySelector('.lanes');
    if (!box) return;
    box.replaceChildren(...laneList());
  }

  function render() {
    if (!snap) return;
    const phase = snap.phase;
    if (phase === 'lobby') return renderLobby();
    if (phase === 'countdown') return phaseShown === 'countdown' ? updateCountdown() : renderCountdown();
    if (phase === 'racing') return phaseShown === 'racing' ? paintLanes() : renderRace();
    if (phase === 'results') return renderResults();
  }

  function renderLobby() {
    phaseShown = 'lobby';
    const code = snap.code || host?.code;
    const isHost = role === 'host';
    const link = `${location.origin}${location.pathname}${location.search}#/games/race/${code}`;
    const copy = (text, btn, label) => {
      navigator.clipboard?.writeText(text).then(() => {
        btn.textContent = 'copied';
        later(() => (btn.textContent = label), 1200);
      });
    };
    const copyCode = h('button', { class: 'btn', onclick: (e) => copy(code, e.target, 'copy code') }, 'copy code');
    const copyLink = h('button', { class: 'btn', onclick: (e) => copy(link, e.target, 'copy link') }, 'copy link');
    const s = snap.settings || {};
    const setting = (label, opts, cur, onPick) =>
      h('div', { class: 'pill-row plain' }, opts.map((o) => h('button', { class: 'pill' + (o === cur ? ' on' : ''), disabled: !isHost, onclick: () => onPick(o) }, label(o))));
    const mode = setting((o) => o, ['words', 'quote'], s.mode, (o) => { rs.settings.mode = o; broadcastSnap(); });
    const count = s.mode === 'words' ? setting(String, COUNTS, s.count, (o) => { rs.settings.count = o; broadcastSnap(); }) : null;

    root.replaceChildren(
      h(
        'div',
        { class: 'glass lobby', dataset: { tilt: '' } },
        h('div', { class: 'eyebrow' }, 'room code'),
        h('div', { class: 'room-code', 'data-testid': 'room-code' }, [...code].map((c) => h('span', {}, c))),
        h('div', { class: 'lobby-actions' }, copyCode, copyLink),
        transport === 'local' ? h('p', { class: 'notice' }, 'Same-browser mode: open this page in another tab to join. (Online rooms need internet access to the PeerJS server.)') : null,
        h('div', { class: 'eyebrow', style: { marginTop: '26px' } }, `players ${snap.players.length}/8`),
        h('div', { class: 'lanes lobby-players' }, laneList()),
        h('div', { class: 'lobby-settings' }, mode, count),
        isHost
          ? h('button', { class: 'btn primary big', onclick: startRace }, snap.players.length > 1 ? 'start race' : 'start solo race')
          : h('p', { class: 'muted' }, 'waiting for the host to start...'),
        h('button', { class: 'link-btn', onclick: () => showEntry() }, 'leave room'),
      ),
    );
  }

  function renderCountdown() {
    phaseShown = 'countdown';
    root.replaceChildren(h('div', { class: 'countdown' }, h('div', { class: 'cd-num' }, countdown > 0 ? String(countdown) : 'go'), h('div', { class: 'muted' }, 'get your fingers ready')));
  }

  function updateCountdown() {
    const n = root.querySelector('.cd-num');
    if (n) {
      n.textContent = countdown > 0 ? String(countdown) : 'go';
      n.classList.remove('tick');
      void n.offsetWidth;
      n.classList.add('tick');
    } else renderCountdown();
  }

  function renderRace() {
    if (!engine) return;
    phaseShown = 'racing';
    const finished = engine.finished;
    root.replaceChildren(
      h('div', { class: 'lanes race-lanes glass' }, laneList()),
      h('div', { class: 'stage-wrap race-stage' + (finished ? ' finished' : '') }, surface.el, finished ? h('div', { class: 'finish-note' }, `finished - ${Math.round(engine.wpm())} wpm. waiting for the others...`) : null),
    );
    surface.resetMetrics();
    if (!finished) surface.focus();
    requestAnimationFrame(() => surface.moveCaret());
  }

  function renderResults() {
    phaseShown = 'results';
    const isHost = role === 'host';
    const ranked = [...snap.players].sort((a, b) => (a.finished && b.finished ? a.place - b.place : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress));
    const medal = (p, i) => (p.finished ? `#${p.place}` : 'dnf');
    root.replaceChildren(
      h(
        'div',
        { class: 'glass results', dataset: { tilt: '' } },
        h('div', { class: 'eyebrow' }, 'results'),
        h('h2', {}, ranked[0]?.finished ? `${ranked[0].name} wins` : 'Race over'),
        h(
          'table',
          { class: 'history' },
          h('thead', {}, h('tr', {}, ['', 'player', 'wpm', 'accuracy', 'time'].map((c) => h('th', {}, c)))),
          h(
            'tbody',
            {},
            ranked.map((p, i) =>
              h('tr', { class: p.id === myId ? 'me-row' : '' }, h('td', { class: 'hl' }, medal(p, i)), h('td', {}, h('i', { class: 'dot', style: { background: p.color } }), p.name), h('td', {}, Math.round(p.wpm)), h('td', {}, `${Math.round(p.acc)}%`), h('td', {}, p.finished ? `${p.time.toFixed(1)}s` : '-')),
            ),
          ),
        ),
        h('div', { class: 'result-actions' }, isHost ? h('button', { class: 'btn primary', onclick: backToLobby }, 'back to lobby') : h('p', { class: 'muted' }, 'waiting for the host...'), h('button', { class: 'btn', onclick: () => showEntry() }, 'leave')),
      ),
    );
  }

  window.addEventListener('keydown', onKey);

  // auto-join from a shared link: #/games/race/CODE
  const linked = params.code ? cleanCode(params.code) : '';
  const entry = showEntry();
  if (linked.length === 5) {
    const fake = { disabled: false };
    entry.join(fake, linked);
  }

  return {
    destroy() {
      window.removeEventListener('keydown', onKey);
      teardownSession();
    },
  };
}
