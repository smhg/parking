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
