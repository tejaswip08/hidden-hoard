export type ShopItem = { id: string; name: string; price: number; stock: number; streakRequired: number };

export const SHOP_ITEMS: Omit<ShopItem, 'stock' | 'streakRequired'>[] = [
  { id: 'golden-crown', name: 'Golden Crown', price: 400 },
  { id: 'silver-lantern', name: 'Silver Lantern', price: 150 },
  { id: 'pearl-compass', name: 'Pearl Compass', price: 220 },
  { id: 'velvet-cape', name: 'Velvet Cape', price: 180 },
  { id: 'star-map', name: 'Star Map', price: 260 },
  { id: 'jade-idol', name: 'Jade Idol', price: 320 },
  { id: 'ruby-goblet', name: 'Ruby Goblet', price: 280 },
  { id: 'owl-statue', name: 'Owl Statue', price: 200 },
];
export const STREAK_ITEMS: Omit<ShopItem, 'stock' | 'streakRequired'>[] = [
  { id: 'dragon-ring', name: 'Dragon Ring', price: 500 },
  { id: 'phoenix-feather', name: 'Phoenix Feather', price: 450 },
];
