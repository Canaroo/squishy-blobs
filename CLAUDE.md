# Squishy Blobs: working notes for Claude

Static site, no build step. three.js is vendored in `vendor/three` and loaded through the import map
in `index.html`; don't add a bundler or npm dependencies without asking.

## Testing before a push

`npm test` runs `tests/smoke.mjs` in headless Chromium (Playwright is preinstalled in cloud
sessions) at iPhone 13 size. It plays the unwrap flow, then pokes, squeezes, drags and flings every
blob type and checks the soft bodies stay finite, inside the playpen and within their stretch
limits. It takes about 2 minutes. Look at the screenshots in `tests/out/` after visual changes.

A failing run must be fixed before pushing.

## Tuning blobs

Personality numbers live at the top of each entry in `js/types.js`. Physics runs at 120 Hz
(`SUB` in `js/main.js`); very stiff values (k + 2·wave above ~5,000) can go unstable, so re-run the
test after raising `k` or `wave`.

## Assets

Only CC0 or MIT assets. Record anything new in `CREDITS.md`. kenney.nl and polyhaven.com are
blocked from cloud sessions; Kenney's GitHub starter kits (raw.githubusercontent.com) work.
