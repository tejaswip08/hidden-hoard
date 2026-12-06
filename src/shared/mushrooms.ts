/**
 * Healing mushrooms: 3-4 a day around the forest, +MUSHROOM_HEAL health each.
 * Deterministic from the day key, on clear dry ground away from the buildings.
 */
import { LAYOUT, underBuilding, waterField } from './layout.ts';

export const MUSHROOM_HEAL = 20;
export const MUSHROOM_PICKUP_RADIUS = 1.6;
export type Mushroom = { id: string; p: [number, number] };

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const SOLIDS = [
  ...LAYOUT.trees.filter((t) => !t.far).map((t) => ({ p: t.p, r: 0.4 * t.s + 0.6 })),
  ...LAYOUT.rocks.map((r) => ({ p: r.p, r: 0.5 * r.s + 0.6 })),
  ...LAYOUT.props.filter((p) => p.col).map((p) => ({ p: p.p, r: p.col * p.s + (p.len ? p.len * p.s / 2 : 0) + 0.6 })),
];

export const dailyMushrooms = (dayKey: string): Mushroom[] => {
  const r = rng(hash('mushrooms:' + dayKey));
  const count = 3 + Math.floor(r() * 2); // 3-4
  const P = LAYOUT.play, out: Mushroom[] = [];
  for (let tries = 0; out.length < count && tries < 500; tries++) {
    const x = +(P.x0 + 4 + r() * (P.x1 - P.x0 - 8)).toFixed(2), z = +(P.z0 + 4 + r() * (P.z1 - P.z0 - 8)).toFixed(2);
    if (waterField(x, z) < 1 || underBuilding(x, z)) continue;
    if (SOLIDS.some((s) => Math.hypot(s.p[0] - x, s.p[1] - z) < s.r)) continue;
    if (out.some((m) => Math.hypot(m.p[0] - x, m.p[1] - z) < 25)) continue; // spread across the map
    out.push({ id: `${dayKey}-m${out.length}`, p: [x, z] });
  }
  return out;
};
