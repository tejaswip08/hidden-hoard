import { CONFIG } from './config.ts';
import type { Treasure } from './items.ts';
import { modelFor, rareItemForDay } from './rareItems.ts';
import { spotsForDay } from './spots.ts';
import { SHOP_ITEMS, STREAK_ITEMS, type ShopItem } from './shopItems.ts';

export const dayKeyFor = (d: Date) => d.toISOString().slice(0, 10);
export const prevDayKey = (dayKey: string) => dayKeyFor(new Date(Date.parse(dayKey + 'T00:00:00Z') - 86400000));
export const msUntilNextDay = (now = Date.now()) => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now;
};

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)];
const shuffle = <T>(r: () => number, a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export type DailyContent = {
  dayKey: string;
  treasure: Treasure;
  spot: number;
  decoys: number[];
  /** the spots that glow today, sorted (public: does not reveal which one is the treasure) */
  glowing: number[];
  shop: ShopItem[];
};

/** Everything about a day, derived from its date. Server-only: holds the real spot. */
/** the secret took effect from this day; earlier days (already posted) keep their original content */
const SECRET_FROM = '2026-12-07';
export const dailyContent = (dayKey: string, secret = ''): DailyContent => {
  if (dayKey < SECRET_FROM) secret = '';
  const r = rng(hash(dayKey + secret));
  // the day's item comes from the 1000-item catalogue (public); the rng still draws three
  // numbers here so the secret spot/decoy order is unchanged
  r(); r(); r();
  const item = rareItemForDay(dayKey, secret);
  const treasure: Treasure = {
    id: `${dayKey}-${item.id}`,
    name: item.name,
    model: modelFor(item.object.id),
    colour: item.material.palette[1],
    rarity: item.tier,
    value: item.value,
    index: item.index,
    glyph: item.object.glyph,
    palette: item.material.palette,
    lore: item.lore,
  };
  // today's fresh dig spots (shared/spots.ts); the secret only decides which one hides the treasure
  const order = shuffle(r, spotsForDay(dayKey).map((_, i) => i));
  const spot = order[0];
  const decoys = order.slice(1, 1 + CONFIG.decoys);
  const glowing = order.slice(0, Math.max(CONFIG.glowingSpots, 1 + CONFIG.decoys)).sort((a, b) => a - b);
  const shop: ShopItem[] = shuffle(r, [...SHOP_ITEMS])
    .slice(0, 3)
    .map((it) => ({ ...it, stock: 10 + Math.floor(r() * 30), streakRequired: 0 }));
  shop.push({ ...pick(r, STREAK_ITEMS), stock: 5 + Math.floor(r() * 6), streakRequired: 5 });
  return { dayKey, treasure, spot, decoys, glowing, shop };
};

/** Hint circle for the given level: centred near (not on) the treasure. */
export const hintCircle = (content: DailyContent, level: number) => {
  const r = rng(hash(content.dayKey + 'hint' + level));
  const radius = CONFIG.hintRadius[level];
  const [x, z] = spotsForDay(content.dayKey)[content.spot]!.p;
  const a = r() * Math.PI * 2;
  const off = r() * radius * 0.6;
  return { x: x + Math.cos(a) * off, z: z + Math.sin(a) * off, radius };
};
