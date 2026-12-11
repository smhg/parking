# Art guide for themes

**Instappen!** is a browser puzzle game for two children (almost 6 and 10). A parking lot seen from
above is packed with vehicles. A queue of little figures waits on the pavement. The player taps a
vehicle; if nothing is in front of it, it drives out to a boarding bay, and the figures of the same
kind hop in. A full vehicle drives away. Blocked vehicles cannot leave.

A **theme** decides who the figures are and what the vehicles look like. The rules, levels and layout
are the same for every theme. Each theme has exactly **6 types**; a type is one kind of figure plus
its two vehicles (a short one and a long one). The player matches figure to vehicle mostly **by
colour**, so the 6 type colours must be unmistakably different from each other, also for a
5-year-old on a small tablet, and each figure must share its vehicle's main colour.

Everything must look **cute, friendly, colourful and clean**: a flat cartoon style with chunky
rounded shapes and a dark outline. Nothing scary, no weapons.

## Files

- `js/themes/<id>.js`: one theme. **You only edit the theme file you were given.**
- `js/art.js`: turns the markup into `<symbol>`s. Do not edit.
- `dev/preview.html`, `dev/shot.sh`: preview and headless screenshot. Do not edit.

If you think shared code needs a change, do not make it; describe it in your final report.

## The module

```js
// js/themes/<id>.js
export default {
  id: 'city',
  name: { nl: 'Hulpdiensten', hu: 'Segítők' },
  palette: { /* see Palette */ },
  types: [
    {
      id: 'police',
      name: { nl: 'Politie', hu: 'Rendőrség' },
      color: '#2F74D8',          // the type's main colour (also used by the game for seat dots)
      car: `...`,                // short vehicle, SVG markup for viewBox 0 0 100 200
      truck: `...`,              // long vehicle,  SVG markup for viewBox 0 0 100 300
      person: `...`,             // the figure,    SVG markup for viewBox 0 0 60 80
    },
    // ... 6 types in total
  ],
  lift: `...`,                   // SVG markup for viewBox 0 0 120 120, see Lift
  icon: `...`,                   // SVG markup for viewBox 0 0 100 100, emblem for the theme picker
  hero: `...`,                   // SVG markup for viewBox 0 0 400 240, home screen illustration
  floor: [`...`, ...],           // optional, see Floor
};
```

All markup is the **inside** of an `<svg>` (no `<svg>` wrapper, no XML header). Plain template
strings; small helper functions inside the file to share shapes (wheels, faces, a body outline) are
welcome and keep the two vehicles of a type and the six figures consistent.

## Vehicles (`car` 100×200, `truck` 100×300)

- Seen **straight from above**, pointing **up**: the front bumper is at the top (small y), the rear
  at the bottom. The game rotates the art to face right, down or left.
- Fill the box but keep a margin: the body sits within x 10…90 and y 8…(height − 8). Small things
  (mirrors, ears, a ladder tip, a tail) may reach x 4…96 and y 3…(height − 3). Neighbouring
  vehicles are parked right next to each other, so nothing may leave the box.
- **The front must be obvious at a glance**, because the vehicle can only drive forwards and the
  child has to see where it will go: a windscreen near the front, headlights, a bonnet, (for animal
  cars) ears and a face at the front and a tail at the back.
- The main colour of the type covers most of the roof/body. On a lot 40 to 64 px wide per vehicle
  the type must still be recognisable from colour plus one or two big, simple features (a light
  bar, a ladder, a red cross, ears).
- `car` and `truck` of one type clearly belong together (same colour, same features) but are
  different vehicles, not one stretched.
- No letters, digits or text (the art is rotated and the game is bilingual).
- Symmetric left/right is best.

## Figures (`person`, 60×80)

- Seen from the **front**, standing, facing the viewer; cute proportions with a big head.
  Feet at about y 76, top of the head/hat at about y 4, the figure centred on x 30, roughly 44 wide.
- Shown at only about 42×56 px in the queue, up to 28 at once: bold shapes, the type's main colour
  on most of the body (uniform, fur), a simple happy face, and one clear attribute of the type (cap,
  helmet, ears). No tiny details.
- Never rotated.

## Lift (120×120)

A booster lets the player pick up a blocked vehicle and carry it out through the air. `lift` is the
thing that carries it, seen from above or as a simple emblem, hovering over the vehicle (the game
draws it over the vehicle's centre, at about the vehicle's width, and wobbles it). For example a
helicopter seen from above, or a bunch of balloons. Centre it on (60, 60).

## Icon (100×100) and hero (400×240)

- `icon`: a simple emblem of the theme for a round button, readable at 56 px.
- `hero`: a cheerful illustration for the home screen, wide format, drawn on a transparent
  background (the page behind it has the `bg` colour). It may show the vehicles from the side or
  three-quarter view and a few figures. This is the one place for a little more detail (up to about
  120 elements).

## Floor (optional)

`floor` is a list of small things that lie on the floor of the lot and show up as it empties
(petals, a puddle, a stepping stone). Each is SVG markup for one parking cell: a box of 100×100
with **0,0 in the middle**. The game puts one in about a fifth of the cells, turned by a multiple
of 90° and scaled a little. Keep them flat, pale and half transparent, without outline: they must
never look like something to tap. Without `floor` the theme gets the city's oil stains and manhole
covers.

## Palette

`palette` holds CSS colours for the playfield and the interface. All keys are required:

| key | used for |
|---|---|
| `bg`, `bg2` | page background (vertical gradient from `bg` to `bg2`) |
| `ground` | playfield ground around the roads |
| `road`, `roadLine` | the road around the lot and its dashed centre line |
| `lot`, `lotLine` | the parking lot surface and the thin lines between parking cells |
| `walk`, `walkLine` | the pavement the queue stands on, and its tile lines |
| `slot`, `slotLine` | a boarding bay (fill and dashed outline) |
| `ui`, `uiDark`, `uiText` | main buttons: face, darker bottom edge, label colour |
| `panel`, `text` | dialog background and the text colour on it |
| `outline` | the outline colour used in the art |

The vehicles and figures must stand out clearly from `lot`, `road`, `slot` and `walk`: keep those
surfaces calm and of medium/low saturation, and never close to one of the 6 type colours.

## Style rules

- One outline colour for the whole theme (`palette.outline`, a dark colour, not pure black).
  Stroke width 5 for vehicle silhouettes, 3 for inner details; 3 for figure silhouettes, 2 for
  details. `stroke-linejoin="round"` and `stroke-linecap="round"`.
- Flat fills, plus at most a lighter highlight and a darker shade shape per object. No gradients
  needed; if you do use anything with an `id` (gradient, clipPath), the id must start with
  `<themeId>-` and be unique in the file.
- **No filters, no `<text>`, no `<image>`, no animation, no scripts, no external references.** The
  game runs on a slow tablet.
- Budget: about 35 elements per vehicle, about 20 per figure.

## Checking your work

```sh
dev/shot.sh "dev/preview.html?theme=<id>" dev/shots/<id>.png 1400 1750
```

Then look at the PNG with your image-reading tool. The page shows every type large, a mock game
scene at real sizes (queue, boarding bays, a lot with all four rotations), the lift, icon, hero and
palette. Check, and iterate until all of these hold:

- the 6 types cannot be confused with each other at lot size and at queue size;
- each figure obviously belongs to its vehicles;
- every vehicle's front is obvious in all four rotations;
- nothing is clipped by its box; vehicles stand out from the lot, figures from the pavement;
- it looks cute and finished, like one family.

To zoom in, pass a smaller window (the page starts at the top-left) or take a larger screenshot.
Uses only the installed `google-chrome`: do not install anything. Keep any scratch files inside
`dev/shots/` (it is git-ignored). Run one simple command per shell call (no pipes, `&&` chains or
loops), and do not delete files (`rm`) or kill processes.
