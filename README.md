# unitype

A minimalist, slightly futuristic typing site: **a Monkeytype-style typing test, a touch-typing course, and typing games** (including room-code multiplayer races). Plain HTML, CSS and JavaScript - no build step, no framework, nothing to install.

## Run it in VS Code

1. Open this folder in VS Code (`File > Open Folder`).
2. Install the recommended extension **Live Server** (VS Code will suggest it).
3. Right-click `index.html` > **Open with Live Server**. It opens at `http://localhost:5173`.

No Live Server? Any static server works:

```bash
python3 -m http.server 5173     # then open http://localhost:5173
# or
npm start
```

> The site uses ES modules, so opening `index.html` by double-click (`file://`) will not work. Use a server.

## What is inside

| Section | What it does |
| --- | --- |
| **type** | Time (15/30/60/120s), words (10/25/50/100) and quote modes. Punctuation and numbers toggles. Smooth caret, live wpm, result screen with chart, personal bests. `Tab` restarts. |
| **learn** | 33 lessons in 7 stages (home row, top row, bottom row, capitals and punctuation, numbers, symbols, speed). On-screen keyboard with finger colours, stop-on-error practice, 3-star ratings, progress saved in the browser. |
| **games > Race** | Host creates a 5-letter room code, friends enter it, everyone races on the same text. Up to 8 players, live lanes, countdown, results. |
| **games > Intercept** | Solo arcade game in the spirit of ZType, but calmer: words drift toward your core, type them to destroy them. |
| **stats** | History, averages and a speed chart. Stored only in the visitor's browser. |
| **settings** (gear / `Esc`) | 8 themes, 7 fonts, font size, caret style, smooth caret, key sounds + volume, background (grid / particles / off), 3D tilt, intro. |

## Project layout

```
index.html            page shell (nav, settings drawer mount, intro)
css/
  themes.css          colour themes (only colours live here)
  base.css            layout, buttons, drawer, intro, glass surfaces
  typing.css          typing test + result chart
  learn.css           course map, lesson player, on-screen keyboard
  games.css           games hub, Intercept, Race
js/
  app.js              boot + routes
  router.js           tiny hash router (#/type, #/learn/3, #/games/race/ABCDE ...)
  settings.js         settings store (saved to localStorage) + theme/font lists
  drawer.js           settings panel UI
  background.js       animated grid / particles canvas
  tilt.js             3D card tilt
  sound.js            key sounds (WebAudio, no files)
  stats.js            stats page
  typing/             engine.js (pure logic), surface.js (words + caret), view.js, words.js, chart.js, history.js
  learn/              lessons.js (the course!), engine.js, keyboard.js, view.js
  games/              intercept-logic.js, intercept.js, race-state.js, net.js, race.js, view.js
tests/                unit tests for the pure logic (npm test)
```

## Easy things to change

**Add a theme** - copy a block in `css/themes.css`, give it a new `data-theme` name, then add it to `THEMES` in `js/settings.js` and to `SWATCH` in `js/drawer.js`.

**Add a font** - add the family to the Google Fonts `<link>` in `index.html` and one line to `FONTS` in `js/settings.js`.

**Add or edit lessons** - everything is data in `js/learn/lessons.js`. A lesson is `{ title, add: 'ab', kind: 'keys' | 'words' | 'text', tip }`. Unlocking, stars and keyboard hints are automatic. `kind: 'text'` takes your own `sentences`.

**Change the word list / quotes** - `js/typing/words.js`.

**Tune Intercept difficulty** - `waveSize()`, `spawnGap()`, `speed()` at the top of `js/games/intercept-logic.js`.

**Change the look** - the whole palette is CSS variables in `css/themes.css` (`--bg`, `--text`, `--sub`, `--main`, `--error` ...).

## Publish on GitHub Pages

1. Create a GitHub repo and push this folder to the `main` branch.
2. In the repo go to **Settings > Pages** and set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/pages.yml`) runs the tests and deploys on every push. Your site will be at `https://<your-username>.github.io/<repo>/`.

```bash
git init
git add .
git commit -m "unitype"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

## How multiplayer works (and its limits)

Race rooms use **WebRTC peer-to-peer** through [PeerJS](https://peerjs.com/). The host's browser is the "server": it owns the race and relays everyone's progress. That means there is **no backend to run or pay for**, which is perfect for a free GitHub Pages site.

- A room lives only as long as the host keeps the tab open. If the host leaves, the room closes.
- The PeerJS public signalling server is free and best-effort. It is fine to start with; for a big community you can run your own (`peerjs-server`) and pass its host/port to `new Peer(...)` in `js/games/net.js`.
- Some strict corporate/school networks block peer-to-peer connections. A TURN server fixes that if it becomes a problem.
- Player names are free text and progress is reported by each player's own browser, so the race is **trust-based**. That is fine for friends and community games, but do not use it for anything competitive with prizes.

**Testing multiplayer on one computer:** open `http://localhost:5173/?net=local` in two tabs of the same browser. That uses `BroadcastChannel` instead of the internet.

## Tests

```bash
npm test
```

Runs Node's built-in test runner against the pure logic: typing engine, lesson generator, Intercept rules and race state. No dependencies.

## Ideas for later

- Accounts + a global leaderboard (needs a backend, e.g. Supabase or Firebase)
- More languages and keyboard layouts (Dvorak, Colemak, AZERTY) in `js/learn/keyboard.js`
- Daily challenge, custom text, code-typing mode
- Installable PWA with offline support

MIT licensed.
