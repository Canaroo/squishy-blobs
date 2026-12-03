// The eight blob personalities. Each one is a set of soft-body numbers (how stiff, how
// wobbly, how bouncy) plus a few behaviour hooks that give it its own trick.
//
//   k          spring pulling each surface point back to its rest shape (low = squishy)
//   damp       how quickly wobbles die out
//   wave       how far ripples travel across the skin
//   inertia    how much the skin lags when the body is jolted
//   floorK     how hard the floor pushes back (higher = shorter squash)
//   bounce     0..1 restitution off the floor
//   drag       how firmly a finger pulls the body along (low = long stretchy goo)
//   maxStretch how far a grabbed patch may stretch, in radii
//   stretchV   squash-and-stretch along the direction of flight
//   plastic    how much a hard landing flattens it for a while (mochi)

import { sfx, buzz } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export const TYPES = [
  {
    id: 'wibble', name: 'Wibble', species: 'Jelly Wobbler',
    blurb: '100% strawberry wobble. Every poke sends ripples all the way round.',
    tip: 'Poke it and watch the ripples. Shake your phone!',
    color: '#ff3d8b', color2: '#ffc2dc', pattern: 'gradient', mat: 'jelly', radius: 0.62,
    k: 38, damp: 1.0, wave: 620, inertia: 1.4, floorK: 380, bounce: 0.5, friction: 2.5,
    drag: 42, grabK: 170, maxStretch: 1.0, stretchV: 0.05, voice: 1.0,
    face: { eyes: 'open', mouth: 'smile' }, acc: 'cherry',
    onPoke(b, s) { sfx.blub(rnd(0.9, 1.2), s); },
    onLand(b, v) { if (v > 2) sfx.blub(0.8, v / 8); },
    idle(b, dt) {
      b.timer -= dt;
      if (b.timer < 0) { b.timer = rnd(3, 6); b.selfWobble(0.6); }
    },
  },
  {
    id: 'boing', name: 'Boing', species: 'Rubber Bouncer',
    blurb: 'Cannot. Stop. Bouncing. Squash it flat and it springs right back up.',
    tip: 'Tap for a super hop. Fling it off the floor!',
    color: '#ffb300', color2: '#ff6a00', pattern: 'stripes', mat: 'rubber', radius: 0.55,
    k: 230, damp: 4, wave: 160, inertia: 1.0, floorK: 650, bounce: 0.86, friction: 1.2,
    drag: 120, grabK: 220, maxStretch: 0.6, stretchV: 0.08, voice: 1.2,
    face: { eyes: 'open', mouth: 'grin' }, acc: 'antenna',
    onPoke(b, s) { b.v.y += 6 + s * 2; b.v.x += rnd(-1, 1); sfx.boing(1.1, 0.7); },
    onLand(b, v) { if (v > 1.5) sfx.boing(0.8 + Math.min(v, 10) * 0.05, v / 8); },
    idle(b, dt) {
      b.timer -= dt;
      if (b.timer < 0 && b.grounded && !b.grabs.length) {
        b.timer = rnd(2, 4.5);
        b.v.y += rnd(3, 5);
        b.v.x += rnd(-1.2, 1.2);
        b.v.z += rnd(-0.8, 0.8);
      }
    },
  },
  {
    id: 'mochi', name: 'Mochi', species: 'Dough Dumpling',
    blurb: 'Soft, slow and very sleepy. Dents stay for a while before it puffs back.',
    tip: 'Press and hold to leave a fingerprint. Drop it to make it splat.',
    color: '#fff1f4', color2: '#ffc4d4', pattern: 'blush', mat: 'mochi', radius: 0.66,
    k: 5, damp: 6.5, wave: 30, inertia: 1.0, floorK: 300, bounce: 0.08, friction: 6,
    drag: 60, grabK: 90, maxStretch: 0.9, stretchV: 0.03, plastic: 1.4, recover: 0.35, voice: 0.7,
    face: { eyes: 'happy', mouth: 'w' }, acc: 'leaf',
    onPoke(b, s) { sfx.thud(1.6, 0.4 + s * 0.3); },
    onLand(b, v) { if (v > 1.5) { sfx.thud(1, v / 6); b.setExpr({ eyes: 'squint', mouth: 'o' }, 0.6); } },
    idle(b) { b.breathe = 0.03; },
  },
  {
    id: 'goo', name: 'Gloop', species: 'Sticky Slime',
    blurb: 'Sticks to everything. Pull it and it stretches into long gooey strings.',
    tip: 'Drag it slowly off the floor. It hates letting go.',
    color: '#5cf24a', color2: '#c3ff3a', pattern: 'bubbles', mat: 'slime', radius: 0.6,
    k: 26, damp: 2.4, wave: 260, inertia: 1.2, floorK: 340, bounce: 0.12, friction: 9,
    drag: 26, grabK: 120, maxStretch: 2.2, nonlinear: 2.5, stretchV: 0.05, sticky: true, voice: 0.8,
    face: { eyes: 'open', mouth: 'tongue', derp: true }, acc: null,
    onPoke(b, s) { sfx.squish(0.8, 0.5 + s * 0.4); },
    onLand(b, v) { if (v > 1.5) sfx.squish(0.6, v / 6); },
    onUnstick(b) { sfx.schlorp(rnd(0.8, 1.2)); },
  },
  {
    id: 'puff', name: 'Puffle', species: 'Puffer Pal',
    blurb: 'Gets a bit puffed up when poked. Poke it too much and... pfffft!',
    tip: 'Keep tapping to inflate it. See what happens at full puff.',
    color: '#38b6ff', color2: '#e7f7ff', pattern: 'spots', mat: 'gloss', radius: 0.52,
    k: 150, damp: 3, wave: 220, inertia: 1.0, floorK: 520, bounce: 0.6, friction: 3,
    drag: 90, grabK: 180, maxStretch: 0.6, stretchV: 0.05, voice: 1.3,
    face: { eyes: 'open', mouth: 'o' }, acc: 'spikes',
    onPoke(b) {
      if (b.zoom > 0) return;
      b.inflateTarget = Math.min(2.0, b.inflateTarget + 0.22);
      sfx.squeak(0.8 + b.inflateTarget * 0.35, 0.7);
      b.setExpr({ eyes: 'wide', mouth: 'o', blush: 0.6 }, 0.6);
      if (b.inflateTarget >= 1.86) {
        b.zoom = 1.6;
        b.inflateTarget = 1;
        sfx.pfft(1.5);
        buzz(60);
        b.setExpr({ eyes: 'squint', mouth: 'o' }, 1.8);
      }
    },
    onLand(b, v) { if (v > 2) sfx.pop(0.7, v / 10); },
    force(b, a) {
      // Deflating balloon: wild thrust in a wandering direction.
      if (b.zoom > 0) {
        b.zoomDir ??= { x: 1, z: 0 };
        const ang = Math.atan2(b.zoomDir.z, b.zoomDir.x) + rnd(-0.5, 0.5);
        b.zoomDir = { x: Math.cos(ang), z: Math.sin(ang) };
        a.x += b.zoomDir.x * 26;
        a.z += b.zoomDir.z * 16;
        if (b.c.y < 1.6) a.y += 9; // skitters about low, like a balloon let go
      }
    },
    idle(b, dt) {
      if (b.zoom > 0) {
        b.zoom -= dt;
        b.selfWobble(0.15);
        if (b.zoom <= 0) b.setExpr({ eyes: 'happy', mouth: 'smile' }, 1);
      } else if (b.inflateTarget > 1) {
        b.inflateTarget = Math.max(1, b.inflateTarget - dt * 0.07);
      }
    },
  },
  {
    id: 'zing', name: 'Zing', species: 'Crystal Jelly',
    blurb: 'Stiff, shiny and shimmery. It hums with a tiny high-pitched jiggle.',
    tip: 'Tap it fast to make it sing. Drop it to hear it chime.',
    color: '#b28bff', color2: '#7af0ff', pattern: 'gradient', mat: 'crystal', radius: 0.56,
    k: 820, damp: 5, wave: 760, inertia: 1.6, floorK: 600, bounce: 0.55, friction: 2,
    drag: 140, grabK: 300, maxStretch: 0.35, stretchV: 0.03, voice: 1.6,
    face: { eyes: 'sparkle', mouth: 'smile' }, acc: 'crystal',
    onPoke(b, s) {
      sfx.tinkle(rnd(0.9, 1.3), 0.6 + s * 0.4);
      b.world.fx.sparkles(b.c, 0xd8c8ff, 14, b.R);
      b.selfWobble(0.4);
    },
    onLand(b, v) { if (v > 1.5) { sfx.tinkle(0.7 + v * 0.03, v / 6); b.world.fx.sparkles(b.c, 0x9ff3ff, 6, b.R); } },
    idle(b, dt) {
      b.timer -= dt;
      if (b.timer < 0) { b.timer = rnd(2, 5); b.selfWobble(0.25); }
    },
  },
  {
    id: 'twins', name: 'Splort', species: 'Splitting Blob',
    blurb: 'Fling it hard or double-tap it and it splits in two. The halves miss each other.',
    tip: 'Double-tap to split. Leave them be and they merge back.',
    color: '#ff6b4a', color2: '#ffd36b', pattern: 'gradient', mat: 'gloss', radius: 0.64,
    k: 70, damp: 2.2, wave: 360, inertia: 1.3, floorK: 420, bounce: 0.4, friction: 3,
    drag: 80, grabK: 160, maxStretch: 0.9, stretchV: 0.05, voice: 1.0, minRadius: 0.3,
    face: { eyes: 'open', mouth: 'smile' }, acc: 'curl',
    onPoke(b, s) { sfx.blub(1.1 * (0.64 / b.R) ** 0.5, s); },
    onLand(b, v) { if (v > 2) sfx.blub(0.8, v / 8); },
    onDoubleTap(b) { b.world.splitBlob(b); },
    onRelease(b, speed) { if (speed > 9) b.world.splitBlob(b); },
    force(b, a) {
      // Halves drift back together once the split cooldown is over.
      if (b.mergeCooldown > 0 || b.grabs.length) return;
      let best = null, bd = 1e9;
      for (const o of b.world.blobs) {
        if (o === b || o.type !== b.type || o.mergeCooldown > 0) continue;
        const dd = o.c.distanceToSquared(b.c);
        if (dd < bd) { bd = dd; best = o; }
      }
      if (best && b.grounded) {
        const dx = best.c.x - b.c.x, dz = best.c.z - b.c.z, l = Math.hypot(dx, dz) || 1;
        a.x += dx / l * 6;
        a.z += dz / l * 6;
      }
    },
    idle(b, dt) {
      if (b.mergeCooldown > 0) b.mergeCooldown -= dt;
      b.timer -= dt;
      if (b.timer < 0 && b.grounded && b.mergeCooldown <= 0 && b.hasSibling()) {
        b.timer = rnd(0.5, 0.9);
        b.v.y += 2.2; // little scooting hops toward its other half
      }
    },
  },
  {
    id: 'peep', name: 'Peep', species: 'Shy Sprout',
    blurb: 'Very shy. Scoots away from your finger and blushes when you catch it.',
    tip: 'Try to sneak up on it. Catch it and give it a squeeze.',
    color: '#3ee0b0', color2: '#d6fff1', pattern: 'gradient', mat: 'gloss', radius: 0.5,
    k: 110, damp: 3, wave: 260, inertia: 1.1, floorK: 480, bounce: 0.45, friction: 4,
    drag: 100, grabK: 170, maxStretch: 0.7, stretchV: 0.05, voice: 1.4,
    face: { eyes: 'open', mouth: 'small' }, acc: 'sprout',
    onPoke(b, s) {
      sfx.giggle(1.1);
      b.setExpr({ eyes: 'squint', mouth: 'w', blush: 1 }, 1.6);
      b.v.y += 3 + s;
    },
    onGrab(b) { sfx.giggle(1.3); b.setExpr({ eyes: 'squint', mouth: 'w', blush: 1 }, 99); },
    onRelease(b) { b.setExpr({ eyes: 'happy', mouth: 'small', blush: 0.8 }, 1.2); },
    onLand(b, v) { if (v > 2) sfx.pop(1.3, v / 10); },
    force(b, a) {
      // Flee from any finger on the floor nearby.
      const p = b.world.pointerFloor;
      if (!p || b.grabs.length) return;
      const dx = b.c.x - p.x, dz = b.c.z - p.z, d = Math.hypot(dx, dz);
      if (d < 1.6 && d > 0.01) {
        const f = (1.6 - d) * 22;
        a.x += dx / d * f;
        a.z += dz / d * f;
        if (b.grounded && d < 1.1 && b.timer < 0) {
          b.timer = 0.5;
          b.v.y += 2.5;
          b.setExpr({ eyes: 'wide', mouth: 'o', blush: 0.7 }, 0.8);
          sfx.squeak(1.6, 0.25);
        }
      }
    },
    idle(b, dt) { b.timer -= dt; },
  },
];

export const TYPE_BY_ID = Object.fromEntries(TYPES.map((t) => [t.id, t]));

// Precompute floor damping from the desired bounce (spring-damper restitution).
for (const t of TYPES) {
  const e = Math.max(0.02, Math.min(0.97, t.bounce));
  const ln = Math.log(e);
  const zeta = -ln / Math.sqrt(Math.PI * Math.PI + ln * ln);
  t.floorC = 2 * zeta * Math.sqrt(t.floorK);
}
