/**
 * Witch's potions: 2 bottles a day inside the witch's danger zone, the reason to sneak near her.
 * A potion fills the whole bag (one carried at a time): drink, sell or store it before taking another.
 * Deterministic from the day key (server and client agree; same for every player that day).
 * A picked potion can be drunk, carried in the bag (sell or drink later) or stored on the home
 * Potion Shelf. Prices are deliberately high: a day of coins (◆100) buys only a common one.
 */
import { LAYOUT, inGemShop, inHouse, waterField } from './layout.ts';

export type PotionId = 'swift' | 'veil' | 'goldsense' | 'ember' | 'heart' | 'seer' | 'moon' | 'heal';
export type PotionDef = {
  id: PotionId; name: string; effect: string; value: number; weight: number;
  /** seconds for timed effects (0 = instant) */
  duration: number;
  palette: [string, string, string];
  rarity: 'rare' | 'epic' | 'legendary' | 'mythic';
};

export const POTIONS: Record<PotionId, PotionDef> = {
  swift: { id: 'swift', name: 'Swiftfoot Tonic', effect: 'Run 40% faster for 45 seconds.', value: 30, weight: 30, duration: 45, palette: ['#D8FFB0', '#5FD35A', '#1E6B2A'], rarity: 'rare' },
  veil: { id: 'veil', name: 'Shadow Veil', effect: 'The witch cannot see you for 40 seconds.', value: 45, weight: 24, duration: 40, palette: ['#CFE4FF', '#4F8DF0', '#1B2F78'], rarity: 'rare' },
  goldsense: { id: 'goldsense', name: 'Gold Sense', effect: 'Every coin and jewel shows on your minimap for 60 seconds.', value: 40, weight: 24, duration: 60, palette: ['#FFF3B0', '#F2B632', '#8A5A0C'], rarity: 'rare' },
  ember: { id: 'ember', name: 'Ember Elixir', effect: 'For 30 seconds the witch is afraid of you and flees.', value: 70, weight: 5, duration: 30, palette: ['#FFD0B0', '#FF5A3A', '#7A1405'], rarity: 'epic' },
  heal: { id: 'heal', name: 'Healing Draught', effect: 'Restores your health to full.', value: 75, weight: 8, duration: 0, palette: ['#FFD3D3', '#FF4D6D', '#7A0F24'], rarity: 'epic' },
  heart: { id: 'heart', name: 'Heart Draught', effect: 'Gain 1 extra dig today.', value: 90, weight: 4, duration: 0, palette: ['#FFD6E8', '#FF6FAE', '#8A1F55'], rarity: 'epic' },
  seer: { id: 'seer', name: 'Seer’s Brew', effect: 'Four false glowing spots fade away, leaving today’s 4 best guesses.', value: 120, weight: 1.5, duration: 0, palette: ['#EBD6FF', '#A35CFF', '#3E1A7A'], rarity: 'legendary' },
  moon: { id: 'moon', name: 'Moonlight Phial', effect: 'Two false glowing spots fade away.', value: 140, weight: 0, duration: 0, palette: ['#FFFFFF', '#CFE0FF', '#6E7FC8'], rarity: 'mythic' },
};

/**
 * How full the bag is: treasures take one slot each, but a potion fills the whole bag, so a
 * player carries one potion at a time (drink, sell or store it before taking another).
 */
export const bagLoad = (items: readonly { potion?: unknown }[], size: number) => items.some((i) => i.potion) ? size : items.length;

/** card illustration per potion: the same bottle shape as in the world */
export const POTION_GLYPH: Record<PotionId, string> = {
  swift: 'potion_tall', veil: 'potion', goldsense: 'potion_cone', ember: 'potion_cone', heart: 'potion', heal: 'potion', seer: 'potion_crystal', moon: 'potion_crystal',
};

/** how close the hero must be to pick a potion up (server allows a little slack) */
export const POTION_PICKUP_RADIUS = 1.9;
/** potions per day */
export const POTIONS_PER_DAY = 2;
/** chance per day that the Moonlight Phial (very rare) appears by her cauldron */
export const MOON_CHANCE = 0.08;
export type PotionSpawn = { id: string; potion: PotionId; p: [number, number] };

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** hut-local (front = +z) -> world */
const fromHut = (lx: number, lz: number): [number, number] => {
  const W = LAYOUT.witchHouse, c = Math.cos(W.r), s = Math.sin(W.r);
  return [+(W.p[0] + lx * c + lz * s).toFixed(2), +(W.p[1] - lx * s + lz * c).toFixed(2)];
};
/** trees, rocks, bushes and solid props: a bottle never sits inside one (it must be reachable) */
const SOLIDS = [
  ...LAYOUT.trees.filter((t) => !t.far).map((t) => ({ p: t.p, r: 0.4 * t.s + 0.6 })),
  ...LAYOUT.rocks.map((r) => ({ p: r.p, r: 0.5 * r.s + 0.6 })),
  ...LAYOUT.bushes.map((b) => ({ p: b.p, r: 0.35 * b.s + 0.6 })),
  ...LAYOUT.props.filter((p) => p.col).map((p) => ({ p: p.p, r: p.col * p.s + (p.len ? p.len * p.s / 2 : 0) + 0.6 })),
];
const clearGround = (x: number, z: number) => SOLIDS.every((s) => Math.hypot(s.p[0] - x, s.p[1] - z) > s.r) && !inHouse(x, z) && !inGemShop(x, z);
const outsideHut = (x: number, z: number) => {
  const W = LAYOUT.witchHouse, c = Math.cos(W.r), s = Math.sin(W.r), dx = x - W.p[0], dz = z - W.p[1];
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) > 5.1 || Math.abs(lz) > 4.7;
};

export const dailyPotions = (dayKey: string): PotionSpawn[] => {
  const r = rng(hash('potions:' + dayKey));
  const count = POTIONS_PER_DAY;
  const pool = (Object.values(POTIONS) as PotionDef[]).filter((p) => p.weight > 0);
  const total = pool.reduce((n, p) => n + p.weight, 0);
  const roll = () => { let x = r() * total; return pool.find((p) => (x -= p.weight) < 0) ?? pool[0]!; };
  // one bottle always waits right by her cauldron (front-left of the door): the riskiest grab.
  // On rare days (MOON_CHANCE) it is the very rare Moonlight Phial
  const out: PotionSpawn[] = [{ id: `${dayKey}-p0`, potion: r() < MOON_CHANCE ? 'moon' : roll().id, p: fromHut(-2.6, 5.2) }];
  for (let tries = 0; out.length < count && tries < 200; tries++) {
    const a = r() * Math.PI * 2, d = 6.5 + r() * 6.5; // a ring 6.5-13 m around the hut: inside her danger zone
    const x = +(LAYOUT.witchHouse.p[0] + Math.cos(a) * d).toFixed(2), z = +(LAYOUT.witchHouse.p[1] + Math.sin(a) * d).toFixed(2);
    if (!outsideHut(x, z) || waterField(x, z) < 0.6 || !clearGround(x, z)) continue;
    if (out.some((o) => Math.hypot(o.p[0] - x, o.p[1] - z) < 3)) continue;
    const def = roll();
    out.push({ id: `${dayKey}-p${out.length}`, potion: def.id, p: [x, z] });
  }
  return out;
};
