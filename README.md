# Squishy Blobs 🎁

A tiny, phone-first 3D toy: pick a mystery box, tap it open, and meet a squishy blob. Every blob is a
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
| Tap a box 3× | Bow pops off → ribbons rip off → box bursts open |
| Tap a blob | Poke: it dents, ripples and reacts |
| Press & hold | Squeeze: a dent grows under your finger |
| Drag | Stretch it and pull it around |
| Drag & let go fast | Fling it |
| Two fingers on one blob | Pull it in two directions |
| Tap the floor | Shockwave: nearby blobs hop |
| Tilt / shake the phone | Gravity tilts; shaking makes everyone jump |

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
js/main.js        scene, camera, touch input, tilt/shake, box → blob flow
js/blob.js        soft-body blob, face, accessories
js/types.js       the eight personalities
js/box.js         mystery gift box
js/fx.js          confetti, sparkles, coins, flying debris
js/audio.js       synthesized squish/boing/giggle sounds + Kenney samples
tests/smoke.mjs   browser test (Playwright)
```

## Tests

```bash
npm test     # plays the unwrap flow and pokes/drags/flings every blob in headless Chromium
```

Screenshots from the run land in `tests/out/`.

## Credits

See [CREDITS.md](CREDITS.md).
