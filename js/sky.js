// Time-of-day mood from the (game) clock: dawn pink, bright day, orange dusk, blue night with a
// warm lamp glow and fireflies.
import * as THREE from 'three';

const KEYS = [
  // hour, background, hemi sky, hemi ground, hemi int, sun colour, sun int, floor tint, env, night
  [0, '#232a5e', '#7880d0', '#22304a', 0.45, '#a9b8ff', 0.35, '#7d86c4', 0.35, 1],
  [5, '#232a5e', '#7880d0', '#22304a', 0.45, '#a9b8ff', 0.35, '#7d86c4', 0.35, 1],
  [6.5, '#ffc9d9', '#ffd6e6', '#c8e6a8', 0.6, '#ffb59a', 1.0, '#ffe8e0', 0.55, 0.1],
  [9, '#bfe8ff', '#ffffff', '#b8e0a0', 0.75, '#fff4e6', 1.5, '#ffffff', 0.7, 0],
  [17, '#bfe8ff', '#ffffff', '#b8e0a0', 0.75, '#fff4e6', 1.5, '#ffffff', 0.7, 0],
  [19, '#ffb999', '#ffc7a6', '#d8c090', 0.6, '#ff9a6b', 1.1, '#ffd8c0', 0.5, 0.25],
  [20.5, '#232a5e', '#7880d0', '#22304a', 0.45, '#a9b8ff', 0.35, '#7d86c4', 0.35, 1],
  [24, '#232a5e', '#7880d0', '#22304a', 0.45, '#a9b8ff', 0.35, '#7d86c4', 0.35, 1],
];
const C = (h) => new THREE.Color(h);
const KC = KEYS.map((k) => ({ h: k[0], bg: C(k[1]), sky: C(k[2]), ground: C(k[3]), hi: k[4], sun: C(k[5]), si: k[6], floor: C(k[7]), env: k[8], night: k[9] }));

// Soft round glow so fireflies aren't square points.
function glowDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function phaseName(hour) {
  if (hour < 5.5 || hour >= 20.5) return { icon: '🌙', name: 'Night' };
  if (hour < 8) return { icon: '🌅', name: 'Morning' };
  if (hour < 17.5) return { icon: '☀️', name: 'Day' };
  return { icon: '🌇', name: 'Evening' };
}

export class Sky {
  constructor({ scene, hemi, sun, floor }) {
    Object.assign(this, { scene, hemi, sun, floor });
    this.lamp = new THREE.PointLight(0xffc27a, 0, 9, 1.6);
    this.lamp.position.set(-1.2, 2.6, 1.2);
    scene.add(this.lamp);
    const n = 40;
    const geo = new THREE.BufferGeometry();
    this.ff = new Float32Array(n * 3);
    this.ffSeed = Array.from({ length: n }, () => [Math.random() * 6.28, 0.3 + Math.random() * 0.7, Math.random() * 6.28]);
    geo.setAttribute('position', new THREE.BufferAttribute(this.ff, 3));
    this.fireflies = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xfff2a0, size: 0.16, map: glowDot(), alphaTest: 0.01, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.fireflies.frustumCulled = false;
    scene.add(this.fireflies);
    this.night = 0;
    this.tmp = { bg: new THREE.Color(), a: new THREE.Color() };
  }

  update(hour, t, bounds) {
    let i = 0;
    while (i < KC.length - 2 && KC[i + 1].h <= hour) i++;
    const a = KC[i], b = KC[i + 1];
    const k = THREE.MathUtils.smoothstep(hour, a.h, b.h);
    const L = (x, y) => x + (y - x) * k;
    const bg = this.tmp.bg.copy(a.bg).lerp(b.bg, k);
    this.scene.background.copy(bg);
    this.scene.fog.color.copy(bg);
    this.hemi.color.copy(a.sky).lerp(b.sky, k);
    this.hemi.groundColor.copy(a.ground).lerp(b.ground, k);
    this.hemi.intensity = L(a.hi, b.hi);
    this.sun.color.copy(a.sun).lerp(b.sun, k);
    this.sun.intensity = L(a.si, b.si);
    const ang = ((hour - 6) / 12) * Math.PI; // sweeps across during the day
    this.sun.position.set(Math.cos(ang) * -6, Math.max(2, Math.sin(ang) * 8), 5);
    this.floor.material.color.copy(a.floor).lerp(b.floor, k);
    this.scene.environmentIntensity = L(a.env, b.env);
    this.night = L(a.night, b.night);
    this.lamp.intensity = this.night * 14;
    document.documentElement.style.setProperty('--sky', '#' + bg.getHexString());

    this.fireflies.material.opacity = this.night * 0.9;
    if (this.night > 0.05) {
      const hw = bounds.hw, z0 = bounds.zMin, z1 = bounds.zMax;
      for (let j = 0; j < this.ffSeed.length; j++) {
        const [p, sp, q] = this.ffSeed[j];
        this.ff[3 * j] = Math.sin(t * 0.13 * sp + p) * hw;
        this.ff[3 * j + 1] = 0.5 + Math.sin(t * 0.9 * sp + q) * 0.35 + sp;
        this.ff[3 * j + 2] = z0 + (z1 - z0) * (0.5 + 0.5 * Math.sin(t * 0.11 * sp + q * 2));
      }
      this.fireflies.geometry.attributes.position.needsUpdate = true;
    }
  }
}
