/**
 * Today's dig spots: CONFIG.glowingSpots fresh places every day, chosen from hundreds of candidates
 * beside rocks, trees, stumps, ruins and other props all over the forest. Spread across the map, and
 * never close to yesterday's spots, so players don't dig the same places day after day.
 * Deterministic from the day key and public (they glow for everyone); WHICH one hides the treasure
 * stays secret on the server (shared/daily.ts with the server secret).
 */
import { CONFIG } from './config.ts';
import { LAYOUT, inGemShop, inHouse, underBuilding, waterField, type Spot } from './layout.ts';

const PROP_NAMES: Record<string, string> = {
  stump: 'Beside an old stump', roots: 'Among twisted roots', log: 'Under a fallen log', rock_formation: 'At the foot of the rock pile',
  thorn_bush: 'Behind the thorn bush', tent: 'By the abandoned tent', campfire: 'Next to the cold campfire', crate: 'Behind a mossy crate',
  barrel: 'Beside the old barrel', lantern_post: 'Under the lantern post', chest: 'Near the empty chest', cottage: 'Behind the ruined cottage',
  signboard: 'Beneath the faded signboard', skeleton: 'By the old bones', ruin_wall: 'At the crumbling wall', broken_house: 'Inside the broken house',
  statue: 'At the statue’s feet', pillar: 'Beside the stone pillar', pillar_broken: 'By the broken pillar', crystal: 'Next to the glowing crystal',
  cave: 'At the cave mouth', well: 'Beside the old well', cart: 'Under the abandoned cart', collapsed_bridge: 'By the collapsed bridge',
};
const ROCK_NAMES = ['Beside a mossy boulder', 'Under a lichen rock', 'Between the grey stones', 'Behind a big boulder'];
const TREE_NAMES = { pine: ['At the roots of a tall pine', 'Under the pine boughs'], round: ['Beneath a wide leafy tree', 'At the foot of an old tree', 'In the shade of a palm'] };

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Anchor = { p: [number, number]; r: number; name: string; kind: string };
const P = LAYOUT.play;
const SOLIDS = [
  ...LAYOUT.trees.filter((t) => !t.far).map((t) => ({ p: t.p, r: 0.35 * t.s + 0.5 })),
  ...LAYOUT.rocks.map((r) => ({ p: r.p, r: 0.5 * r.s + 0.5 })),
  ...LAYOUT.props.filter((p) => p.col > 0).map((p) => ({ p: p.p, r: p.col * p.s + (p.len ? p.len * p.s / 2 : 0) + 0.4 })),
];
const witch = LAYOUT.witchHouse.p;
const clear = (x: number, z: number) =>
  x > P.x0 + 3 && x < P.x1 - 3 && z > P.z0 + 3 && z < P.z1 - 3 &&
  waterField(x, z) > 1.2 && !underBuilding(x, z) && !inHouse(x, z) && !inGemShop(x, z) &&
  Math.hypot(x - witch[0], z - witch[1]) > 7 && Math.hypot(x - LAYOUT.start[0], z - LAYOUT.start[1]) > 6 &&
  SOLIDS.every((s) => Math.hypot(s.p[0] - x, s.p[1] - z) > s.r);

/** every place a treasure could be buried: next to something, so the spot has a name and a story */
const CANDIDATES: Spot[] = (() => {
  const anchors: Anchor[] = [
    ...LAYOUT.spots.map((s) => ({ p: s.p, r: 0.6, name: s.name, kind: s.kind })),
    ...LAYOUT.rocks.map((r, i) => ({ p: r.p, r: 0.5 * r.s + 0.9, name: ROCK_NAMES[i % ROCK_NAMES.length]!, kind: 'rock' })),
    ...LAYOUT.props.filter((p) => PROP_NAMES[p.m]).map((p) => ({ p: p.p, r: p.col * p.s + (p.len ? p.len * p.s / 2 : 0) + 0.9, name: PROP_NAMES[p.m]!, kind: 'landmark' })),
    ...LAYOUT.trees.filter((t, i) => !t.far && i % 3 === 0).map((t, i) => ({ p: t.p, r: 0.35 * t.s + 1, name: TREE_NAMES[t.kind][i % TREE_NAMES[t.kind].length]!, kind: 'tree' })),
  ];
  const out: Spot[] = [];
  anchors.forEach((a, i) => {
    for (let k = 0; k < 8; k++) {
      const ang = ((i * 2.399) % 6.283) + (k * Math.PI) / 4;
      const x = +(a.p[0] + Math.cos(ang) * a.r).toFixed(2), z = +(a.p[1] + Math.sin(ang) * a.r).toFixed(2);
      if (clear(x, z)) { out.push({ name: a.name, p: [x, z], kind: a.kind }); break; }
    }
  });
  return out;
})();
export const SPOT_CANDIDATES = CANDIDATES.length;

/** pick n spread-out spots for a day (optionally avoiding some points) */
const pickFor = (dayKey: string, avoid: Spot[]): Spot[] => {
  const r = rng(hash('spots:' + dayKey));
  const order = CANDIDATES.map((c) => ({ c, k: r() })).sort((a, b) => a.k - b.k).map((o) => o.c);
  const out: Spot[] = [];
  // spread over the map: each spot at least `gap` metres from the others; relax if the map is crowded
  for (const gap of [16, 12, 8, 4]) {
    for (const c of order) {
      if (out.length >= CONFIG.glowingSpots) break;
      if (out.includes(c)) continue;
      if (out.some((o) => Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1]) < gap)) continue;
      if (avoid.some((o) => Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1]) < 9)) continue;
      out.push(c);
    }
    if (out.length >= CONFIG.glowingSpots) break;
  }
  return out;
};
const EPOCH = Date.parse('2026-11-01T00:00:00Z');
const dayStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const cache = new Map<string, Spot[]>();
/**
 * today's dig spots (index = spot number used by the hunt). Each day avoids the REAL previous
 * day's spots: walked forward day by day from a fixed epoch (cheap: a few ms for years of days).
 */
export const spotsForDay = (dayKey: string): Spot[] => {
  const hit = cache.get(dayKey);
  if (hit) return hit;
  const target = Date.parse(dayKey + 'T00:00:00Z');
  if (!(target > EPOCH)) { const s = pickFor(dayKey, []); cache.set(dayKey, s); return s; }
  // resume from the newest cached day before the target
  let t = EPOCH, prev = cache.get(dayStr(EPOCH)) ?? pickFor(dayStr(EPOCH), []);
  cache.set(dayStr(EPOCH), prev);
  for (const [k, v] of cache) { const ms = Date.parse(k + 'T00:00:00Z'); if (ms > t && ms < target) { t = ms; prev = v; } }
  for (t += 86400000; t <= target; t += 86400000) {
    const key = dayStr(t);
    prev = cache.get(key) ?? pickFor(key, prev);
    cache.set(key, prev);
  }
  if (cache.size > 2000) cache.clear();
  return prev;
};
