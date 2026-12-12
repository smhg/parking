# Instappen! — design record

A browser puzzle for two children (almost 6 and 10). A parking lot seen from above is packed with
vehicles; a queue of figures waits on the pavement. Tap a vehicle: if nothing is in front of it, it
drives out to a boarding bay and the figures of its kind hop in. A full vehicle drives off and frees
its bay. Blocked vehicles cannot leave. The level is won when everybody has left.

Plain HTML/CSS/JS (ES modules), no build step, no dependencies. Installable PWA, works offline,
progress in `localStorage`. Game text in Dutch and Hungarian.

## Decisions made with Sam (2026-12-11)

- Second theme: cute animals (for the 10-year-old). First theme: city services.
- Third theme, asked for later the same day: ninjas. Sam only asked for "a ninja theme"; the rest is
  Claude's choice and not yet reviewed: six clans by colour (fire, water, leaf, lightning, snow,
  shadow), and friendly ninjas without weapons (headbands, scrolls, a kite as the lift), as the art
  guide asks.
- Languages: Dutch + Hungarian, switch in the settings, first start follows the tablet language.
- Three difficulty tracks (easy / normal / hard), each with its own level series and progress.
- Name: "Instappen!" (Hungarian title "Beszállás!").
- A lot more vehicles on later levels: the lot grows from 4x4 up to 12x11, never with cells smaller
  than 48 CSS px (the usual minimum touch size) on the device it is played on.
- Upright (portrait) only: the line of people and the row of bays run left to right, the easiest
  direction for eyes to scan. The installed app is locked upright; a tablet held sideways in the
  browser is asked to turn; a desktop window shows the upright playfield in the middle.
- Vehicles see each other: one-way road, they queue behind each other and wait for a gap.
- Sounds are vehicle sounds per kind (engine, horn, brake, door), with a quiet siren while police,
  fire engine and ambulance drive. Sam found the first set "a bit silly" and the taps, drives and
  boarding "too boring"; the win/star/coin sounds were fine and are unchanged.
- The road is asphalt with one dashed line round the lot (Sam did not want arrows); bays are painted
  on the asphalt with numbers, closed bays have a barrier.

## Rules

- A vehicle covers 2 or 3 cells and only drives forwards. It holds 2 figures per cell (4 or 6).
- Tapping a vehicle with a clear path sends it to a free bay (which one is the view's choice, see
  Traffic; it makes no difference to the rules). If it is blocked it bumps forward and back. If no
  bay is free the bays shake.
- The first figure in the queue boards the vehicle of its type that was driven out earliest and
  still has a free seat (if that one is still on its way, the queue waits). So the outcome never
  depends on animation timing.
- Stuck = the first figure fits none of the waiting vehicles and nothing that could leave the lot has
  a bay to go to (every bay is taken, or one is free and only a roped pair could leave). A dialog
  then offers undo, whistle, extra bay or restart. There are no lives and no timers.
- Stars: 3 without help, 2 if a hint or undo was used, 1 if whistle, extra bay or lift was used.
- Coins: first win 10 + 5 per star (+10 on a "big" level, every fifth); replays 5 or 2.

### Obstacles

Added 2026-12-11 after comparing with other games of the genre (Bus Jam, Crowd Express, Bus Out):
until then a level only got harder by getting bigger. Three things can keep a vehicle in the lot
besides a vehicle in front of it. None of them has a timer; all of them count moves.

| obstacle | on screen | rule |
|---|---|---|
| sleeper | greyed vehicle, dark badge with "z" and a number | cannot leave until that many vehicles have left the lot; the number counts down with every vehicle that leaves (a pair counts for two) |
| roped pair | a rope with two knots between two neighbouring vehicles | a tap on either sends both: one drives out, the other follows. Both must be able to leave and they need two free bays |
| barrier and key | red and white boom outside one or two lanes of an edge, with a coloured lock; one vehicle carries a key of that colour | nobody leaves through those lanes until the vehicle with the key has left the lot |

A vehicle has one part at most (asleep, roped, or key) and a mystery vehicle has none. A tap on a
sleeper makes it stir and snore; a tap on a pair that cannot leave bumps the one that is held.

Each of these only ever lets go as vehicles leave, never takes hold again. So a lot that can be
emptied in some order can still be emptied after any moves (bays aside): the player can run out of
bays, but never ends up with free bays and nothing to tap. `dev/test-core.mjs` checks this.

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
it actually lifts a vehicle that could not simply drive out. The lift takes one vehicle whatever
holds it: a sleeper, a vehicle behind a barrier, or one of a roped pair (the rope is cut and the
other one stays behind as an ordinary vehicle). Undo puts a pair back as a pair, closes a barrier
again and sets the sleep counts back.

Other features: daily gift with a streak (coins, every third day a booster), tutorial finger on the
first two levels of a track, free idle hint after 12 s on the easy track, mystery vehicles (type
hidden until nothing is in front of them; normal from level 14, hard from level 4), an explanation
the first time a mystery vehicle, sleeper, rope or barrier turns up, level list with
stars per track, sound effects and music (both synthesized), vibration, confetti.

## Levels (`js/core/generator.js`)

Level N of a track is generated from a seed, so it is the same on every device. It is solvable by
construction:

1. Fill the lot with random vehicles, rejecting any placement after which the lot could no longer be
   emptied (no two vehicles waiting on each other).
2. Hand out the obstacles (`addObstacles()`), in turns: a pair, a barrier, a sleeper, a pair, ...
   Each is only kept if the lot can still be emptied with it. Pairs are two vehicles that stand
   against each other; a barrier takes the busiest lanes first and a random vehicle as its key; a
   sleeper sleeps longer than the vehicles in front of it would have kept it anyway. At most 45 % of
   the vehicles get a part, so a small lot gets one of each kind rather than many of one.
3. Pick one random order in which the lot can be emptied and hand out types evenly.
4. Play that order with only `window` bays in use and write down who boards: that is the queue.
5. The level gets `slots` bays, more than `window`; the difference is the room for mistakes.
6. A simple simulated player (takes a vehicle of the type at the front when one can leave, else a
   random one) plays the candidate 60 times; candidates are re-rolled until its win rate falls in the
   track's band, which keeps the difficulty curve even. Because of this band the obstacles do not
make that simple player lose more often: they add things to think about, not a lower win rate. To
make a track harder in that sense, lower its band in `band()`.

`OBSTACLES` holds from which level a track has how many of each (they arrive one at a time):

| track | sleepers | roped pairs | barriers | longest sleep |
|---|---|---|---|---|
| easy | 1 from level 16, 2 from 40 | 1 from 28 | 1 from 44 | 5 |
| normal | 1 from 8, 2 from 18, 3 from 36 | 1 from 17, 2 from 30 | 1 from 26, 2 from 44 | 9 |
| hard | 1 from 6, 2 from 12, 3 from 24, 4 from 40 | 1 from 11, 2 from 20, 3 from 34 | 1 from 16, 2 from 30 | 12 |

`params()` holds the curve per track (density, number of types, bays, window, how mixed the queue
is, how many vehicles point the long way, share of mystery vehicles): easy 2 to 4 types and 5 bays,
normal 3 to 5 types and 5 then 4 bays, hard 4 to 6 types and 4 bays. The lot is filled to 60-95 %.

Lot size comes from `LADDER` (4x4, 5x4, 5x5, ... 8x8, 9x8, 10x9, 11x10, 12x11) and `CLIMB` (from
which level a track uses which step: easy starts at 4x4 and reaches 12x11 at level 85, normal starts
at 5x5 and reaches it at 56, hard starts at 6x6 and reaches it at 36; about 55 vehicles there).
`deviceCap()` in `board.js` stops the ladder at the largest lot whose cells are still 48 CSS px on
this screen held upright (never below 6x6). So **the same level number can be a smaller lot on a
smaller device**: an 800x1280 tablet gets everything, a 412x880 phone stops at 6x6. `?cap=7` in
the URL pretends to be such a device. Levels go on forever; the curve flattens after the last step.

**`GEN_VERSION` and the ladder must not change** once the children have progress: it would change
every level. The same goes for `OBSTACLES`: it changes every level from the first obstacle on. (When
the obstacles were added, `GEN_VERSION` stayed 1: the levels before a track's first obstacle are
exactly what they were, the ones after it are new.)

`js/core/solver.js` is a depth-first search with a dead-position memo; it drives the hint booster and
the tests. A move is the id of the vehicle to tap; with a roped pair the partner leaves too.

## Code map

| file | role |
|---|---|
| `index.html`, `css/style.css` | the two screens (home, game), panels, all styling |
| `js/main.js` | screens, panels, saving, booster stock, win/stuck dialogs, service worker registration |
| `js/game.js` | one level being played: rules to animations, boosters, stars |
| `js/board.js` | draws the playfield (scenery, bays, lot floor), plans the drives, plays the other animations |
| `js/traffic.js` | moves the driving vehicles frame by frame so that they never drive through each other |
| `js/core/model.js` | the rules, pure data in and out |
| `js/core/generator.js`, `solver.js`, `rng.js` | levels, hints, seeded random numbers |
| `js/art.js` | turns a theme into SVG `<symbol>`s and CSS colour variables |
| `js/themes/city.js`, `animals.js`, `ninja.js` | the themes: 6 types each (short + long vehicle, figure), lift, icon, hero, palette |
| `js/audio.js` | all sounds and the tunes, synthesized with Web Audio |
| `js/i18n.js`, `js/icons.js`, `js/store.js` | texts (nl/hu), interface icons, saved data |
| `sw.js`, `manifest.webmanifest`, `icons/` | offline support and installation |

Layout: everything is positioned in playfield units (720 x 1100: pavement, bays, road, lot), scaled
as a whole. The sideways layout that mirrored this over its diagonal still exists in `pt()`, `ang()`
and `spot()` but is switched off in `fit()` (see the decisions above).

Traffic (`js/traffic.js`, planned in `BoardView.exit()` / `depart()`): the road is a one-way loop,
up the left of the lot, along the bays to the right, down the right side and back along the bottom;
full vehicles back out of their bay and leave to the right. A vehicle that leaves the lot at the top
takes the nearest free bay further along, or goes once round the lot. Each vehicle follows its own
track and is a capsule shape for the checks. Three rules keep them apart:

- following: no move that brings it closer than 6 units to another vehicle, so they queue up;
- manoeuvres (out of the lot onto the road, every turn until the tail is round it, into the bay,
  backing out of a bay) are reserved as a whole before they start, and the others stop short of a
  reserved piece; a vehicle waits in its parking spot (it shivers: engine running) until its way
  onto the road is free;
- a vehicle bound for a bay that is still being left waits outside the leaver's way.

Vehicles still parked in the lot are no obstacle for vehicles on the road. If a vehicle were stuck
for 5 s it squeezes through (safety net; `dev/tests/traffic.json` counts these: 0).

A drive is over when the vehicle is within 0.01 of the end of its track. (Until 2026-12-11 it had to
reach the end exactly, while a step shorter than 0.01 is not taken: about 1 drive in 400 stopped a
hair short and never arrived, so its figures never boarded and the level could not be finished.)

The rules state always matches the screen: a figure boards in the rules when its hop starts, a bay is
freed when its full vehicle starts to leave. `Game.gen` is bumped on undo/restart/redraw so that
animations still in flight are ignored.

Themes are data only. Adding one: copy the shape described in `dev/ART-GUIDE.md` into
`js/themes/<id>.js`, import it in `js/main.js` (`THEMES`) and list the file in `sw.js`. A theme may
bring its own things for the floor of the lot (`floor`, as the ninjas do); without it `FLOOR` in
`board.js` is used.

Sound goes by theme id in `js/audio.js`: `VOICES` (who makes the effects: `who()`, and the branches
in `go`, `bump`, `depart`, `full`, `lift`) and `TUNES` (the music). **A theme id that audio.js does not
know gets the city voices, police siren included, and the city tune**, so a new theme needs both.
The ninjas have a lighter engine, no horns or sirens (each clan plucks its own notes on a string, in
the scale of the ninja tune) and a kite in the wind for the lift.

Music: every theme has its own tune, and a fourth one (`demo`: E minor, 150 BPM, in the manner of
90s demo and cracktro music) is shared by all of them. The two take turns (`playlistOf()`): each plays
once through, about 85 seconds, and the next starts on the beat of what would have been the repeat
(`handOver()`), with no fade; the old tune's echo rings out over the new intro. A theme always starts
with its own tune. Switching the music off and on starts the tune whose turn it was from the top.

## Working on it

```sh
python3 -m http.server 8000        # then open http://localhost:8000/ (ES modules need http)
node dev/test-core.mjs 60          # generate + check + solve 60 levels per track, difficulty table
node dev/check-sw.mjs              # offline file list complete?
node dev/cdp.mjs dev/tests/smoke.json   # headless Chrome run; screenshots land in dev/shots/
```

- `?debug` exposes `window.IN` (`IN.startLevel('hard', 30)`, `IN.game.autoplay()`, `IN.save`, ...).
- `node dev/test-core.mjs 40 7` checks the levels as a small device gets them (ladder capped at 7).
- `dev/tests/*.json`: `smoke` (home, level 1, autoplay a level), `tour` (window resizes, hint,
  stuck dialog, boosters, menus, Hungarian), `soak` (five levels with undo and redraws fired at
  intervals), `fixes` (undo after an extra bay, lift on a mystery vehicle, redraw right after a
  win), `obstacles` (first sleeper and its explanation, a tap on a sleeper, the lift on one of a
  pair and undo after it, a large hard level with all three played out), `traffic` (four levels tapped as fast as possible: closest approach of two moving vehicles,
  longest wait, vehicles that had to squeeze through), `jam` (stops at the first stuck vehicles and
  prints who waits for whom), `look` (screenshots of road, bays and lot floor, largest lot), `sizes`
  (phone and iPad screenshots), `ninja` (the ninja theme: home, theme picker, a level played to
  the end, the largest lot, the lift), `pwa` (needs `python3 -m http.server 8377`: caching,
  installability, offline reload).
- `dev/preview.html?theme=<id>` shows all art of a theme; `dev/audio-test.html` has a button per
  sound; `dev/icon.html` renders the app icons (see the comment in the file).
- `node dev/play.mjs <tune> [<tune> ...]` plays tunes by themselves (rendered in headless Chrome);
  `--save file.wav` keeps the sound.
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

2026-12-11, later: obstacles (sleepers, roped pairs, barriers with a key). Checked with the core test
(60 levels per track, also as a 6x6 and a 8x7 device gets them) and in headless Chrome
(`dev/tests/obstacles.json`). Not seen by the children yet: whether the badges, ropes and barriers
are clear enough on the smallest cells (48 px), and whether the easy track should have them at
all, is to be found out. Their three sounds (snore, wake, barrier) have not been listened to either.

2026-12-11, later: ninja theme added. Verified in headless Chrome (art preview, a level played to the
end, largest lot, lift) and with the offline measurements of `dev/audio-test.html?offline` (levels and lengths of every ninja
effect and of the tune). Nobody has listened to the ninja sounds or the tune yet.

2026-12-12: second tune (`demo`) that takes turns with the theme's own. Checked with the offline
measurements of `dev/audio-test.html?offline` (level, length, every pattern, stopping) and the
hand-over in both directions in headless Chrome. Nobody has listened to it yet:
`node dev/play.mjs city demo` plays it.

Ideas not built: sticker album of the vehicles as a reward, more themes (fairy tale, sweet shops,
holiday), a volume slider, two-seat vehicles for very short levels.
