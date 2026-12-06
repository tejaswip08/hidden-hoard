import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { dayKeyFor } from '../../shared/daily';
import { dayOfPost, latestPostUrl, serverSecret } from '../core/post';
import type { BagSellRequest, ClaimRequest, ErrorResponse, SearchRequest } from '../../shared/api';
import { CONFIG } from '../../shared/config';
import { Game } from '../core/game';

export const api = new Hono();
const game = new Game(redis);
const fail = (message: string): ErrorResponse => ({ status: 'error', message });
const user = async () => (await reddit.getCurrentUsername()) ?? null;

/**
 * Hidden Hoard is a today-only game: a post from an earlier day is locked (read-only ended screen).
 * Every API call from a past day's post is refused, so yesterday's hunt can't be played.
 */
const lockedDay = async () => {
  const day = await dayOfPost(context.postId);
  return day && day < dayKeyFor(new Date()) ? day : null;
};
api.use('*', async (c, next) => {
  if (!game.hasSecret) game.useSecret(await serverSecret());
  const day = await lockedDay();
  if (!day) return next();
  if (c.req.path.endsWith('/init')) return c.json({ status: 'locked', postDay: day, today: dayKeyFor(new Date()), todayUrl: (await latestPostUrl()) ?? `https://www.reddit.com/r/${context.subredditName}` });
  return c.json(fail('This hunt has ended. Play today’s Hidden Hoard post!'), 410);
});

api.get('/init', async (c) => c.json(await game.init((await user()) ?? 'guest')));
api.post('/hunt/start', async (c) => {
  const u = await user();
  return u ? c.json(await game.start(u)) : c.json(fail('Log in to hunt'), 401);
});
api.post('/hunt/search', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to hunt'), 401);
  const { x, z } = await c.req.json<SearchRequest>();
  return c.json(await game.search(u, Number(x), Number(z)));
});
api.post('/hunt/share', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to share'), 401);
  const postId = context.postId;
  if (!postId) return c.json(fail('Open the game from a post to share'), 400);
  const r = await game.shareText(u);
  if ('error' in r) return c.json(fail(r.error), 400);
  try {
    // posted as the player when Reddit allows it, otherwise by the app with the player's name
    try { await reddit.submitComment({ id: postId as `t3_${string}`, text: r.text, runAs: 'USER' }); }
    catch { await reddit.submitComment({ id: postId as `t3_${string}`, text: `u/${u}: ${r.text}`, runAs: 'APP' }); }
    await game.markShared(u);
    return c.json({ ok: true });
  } catch (e) {
    console.error('share failed', e);
    return c.json(fail('Couldn’t post your comment. Try again.'), 500);
  }
});
api.get('/hunt/hint', async (c) => {
  const u = await user();
  return u ? c.json(await game.hint(u)) : c.json(fail('Log in to hunt'), 401);
});
api.get('/leaderboard', async (c) => c.json(await game.leaderboard((await user()) ?? 'guest')));

api.post('/player/shelf', async (c) => { const b = await c.req.json<{ name?: string }>().catch(() => ({} as { name?: string })); return c.json(await game.playerShelf(b.name ?? '')); });

api.get('/collection', async (c) => {
  const u = await user();
  return u ? c.json(await game.collection(u)) : c.json(fail('Log in to see your collection'), 401);
});
api.get('/bag', async (c) => {
  const u = await user();
  return u ? c.json(await game.bagState(u)) : c.json(fail('Log in to open your bag'), 401);
});
api.post('/bag/sell', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to sell'), 401);
  const { id, all } = await c.req.json<BagSellRequest>();
  return c.json(await game.sellFromBag(u, { id: typeof id === 'string' ? id : undefined, all: all === true }));
});
api.post('/collection/to-bag', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { id } = await c.req.json<{ id?: string }>();
  return typeof id === 'string' ? c.json(await game.moveToBag(u, id)) : c.json(fail('Missing item'), 400);
});
api.get('/market', async (c) => {
  const u = await user();
  return u ? c.json(await game.market(u)) : c.json(fail('Log in to visit the shop'), 401);
});
api.post('/market/buy', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to buy'), 401);
  const { listingId } = await c.req.json<{ listingId?: string }>();
  return typeof listingId === 'string' ? c.json(await game.buy(u, listingId)) : c.json(fail('Missing listing'), 400);
});
api.post('/bag/to-shelf', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { id } = await c.req.json<{ id?: string }>();
  return typeof id === 'string' ? c.json(await game.moveToShelf(u, id)) : c.json(fail('Missing item'), 400);
});
api.post('/loot/collect', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to collect'), 401);
  const { id, x, z } = await c.req.json<{ id?: string; x?: number; z?: number }>();
  return typeof id === 'string' ? c.json(await game.collectLoot(u, id, Number(x), Number(z))) : c.json(fail('Missing loot'), 400);
});
api.post('/hunt/buy-dig', async (c) => {
  const u = await user();
  return u ? c.json(await game.buyDig(u)) : c.json(fail('Log in to buy a dig'), 401);
});
api.post('/hunt/trade-for-digs', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { from, id } = await c.req.json<{ from?: string; id?: string }>();
  if (typeof id !== 'string' || (from !== 'bag' && from !== 'shelf')) return c.json(fail('Missing treasure'), 400);
  return c.json(await game.tradeForDigs(u, from, id));
});
api.post('/witch/steal', async (c) => {
  const u = await user();
  return u ? c.json(await game.witchSteal(u)) : c.json(fail('Log in first'), 401);
});
api.post('/potion/pick', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { id, x, z, choice } = await c.req.json<{ id?: string; x?: number; z?: number; choice?: string }>();
  if (typeof id !== 'string' || (choice !== 'drink' && choice !== 'bag' && choice !== 'home')) return c.json(fail('Bad request'), 400);
  return c.json(await game.pickPotion(u, id, Number(x), Number(z), choice));
});
api.post('/potion/drink', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { from, id } = await c.req.json<{ from?: string; id?: string }>();
  if (typeof id !== 'string' || (from !== 'bag' && from !== 'home')) return c.json(fail('Bad request'), 400);
  return c.json(await game.drinkPotion(u, from, id));
});
api.post('/potion/move', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { id, to } = await c.req.json<{ id?: string; to?: string }>();
  if (typeof id !== 'string' || (to !== 'bag' && to !== 'home')) return c.json(fail('Bad request'), 400);
  return c.json(await game.movePotion(u, id, to));
});
api.get('/potion/shelf', async (c) => {
  const u = await user();
  return u ? c.json({ shelf: await game.potionShelf(u) }) : c.json(fail('Log in first'), 401);
});
api.post('/hero/health', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { health, mushroom } = await c.req.json<{ health?: number; mushroom?: string }>();
  return c.json(await game.saveHealth(u, Number(health), typeof mushroom === 'string' ? mushroom : undefined));
});
api.post('/hero/sleep', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in first'), 401);
  const { sleeping } = await c.req.json<{ sleeping?: boolean }>().catch(() => ({ sleeping: false }));
  return c.json(await game.setSleeping(u, !!sleeping));
});
api.post('/hero/die', async (c) => {
  const u = await user();
  return u ? c.json(await game.die(u)) : c.json(fail('Log in first'), 401);
});
api.post('/dev/reset', async (c) => {
  if (!CONFIG.devReset) return c.json(fail('Reset is disabled'), 403);
  const u = await user();
  return u ? c.json(await game.reset(u)) : c.json(fail('Log in first'), 401);
});
api.post('/hunt/claim', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to hunt'), 401);
  const { choice } = await c.req.json<ClaimRequest>();
  return c.json(await game.claim(u, choice === 'sell' ? 'sell' : choice === 'bag' ? 'bag' : 'keep'));
});
