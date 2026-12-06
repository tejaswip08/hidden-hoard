/**
 * The Hidden Hoard rare-item catalogue: 40 treasures x 25 materials = 1000 unique items.
 * Every item is deterministic (index 0-999), so the server, client and the exported list
 * agree. One item is the day's treasure; the daily order is a fixed shuffle, so no item
 * repeats for 1000 days.
 *
 * Items are shown as illustrated UI cards (no 3D models): the object's glyph is drawn in
 * the material's palette with a rarity frame.
 */

export type ItemTier = 'rare' | 'epic' | 'legendary' | 'mythic';

import type { TreasureModel } from './items.ts';

export type ObjectDef = { id: string; name: string; glyph: string; value: number; lore: string };
export type MaterialDef = { id: string; name: string; tier: 0 | 1 | 2; palette: [string, string, string]; lore: string };

export const OBJECTS: ObjectDef[] = [
  { id: 'egg', name: 'Egg', glyph: 'egg', value: 110, lore: 'stays warm, as if something inside is dreaming' },
  { id: 'crown', name: 'Crown', glyph: 'crown', value: 150, lore: 'was worn by a forest queen no map remembers' },
  { id: 'chalice', name: 'Chalice', glyph: 'chalice', value: 120, lore: 'never runs dry of moonlit water' },
  { id: 'amulet', name: 'Amulet', glyph: 'amulet', value: 100, lore: 'hums softly when danger is near' },
  { id: 'ring', name: 'Ring', glyph: 'ring', value: 90, lore: 'fits any finger that is brave enough' },
  { id: 'scepter', name: 'Scepter', glyph: 'scepter', value: 140, lore: 'once commanded the rivers to bend' },
  { id: 'compass', name: 'Compass', glyph: 'compass', value: 105, lore: 'points to whatever you want most' },
  { id: 'hourglass', name: 'Hourglass', glyph: 'hourglass', value: 115, lore: 'lets its sand fall upward at midnight' },
  { id: 'lantern', name: 'Lantern', glyph: 'lantern', value: 95, lore: 'burns with a flame that no wind can reach' },
  { id: 'key', name: 'Key', glyph: 'key', value: 85, lore: 'opens a door that has not been built yet' },
  { id: 'locket', name: 'Locket', glyph: 'locket', value: 95, lore: 'holds a portrait that smiles back' },
  { id: 'tiara', name: 'Tiara', glyph: 'tiara', value: 130, lore: 'sparkles brightest in the rain' },
  { id: 'orb', name: 'Orb', glyph: 'orb', value: 135, lore: 'shows tomorrow, but only in fog' },
  { id: 'feather', name: 'Feather', glyph: 'feather', value: 80, lore: 'fell from a bird that only flies at dawn' },
  { id: 'shell', name: 'Shell', glyph: 'shell', value: 80, lore: 'whispers the sound of a faraway sea' },
  { id: 'acorn', name: 'Acorn', glyph: 'acorn', value: 75, lore: 'will grow a tree that touches the clouds' },
  { id: 'mirror', name: 'Hand Mirror', glyph: 'mirror', value: 110, lore: 'reflects who you could become' },
  { id: 'harp', name: 'Harp', glyph: 'harp', value: 125, lore: 'plays itself for those who listen' },
  { id: 'bell', name: 'Bell', glyph: 'bell', value: 85, lore: 'makes flowers open with its chime' },
  { id: 'coin', name: 'Coin', glyph: 'coin', value: 70, lore: 'always lands on the side you need' },
  { id: 'dagger', name: 'Dagger', glyph: 'dagger', value: 120, lore: 'cuts through shadows, not skin' },
  { id: 'shield', name: 'Shield', glyph: 'shield', value: 130, lore: 'turned back a dragon, twice' },
  { id: 'helm', name: 'Helm', glyph: 'helm', value: 125, lore: 'grants the courage of a hundred knights' },
  { id: 'horn', name: 'Horn', glyph: 'horn', value: 115, lore: 'calls every lost thing home' },
  { id: 'watch', name: 'Pocket Watch', glyph: 'watch', value: 120, lore: 'ticks only when someone is happy' },
  { id: 'musicbox', name: 'Music Box', glyph: 'musicbox', value: 125, lore: 'plays a lullaby from another age' },
  { id: 'teapot', name: 'Teapot', glyph: 'teapot', value: 90, lore: 'brews whatever flavour you dream of' },
  { id: 'candle', name: 'Candle', glyph: 'candle', value: 70, lore: 'burns for a hundred years and never shrinks' },
  { id: 'rose', name: 'Rose', glyph: 'rose', value: 95, lore: 'never wilts, never loses a petal' },
  { id: 'butterfly', name: 'Butterfly', glyph: 'butterfly', value: 100, lore: 'holds a frozen wingbeat of pure magic' },
  { id: 'beetle', name: 'Scarab', glyph: 'beetle', value: 105, lore: 'carries an old charm of luck and rebirth' },
  { id: 'owl', name: 'Owl Figurine', glyph: 'owl', value: 110, lore: 'follows you with kind, watchful eyes' },
  { id: 'scale', name: 'Dragon Scale', glyph: 'scale', value: 145, lore: 'is still warm from dragon fire' },
  { id: 'star', name: 'Star Fragment', glyph: 'star', value: 140, lore: 'fell on the night the forest was born' },
  { id: 'moon', name: 'Moon Charm', glyph: 'moon', value: 115, lore: 'glows a little more each full moon' },
  { id: 'bracelet', name: 'Bracelet', glyph: 'bracelet', value: 90, lore: 'keeps a forgotten wish in every bead' },
  { id: 'brooch', name: 'Brooch', glyph: 'brooch', value: 95, lore: 'was pinned to the cloak of a wandering bard' },
  { id: 'scroll', name: 'Map Scroll', glyph: 'scroll', value: 100, lore: 'redraws itself to show hidden paths' },
  { id: 'globe', name: 'Snow Globe', glyph: 'globe', value: 110, lore: 'holds a tiny winter that never ends' },
  { id: 'gem', name: 'Heart Gem', glyph: 'gem', value: 135, lore: 'beats once a day, at sunrise' },
];

// tier 0 = rare metals/minerals, 1 = precious gems, 2 = otherworldly
export const MATERIALS: MaterialDef[] = [
  { id: 'golden', name: 'Golden', tier: 1, palette: ['#FFF3B0', '#F2B632', '#9A6510'], lore: 'Forged from sun-warmed gold' },
  { id: 'silver', name: 'Silver', tier: 0, palette: ['#FFFFFF', '#C7CFD8', '#6E7884'], lore: 'Polished silver' },
  { id: 'bronze', name: 'Bronze', tier: 0, palette: ['#F6C79A', '#C27A3E', '#6B3A17'], lore: 'Ancient bronze' },
  { id: 'platinum', name: 'Platinum', tier: 1, palette: ['#FFFFFF', '#DDE3EA', '#8A94A3'], lore: 'Flawless platinum' },
  { id: 'crystal', name: 'Crystal', tier: 1, palette: ['#F2FFFF', '#9FE8F2', '#3E9DB6'], lore: 'Clear mountain crystal' },
  { id: 'ruby', name: 'Ruby', tier: 1, palette: ['#FFB3B8', '#E0313C', '#7A0E1A'], lore: 'Deep ruby' },
  { id: 'emerald', name: 'Emerald', tier: 1, palette: ['#BFF5D0', '#2FBF71', '#0E5E35'], lore: 'Forest emerald' },
  { id: 'sapphire', name: 'Sapphire', tier: 1, palette: ['#BFD4FF', '#2F6FE0', '#102E78'], lore: 'Ocean sapphire' },
  { id: 'amethyst', name: 'Amethyst', tier: 1, palette: ['#E8CCFF', '#9B59D0', '#4A1F73'], lore: 'Violet amethyst' },
  { id: 'amber', name: 'Amber', tier: 0, palette: ['#FFE5A8', '#FFB020', '#8F4B00'], lore: 'Golden amber' },
  { id: 'jade', name: 'Jade', tier: 0, palette: ['#D8F5DF', '#5FB98A', '#22604A'], lore: 'Carved jade' },
  { id: 'pearl', name: 'Pearl', tier: 1, palette: ['#FFFFFF', '#F3E9E2', '#BDA9B8'], lore: 'Lustrous pearl' },
  { id: 'rosequartz', name: 'Rose Quartz', tier: 0, palette: ['#FFE3EE', '#FF9FC2', '#B0507A'], lore: 'Soft rose quartz' },
  { id: 'obsidian', name: 'Obsidian', tier: 0, palette: ['#8C8CA8', '#2B2B3D', '#0B0B14'], lore: 'Volcanic obsidian' },
  { id: 'coral', name: 'Coral', tier: 0, palette: ['#FFD6C9', '#FF7F61', '#A8382A'], lore: 'Reef coral' },
  { id: 'opal', name: 'Opal', tier: 2, palette: ['#E6FFF9', '#A6E3FF', '#E4A6FF'], lore: 'Shimmering opal' },
  { id: 'moonstone', name: 'Moonstone', tier: 1, palette: ['#F4F7FF', '#B9C6F5', '#5D6BB0'], lore: 'Glowing moonstone' },
  { id: 'sunstone', name: 'Sunstone', tier: 1, palette: ['#FFE9C7', '#FF9A3D', '#A3410E'], lore: 'Blazing sunstone' },
  { id: 'frost', name: 'Frost', tier: 1, palette: ['#FFFFFF', '#C9F1FF', '#5AA9D6'], lore: 'Never-melting frost' },
  { id: 'ember', name: 'Ember', tier: 1, palette: ['#FFE08A', '#FF5A2A', '#7A1405'], lore: 'Living ember' },
  { id: 'verdant', name: 'Verdant', tier: 0, palette: ['#E4FFB8', '#8BCB3A', '#3B6B12'], lore: 'Moss-woven' },
  { id: 'shadow', name: 'Shadow', tier: 2, palette: ['#B6A6FF', '#4B3B8F', '#140C2E'], lore: 'Shadow-spun' },
  { id: 'starlight', name: 'Starlight', tier: 2, palette: ['#FFFFFF', '#FFF2A8', '#8C7CFF'], lore: 'Woven from starlight' },
  { id: 'aurora', name: 'Aurora', tier: 2, palette: ['#B8FFE6', '#6BE3C9', '#A66BFF'], lore: 'Painted with the aurora' },
  { id: 'celestial', name: 'Celestial', tier: 2, palette: ['#FFF7D6', '#7FB6FF', '#3A2E8F'], lore: 'Fallen from the heavens' },
];

/** the most famous pairings are mythic regardless of material */
const MYTHIC = new Set(['golden-egg', 'celestial-crown', 'starlight-star', 'aurora-orb', 'ember-scale', 'golden-crown',
  'moonstone-moon', 'shadow-dagger', 'opal-egg', 'crystal-globe', 'celestial-harp', 'frost-rose', 'aurora-feather',
  'starlight-compass', 'golden-chalice', 'ruby-gem', 'shadow-mirror', 'celestial-key', 'sunstone-scepter', 'opal-butterfly']);

export const TIER_MULT: Record<ItemTier, number> = { rare: 1, epic: 1.6, legendary: 2.5, mythic: 4 };
const VALUE_SCALE = 0.5;

/**
 * Tier pyramid over all 1000 items: the 20 famous pairings are mythic (2 %), then items are
 * ranked by prestige (material tier, then object value): top 18 % legendary, next 30 % epic,
 * the remaining 50 % rare.
 */
const TIERS: ItemTier[] = (() => {
  const n = OBJECTS.length * MATERIALS.length;
  const score = (i: number) => MATERIALS[Math.floor(i / OBJECTS.length)]!.tier * 1000 + OBJECTS[i % OBJECTS.length]!.value + (i % 7) * 0.01;
  const isMythic = (i: number) => MYTHIC.has(`${MATERIALS[Math.floor(i / OBJECTS.length)]!.id}-${OBJECTS[i % OBJECTS.length]!.id}`);
  const ranked = Array.from({ length: n }, (_, i) => i).filter((i) => !isMythic(i)).sort((a, b) => score(b) - score(a));
  const out: ItemTier[] = new Array(n);
  for (let i = 0; i < n; i++) if (isMythic(i)) out[i] = 'mythic';
  ranked.forEach((i, k) => { out[i] = k < n * 0.18 ? 'legendary' : k < n * 0.48 ? 'epic' : 'rare'; });
  return out;
})();

export type RareItem = {
  index: number;
  id: string;
  name: string;
  object: ObjectDef;
  material: MaterialDef;
  tier: ItemTier;
  value: number;
  lore: string;
};

/** item #index (0-999): material-major, so the list groups nicely */
export const rareItem = (index: number): RareItem => {
  const i = ((index % 1000) + 1000) % 1000;
  const material = MATERIALS[Math.floor(i / OBJECTS.length)]!, object = OBJECTS[i % OBJECTS.length]!;
  const id = `${material.id}-${object.id}`;
  const tier = TIERS[i]!;
  return {
    index: i, id, name: `${material.name} ${object.name}`, object, material, tier,
    // gem values sized for a ~◆100/day loot income (rare ~35-75 ... mythic ~140-300)
    value: Math.round(object.value * TIER_MULT[tier] * VALUE_SCALE),
    lore: `${material.lore}, this ${object.name.toLowerCase()} ${object.lore}.`,
  };
};

/** which of the five 3D treasure models appears in the world when it is dug up */
const MODEL: Record<string, TreasureModel> = { egg: 'egg', crown: 'crown', tiara: 'crown', helm: 'crown', ring: 'ring', bracelet: 'ring', coin: 'ring',
  amulet: 'amulet', locket: 'amulet', brooch: 'amulet', moon: 'amulet', compass: 'amulet', watch: 'amulet' };
export const modelFor = (objectId: string): TreasureModel => MODEL[objectId] ?? 'gem';

export const RARE_ITEM_COUNT = OBJECTS.length * MATERIALS.length; // 1000

/** fixed daily order: a seeded permutation of 0-999, so 1000 days pass before a repeat */
const ORDER = (() => {
  const a = Array.from({ length: RARE_ITEM_COUNT }, (_, i) => i);
  let s = 0x5eed1e5;
  const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
})();
const EPOCH = Date.UTC(2026, 11, 1); // day 0 = 2026-12-01

/** with the server secret the daily order is a different, private permutation: nobody can work out
 *  tomorrow's item (or its rarity) from the public code. Still 1000 days before a repeat. */
const secretOrders = new Map<string, number[]>();
const orderFor = (secret: string) => {
  if (!secret) return ORDER;
  let o = secretOrders.get(secret);
  if (!o) {
    let s = 2166136261;
    for (let i = 0; i < secret.length; i++) { s ^= secret.charCodeAt(i); s = Math.imul(s, 16777619); }
    const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
    o = Array.from({ length: RARE_ITEM_COUNT }, (_, i) => i);
    for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j]!, o[i]!]; }
    secretOrders.set(secret, o);
  }
  return o;
};

/** the rare item hidden on a given day (dayKey = 'YYYY-MM-DD'); pass the server secret in production */
export const rareItemForDay = (dayKey: string, secret = ''): RareItem => {
  const day = Math.round((Date.parse(dayKey + 'T00:00:00Z') - EPOCH) / 86400000);
  return rareItem(orderFor(secret)[((day % RARE_ITEM_COUNT) + RARE_ITEM_COUNT) % RARE_ITEM_COUNT]!);
};
