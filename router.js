// Hash router: #/type, #/learn, #/learn/3, #/games, #/games/intercept, #/games/race ...
const routes = [];
let current = null;

export function route(pattern, handler) {
  // "/learn/:id" -> regex + param names
  const names = [];
  const re = new RegExp(
    '^' +
      pattern.replace(/:([a-z]+)/gi, (_, n) => {
        names.push(n);
        return '([^/]+)';
      }) +
      '$',
  );
  routes.push({ re, names, handler, pattern });
}

export function go(path) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}

export function currentPath() {
  return location.hash.slice(1) || '/type';
}

export function startRouter(outlet, onRender) {
  const run = () => render(outlet, onRender);
  window.addEventListener('hashchange', run);
  render.outlet = outlet;
  render.onRender = onRender;
  run();
}

async function render(outlet = render.outlet, onRender = render.onRender) {
  const path = currentPath();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
    // let the previous view clean up timers, canvases, connections
    if (current?.destroy) {
      try {
        current.destroy();
      } catch (e) {
        console.error(e);
      }
    }
    outlet.replaceChildren();
    outlet.style.animation = 'none';
    void outlet.offsetWidth; // restart the CSS entrance animation
    outlet.style.animation = '';
    current = await r.handler(outlet, params);
    onRender?.(path);
    return;
  }
  go('/type');
}
