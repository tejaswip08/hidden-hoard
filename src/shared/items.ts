export type TreasureModel = 'gem' | 'ring' | 'egg' | 'crown' | 'amulet';
/** tiers of the 1000-item catalogue (see rareItems.ts) */
export type Rarity = 'rare' | 'epic' | 'legendary' | 'mythic';

export const BASES: { model: TreasureModel; noun: string; value: number }[] = [
  { model: 'gem', noun: 'Diamond', value: 120 },
  { model: 'ring', noun: 'Ring', value: 90 },
  { model: 'egg', noun: 'Egg', value: 110 },
  { model: 'crown', noun: 'Crown', value: 150 },
  { model: 'amulet', noun: 'Amulet', value: 100 },
];

export const COLOURS: { name: string; hex: string }[] = [
  { name: 'Crimson', hex: '#E0313C' },
  { name: 'Jade', hex: '#2FBF71' },
  { name: 'Sapphire', hex: '#2F6FE0' },
  { name: 'Amber', hex: '#FFB020' },
  { name: 'Amethyst', hex: '#9B59D0' },
  { name: 'Rose', hex: '#FF7BAC' },
];


export type Treasure = {
  id: string;
  name: string;
  model: TreasureModel;
  colour: string;
  rarity: Rarity;
  value: number;
  /** catalogue number 0-999 */
  index: number;
  /** object id: picks the card illustration */
  glyph: string;
  /** light, main, dark colours of the material */
  palette: [string, string, string];
  lore: string;
};
