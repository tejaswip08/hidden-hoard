/**
 * Daily loot: exactly 10 pieces tucked beside obstacles (rocks, stumps, logs, crates...), always
 * 4 silver + 3 gold + 2 jewels + 1 diamond = ◆ 100 if a player collects them all.
 * Deterministic from the day key, so server and client agree without sending positions,
 * and every player sees the same layout that day. Values are in gems (◆).
 */
import { LAYOUT, underBuilding, waterField } from './layout.ts';

export type LootKind = 'silver' | 'gold' | 'jewel' | 'diamond';
export type Loot = { id: string; kind: LootKind; p: [number, number]; value: number };

export const LOOT_TYPES: Record<LootKind, { name: string; value: number; count: number }> = {
  silver: { name: 'Silver coin', value: 5, count: 4 },
  gold: { name: 'Gold coin', value: 10, count: 3 },
  jewel: { name: 'Jewel', value: 15, count: 2 },
  diamond: { name: 'Diamond', value: 20, count: 1 },
};
/** the fixed daily mix, shuffled per day: 10 pieces, ◆ 100 in all */
const MIX = (Object.keys(LOOT_TYPES) as LootKind[]).flatMap((k) => Array.from({ length: LOOT_TYPES[k].count }, () => k));
/** how close the hero must be to pick a piece up (server allows a little slack) */
export const LOOT_PICKUP_RADIUS = 1.4;

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** obstacles a coin can hide beside: rocks plus solid props, never under a building or in water */
const OBSTACLES = [
  ...LAYOUT.rocks.map((r) => ({ p: r.p, r: 0.5 * r.s })),
  ...LAYOUT.props.filter((p) => p.col > 0 && !p.len).map((p) => ({ p: p.p, r: p.col * p.s })),
].filter((o) => !underBuilding(o.p[0], o.p[1]) && waterField(o.p[0], o.p[1]) > 0.6);

/** every solid thing a coin must not sit inside */
const SOLIDS = [
  ...LAYOUT.trees.filter((t) => !t.far).map((t) => ({ p: t.p, r: 0.35 * t.s })),
  ...OBSTACLES,
];
const clear = (x: number, z: number) =>
  waterField(x, z) > 0.6 && !underBuilding(x, z) && SOLIDS.every((s) => Math.hypot(s.p[0] - x, s.p[1] - z) > s.r + 0.6) &&
  x > LAYOUT.play.x0 + 1 && x < LAYOUT.play.x1 - 1 && z > LAYOUT.play.z0 + 1 && z < LAYOUT.play.z1 - 1;

export const dailyLoot = (dayKey: string): Loot[] => {
  const r = rng(hash('loot:' + dayKey));
  const kinds = MIX.map((k) => ({ k, o: r() })).sort((a, b) => a.o - b.o).map((x) => x.k);
  const count = kinds.length; // 10
  const pool = OBSTACLES.map((o, i) => ({ o, i, k: r() })).sort((a, b) => a.k - b.k);
  const out: Loot[] = [];
  for (const { o, i } of pool) {
    if (out.length >= count) break;
    if (out.some((l) => Math.hypot(l.p[0] - o.p[0], l.p[1] - o.p[1]) < 8)) continue; // spread them out
    let spot: [number, number] | null = null;
    const a0 = r() * Math.PI * 2;
    for (let k = 0; k < 8 && !spot; k++) {
      const a = a0 + (k * Math.PI) / 4, d = o.r + 0.75;
      const x = o.p[0] + Math.cos(a) * d, z = o.p[1] + Math.sin(a) * d;
      if (clear(x, z)) spot = [+x.toFixed(2), +z.toFixed(2)];
    }
    if (!spot) continue;
    const kind = kinds[out.length]!;
    out.push({ id: `${dayKey}-l${i}`, kind, p: spot, value: LOOT_TYPES[kind].value });
  }
  return out;
};
