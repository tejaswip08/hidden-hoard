import type { PotionChoice, PotionResponse, BagItem, BuyDigResponse, LootResponse, WitchStealResponse, BuyResponse, MarketResponse, MoveToBagResponse, BagResponse, ClaimChoice, ClaimResponse, CollectionResponse, LeaderboardResponse, PlayerShelfResponse, HintResponse, InitResponse, SearchResponse, StartResponse } from '../shared/api';

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  // 410: this post's day is over (today-only game): App shows the locked screen
  if (res.status === 410) window.dispatchEvent(new Event('hh-locked'));
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message ?? `Request failed (${res.status})`);
  return res.json() as Promise<T>;
};

export const api = {
  init: () => call<InitResponse>('init'),
  start: () => call<StartResponse>('hunt/start', {}),
  search: (x: number, z: number) => call<SearchResponse>('hunt/search', { x, z }),
  hint: () => call<HintResponse>('hunt/hint'),
  share: () => call<{ ok: boolean }>('hunt/share', {}),
  reset: () => call<{ ok: boolean }>('dev/reset', {}),
  buyDig: () => call<BuyDigResponse>('hunt/buy-dig', {}),
  tradeForDigs: (from: 'bag' | 'shelf', id: string) => call<BuyDigResponse>('hunt/trade-for-digs', { from, id }),
  pickPotion: (id: string, x: number, z: number, choice: PotionChoice) => call<PotionResponse>('potion/pick', { id, x, z, choice }),
  drinkPotion: (from: 'bag' | 'home', id: string) => call<PotionResponse>('potion/drink', { from, id }),
  movePotion: (id: string, to: 'bag' | 'home') => call<PotionResponse>('potion/move', { id, to }),
  potionShelf: () => call<{ shelf: BagItem[] }>('potion/shelf'),
  setSleeping: (sleeping: boolean) => call<{ sleeping: boolean }>('hero/sleep', { sleeping }),
  saveHealth: (health: number, mushroom?: string) => call<{ health: number; mushroomsTaken: string[] }>('hero/health', { health, mushroom }),
  die: () => call<{ dead: boolean; msUntilNextDay: number }>('hero/die', {}),
  witchSteal: () => call<WitchStealResponse>('witch/steal', {}),
  collectLoot: (id: string, x: number, z: number) => call<LootResponse>('loot/collect', { id, x, z }),
  market: () => call<MarketResponse>('market'),
  buy: (listingId: string) => call<BuyResponse>('market/buy', { listingId }),
  collection: () => call<CollectionResponse>('collection'),
  leaderboard: () => call<LeaderboardResponse>('leaderboard'),
  playerShelf: (name: string) => call<PlayerShelfResponse>('player/shelf', { name }),
  moveToBag: (id: string) => call<MoveToBagResponse>('collection/to-bag', { id }),
  claim: (choice: ClaimChoice) => call<ClaimResponse>('hunt/claim', { choice }),
  bag: () => call<BagResponse>('bag'),
  moveToShelf: (id: string) => call<BagResponse & { error?: string }>('bag/to-shelf', { id }),
  sellFromBag: (req: { id?: string; all?: boolean }) => call<BagResponse>('bag/sell', req),
};
