# Instappen!

A puzzle game for children: a parking lot full of vehicles, a queue of passengers, and only the
vehicles that are not blocked can drive out to pick up their own passengers.

- Three themes: city services, cute animals and ninjas
- Three difficulty tracks with endless generated levels
- Later levels add sleeping vehicles, pairs tied together with a rope, and barriers that need a key
- Dutch and Hungarian
- Installable on a tablet (PWA), works offline, no accounts, no ads, nothing leaves the device

Run it locally:

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

No build step and no dependencies. See [DESIGN.md](DESIGN.md) for how it works.

## Listening to the music

All sound is synthesized in `js/audio.js`. To hear just the tunes, without the game:

```sh
node dev/play.mjs                        # lists the tunes: city, animals, ninja, demo
node dev/play.mjs demo                   # plays one tune once through
node dev/play.mjs city demo              # one after the other, handing over as in the game
node dev/play.mjs demo --save demo.wav   # writes a WAV file instead of playing it
```

It needs `google-chrome` (it renders the sound headless, which takes about half a minute) and one of
`pw-play`, `paplay`, `aplay`, `ffplay` or `afplay` to play it. In the game every theme's own tune
takes turns with the `demo` tune.
