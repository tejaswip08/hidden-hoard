import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.ts';
import type { Store } from './store.ts';
import { dailyContent, dayKeyFor } from '../../shared/daily.ts';
import { spotsForDay } from '../../shared/spots.ts';
import { CONFIG } from '../../shared/config.ts';
import { dailyLoot } from '../../shared/loot.ts';
import { dailyPotions, POTIONS, POTIONS_PER_DAY } from '../../shared/potions.ts';

const memory = (): Store => {
  const kv = new Map<string, string>(); const z = new Map<string, Map<string, number>>(); const h = new Map<string, Record<string, string>>();
  const zs = (k: string) => z.get(k) ?? (z.set(k, new Map()), z.get(k)!);
  return {
    get: async (k) => kv.get(k), set: async (k, v) => kv.set(k, v),
    incrBy: async (k, n) => { const v = Number(kv.get(k) ?? 0) + n; kv.set(k, String(v)); return v; },
    zAdd: async (k, ...m) => { m.forEach((x) => zs(k).set(x.member, x.score)); return m.length; },
    zCard: async (k) => zs(k).size,
    zRank: async (k, m) => { const s = [...zs(k).entries()].sort((a, b) => a[1] - b[1]); const i = s.findIndex((e) => e[0] === m); return i < 0 ? undefined : i; },
    zScore: async (k, m) => zs(k).get(m),
    zRange: async (k, a, b, o) => { const s = [...zs(k).entries()].sort((x, y) => (o?.reverse ? y[1] - x[1] : x[1] - y[1])); return s.slice(a, b < 0 ? undefined : b + 1).map(([member, score]) => ({ member, score })); },
    hSet: async (k, f) => { h.set(k, { ...(h.get(k) ?? {}), ...f }); return 1; },
    hGetAll: async (k) => h.get(k) ?? {},
    hDel: async (k, fs) => { const o = { ...(h.get(k) ?? {}) }; let n = 0; for (const f of fs) if (f in o) { delete o[f]; n++; } h.set(k, o); return n; },
  };
};
const T0 = Date.parse('2026-12-05T10:00:00Z');
const day = dailyContent(dayKeyFor(new Date(T0)));
/** a glowing spot that is not the treasure: digging it costs one dig */
const SPOTS = spotsForDay(day.dayKey);
const wrongSpot = (n = 0) => SPOTS[day.glowing.filter((i) => i !== day.spot)[n]!]!.p;
const at = (i: number) => SPOTS[i]!.p;

test('init hides the hiding spot', async () => {
  const g = new Game(memory(), '', () => T0);
  const r = await g.init('a');
  assert.equal(JSON.stringify(r).includes('"spot"'), false);
  assert.equal(r.hunt.status, 'ready');
});

test('two digs can find treasure; a claim pays once', async () => {
  const g = new Game(memory(), '', () => T0);
  await g.start('a');
  const d = await g.search('a', ...at(day.decoys[0]));
  assert.equal(d.result, 'decoy');
  assert.equal(d.hunt.searchesLeft, 1);
  const t = await g.search('a', ...at(day.spot));
  assert.equal(t.result, 'treasure');
  assert.equal(t.hunt.searchesLeft, 0);
  assert.equal((await g.claim('a', 'sell')).gems, day.treasure.value);
  assert.equal((await g.claim('a', 'sell')).gems, day.treasure.value, 'no double sell');
  assert.equal((await g.start('a')).hunt.status, 'found', 'one hunt per day');
});

test('no countdown: hunt stays open until both digs are spent', async () => {
  let now = T0;
  const g = new Game(memory(), '', () => now);
  await g.start('b');
  assert.equal((await g.search('b', 0, 4.9)).result, 'too-far'); // plain grass: free, nothing happens
  const r = await g.search('b', ...wrongSpot(0));
  assert.notEqual(r.result, 'treasure');
  assert.equal(r.hunt.searchesLeft, 1);
  assert.equal(r.hunt.status, 'hunting');
});

test('hints are switched off (CONFIG.hintAt is empty): only the glowing spots guide the player', async () => {
  const g = new Game(memory(), '', () => T0);
  await g.start('c');
  assert.equal((await g.hint('c')).hints.length, 0);
  await g.search('c', ...wrongSpot(0));
  assert.equal((await g.hint('c')).hints.length, 0);
});

test('daily rollover preserves consecutive streaks and resets the hunt', async () => {
  let now = T0;
  const g = new Game(memory(), '', () => now);
  await g.start('streak');
  await g.start('streak');
  assert.equal((await g.init('streak')).streak, 1);
  now += 86400000;
  assert.equal((await g.init('streak')).hunt.status, 'ready');
  await g.start('streak');
  assert.equal((await g.init('streak')).streak, 2);
  now += 2 * 86400000;
  assert.equal((await g.init('streak')).streak, 0);
});

test('keeping treasure cannot later be converted into duplicate sale rewards', async () => {
  const g = new Game(memory(), '', () => T0);
  await g.start('keeper');
  await g.search('keeper', ...at(day.spot));
  assert.equal((await g.claim('keeper', 'keep')).hunt.claimed, 'kept');
  assert.equal((await g.claim('keeper', 'sell')).gems, CONFIG.startingGems);
});

test('the two free digs end the daily hunt when both miss', async () => {
  const g = new Game(memory(), '', () => T0);
  await g.start('limit');
  await g.search('limit', ...wrongSpot(0));
  const state = await g.search('limit', ...wrongSpot(1));
  assert.equal(state.hunt.searchesLeft, 0);
  assert.equal(state.hunt.status, 'failed');
  assert.equal((await g.start('limit')).hunt.status, 'failed');
});

const findTreasure = async (g: Game, u: string) => { await g.start(u); return g.search(u, ...at(day.spot)); };

test('bag: a found treasure can be carried, then sold at the shop', async () => {
  const g = new Game(memory(), '', () => T0);
  await findTreasure(g, 'b');
  const r = await g.claim('b', 'bag');
  assert.equal(r.hunt.claimed, 'bagged');
  assert.equal(r.bag.length, 1);
  assert.equal(r.gems, CONFIG.startingGems);
  const s = await g.sellFromBag('b', { id: r.bag[0]!.id });
  assert.equal(s.bag.length, 0);
  assert.equal(s.gems, CONFIG.startingGems + day.treasure.value);
  // selling again pays nothing
  assert.equal((await g.sellFromBag('b', { id: r.bag[0]!.id })).gems, CONFIG.startingGems + day.treasure.value);
});

test('bag: holds at most CONFIG.bagSize treasures', async () => {
  let now = T0;
  const store = memory();
  const g = new Game(store, '', () => now);
  for (let d = 0; d < CONFIG.bagSize + 1; d++) {
    now = T0 + d * 86400000;
    const key = dayKeyFor(new Date(now));
    await g.start('c');
    const spot = dailyContent(key).spot;
    const found = await g.search('c', ...spotsForDay(key)[spot]!.p);
    assert.equal(found.result, 'treasure');
    const r = await g.claim('c', 'bag');
    if (d < CONFIG.bagSize) { assert.equal(r.bag.length, d + 1); assert.equal(r.error, undefined); }
    else { assert.ok(r.error); assert.equal(r.bag.length, CONFIG.bagSize); assert.equal(r.hunt.claimed, null); }
  }
  const all = await g.sellFromBag('c', { all: true });
  assert.equal(all.bag.length, 0);
});

test('collection: a kept treasure can move into the bag, then be sold', async () => {
  const g = new Game(memory(), '', () => T0);
  await findTreasure(g, 'd');
  await g.claim('d', 'keep');
  const shelf = await g.collection('d');
  assert.equal(shelf.items.length, 1);
  const m = await g.moveToBag('d', shelf.items[0]!.id);
  assert.equal(m.error, undefined);
  assert.equal(m.items.length, 0);
  assert.equal(m.bag.length, 1);
  assert.ok((await g.moveToBag('d', shelf.items[0]!.id)).error); // already moved
  const s = await g.sellFromBag('d', { all: true });
  assert.equal(s.gems, CONFIG.startingGems + day.treasure.value);
});

test('market: sold treasures go on the shared shelf; anyone with enough gems can buy once', async () => {
  const store = memory();
  const g = new Game(store, '', () => T0);
  await findTreasure(g, 'seller');
  await g.claim('seller', 'sell');
  const m = await g.market('poor');
  assert.equal(m.listings.length, 1);
  const l = m.listings[0]!;
  assert.equal(l.seller, 'seller');
  assert.equal(l.price, Math.round(day.treasure.value * CONFIG.shopMarkup));
  // not enough gems: nothing changes
  const poor = await g.buy('poor', l.listingId);
  assert.ok(poor.error);
  assert.equal(poor.listings.length, 1);
  // a rich buyer gets it onto their shelf
  await store.set('user:rich:gems', String(l.price + 10));
  const r = await g.buy('rich', l.listingId);
  assert.equal(r.error, undefined);
  assert.equal(r.gems, 10);
  assert.equal(r.listings.length, 0);
  assert.equal((await g.collection('rich')).items[0]!.name, day.treasure.name);
  // gone for everyone else
  assert.ok((await g.buy('seller', l.listingId)).error);
});

test('market: the seller can buy back their own treasure', async () => {
  const g = new Game(memory(), '', () => T0);
  await findTreasure(g, 'e');
  await g.claim('e', 'bag');
  await g.sellFromBag('e', { all: true });
  const m = await g.market('e');
  assert.equal(m.listings.length, 1);
  assert.equal(m.gems, CONFIG.startingGems + day.treasure.value);
  const r = await g.buy('e', m.listings[0]!.listingId);
  if (m.gems >= m.listings[0]!.price) assert.equal(r.error, undefined);
  else assert.ok(r.error); // markup means a full refund isn't enough on its own
});

test('bag: a carried treasure can go onto the home shelf', async () => {
  const g = new Game(memory(), '', () => T0);
  await findTreasure(g, 'f');
  const r = await g.claim('f', 'bag');
  const m = await g.moveToShelf('f', r.bag[0]!.id);
  assert.equal(m.error, undefined);
  assert.equal(m.bag.length, 0);
  assert.equal((await g.collection('f')).items.length, 1);
  assert.ok((await g.moveToShelf('f', r.bag[0]!.id)).error);
});

test('loot: 10 pieces a day, collected once, only when standing next to them', async () => {
  const loot = dailyLoot(dayKeyFor(new Date(T0)));
  assert.equal(loot.length, 10);
  assert.equal(loot.reduce((n, l) => n + l.value, 0), 100);
  const g = new Game(memory(), '', () => T0);
  const p = loot[0]!;
  assert.equal((await g.collectLoot('g', p.id, p.p[0] + 20, p.p[1])).ok, false); // too far
  const r = await g.collectLoot('g', p.id, p.p[0] + 0.5, p.p[1]);
  assert.equal(r.ok, true);
  assert.equal(r.gems, CONFIG.startingGems + p.value);
  assert.equal((await g.collectLoot('g', p.id, ...p.p)).ok, false); // already taken
  assert.equal((await g.collectLoot('g', 'nope', 0, 0)).ok, false); // not a real piece
  assert.deepEqual((await g.init('g')).lootCollected, [p.id]);
  // another player still finds it
  assert.equal((await g.collectLoot('h', p.id, ...p.p)).ok, true);
});

test('digs: 2 free; then 1 dig for gems or 5 digs for a treasure', async () => {
  const store = memory();
  let now = T0;
  const g = new Game(store, '', () => now);
  // yesterday: find and bag a treasure to trade later
  now = T0 - 86400000;
  await g.start('k');
  { const y = dayKeyFor(new Date(now)); await g.search('k', ...spotsForDay(y)[dailyContent(y).spot]!.p); }
  const bagged = await g.claim('k', 'bag');
  now = T0;
  const s = await g.start('k');
  assert.equal(s.hunt.searchesLeft, CONFIG.searches);
  assert.equal(CONFIG.searches, 2);
  // spend both free digs on non-treasure glowing spots
  const wrong = day.glowing.filter((i) => i !== day.spot);
  await g.search('k', ...at(wrong[0]!));
  const last = await g.search('k', ...at(wrong[1]!));
  assert.equal(last.hunt.searchesLeft, 0);
  assert.equal(last.hunt.status, 'failed');
  // not enough gems for a single dig
  assert.ok((await g.buyDig('k')).error);
  // trade the bagged treasure: 5 digs, hunt re-opens, bag empties
  const t = await g.tradeForDigs('k', 'bag', bagged.bag[0]!.id);
  assert.equal(t.error, undefined);
  assert.equal(t.hunt.searchesLeft, CONFIG.digsPerItem);
  assert.equal(t.hunt.status, 'hunting');
  assert.equal(t.bag!.length, 0);
  // gems path: 200 for one dig once free digs are gone again
  await store.set('user:m:gems', '250');
  await g.start('m');
  await g.search('m', ...at(wrong[0]!)); await g.search('m', ...at(wrong[1]!));
  const b = await g.buyDig('m');
  assert.equal(b.error, undefined);
  assert.equal(b.gems, 50);
  assert.equal(b.hunt.searchesLeft, 1);
});

test('witch: steals one bag item, or a few gems when the bag is empty, at most once per cooldown', async () => {
  const store = memory();
  let now = T0;
  const g = new Game(store, '', () => now);
  await findTreasure(g, 'w');
  await g.claim('w', 'bag');
  const a = await g.witchSteal('w');
  assert.equal(a.stolen, day.treasure.name);
  assert.equal(a.bag.length, 0);
  const b = await g.witchSteal('w'); // too soon
  assert.equal(b.stolen, null); assert.equal(b.gemsTaken, 0);
  now += CONFIG.witchCooldownMs + 1;
  await store.set('user:w:gems', '40');
  const c = await g.witchSteal('w'); // empty bag: gems
  assert.equal(c.gemsTaken, CONFIG.witchGemTheft);
  assert.equal(c.gems, 40 - CONFIG.witchGemTheft);
  now += CONFIG.witchCooldownMs + 1;
  await store.set('user:w:gems', '5');
  assert.equal((await g.witchSteal('w')).gems, 0); // never below zero
});

test('potions: picked once each (standing next to it), to the bag, the home shelf, or drunk', async () => {
  const g = new Game(memory(), '', () => T0);
  const pots = dailyPotions(dayKeyFor(new Date(T0)));
  assert.equal(pots.length, POTIONS_PER_DAY);
  const [a, b] = pots;
  assert.equal((await g.pickPotion('p', a!.id, a!.p[0] + 30, a!.p[1], 'bag')).ok, false); // too far
  const r1 = await g.pickPotion('p', a!.id, ...a!.p, 'bag');
  assert.equal(r1.ok, true); assert.equal(r1.bag[0]!.potion, a!.potion);
  assert.equal((await g.pickPotion('p', a!.id, ...a!.p, 'bag')).ok, false); // already taken
  const r2 = await g.pickPotion('p', b!.id, ...b!.p, 'home');
  assert.equal(r2.shelf.length, 1);
  assert.deepEqual((await g.init('p')).potionsTaken.sort(), [a!.id, b!.id].sort());
  // one potion fills the bag: a second can't join it, from the ground or the shelf
  assert.equal((await g.movePotion('p', b!.id, 'bag')).ok, false);
  // treasures can't be bagged while a potion is carried either (claim path uses the same rule)
  await g.sellFromBag('p', { id: a!.id });
  // shelf -> (now empty) bag -> sell like any treasure
  await g.movePotion('p', b!.id, 'bag');
  const sold = await g.sellFromBag('p', { id: b!.id });
  assert.equal(sold.gems, CONFIG.startingGems + POTIONS[a!.potion].value + POTIONS[b!.potion].value);
});

test('potions: Heart Draught adds a dig; Seer fades 4 false spots; the witch steals potions first', async () => {
  const store = memory();
  const g = new Game(store, '', () => T0);
  const item = (pid: string) => JSON.stringify({ id: pid, potion: pid, name: pid, model: 'gem', colour: '#fff', rarity: 'rare', value: 10, index: -1, glyph: 'potion', palette: ['#fff', '#fff', '#fff'], lore: '', foundOn: '' });
  await store.hSet('user:q:bag', { heart: item('heart'), seer: item('seer') });
  assert.ok((await g.drinkPotion('q', 'bag', 'heart')).error); // hunt not started: not used
  await g.start('q');
  const h = await g.drinkPotion('q', 'bag', 'heart');
  assert.equal(h.drank?.hunt?.searchesLeft, CONFIG.searches + 1);
  const s = await g.drinkPotion('q', 'bag', 'seer');
  assert.equal(s.drank?.dimmed?.length, 4);
  assert.ok(!s.drank!.dimmed!.includes(day.spot)); // never fades the real spot
  assert.deepEqual((await g.init('q')).dimmed.sort(), s.drank!.dimmed!.slice().sort());
  // witch: a potion is taken before a treasure
  await findTreasure(g, 'r'); await g.claim('r', 'bag');
  await store.hSet('user:r:bag', { swift: item('swift') });
  assert.equal((await g.witchSteal('r')).stolen, 'swift');
});

test('defeat: once the witch defeats a player, digging, loot and potions are closed until tomorrow', async () => {
  let now = T0;
  const g = new Game(memory(), '', () => now);
  await g.start('z');
  assert.equal((await g.init('z')).dead, false);
  await g.die('z');
  assert.equal((await g.init('z')).dead, true);
  assert.equal((await g.search('z', ...at(day.spot))).result, 'no-searches');
  const l = dailyLoot(dayKeyFor(new Date(T0)))[0]!;
  assert.equal((await g.collectLoot('z', l.id, ...l.p)).ok, false);
  const p = dailyPotions(dayKeyFor(new Date(T0)))[0]!;
  assert.equal((await g.pickPotion('z', p.id, ...p.p, 'bag')).ok, false);
  now += 86400000; // tomorrow: back in the game
  assert.equal((await g.init('z')).dead, false);
});

test('potions cannot be exchanged for digs or consumed by a rejected trade', async () => {
  const store = memory(), g = new Game(store, '', () => T0);
  await g.start('no-potion-trades');
  await g.search('no-potion-trades', ...wrongSpot(0));
  await g.search('no-potion-trades', ...wrongSpot(1));
  const spawn = dailyPotions(dayKeyFor(new Date(T0)))[0]!;
  const picked = await g.pickPotion('no-potion-trades', spawn.id, ...spawn.p, 'bag');
  assert.equal(picked.ok, true);
  const result = await g.tradeForDigs('no-potion-trades', 'bag', spawn.id);
  assert.match(result.error ?? '', /Potions cannot/);
  assert.equal(result.hunt.searchesLeft, 0);
  assert.equal((await g.bag('no-potion-trades'))[0]?.id, spawn.id);
});

test('shop: the same item sold twice stacks into one listing with a count; buying takes one', async () => {
  const g = new Game(memory(), '', () => T0);
  const item = { id: 'x', name: 'Stone', model: 'gem', colour: '#999', rarity: 'rare', value: 10, index: 7, glyph: 'gem', palette: ['#aaa', '#999', '#555'], lore: 'A stone.', foundOn: day.dayKey } as never;
  await g['list']('a', item, day.dayKey);
  await g['list']('b', item, day.dayKey);
  let m = await g.market('buyer');
  assert.equal(m.listings.length, 1);
  assert.equal(m.listings[0]!.count, 2);
  await g['store'].set('user:buyer:gems', '100');
  const r = await g.buy('buyer', m.listings[0]!.listingId);
  assert.equal(r.error, undefined);
  assert.equal(r.listings[0]!.count, 1);
  assert.equal((await g.collection('buyer')).items.length, 1);
  m = await g.market('buyer');
  await g.buy('buyer', m.listings[0]!.listingId);
  assert.equal((await g.market('buyer')).listings.length, 0);
  assert.equal((await g.collection('buyer')).items.length, 2);
});

test('health and eaten mushrooms are saved on the server for the day', async () => {
  let now = T0;
  const g = new Game(memory(), '', () => now);
  assert.equal((await g.init('h')).health, 100);
  await g.saveHealth('h', 35);
  assert.equal((await g.init('h')).health, 35);
  const { dailyMushrooms } = await import('../../shared/mushrooms.ts');
  const m = dailyMushrooms(day.dayKey)[0]!;
  assert.equal((await g.saveHealth('h', 35, m.id)).health, 55);
  assert.equal((await g.saveHealth('h', 55, m.id)).health, 55); // the same mushroom can't heal twice
  assert.deepEqual((await g.init('h')).mushroomsTaken, [m.id]);
  now = T0 + 86400000; // a new day starts at full health
  assert.equal((await g.init('h')).health, 100);
});

test('dig spots: fresh places every day, none near the previous day', () => {
  for (let i = 0; i < 30; i++) {
    const a = spotsForDay(dayKeyFor(new Date(T0 + i * 86400000))), b = spotsForDay(dayKeyFor(new Date(T0 + (i + 1) * 86400000)));
    assert.equal(b.length, CONFIG.glowingSpots);
    for (const s of b) assert.ok(a.every((o) => Math.hypot(o.p[0] - s.p[0], o.p[1] - s.p[1]) >= 9));
  }
});
