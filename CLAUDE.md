# Squishy Blobs: working notes for Claude

Static site, no build step. three.js is vendored in `vendor/three` and loaded through the import map
in `index.html`; don't add a bundler or npm dependencies without asking.

## Testing before a push

`npm test` runs the unit tests (`tests/*.test.mjs`, seconds) and then `tests/smoke.mjs` in
headless Chromium (Playwright is preinstalled in cloud sessions) at iPhone 13 size. The browser run
pokes, squeezes, drags and flings every blob type and checks the soft bodies stay finite, inside
the playpen and within their stretch limits, then plays a care run on a fake clock (hatch, feed,
drag into bed, next morning, reload, a toy present, every toy, three strikes, start over, the
reset button, friends, cards, the house, the wheel and word bubbles). It takes about 8 minutes. For care-logic
changes, also run the unit tests under a few time zones, e.g. `TZ=Pacific/Auckland node --test
tests/care.test.mjs`. Look at the screenshots in `tests/out/` after visual changes.

A failing run must be fixed before pushing.

## Tuning blobs

Personality numbers live at the top of each entry in `js/types.js`. Physics runs at 120 Hz
(`SUB` in `js/main.js`); very stiff values (k + 2·wave above ~5,000) can go unstable, so re-run the
test after raising `k` or `wave`.

## Assets

Only CC0 or MIT assets. Record anything new in `CREDITS.md`. kenney.nl and polyhaven.com are
blocked from cloud sessions; Kenney's GitHub starter kits (raw.githubusercontent.com) work.

## Care game

The design is in `docs/DESIGN.md`, built in stages (stages 1, 2a, 2b, 3 and 4 are done). Care rules are pure functions
in `js/care.js` (growth in `js/growth.js`, friendship in `js/friends.js`, cards in `js/cards.js`, speech lines in `js/speech.js`) working in local time; keep them
free of DOM and three.js so they stay unit-tested (`tests/*.test.mjs`).
Never say a blob "died": it "floats off to find a new home" (poof).

## Hosting

The game is published to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`
(`https://canaroo.github.io/squishy-blobs/`). Work lands on `main` through a pull request. Keep all
asset paths relative (no leading `/`), because the site lives in the `/squishy-blobs/` sub-folder.
The deploy also stamps `sw.js` (offline support for the installed app) with the version and file
list (`tools/build-sw.mjs`); add any new top-level file to the copy step in the workflow. The
service worker is skipped on localhost, so tests always load fresh files.
