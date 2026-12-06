import type { Treasure } from './items.ts';
import type { PotionId } from './potions.ts';

export type PublicTreasure = Omit<Treasure, 'id'>;
/** a kept treasure on the player's shelf */
export type CollectedItem = PublicTreasure & { id: string; foundOn: string; potion?: PotionId };
export type CollectionResponse = { items: CollectedItem[]; totalValue: number };
export type HuntState = {
  status: 'ready' | 'hunting' | 'found' | 'failed';
  startedAt: number | null;
  searchesLeft: number;
  /** spot indices already searched, and what they turned out to be */
  searched: { spot: number; result: SearchResult }[];
  foundAtMs: number | null;
  /** keep/sell decided */
  claimed: 'kept' | 'sold' | 'bagged' | null;
};
export type SearchResult = 'treasure' | 'decoy' | 'empty';
export type Hint = { x: number; z: number; radius: number };

export type InitResponse = {
  username: string;
  dayKey: string;
  treasure: PublicTreasure;
  hunt: HuntState;
  hints: Hint[];
  serverNow: number;
  msUntilNextDay: number;
  gems: number;
  bag: BagItem[];
  /** today's loot already picked up (ids from shared/loot.ts dailyLoot) */
  lootCollected: string[];
  /** today's potions already picked up, and glowing spots faded by potions */
  potionsTaken: string[];
  dimmed: number[];
  /** the witch defeated the player today: no more play until tomorrow */
  dead: boolean;
  /** today's health (0-100) and healing mushrooms eaten, saved on the server */
  health: number;
  mushroomsTaken: string[];
  /** hiding spots that glow today; only these can be dug */
  glowing: number[];
  streak: number;
  hunters: number;
  /** asleep in the cottage (saved per day) */
  sleeping?: boolean;
};
export type StartResponse = { hunt: HuntState; serverNow: number };
export type SearchRequest = { x: number; z: number };
export type SearchResponse = {
  hunt: HuntState;
  result: SearchResult | 'too-far' | 'already' | 'out-of-time' | 'no-searches';
  spot: number | null;
  /** percentage of today's finders that were slower */
  fasterThan?: number;
  decoyText?: string;
  serverNow: number;
};
export type HintResponse = { hints: Hint[]; hunt: HuntState; serverNow: number };
export type ClaimChoice = 'keep' | 'sell' | 'bag';
export type ClaimRequest = { choice: ClaimChoice };
export type ClaimResponse = { hunt: HuntState; gems: number; bag: BagItem[]; error?: string };
/** a treasure carried in the bag, waiting to be sold at the Gem Shop */
/** bag entries are treasures or potions (potion set) */
export type BagItem = PublicTreasure & { id: string; foundOn: string; potion?: PotionId };
export type PotionChoice = 'drink' | 'bag' | 'home';
/** what drinking did on the server (timed effects run in the client) */
export type DrinkResult = { potion: PotionId; dimmed?: number[]; hunt?: HuntState };
export type PotionResponse = { ok: boolean; error?: string; drank?: DrinkResult; bag: BagItem[]; shelf: BagItem[]; potionsTaken: string[] };
export type BagResponse = { bag: BagItem[]; gems: number };
export type BagSellRequest = { id?: string; all?: boolean };
/** a treasure some player sold to the Gem Shop; anyone can buy it with gems */
export type ShopListing = { listingId: string; item: PublicTreasure & { foundOn: string }; seller: string; soldAt: number; price: number;
  /** how many identical ones are on the shelf (stacked) */
  count?: number;
  /** everyone who sold one into this stack, oldest first (one name per copy) */
  sellers?: string[] };
export type MarketResponse = { listings: ShopListing[]; gems: number; you: string };
export type BuyResponse = MarketResponse & { error?: string; bought?: string };
export type BuyDigResponse = { hunt: HuntState; gems: number; error?: string; bag?: BagItem[] };
/** the witch caught you: she took one bag item, or some gems when the bag was empty */
export type WitchStealResponse = { stolen: string | null; gemsTaken: number; gems: number; bag: BagItem[] };
export type LootResponse = { ok: boolean; gems: number; value: number; collected: string[] };
export type MoveToBagResponse = CollectionResponse & { bag: BagItem[]; error?: string };
export type ErrorResponse = { status: 'error'; message: string };

export type BoardRow = { name: string; score: number; rank: number };
export type Board = { rows: BoardRow[]; me: BoardRow | null; total: number };
export type LeaderboardResponse = {
  dayKey: string;
  treasure: { name: string; glyph: string; palette: [string, string, string] };
  hunters: number;
  /** fastest finders today, score = ms from starting the hunt to finding the treasure */
  today: Board;
  /** live daily streaks */
  streak: Board;
  /** shelf (collection) value in gems */
  hoard: Board;
  /** all-time treasures found */
  finds: Board;
};

export type PlayerShelfResponse = { name: string; items: CollectedItem[]; totalValue: number; streak: number; finds: number };
