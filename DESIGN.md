# Instappen! — design record

A browser puzzle for two children (almost 6 and 10). A parking lot seen from above is packed with
vehicles; a queue of figures waits on the pavement. Tap a vehicle: if nothing is in front of it, it
drives out to a boarding bay and the figures of its kind hop in. A full vehicle drives off and frees
its bay. Blocked vehicles cannot leave. The level is won when everybody has left.

Plain HTML/CSS/JS (ES modules), no build step, no dependencies. Installable PWA, works offline,
progress in `localStorage`. Game text in Dutch and Hungarian.

## Decisions made with Sam (2026-12-11)

- Second theme: cute animals (for the 10-year-old). First theme: city services.
- Languages: Dutch + Hungarian, switch in the settings, first start follows the tablet language.
- Three difficulty tracks (easy / normal / hard), each with its own level series and progress.
- Name: "Instappen!" (Hungarian title "Beszállás!").

## Rules

- A vehicle covers 2 or 3 cells and only drives forwards. It holds 2 figures per cell (4 or 6).
- Tapping a vehicle with a clear path sends it to the first free bay. If it is blocked it bumps
  forward and back. If no bay is free the bays shake.
- The first figure in the queue boards the vehicle of its type that was driven out earliest and
  still has a free seat (if that one is still on its way, the queue waits). So the outcome never
  depends on animation timing.
- Stuck = every bay holds a waiting vehicle and the first figure fits none. A dialog then offers
  undo, whistle, extra bay or restart. There are no lives and no timers.
- Stars: 3 without help, 2 if a hint or undo was used, 1 if whistle, extra bay or lift was used.
- Coins: first win 10 + 5 per star (+10 on a "big" level, every fifth); replays 5 or 2.

Boosters (start stock / price in coins when the stock is empty; buying is automatic on use):

| booster | what it does | stock | price |
|---|---|---|---|
| hint | the solver shows a vehicle to take | 3 | 15 |
| undo | puts the last vehicle back (state snapshot) | 3 | 15 |
| whistle | the figures the waiting vehicles need step to the front | 2 | 40 |
| slot | opens one of the two locked extra bays (also by tapping a locked bay) | 2 | 50 |
| lift | take any blocked vehicle out through the air (needs a free bay) | 2 | 60 |

Booster details: undo keeps an extra bay that was opened in between; undo does not reach back past
a whistle; the whistle is only usable when it would change the queue; the lift is only charged when
it actually lifts a blocked vehicle.

Other features: daily gift with a streak (coins, every third day a booster), tutorial finger on the
first two levels of a track, free idle hint after 12 s on the easy track, mystery vehicles (type
hidden until nothing is in front of them; normal from level 14, hard from level 4), level list with
stars per track, sound effects and music (both synthesized), vibration, confetti.

## Levels (`js/core/generator.js`)

Level N of a track is generated from a seed, so it is the same on every device. It is solvable by
construction:

1. Fill the lot with random vehicles, rejecting any placement after which the lot could no longer be
   emptied (no two vehicles waiting on each other).
2. Pick one random order in which the lot can be emptied and hand out types evenly.
3. Play that order with only `window` bays in use and write down who boards: that is the queue.
4. The level gets `slots` bays, more than `window`; the difference is the room for mistakes.
5. A simple simulated player (takes a vehicle of the type at the front when one can leave, else a
   random one) plays the candidate 60 times; candidates are re-rolled until its win rate falls in the
   track's band, which keeps the difficulty curve even.

`params()` holds the curve per track (lot size, density, number of types, bays, window, how mixed
the queue is, how many vehicles point the long way, share of mystery vehicles). Easy: 4x4 to 6x6,
2 to 4 types, 5 bays. Normal: 5x5 to 7x7, 3 to 5 types, 5 then 4 bays. Hard: 6x6 to 8x7, 4 to 6
types, 4 bays. Levels go on forever; the curve flattens after level 40.

**`GEN_VERSION` must not change** once the children have progress: it would change every level.

`js/core/solver.js` is a depth-first search with a dead-position memo; it drives the hint booster and
the tests.

## Code map

| file | role |
|---|---|
| `index.html`, `css/style.css` | the two screens (home, game), panels, all styling |
| `js/main.js` | screens, panels, saving, booster stock, win/stuck dialogs, service worker registration |
| `js/game.js` | one level being played: rules to animations, boosters, stars |
| `js/board.js` | draws the playfield and plays animations (Web Animations API) |
| `js/core/model.js` | the rules, pure data in and out |
| `js/core/generator.js`, `solver.js`, `rng.js` | levels, hints, seeded random numbers |
| `js/art.js` | turns a theme into SVG `<symbol>`s and CSS colour variables |
| `js/themes/city.js`, `animals.js` | the themes: 6 types each (short + long vehicle, figure), lift, icon, hero, palette |
| `js/audio.js` | all sounds and both tunes, synthesized with Web Audio |
| `js/i18n.js`, `js/icons.js`, `js/store.js` | texts (nl/hu), interface icons, saved data |
| `sw.js`, `manifest.webmanifest`, `icons/` | offline support and installation |

Layout: everything is positioned in "portrait units" (720 x 1100: pavement, bays, road, lot). On a
wide screen the same layout is mirrored over its diagonal (`pt()` and `ang()` in `board.js`), so the
pavement is on the left and the lot on the right. Rotating the tablet redraws from the rules state.

The rules state always matches the screen: a figure boards in the rules when its hop starts, a bay is
freed when its full vehicle starts to leave. `Game.gen` is bumped on undo/restart/redraw so that
animations still in flight are ignored.

Themes are data only. Adding one: copy the shape described in `dev/ART-GUIDE.md` into
`js/themes/<id>.js`, import it in `js/main.js` (`THEMES`) and list the file in `sw.js`.

## Working on it

```sh
python3 -m http.server 8000        # then open http://localhost:8000/ (ES modules need http)
node dev/test-core.mjs 60          # generate + check + solve 60 levels per track, difficulty table
node dev/check-sw.mjs              # offline file list complete?
node dev/cdp.mjs dev/tests/smoke.json   # headless Chrome run; screenshots land in dev/shots/
```

- `?debug` exposes `window.IN` (`IN.startLevel('hard', 30)`, `IN.game.autoplay()`, `IN.save`, ...).
- `dev/tests/*.json`: `smoke` (home, level 1, autoplay a level), `tour` (landscape, rotation, hint,
  stuck dialog, boosters, menus, Hungarian), `soak` (five levels with undo and redraws fired at
  intervals), `fixes` (undo after an extra bay, lift on a mystery vehicle, rotation right after a
  win), `sizes` (phone and iPad screenshots), `pwa` (needs `python3 -m http.server 8377`: caching,
  installability, offline reload).
- `dev/preview.html?theme=<id>` shows all art of a theme; `dev/audio-test.html` has a button per
  sound; `dev/icon.html` renders the app icons (see the comment in the file).
- The service worker is not registered on localhost unless the URL has `?sw`.

## Publishing (GitHub Pages)

All paths are relative, so the game works from `https://<user>.github.io/<repo>/`. Serve the
repository root of `main`. **Before every push that changes a game file, change `VERSION` in
`sw.js`**; installed tablets only fetch new files when that name changes.

All games under one `github.io` account share one cache storage (same origin). This game's service
worker therefore only deletes caches whose name starts with `instappen-`. The older games
(PoesjePuzzel, CatSoup, Lief) delete every cache but their own when they update, which would wipe
this game's offline files until its next online start; they need the same one-line filter.

## Status

2026-12-11: first version. Verified in headless Chrome (portrait and landscape, both themes, both
languages, offline). Not yet tried by the children or on the real tablets: nobody has listened to
the sounds and music yet, and touch feel and speed on the slower tablet are unknown.

Ideas not built: sticker album of the vehicles as a reward, more themes (fairy tale, sweet shops,
holiday), a volume slider, two-seat vehicles for very short levels.
