/**
 * The floating island's organic outline. The playable rectangle (LAYOUT.play) is untouched: the
 * outline always lies OUTSIDE the walkable area (play rect + roaming margin, >= 2.5 m clear), so it
 * only reshapes what the player sees beyond the edge: an irregular, amoeba-like coastline with bays and
 * headlands instead of a rectangular board. Deterministic, shared by the 3D world and the minimap.
 */
import { LAYOUT } from './layout.ts';

export const ISLAND_SAMPLES = 360;

const rayRect = (c: number, s: number, hx: number, hz: number) => Math.min(hx / Math.max(1e-6, Math.abs(c)), hz / Math.max(1e-6, Math.abs(s)));
/** smooth max / min so the outline never runs along a straight clamp line */
const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const THREE_lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const rectDist = (x: number, z: number, hx: number, hz: number) => Math.max(Math.abs(x) - hx, Math.abs(z) - hz);
/** where each river leaves the walkable area: the coast bites into a bay there and the river falls off the edge */
export const RIVER_EXITS: { angle: number; p: [number, number]; dir: [number, number]; w: number }[] = (() => {
  const R = LAYOUT.play, out: { angle: number; p: [number, number]; dir: [number, number]; w: number }[] = [];
  for (const river of LAYOUT.rivers) for (const pts of [river, [...river].reverse()]) {
    if (rectDist(pts[0]![0], pts[0]![1], R.x1 + 4, R.z1 + 4) < 0) continue; // this end stays inside the map
    // walk inwards to the first point inside the roaming rect + 2.5 m: that is the lip of the fall
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!;
      if (rectDist(b[0], b[1], R.x1 + 6.5, R.z1 + 6.5) > 0) continue;
      const dx = a[0] - b[0], dz = a[1] - b[1], l = Math.hypot(dx, dz) || 1;
      out.push({ angle: Math.atan2(b[1], b[0]), p: [b[0], b[1]], dir: [dx / l, dz / l], w: b[2] });
      break;
    }
  }
  return out;
})();

/** island radius (from the map centre) for each of ISLAND_SAMPLES angles */
export const ISLAND_RADII: Float32Array = (() => {
  const P = LAYOUT.play, W = LAYOUT.world;
  const out = new Float32Array(ISLAND_SAMPLES);
  for (let i = 0; i < ISLAND_SAMPLES; i++) {
    const a = (i / ISLAND_SAMPLES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    // never closer than this to the walkable area (the play rect + the 4 m roaming margin + 2.5 m)
    // (wobbled outwards only, so even where the coast hugs the limit it never runs straight)
    const inner = rayRect(c, s, P.x1 + 6.5, P.z1 + 6.5) + 0.9 + 0.8 * Math.sin(11 * a + 0.5) + 0.5 * Math.sin(19 * a + 2.3) + 0.3 * Math.sin(31 * a);
    // a soft superellipse a little past the terrain, broken up by layered waves: bays, headlands, coves
    const n = 4.2, ea = W.x1 + 5, eb = W.z1 + 5;
    const base = Math.pow(Math.pow(Math.abs(c / ea), n) + Math.pow(Math.abs(s / eb), n), -1 / n);
    const wave = 0.075 * Math.sin(3 * a + 1.3) + 0.055 * Math.sin(5 * a + 0.4) + 0.04 * Math.sin(7 * a + 2.1) + 0.022 * Math.sin(12 * a + 0.7) + 0.012 * Math.sin(21 * a + 1.9);
    let raw = base * (1 + wave);
    // rivers carve a bay where they pour off the island
    for (const e of RIVER_EXITS) {
      const d = Math.abs(Math.atan2(Math.sin(a - e.angle), Math.cos(a - e.angle)));
      raw = THREE_lerp(raw, inner, Math.exp(-((d / 0.07) ** 2)));
    }
    out[i] = smax(raw, inner, 3);
  }
  return out;
})();
/** outline radius at an angle (linear between samples) */
export const islandRadiusAt = (angle: number) => {
  const f = (((angle / (Math.PI * 2)) % 1) + 1) % 1 * ISLAND_SAMPLES;
  const i = Math.floor(f), k = f - i;
  return ISLAND_RADII[i % ISLAND_SAMPLES]! * (1 - k) + ISLAND_RADII[(i + 1) % ISLAND_SAMPLES]! * k;
};
/** inside the island (pad > 0 = keep that far from the edge) */
export const inIsland = (x: number, z: number, pad = 0) => Math.hypot(x, z) < islandRadiusAt(Math.atan2(z, x)) - pad;
/** the outline as points (for meshes and the minimap) */
export const islandOutline = (samples = ISLAND_SAMPLES): [number, number][] =>
  Array.from({ length: samples }, (_, i) => { const a = (i / samples) * Math.PI * 2, r = islandRadiusAt(a); return [Math.cos(a) * r, Math.sin(a) * r] as [number, number]; });
