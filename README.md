# Squishy Blobs 🥚

A tiny, phone-first 3D care game: pick one of three eggs, tap it open, and raise the squishy blob
inside on a cozy farm ranch, on your phone's real clock (three meals a day and a bedtime). The
full plan is in [docs/DESIGN.md](docs/DESIGN.md); **stage 1** (one blob, meals, sleep, strikes,
saving), **stage 2a** (the ranch, beds, unlockable toys, reset) and **stage 2b** (growing up,
traits, a second blob on day 4, friendship hearts and the Bestie) and **stage 3** (trio cards, the
shelf and the playground) are built. Every blob is a
real-time soft body, so it squashes into the floor, ripples when poked, stretches when dragged,
dents when squeezed, and wobbles when flung. Each of the eight blobs has its own squish personality.

## Play

```bash
npm start            # serves the game on http://localhost:8080
```

Open it on your phone (same Wi‑Fi: `http://<your-computer-ip>:8080`). No build step and no
dependencies: three.js is vendored in `vendor/three`.

| Gesture | What happens |
| --- | --- |
| Tap an egg 3× | Crack, crack, hatch; the other two eggs vanish in smoke |
| 🍓 Feed | Pick a treat from the tray: tap to toss it, or drag it onto the blob |
| 🌙 Sleep | Tuck your blob in at bedtime (or nap time, for nappers); it hops into its bed |
| Drag the blob onto its bed | Also tucks it in |
| Toy bar (bottom left) | 🪵 stick to poke and throw (they fetch), then 🔴 bouncy balls, ❄️ freeze ray, 🪶 tickle feather, unlocked by great days of care |
| 🔄 (top right) | Start over (asks first) |
| 🃏 (top right, or My cards on the title) | The shelf: flip cards, ▶ Play in the playground, 💾 save a card as an image |
| 🃏 Card! | Once your trio has been together a whole day: a photo, and the card goes on your shelf (ends the run) |
| Tap the bottom card | Opens the blob card: special, likes, sleep, mood, strikes, growth, quirks, traits, friendship |
| Tap a name chip, or a blob | With two or three blobs, switches the card to that blob |
| Tap a blob | Poke: it dents, ripples and reacts |
| Press & hold | Squeeze: a dent grows under your finger |
| Drag | Stretch it and pull it around |
| Drag & let go fast | Fling it |
| Two fingers on one blob | Pull it in two directions |
| Tap the floor | Shockwave: nearby blobs hop |
| Tilt / shake the phone | Gravity tilts; shaking makes everyone jump |

## Looking after your blob

- Meals: breakfast, lunch and dinner each have a window (shifted for early birds and night owls).
- Bedtime: tuck in within 2 hours of bedtime. Nappers also have an optional afternoon nap.
- A window that passes with no meal or tuck-in is a **strike**. Warnings come 30 minutes before.
  A perfect day heals one strike. Three strikes and the blob floats off to find a new home, and
  three new eggs appear.
- Time keeps going while the app is closed; you get a "while you were away" summary.
- Each great day (every meal and bedtime met) can bring a present with a new toy.
- Each morning after a good day (all checkpoints, or all but one) your blob grows: bigger,
  bouncier, wobblier, and it learns quirks. From day 2 it picks up traits from how you play.
- On day 4 a shiny present brings a second blob of a new species. Feeding favourites at the same
  meal, tucking both in on time, letting them play and gentle boops earn friendship hearts (about
  five days to five). At five hearts a glowing bubble hatches a small Bestie. Three is the most.
- A trio that spends a whole day together can be saved as a card (foil if there were no strikes).
  In the playground, drag blobs off a card to play with them again, with no needs.
- Hidden test panel: tap the 🥚 on the title 5× (or add `?debug` to the URL) for ×60/×144 speed,
  jumps to the next meal, bedtime or morning, and cheats (+ great day, all toys, grow, day 4,
  + heart, Bestie now, card ready).

## The blobs

| Blob | Species | Squish personality |
| --- | --- | --- |
| Wibble | Jelly Wobbler | Translucent jelly, very low damping: ripples travel all the way round |
| Boing | Rubber Bouncer | Stiff and springy, 86% bounce, hops on its own |
| Mochi | Dough Dumpling | Over-damped: dents stay for seconds, splats flat and slowly puffs back |
| Gloop | Sticky Slime | Sticks to the floor, stretches into long strings, *schlorp* when it lets go |
| Puffle | Puffer Pal | Inflates with each poke, spikes pop out, then deflates zooming around |
| Zing | Crystal Jelly | Very stiff: high-frequency shimmer, chimes and sparkles |
| Splort | Splitting Blob | Double-tap or fling hard to split in two; the halves find each other and merge |
| Peep | Shy Sprout | Scoots away from your finger, blushes and giggles when caught |

The numbers behind each personality (stiffness, damping, ripple speed, bounce, stickiness…) live
at the top of `js/types.js` and are easy to tweak.

## How the squish works

`js/blob.js` simulates each blob as a body point plus ~2,300 skin points on a sphere. Every skin
point has a spring back to its rest shape, a coupling to its neighbours (so a poke travels as a
ripple), inertia when the body is jolted, and collisions with the floor, walls, boxes and other
blobs. A whole-body squash/stretch matrix flattens blobs against the floor and stretches them along
their flight path while roughly keeping their volume. Physics runs at a fixed 120 Hz.

## Files

```
index.html        page + import map
css/style.css     UI
js/main.js        scene, camera, touch input, tilt/shake, eggs → raising flow, care UI
js/care.js        meals, sleep, strikes, healing, catch-up (pure logic, unit-tested)
js/clock.js       game clock (real time, or sped up from the test panel)
js/save.js        versioned save in localStorage
js/profiles.js    each species' likes, dislikes and sleep type
js/egg.js         the three eggs
js/sky.js         time-of-day sky, lamp and fireflies
js/ranch.js       the farm: grass, fence, barn, hay, trough, tree, hills, flowers, pet beds
js/toys.js        stick, bouncy balls, freeze ray, toy list and unlock rules
js/blob.js        soft-body blob, face, care expressions
js/types.js       the eight personalities
js/box.js         gift box (brings new toys)
js/fx.js          confetti, sparkles, coins, flying debris
js/audio.js       synthesized squish/boing/giggle sounds + Kenney samples
tests/care.test.mjs  care logic unit tests
tests/smoke.mjs   browser test (Playwright)
```

## Tests

```bash
npm test     # care unit tests, then a headless Chromium run: squish every blob, then a full care run
```

Screenshots from the run land in `tests/out/`.

## Hosting

- **GitHub Pages:** `.github/workflows/pages.yml` runs the unit tests, then publishes the game files
  (`index.html`, `css`, `js`, `assets`, `vendor`) on every push to `main`. One-time setup: the repo
  must be public (or on GitHub Pro), and Settings → Pages → Source must be "GitHub Actions". The
  site is at `https://canaroo.github.io/squishy-blobs/`. All paths are relative, so it works in
  that sub-folder.
- **Netlify** (`netlify.toml`, squishy-blobs.netlify.app) is still up while the GitHub version is
  checked, and can be retired after that.

## Credits

See [CREDITS.md](CREDITS.md).
