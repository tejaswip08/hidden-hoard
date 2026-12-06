import { CONFIG } from '../../shared/config.ts';
import { dailyContent, dayKeyFor, hintCircle, msUntilNextDay, prevDayKey } from '../../shared/daily.ts';
import { spotsForDay } from '../../shared/spots.ts';
import { LOOT_PICKUP_RADIUS, dailyLoot } from '../../shared/loot.ts';
import { MUSHROOM_HEAL, dailyMushrooms } from '../../shared/mushrooms.ts';
import { POTIONS, POTION_GLYPH, POTION_PICKUP_RADIUS, bagLoad, dailyPotions, type PotionDef } from '../../shared/potions.ts';
import type {
  BagItem, BagResponse, Board, BoardRow, LeaderboardResponse, PlayerShelfResponse, BuyDigResponse, DrinkResult, PotionChoice, PotionResponse, BuyResponse, LootResponse, WitchStealResponse, ClaimChoice, MarketResponse, MoveToBagResponse, ShopListing, ClaimResponse, CollectedItem, CollectionResponse, HintResponse, HuntState, InitResponse, PublicTreasure, SearchResponse, StartResponse,
} from '../../shared/api.ts';
import type { Store } from './store.ts';

const DECOYS = ['Just a pebble!', 'An old acorn…', 'A sleepy beetle.', 'A rusty bottle cap.', 'Only mushrooms.', 'A lost sock?!'];
const k = {
  hunt: (u: string, d: string) => `user:${u}:hunt:${d}`,
  gems: (u: string) => `user:${u}:gems`,
  streak: (u: string) => `user:${u}:streak`,
  last: (u: string) => `user:${u}:lastPlayedDay`,
  inv: (u: string) => `user:${u}:inventory`,
  bag: (u: string) => `user:${u}:bag`,
  market: () => 'market:listings',
  loot: (u: string, d: string) => `user:${u}:loot:${d}`,
  witch: (u: string) => `user:${u}:witchLastSteal`,
  potions: (u: string, d: string) => `user:${u}:potions:${d}`,
  shelf: (u: string) => `user:${u}:potionShelf`,
  dim: (u: string, d: string) => `user:${u}:dimmed:${d}`,
  dead: (u: string, d: string) => `user:${u}:dead:${d}`,
  health: (u: string, d: string) => `user:${u}:health:${d}`,
  mush: (u: string, d: string) => `user:${u}:mushrooms:${d}`,
  hunters: (d: string) => `hunters:${d}`,
  sleep: (u: string, d: string) => `user:${u}:sleeping:${d}`,
  fastest: (d: string) => `lb:fastest:${d}`,
  value: () => 'lb:collectionValue',
  streakLb: () => 'lb:streak',
  finds: () => 'lb:finds',
};

const fresh = (): HuntState => ({ status: 'ready', startedAt: null, searchesLeft: CONFIG.searches, searched: [], foundAtMs: null, claimed: null });

export class Game {
  private store: Store;
  private secret: string;
  private now: () => number;
  constructor(store: Store, secret = '', now = () => Date.now()) {
    this.store = store;
    this.secret = secret;
    this.now = now;
  }

  /** set the server secret (loaded from Redis once per server instance) */
  useSecret(secret: string) { this.secret = secret; }
  get hasSecret() { return this.secret !== ''; }

  private content(dayKey: string) {
    return dailyContent(dayKey, this.secret);
  }
  private async hunt(u: string, d: string): Promise<HuntState> {
    const raw = await this.store.get(k.hunt(u, d));
    return raw ? (JSON.parse(raw) as HuntState) : fresh();
  }
  private save(u: string, d: string, h: HuntState) {
    return this.store.set(k.hunt(u, d), JSON.stringify(h));
  }
  private hints(h: HuntState, dayKey: string) {
    if (h.status === 'ready') return [];
    const spent = CONFIG.searches - h.searchesLeft;
    const c = this.content(dayKey);
    return CONFIG.hintAt.flatMap((_, i) => (spent > i || h.status !== 'hunting' ? [hintCircle(c, i)] : []));
  }
  private async streak(u: string, today: string) {
    const last = await this.store.get(k.last(u));
    const s = Number((await this.store.get(k.streak(u))) ?? 0);
    return last === today || last === prevDayKey(today) ? s : 0;
  }

  async init(u: string): Promise<InitResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const c = this.content(dayKey);
    const h = await this.hunt(u, dayKey);
    const { id: _id, ...treasure } = c.treasure;
    return {
      username: u,
      dayKey,
      treasure: treasure as PublicTreasure,
      hunt: h,
      hints: this.hints(h, dayKey),
      serverNow: this.now(),
      msUntilNextDay: msUntilNextDay(this.now()),
      gems: Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems),
      bag: await this.bag(u),
      lootCollected: Object.keys(await this.store.hGetAll(k.loot(u, dayKey))),
      potionsTaken: Object.keys(await this.store.hGetAll(k.potions(u, dayKey))),
      dead: (await this.store.get(k.dead(u, dayKey))) === '1',
      health: await this.health(u, dayKey),
      mushroomsTaken: Object.keys(await this.store.hGetAll(k.mush(u, dayKey))),
      dimmed: Object.keys(await this.store.hGetAll(k.dim(u, dayKey))).map(Number),
      glowing: c.glowing,
      streak: await this.streak(u, dayKey),
      hunters: await this.store.zCard(k.hunters(dayKey)),
      sleeping: (await this.store.get(k.sleep(u, dayKey))) === '1',
    };
  }

  async start(u: string): Promise<StartResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const h = await this.hunt(u, dayKey);
    if (h.status === 'ready') {
      h.status = 'hunting';
      h.startedAt = this.now();
      await this.save(u, dayKey, h);
      await this.store.zAdd(k.hunters(dayKey), { member: u, score: h.startedAt });
      // streak counts days played in a row
      const s = await this.streak(u, dayKey);
      const last = await this.store.get(k.last(u));
      if (last !== dayKey) {
        await this.store.set(k.streak(u), String(s + 1));
        await this.store.zAdd(k.streakLb(), { member: u, score: s + 1 });
        await this.store.set(k.last(u), dayKey);
      }
    }
    return { hunt: h, serverNow: this.now() };
  }

  async search(u: string, x: number, z: number): Promise<SearchResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const c = this.content(dayKey);
    const h = await this.hunt(u, dayKey);
    const reply = (result: SearchResponse['result'], spot: number | null, extra: Partial<SearchResponse> = {}): SearchResponse => ({
      hunt: h, result, spot, serverNow: this.now(), ...extra,
    });
    if (await this.isDead(u, dayKey)) return reply('no-searches', null);
    if (h.status === 'ready') return reply('out-of-time', null);
    if (h.status !== 'hunting') return reply('no-searches', null);
    if (h.searchesLeft <= 0) return reply('no-searches', null);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return reply('too-far', null);

    // nearest hiding spot within reach
    let spot = -1;
    let best: number = CONFIG.searchRadius;
    for (const i of c.glowing) { // only today's glowing spots can be dug
      const s = spotsForDay(dayKey)[i]!, d = Math.hypot(s.p[0] - x, s.p[1] - z);
      if (d <= best) [best, spot] = [d, i];
    }
    if (spot < 0) return reply('too-far', null); // digging plain grass costs nothing
    if (spot >= 0 && h.searched.some((s) => s.spot === spot)) return reply('already', spot);

    h.searchesLeft -= 1;
    const result = spot === c.spot ? 'treasure' : spot >= 0 && c.decoys.includes(spot) ? 'decoy' : 'empty';
    if (spot >= 0) h.searched.push({ spot, result });
    let fasterThan: number | undefined;
    if (result === 'treasure') {
      h.status = 'found';
      h.foundAtMs = Math.max(0, this.now() - (h.startedAt ?? this.now()));
      await this.store.zAdd(k.fastest(dayKey), { member: u, score: h.foundAtMs });
      await this.store.zAdd(k.finds(), { member: u, score: ((await this.store.zScore(k.finds(), u)) ?? 0) + 1 });
      const n = await this.store.zCard(k.fastest(dayKey));
      const rank = (await this.store.zRank(k.fastest(dayKey), u)) ?? 0;
      fasterThan = n > 1 ? Math.round(((n - 1 - rank) / (n - 1)) * 100) : 100;
    } else if (h.searchesLeft <= 0) {
      h.status = 'failed';
    }
    await this.save(u, dayKey, h);
    return reply(result, spot >= 0 ? spot : null, {
      fasterThan,
      decoyText: result === 'decoy' ? DECOYS[(spot + dayKey.length) % DECOYS.length] : undefined,
    });
  }

  /**
   * Text for the player's "share my result" comment, built from the SAVED hunt (can't be faked).
   * Never reveals where the treasure was. null if there's nothing to share yet or already shared today.
   */
  async shareText(u: string): Promise<{ text: string } | { error: string }> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const h = await this.hunt(u, dayKey);
    const c = this.content(dayKey);
    const dead = (await this.store.get(k.dead(u, dayKey))) === '1';
    if (h.status !== 'found' && h.status !== 'failed' && !dead) return { error: 'Finish today’s hunt first' };
    if ((await this.store.get(`user:${u}:shared:${dayKey}`)) === '1') return { error: 'You already shared today' };
    const streak = await this.streak(u, dayKey);
    const digs = h.searched.length;
    const tier = c.treasure.rarity[0]!.toUpperCase() + c.treasure.rarity.slice(1);
    const trail = h.searched.map((s) => (s.result === 'treasure' ? '💎' : s.result === 'decoy' ? '🪤' : '🕳️')).join('');
    const secs = h.foundAtMs != null ? ` in ${Math.max(1, Math.round(h.foundAtMs / 1000))}s` : '';
    const lines = h.status === 'found'
      ? [`🏆 I found today’s **${c.treasure.name}** (${tier}) with ${digs} dig${digs === 1 ? '' : 's'}${secs}!`]
      : dead
        ? [`🧹 The witch caught me before I found the **${c.treasure.name}**. Revenge tomorrow!`]
        : [`⛏️ ${digs} dig${digs === 1 ? '' : 's'}, no luck. The **${c.treasure.name}** is still out there…`];
    if (trail) lines.push(`Digs: ${trail}`);
    if (streak > 0) lines.push(`🔥 ${streak}-day streak`);
    lines.push('', '*Hidden Hoard · ' + dayKey + '*');
    return { text: lines.join('  \n') };
  }
  async markShared(u: string) {
    await this.store.set(`user:${u}:shared:${dayKeyFor(new Date(this.now()))}`, '1');
  }

  async hint(u: string): Promise<HintResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const h = await this.hunt(u, dayKey);
    return { hints: this.hints(h, dayKey), hunt: h, serverNow: this.now() };
  }

  /** Testing only (CONFIG.devReset): wipe this user's progress so the day starts fresh. */
  async reset(u: string) {
    const dayKey = dayKeyFor(new Date(this.now()));
    await this.save(u, dayKey, fresh());
    await this.store.set(k.gems(u), String(CONFIG.startingGems));
    await this.store.set(k.streak(u), '0');
    await this.store.set(k.last(u), '');
    await this.store.set(k.dead(u, dayKey), '');
    await this.store.set(k.health(u, dayKey), '100');
    for (const key of [k.potions(u, dayKey), k.dim(u, dayKey), k.mush(u, dayKey)]) { const f = Object.keys(await this.store.hGetAll(key)); if (f.length) await this.store.hDel(key, f); }
    const loot = Object.keys(await this.store.hGetAll(k.loot(u, dayKey)));
    if (loot.length) await this.store.hDel(k.loot(u, dayKey), loot);
    const bag = Object.keys(await this.store.hGetAll(k.bag(u)));
    if (bag.length) await this.store.hDel(k.bag(u), bag);
    return { ok: true };
  }

  /** The player's kept treasures, newest first. Entries saved before the catalogue lack card fields. */
  /** the four leaderboards: top 50 of each plus where this player stands */
  async leaderboard(u: string): Promise<LeaderboardResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const board = async (key: string, lowFirst: boolean, live?: (m: string, s: number) => Promise<number>): Promise<Board> => {
      const total = await this.store.zCard(key);
      const raw = await this.store.zRange(key, 0, 49, { reverse: !lowFirst, by: 'rank' });
      const rows: Omit<BoardRow, 'rank'>[] = [];
      for (const r of raw) {
        const score = live ? await live(r.member, r.score) : r.score;
        if (score > 0 || lowFirst) rows.push({ name: r.member, score });
      }
      if (live) rows.sort((a, b) => b.score - a.score);
      const ranked = rows.map((r, i) => ({ ...r, rank: i + 1 }));
      let me = ranked.find((r) => r.name === u) ?? null;
      if (!me) {
        const sc = await this.store.zScore(key, u), rk = await this.store.zRank(key, u);
        if (sc !== undefined && rk !== undefined && (sc > 0 || lowFirst)) me = { name: u, score: live ? await live(u, sc) : sc, rank: lowFirst ? rk + 1 : total - rk };
      }
      return { rows: ranked, me, total };
    };
    // a streak only counts while it's alive (played today or yesterday)
    const liveStreak = async (m: string) => this.streak(m, dayKey);
    const [today, streak, hoard, finds] = await Promise.all([
      board(k.fastest(dayKey), true), board(k.streakLb(), false, liveStreak), board(k.value(), false), board(k.finds(), false),
    ]);
    const c = this.content(dayKey);
    return { dayKey, treasure: { name: c.treasure.name, glyph: c.treasure.glyph, palette: c.treasure.palette }, hunters: await this.store.zCard(k.hunters(dayKey)), today, streak, hoard, finds };
  }

  /** anyone's home shelf, read-only, for the leaderboard (treasures only, no potions) */
  async playerShelf(name: string): Promise<PlayerShelfResponse> {
    const n = String(name ?? '').slice(0, 40);
    if (!/^[\w-]{1,40}$/.test(n)) return { name: n, items: [], totalValue: 0, streak: 0, finds: 0 };
    const dayKey = dayKeyFor(new Date(this.now()));
    const col = await this.collection(n);
    const items = col.items.filter((it) => !it.potion).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return { name: n, items, totalValue: items.reduce((t, it) => t + (it.value ?? 0), 0), streak: await this.streak(n, dayKey), finds: (await this.store.zScore(k.finds(), n)) ?? 0 };
  }

  async collection(u: string): Promise<CollectionResponse> {
    const items = Object.values(await this.store.hGetAll(k.inv(u)))
      .map((v) => JSON.parse(v) as CollectedItem)
      .filter((it) => it.glyph && it.palette)
      .sort((a, b) => b.foundOn.localeCompare(a.foundOn));
    return { items, totalValue: items.reduce((n, it) => n + (it.value ?? 0), 0) };
  }

  /** move a kept treasure from the home shelf into the bag (to sell later), if there is room */
  async moveToBag(u: string, id: string): Promise<MoveToBagResponse> {
    const inv = await this.store.hGetAll(k.inv(u));
    const bag = await this.bag(u);
    let error: string | undefined;
    if (!inv[id]) error = 'That treasure is no longer on your shelf.';
    else if (bagLoad(bag, CONFIG.bagSize) >= CONFIG.bagSize) error = `Your bag is full (${CONFIG.bagSize}/${CONFIG.bagSize}). Sell something at the Gem Shop first.`;
    else {
      const item = JSON.parse(inv[id]) as BagItem;
      await this.store.hSet(k.bag(u), { [id]: JSON.stringify({ ...item, id }) });
      await this.store.hDel(k.inv(u), [id]);
    }
    const col = await this.collection(u);
    await this.store.zAdd(k.value(), { member: u, score: col.totalValue });
    return { ...col, bag: await this.bag(u), ...(error ? { error } : {}) };
  }

  /** move a carried treasure from the bag onto the home shelf */
  async moveToShelf(u: string, id: string): Promise<BagResponse & { error?: string }> {
    const raw = (await this.store.hGetAll(k.bag(u)))[id];
    if (!raw) return { ...(await this.bagState(u)), error: 'That treasure is no longer in your bag.' };
    await this.store.hSet(k.inv(u), { [id]: raw });
    await this.store.hDel(k.bag(u), [id]);
    const col = await this.collection(u);
    await this.store.zAdd(k.value(), { member: u, score: col.totalValue });
    return this.bagState(u);
  }

  /** the bag, oldest first */
  async bag(u: string): Promise<BagItem[]> {
    return Object.values(await this.store.hGetAll(k.bag(u))).map((v) => JSON.parse(v) as BagItem).sort((a, b) => a.foundOn.localeCompare(b.foundOn));
  }
  async bagState(u: string): Promise<BagResponse> {
    return { bag: await this.bag(u), gems: Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems) };
  }
  /** sell one bag item (id) or everything (all) at the Gem Shop */
  /** out of free digs: buy one more for CONFIG.digPrice gems (re-opens a failed hunt) */
  async buyDig(u: string): Promise<BuyDigResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const h = await this.hunt(u, dayKey);
    let gems = Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems);
    if (await this.isDead(u, dayKey)) return { hunt: h, gems, error: 'You were defeated today. Come back tomorrow!' };
    if (h.status === 'found') return { hunt: h, gems, error: 'You already found today’s treasure!' };
    if (h.status === 'ready') return { hunt: h, gems, error: 'Start today’s hunt first.' };
    if (h.searchesLeft > 0) return { hunt: h, gems, error: `You still have ${h.searchesLeft} free ${h.searchesLeft === 1 ? 'dig' : 'digs'}.` };
    if (gems < CONFIG.digPrice) return { hunt: h, gems, error: `An extra dig costs ◆ ${CONFIG.digPrice}. You need ◆ ${CONFIG.digPrice - gems} more.` };
    gems = await this.store.incrBy(k.gems(u), -CONFIG.digPrice);
    h.searchesLeft += 1;
    h.status = 'hunting';
    await this.save(u, dayKey, h);
    return { hunt: h, gems };
  }

  /** trade one treasure (bag or home shelf) for CONFIG.digsPerItem digs (re-opens a failed hunt) */
  async tradeForDigs(u: string, from: 'bag' | 'shelf', id: string): Promise<BuyDigResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const h = await this.hunt(u, dayKey);
    const gems = Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems);
    if (await this.isDead(u, dayKey)) return { hunt: h, gems, error: 'You were defeated today. Come back tomorrow!' };
    if (h.status === 'found') return { hunt: h, gems, error: 'You already found today’s treasure!' };
    if (h.status === 'ready') return { hunt: h, gems, error: 'Start today’s hunt first.' };
    if (h.searchesLeft > 0) return { hunt: h, gems, error: `You still have ${h.searchesLeft} free ${h.searchesLeft === 1 ? 'dig' : 'digs'}.` };
    const key = from === 'bag' ? k.bag(u) : k.inv(u);
    const raw = (await this.store.hGetAll(key))[id];
    if (raw && (JSON.parse(raw) as BagItem).potion) return { hunt: h, gems, error: 'Potions cannot be traded for digs.' };
    if ((await this.store.hDel(key, [id])) === 0) return { hunt: h, gems, error: 'That treasure is no longer there.' };
    if (from === 'shelf') await this.store.zAdd(k.value(), { member: u, score: (await this.collection(u)).totalValue });
    h.searchesLeft += CONFIG.digsPerItem;
    h.status = 'hunting';
    await this.save(u, dayKey, h);
    return { hunt: h, gems, bag: await this.bag(u) };
  }

  // ---------------------------------------------------------------- potions
  private potionItem(def: PotionDef, id: string, foundOn: string): BagItem {
    return { id, potion: def.id, name: def.name, model: 'gem', colour: def.palette[1], rarity: def.rarity, value: def.value,
      index: -1, glyph: POTION_GLYPH[def.id], palette: def.palette, lore: def.effect, foundOn };
  }
  async potionShelf(u: string): Promise<BagItem[]> {
    return Object.values(await this.store.hGetAll(k.shelf(u))).map((v) => JSON.parse(v) as BagItem).sort((a, b) => a.name.localeCompare(b.name));
  }
  private async potionState(u: string, dayKey: string, extra: Partial<PotionResponse> = {}): Promise<PotionResponse> {
    return { ok: true, bag: await this.bag(u), shelf: await this.potionShelf(u), potionsTaken: Object.keys(await this.store.hGetAll(k.potions(u, dayKey))), ...extra };
  }
  /** apply a potion's server-side effect; returns an error (and the potion is NOT used) when it can't work now */
  private async applyPotion(u: string, dayKey: string, def: PotionDef): Promise<{ error?: string; drank?: DrinkResult }> {
    if (def.id === 'heart') {
      const h = await this.hunt(u, dayKey);
      if (h.status === 'ready') return { error: 'Start today’s hunt first, then drink the Heart Draught.' };
      if (h.status === 'found') return { error: 'You already found today’s treasure. Keep it for tomorrow!' };
      h.searchesLeft += 1; h.status = 'hunting';
      await this.save(u, dayKey, h);
      return { drank: { potion: def.id, hunt: h } };
    }
    if (def.id === 'seer' || def.id === 'moon') {
      const c = this.content(dayKey), h = await this.hunt(u, dayKey);
      if (h.status === 'found') return { error: 'You already found today’s treasure. Keep it for tomorrow!' };
      const dimmed = new Set(Object.keys(await this.store.hGetAll(k.dim(u, dayKey))).map(Number));
      const searched = new Set(h.searched.map((s) => s.spot));
      const wrong = c.glowing.filter((i) => i !== c.spot && !dimmed.has(i) && !searched.has(i));
      if (!wrong.length) return { error: 'No false spots left to fade today.' };
      const fade = wrong.slice(0, def.id === 'seer' ? 4 : 2);
      await this.store.hSet(k.dim(u, dayKey), Object.fromEntries(fade.map((i) => [String(i), '1'])));
      return { drank: { potion: def.id, dimmed: [...dimmed, ...fade] } };
    }
    return { drank: { potion: def.id } }; // timed effects run in the client
  }
  /**
   * Pick up one of today's potions (must stand next to it, once per player) and drink it, put it in
   * the bag (needs a free slot) or send it to the home Potion Shelf.
   */
  async pickPotion(u: string, id: string, x: number, z: number, choice: PotionChoice): Promise<PotionResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const spawn = dailyPotions(dayKey).find((p) => p.id === id);
    const taken = await this.store.hGetAll(k.potions(u, dayKey));
    if (!spawn || taken[id]) return this.potionState(u, dayKey, { ok: false, error: 'That potion is gone.' });
    if (await this.isDead(u, dayKey)) return this.potionState(u, dayKey, { ok: false, error: 'You were defeated today. Come back tomorrow!' });
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(spawn.p[0] - x, spawn.p[1] - z) > POTION_PICKUP_RADIUS + 1) return this.potionState(u, dayKey, { ok: false, error: 'Too far away.' });
    const def = POTIONS[spawn.potion], item = this.potionItem(def, id, dayKey);
    // a potion fills the whole bag: it only goes in an empty bag
    if (choice === 'bag' && (await this.bag(u)).length > 0) return this.potionState(u, dayKey, { ok: false, error: 'A potion needs an empty bag. Drink, sell or store what you carry first.' });
    let drank: DrinkResult | undefined;
    if (choice === 'drink') {
      const r = await this.applyPotion(u, dayKey, def);
      if (r.error) return this.potionState(u, dayKey, { ok: false, error: r.error });
      drank = r.drank;
    }
    await this.store.hSet(k.potions(u, dayKey), { [id]: '1' });
    if (choice === 'bag') await this.store.hSet(k.bag(u), { [id]: JSON.stringify(item) });
    if (choice === 'home') await this.store.hSet(k.shelf(u), { [id]: JSON.stringify(item) });
    return this.potionState(u, dayKey, { drank });
  }
  /** drink a potion carried in the bag or kept on the home shelf */
  async drinkPotion(u: string, from: 'bag' | 'home', id: string): Promise<PotionResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const key = from === 'bag' ? k.bag(u) : k.shelf(u);
    const raw = (await this.store.hGetAll(key))[id];
    const item = raw ? JSON.parse(raw) as BagItem : null;
    if (!item?.potion) return this.potionState(u, dayKey, { ok: false, error: 'That potion is no longer there.' });
    const r = await this.applyPotion(u, dayKey, POTIONS[item.potion]);
    if (r.error) return this.potionState(u, dayKey, { ok: false, error: r.error });
    if ((await this.store.hDel(key, [id])) === 0) return this.potionState(u, dayKey, { ok: false, error: 'That potion is no longer there.' });
    return this.potionState(u, dayKey, { drank: r.drank });
  }
  /** move a potion between the home shelf and the bag */
  async movePotion(u: string, id: string, to: 'bag' | 'home'): Promise<PotionResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const fromKey = to === 'bag' ? k.shelf(u) : k.bag(u), toKey = to === 'bag' ? k.bag(u) : k.shelf(u);
    const raw = (await this.store.hGetAll(fromKey))[id];
    if (!raw || !(JSON.parse(raw) as BagItem).potion) return this.potionState(u, dayKey, { ok: false, error: 'That potion is no longer there.' });
    if (to === 'bag' && (await this.bag(u)).length > 0) return this.potionState(u, dayKey, { ok: false, error: 'A potion needs an empty bag. Drink, sell or store what you carry first.' });
    await this.store.hSet(toKey, { [id]: raw });
    await this.store.hDel(fromKey, [id]);
    return this.potionState(u, dayKey);
  }

  // ---------------------------------------------------------------- health (saved per day on the server)
  private async health(u: string, dayKey: string) {
    const raw = await this.store.get(k.health(u, dayKey));
    const h = raw === undefined || raw === '' ? 100 : Number(raw);
    return Number.isFinite(h) ? Math.max(0, Math.min(100, Math.round(h))) : 100;
  }
  /**
   * Save today's health (it survives reloads, other devices and the next visit the same day).
   * With a mushroom id, also records that healing mushroom as eaten (once per player per day) and
   * heals on the server, so the count can't be replayed.
   */
  async saveHealth(u: string, health: number, mushroom?: string) {
    const dayKey = dayKeyFor(new Date(this.now()));
    let h = Number.isFinite(health) ? Math.max(0, Math.min(100, Math.round(health))) : await this.health(u, dayKey);
    if (mushroom) {
      const taken = await this.store.hGetAll(k.mush(u, dayKey));
      if (dailyMushrooms(dayKey).some((m) => m.id === mushroom) && !taken[mushroom]) {
        await this.store.hSet(k.mush(u, dayKey), { [mushroom]: '1' });
        h = Math.min(100, h + MUSHROOM_HEAL);
      } else h = await this.health(u, dayKey);
    }
    await this.store.set(k.health(u, dayKey), String(h));
    return { health: h, mushroomsTaken: Object.keys(await this.store.hGetAll(k.mush(u, dayKey))) };
  }

  // ---------------------------------------------------------------- defeat
  private async isDead(u: string, dayKey: string) { return (await this.store.get(k.dead(u, dayKey))) === '1'; }
  /** the witch's lava brought the player's health to 0: their day is over until tomorrow */
  /** remember that the hero is asleep in the cottage (per day), so a reload keeps them inside */
  async setSleeping(u: string, on: boolean) {
    const dayKey = dayKeyFor(new Date(this.now()));
    await this.store.set(k.sleep(u, dayKey), on ? '1' : '0');
    return { sleeping: on };
  }

  async die(u: string) {
    const dayKey = dayKeyFor(new Date(this.now()));
    await this.store.set(k.dead(u, dayKey), '1');
    await this.store.set(k.health(u, dayKey), '0');
    return { dead: true, msUntilNextDay: msUntilNextDay(this.now()) };
  }

  // ---------------------------------------------------------------- the witch
  /**
   * The witch caught the player: she takes one random treasure from the bag, or a few gems if the
   * bag is empty. At most once per CONFIG.witchCooldownMs, so a buggy or spammy client can't drain
   * anyone. It only ever takes things away, so letting the client report the catch is safe.
   */
  async witchSteal(u: string): Promise<WitchStealResponse> {
    const now = this.now();
    const last = Number((await this.store.get(k.witch(u))) ?? 0);
    const gemsNow = async () => Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems);
    if (now - last < CONFIG.witchCooldownMs) return { stolen: null, gemsTaken: 0, gems: await gemsNow(), bag: await this.bag(u) };
    await this.store.set(k.witch(u), String(now));
    const bag = await this.bag(u);
    if (bag.length) {
      const potions = bag.filter((b) => b.potion), pickFrom = potions.length ? potions : bag; // potions first
      const item = pickFrom[Math.floor(Math.random() * pickFrom.length)]!;
      await this.store.hDel(k.bag(u), [item.id]);
      return { stolen: item.name, gemsTaken: 0, gems: await gemsNow(), bag: await this.bag(u) };
    }
    const gems = await gemsNow(), take = Math.min(gems, CONFIG.witchGemTheft);
    const after = take ? await this.store.incrBy(k.gems(u), -take) : gems;
    return { stolen: null, gemsTaken: take, gems: after, bag: [] };
  }

  // ---------------------------------------------------------------- daily loot
  /**
   * Pick up a coin/gem: it must be one of today's pieces, not yet taken by this player, and the
   * hero must really be standing next to it (the client sends its position).
   */
  async collectLoot(u: string, id: string, x: number, z: number): Promise<LootResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const piece = dailyLoot(dayKey).find((l) => l.id === id);
    const taken = await this.store.hGetAll(k.loot(u, dayKey));
    const gemsNow = async () => Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems);
    const near = piece && Number.isFinite(x) && Number.isFinite(z) && Math.hypot(piece.p[0] - x, piece.p[1] - z) <= LOOT_PICKUP_RADIUS + 1;
    if (!piece || taken[id] || !near || await this.isDead(u, dayKey)) return { ok: false, gems: await gemsNow(), value: 0, collected: Object.keys(taken) };
    await this.store.hSet(k.loot(u, dayKey), { [id]: '1' });
    const gems = await this.store.incrBy(k.gems(u), piece.value);
    return { ok: true, gems, value: piece.value, collected: [...Object.keys(taken), id] };
  }

  // ---------------------------------------------------------------- Gem Shop market
  /** identical items share one shelf slot with a count (e.g. "Stone ×2") */
  private stackKey(item: { name: string; index?: number; potion?: string }) {
    return item.potion ? `potion:${item.potion}` : `item:${item.index ?? -1}:${item.name}`;
  }
  /** put a sold treasure on the shared Gem Shop shelves; the same item stacks into one listing */
  private async list(seller: string, item: PublicTreasure & { id?: string; foundOn?: string; potion?: string }, dayKey: string) {
    const { id: _id, ...pub } = item;
    const key = this.stackKey(item);
    const prev = (await this.store.hGetAll(k.market()))[key];
    const old = prev ? (JSON.parse(prev) as ShopListing) : null;
    const count = (old ? old.count ?? 1 : 0) + 1;
    const sellers = [...(old ? old.sellers ?? Array(old.count ?? 1).fill(old.seller) : []), seller];
    const listing: ShopListing = { listingId: key, item: { ...pub, foundOn: item.foundOn ?? dayKey }, seller, soldAt: this.now(), price: Math.round(pub.value * CONFIG.shopMarkup), count, sellers };
    await this.store.hSet(k.market(), { [key]: JSON.stringify(listing) });
  }
  /** what the Gem Shop has for sale, newest first (older one-per-sale listings are merged into stacks) */
  async market(u: string): Promise<MarketResponse> {
    const all = await this.store.hGetAll(k.market());
    const stacks = new Map<string, ShopListing>(), legacy: string[] = [];
    for (const [field, raw] of Object.entries(all)) {
      const l = JSON.parse(raw) as ShopListing, key = this.stackKey(l.item as BagItem);
      const n = l.count ?? 1, cur = stacks.get(key);
      const names = l.sellers ?? Array(n).fill(l.seller);
      stacks.set(key, cur ? { ...(cur.soldAt >= l.soldAt ? cur : l), listingId: key, count: (cur.count ?? 1) + n, sellers: [...(cur.sellers ?? []), ...names] } : { ...l, listingId: key, count: n, sellers: names });
      if (field !== key) legacy.push(field);
    }
    if (legacy.length) { // one-time migration to stacked listings
      await this.store.hSet(k.market(), Object.fromEntries([...stacks].map(([key, l]) => [key, JSON.stringify(l)])));
      await this.store.hDel(k.market(), legacy);
    }
    const listings = [...stacks.values()].sort((a, b) => b.soldAt - a.soldAt).slice(0, 60);
    return { listings, gems: Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems), you: u };
  }
  /** buy one from a listing with gems: it moves to the buyer's home shelf */
  async buy(u: string, listingId: string): Promise<BuyResponse> {
    const raw = (await this.store.hGetAll(k.market()))[listingId];
    const gems = Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems);
    if (!raw) return { ...(await this.market(u)), error: 'Someone else just bought that treasure.' };
    const l = JSON.parse(raw) as ShopListing, count = l.count ?? 1;
    if (gems < l.price) return { ...(await this.market(u)), error: `You need ◆ ${l.price - gems} more gems for the ${l.item.name}.` };
    if (count > 1) await this.store.hSet(k.market(), { [listingId]: JSON.stringify({ ...l, count: count - 1, sellers: (l.sellers ?? Array(count).fill(l.seller)).slice(1) }) });
    // the last one: claim it first, so if another buyer got there first nothing is charged
    else if ((await this.store.hDel(k.market(), [listingId])) === 0) return { ...(await this.market(u)), error: 'Someone else just bought that treasure.' };
    await this.store.incrBy(k.gems(u), -l.price);
    const invId = `shop-${this.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const isPotion = !!(l.item as BagItem).potion;
    await this.store.hSet(isPotion ? k.shelf(u) : k.inv(u), { [invId]: JSON.stringify({ ...l.item, id: invId }) });
    const col = await this.collection(u);
    await this.store.zAdd(k.value(), { member: u, score: col.totalValue });
    return { ...(await this.market(u)), bought: l.item.name };
  }

  async sellFromBag(u: string, req: { id?: string; all?: boolean }): Promise<BagResponse> {
    const bag = await this.bag(u);
    const sold = req.all ? bag : bag.filter((b) => b.id === req.id);
    if (sold.length) {
      await this.store.hDel(k.bag(u), sold.map((b) => b.id));
      await this.store.incrBy(k.gems(u), sold.reduce((n, b) => n + b.value, 0));
      const day = dayKeyFor(new Date(this.now()));
      for (const b of sold) await this.list(u, b, day);
    }
    return this.bagState(u);
  }

  async claim(u: string, choice: ClaimChoice): Promise<ClaimResponse> {
    const dayKey = dayKeyFor(new Date(this.now()));
    const c = this.content(dayKey);
    const h = await this.hunt(u, dayKey);
    let gems = Number((await this.store.get(k.gems(u))) ?? CONFIG.startingGems);
    if (h.status === 'found' && !h.claimed && choice === 'bag' && bagLoad(await this.bag(u), CONFIG.bagSize) >= CONFIG.bagSize) {
      return { hunt: h, gems, bag: await this.bag(u), error: `Your bag is full (${CONFIG.bagSize}/${CONFIG.bagSize}). Sell something at the Gem Shop first.` };
    }
    if (h.status === 'found' && !h.claimed) {
      h.claimed = choice === 'keep' ? 'kept' : choice === 'bag' ? 'bagged' : 'sold';
      await this.save(u, dayKey, h);
      if (choice === 'sell') {
        gems = await this.store.incrBy(k.gems(u), c.treasure.value);
        await this.list(u, { ...c.treasure, foundOn: dayKey }, dayKey);
      } else if (choice === 'bag') {
        const { id, ...pub } = c.treasure;
        const item: BagItem = { ...pub, id, foundOn: dayKey };
        await this.store.hSet(k.bag(u), { [id]: JSON.stringify(item) });
      } else {
        await this.store.hSet(k.inv(u), { [c.treasure.id]: JSON.stringify({ ...c.treasure, foundOn: dayKey }) });
        const all = Object.values(await this.store.hGetAll(k.inv(u))).reduce((n, v) => n + (JSON.parse(v).value ?? 0), 0);
        await this.store.zAdd(k.value(), { member: u, score: all });
      }
    }
    return { hunt: h, gems, bag: await this.bag(u) };
  }
}
