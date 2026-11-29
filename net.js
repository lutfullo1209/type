// Networking for race rooms. Two interchangeable transports with the same interface:
//   'peer'  - WebRTC peer-to-peer through PeerJS (no server of your own; works between any browsers)
//   'local' - BroadcastChannel (same browser, different tabs). Used as a fallback and for testing:
//             open the site with ?net=local
//
// host:   { code, transport, onJoin(fn(id)), onLeave(fn(id)), onMessage(fn(id,msg)), send(id,msg), broadcast(msg), close() }
// client: { transport, onMessage(fn(msg)), onClose(fn()), send(msg), close() }

const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const PREFIX = 'unitype-';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);

export function forcedLocal() {
  try {
    return new URLSearchParams(location.search).get('net') === 'local';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- PeerJS transport
let peerLib = null;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  peerLib ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PEERJS_URL;
    s.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('peerjs-missing')));
    s.onerror = () => {
      peerLib = null;
      reject(new Error('peerjs-load-failed'));
    };
    document.head.append(s);
  });
  return peerLib;
}

function withTimeout(promise, ms, label) {
  return Promise.race([promise, wait(ms).then(() => Promise.reject(new Error(label)))]);
}

async function peerHost(code) {
  const Peer = await loadPeerJS();
  const peer = new Peer(PREFIX + code);
  await withTimeout(
    new Promise((resolve, reject) => {
      peer.on('open', resolve);
      peer.on('error', (e) => reject(Object.assign(new Error(e.type || 'peer-error'), { type: e.type })));
    }),
    10000,
    'peer-timeout',
  );

  const conns = new Map();
  const handlers = { join: [], leave: [], message: [] };
  peer.on('connection', (conn) => {
    const id = conn.peer;
    conn.on('open', () => {
      conns.set(id, conn);
      handlers.join.forEach((f) => f(id));
    });
    conn.on('data', (msg) => handlers.message.forEach((f) => f(id, msg)));
    const gone = () => {
      if (conns.delete(id)) handlers.leave.forEach((f) => f(id));
    };
    conn.on('close', gone);
    conn.on('error', gone);
  });

  return {
    code,
    transport: 'peer',
    onJoin: (f) => handlers.join.push(f),
    onLeave: (f) => handlers.leave.push(f),
    onMessage: (f) => handlers.message.push(f),
    send: (id, msg) => conns.get(id)?.open && conns.get(id).send(msg),
    broadcast: (msg) => conns.forEach((c) => c.open && c.send(msg)),
    close: () => peer.destroy(),
  };
}

async function peerJoin(code) {
  const Peer = await loadPeerJS();
  const peer = new Peer();
  await withTimeout(
    new Promise((resolve, reject) => {
      peer.on('open', resolve);
      peer.on('error', reject);
    }),
    10000,
    'peer-timeout',
  );
  const conn = peer.connect(PREFIX + code, { reliable: true });
  await withTimeout(
    new Promise((resolve, reject) => {
      conn.on('open', resolve);
      peer.on('error', (e) => reject(Object.assign(new Error(e.type || 'peer-error'), { type: e.type })));
    }),
    9000,
    'room-not-found',
  );
  const handlers = { message: [], close: [] };
  conn.on('data', (m) => handlers.message.forEach((f) => f(m)));
  conn.on('close', () => handlers.close.forEach((f) => f()));
  return {
    transport: 'peer',
    onMessage: (f) => handlers.message.push(f),
    onClose: (f) => handlers.close.push(f),
    send: (msg) => conn.open && conn.send(msg),
    close: () => peer.destroy(),
  };
}

// ---------------------------------------------------------------- BroadcastChannel transport
function channelFor(code) {
  return new BroadcastChannel(`${PREFIX}room-${code}`);
}

async function localHost(code) {
  const ch = channelFor(code);
  const me = 'host-' + uid();
  // is somebody already hosting this code?
  let taken = false;
  const probe = (e) => {
    if (e.data?.k === 'taken') taken = true;
  };
  ch.addEventListener('message', probe);
  ch.postMessage({ k: 'probe' });
  await wait(250);
  ch.removeEventListener('message', probe);
  if (taken) {
    ch.close();
    throw Object.assign(new Error('unavailable-id'), { type: 'unavailable-id' });
  }

  const handlers = { join: [], leave: [], message: [] };
  const peers = new Set();
  ch.addEventListener('message', (e) => {
    const d = e.data;
    if (!d) return;
    if (d.k === 'probe') ch.postMessage({ k: 'taken' });
    else if (d.k === 'hello') {
      peers.add(d.from);
      ch.postMessage({ k: 'welcome', to: d.from });
      handlers.join.forEach((f) => f(d.from));
    } else if (d.k === 'bye' && peers.delete(d.from)) handlers.leave.forEach((f) => f(d.from));
    else if (d.k === 'msg' && d.to === 'host') handlers.message.forEach((f) => f(d.from, d.msg));
  });

  return {
    code,
    transport: 'local',
    onJoin: (f) => handlers.join.push(f),
    onLeave: (f) => handlers.leave.push(f),
    onMessage: (f) => handlers.message.push(f),
    send: (id, msg) => ch.postMessage({ k: 'msg', to: id, from: me, msg }),
    broadcast: (msg) => ch.postMessage({ k: 'msg', to: '*', from: me, msg }),
    close: () => ch.close(),
  };
}

async function localJoin(code) {
  const ch = channelFor(code);
  const me = 'p-' + uid();
  const handlers = { message: [], close: [] };
  const queue = []; // the host may answer before the caller has attached a listener
  let welcomed = false;
  ch.addEventListener('message', (e) => {
    const d = e.data;
    if (!d) return;
    if (d.k === 'welcome' && d.to === me) welcomed = true;
    else if (d.k === 'msg' && (d.to === me || d.to === '*') && d.from !== me) {
      if (handlers.message.length) handlers.message.forEach((f) => f(d.msg));
      else queue.push(d.msg);
    }
  });
  ch.postMessage({ k: 'hello', from: me });
  await wait(700);
  if (!welcomed) {
    ch.close();
    throw new Error('room-not-found');
  }
  const bye = () => ch.postMessage({ k: 'bye', from: me });
  window.addEventListener('pagehide', bye);
  return {
    transport: 'local',
    onMessage: (f) => {
      handlers.message.push(f);
      queue.splice(0).forEach((m) => f(m));
    },
    onClose: (f) => handlers.close.push(f),
    send: (msg) => ch.postMessage({ k: 'msg', to: 'host', from: me, msg }),
    close: () => {
      bye();
      window.removeEventListener('pagehide', bye);
      ch.close();
    },
  };
}

// ---------------------------------------------------------------- public API
/** Create a room. Tries online (PeerJS) first, falls back to same-browser mode. */
export async function createHost(code) {
  if (forcedLocal() || typeof RTCPeerConnection === 'undefined') return localHost(code);
  try {
    return await peerHost(code);
  } catch (e) {
    if (e.type === 'unavailable-id') throw e; // code collision: caller picks another code
    console.warn('Online rooms unavailable, using same-browser mode:', e.message);
    return localHost(code);
  }
}

/** Join by code. Online first, then same-browser. Throws Error('room-not-found') if neither works. */
export async function joinRoom(code) {
  if (!forcedLocal() && typeof RTCPeerConnection !== 'undefined') {
    try {
      return await peerJoin(code);
    } catch (e) {
      console.warn('Online join failed, trying same-browser:', e.message);
    }
  }
  return localJoin(code);
}
