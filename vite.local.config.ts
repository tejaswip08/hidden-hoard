// Local browser preview without Devvit: serves the client and answers /api
// with the real game logic on an in-memory store. `npm run preview`
import { defineConfig, type Plugin } from 'vite';
import { Game } from './src/server/core/game';
import type { Store } from './src/server/core/store';
import { dayKeyFor } from './src/shared/daily';
import { rareItem, modelFor } from './src/shared/rareItems';

const memory = (): Store => {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const h = new Map<string, Record<string, string>>();
  const zs = (k: string) => z.get(k) ?? (z.set(k, new Map()), z.get(k)!);
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => kv.set(k, v),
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

/** local preview only: a few made-up hunters so the leaderboard has something to show */
const demo = (): Store => {
  const st = memory();
  const d = dayKeyFor(new Date());
  const names = ['MossyMarauder', 'LanternLily', 'xX_DigLord_Xx', 'quiet_fern', 'GoldenGoose42', 'RiverRat', 'owl_at_noon', 'TreasureTina', 'BigShovelEnergy', 'pebblequeen', 'SirDigsALot', 'midnight_mole'];
  names.forEach((n, i) => {
    if (i < 8) st.zAdd(`lb:fastest:${d}`, { member: n, score: 38000 + i * i * 21000 + i * 7000 });
    st.zAdd('lb:streak', { member: n, score: [21, 14, 9, 30, 6, 4, 12, 3, 2, 7, 1, 5][i]! });
    st.set(`user:${n}:streak`, String([21, 14, 9, 30, 6, 4, 12, 3, 2, 7, 1, 5][i])); st.set(`user:${n}:lastPlayedDay`, d);
    st.zAdd('lb:collectionValue', { member: n, score: [1840, 1210, 960, 2475, 610, 380, 1500, 240, 120, 720, 75, 450][i]! });
    st.zAdd('lb:finds', { member: n, score: [18, 11, 8, 26, 5, 3, 13, 2, 1, 6, 1, 4][i]! });
    // a few treasures on each demo shelf
    const inv: Record<string, string> = {};
    for (let j = 0; j < [9, 6, 5, 12, 3, 2, 7, 2, 1, 4, 1, 3][i]!; j++) {
      const it = rareItem((i * 97 + j * 131 + 13) % 1000);
      inv[it.id] = JSON.stringify({ id: it.id, name: it.name, model: modelFor(it.object.id), colour: it.material.palette[1], rarity: it.tier, value: it.value, index: it.index,
        glyph: it.object.glyph, palette: it.material.palette, lore: it.lore, foundOn: `2026-11-${String(10 + j).padStart(2, '0')}` });
    }
    st.hSet(`user:${n}:inventory`, inv);
  });
  return st;
};

const localApi = (): Plugin => {
  let game = new Game(demo());
  return {
    name: 'local-api',
    configureServer(server) {
      // dev only: save a rendered frame (PNG data URL) for marketing/backdrop art
      server.middlewares.use('/__capture', (req, res) => {
        let s = ''; req.on('data', (c) => (s += c));
        req.on('end', async () => {
          const { name, data } = JSON.parse(s);
          const fs = await import('node:fs');
          fs.mkdirSync('art/reference/generated/backdrops', { recursive: true });
          const file = `art/reference/generated/backdrops/${String(name).replace(/[^\w-]/g, '')}.png`;
          fs.writeFileSync(file, Buffer.from(String(data).split(',')[1], 'base64'));
          res.end(JSON.stringify({ file }));
        });
      });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        const user = 'local_hunter';
        const body = await new Promise<any>((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s ? JSON.parse(s) : {})); });
        const path = req.url.replace(/\?.*/, '');
        let out: unknown;
        if (path === '/api/reset') { game = new Game(demo()); out = { ok: true }; }
        else if (path === '/api/dev/reset') out = await game.reset(user);
        else if (path === '/api/init' && String(req.headers.referer).includes('locked')) out = { status: 'locked', postDay: '2026-12-05', today: '2026-12-06', todayUrl: 'https://www.reddit.com/r/HiddenHoard' };
        else if (path === '/api/init') out = await game.init(user);
        else if (path === '/api/hunt/share') { const r = await game.shareText(user); if ('error' in r) { res.statusCode = 400; out = { status: 'error', message: r.error }; } else { console.log('[share comment]\n' + r.text); await game.markShared(user); out = { ok: true }; } }
        else if (path === '/api/hunt/start') out = await game.start(user);
        else if (path === '/api/hunt/search') out = await game.search(user, body.x, body.z);
        else if (path === '/api/hunt/hint') out = await game.hint(user);
        else if (path === '/api/bag') out = await game.bagState(user);
        else if (path === '/api/bag/to-shelf') out = await game.moveToShelf(user, body.id);
        else if (path === '/api/bag/sell') out = await game.sellFromBag(user, body);
        else if (path === '/api/hunt/buy-dig') out = await game.buyDig(user);
        else if (path === '/api/hunt/trade-for-digs') out = await game.tradeForDigs(user, body.from, body.id);
        else if (path === '/api/potion/pick') out = await game.pickPotion(user, body.id, body.x, body.z, body.choice);
        else if (path === '/api/potion/drink') out = await game.drinkPotion(user, body.from, body.id);
        else if (path === '/api/potion/move') out = await game.movePotion(user, body.id, body.to);
        else if (path === '/api/potion/shelf') out = { shelf: await game.potionShelf(user) };
        else if (path === '/api/hero/health') out = await game.saveHealth(user, body.health, body.mushroom);
        else if (path === '/api/hero/sleep') out = await game.setSleeping(user, !!body.sleeping);
        else if (path === '/api/hero/die') out = await game.die(user);
        else if (path === '/api/witch/steal') out = await game.witchSteal(user);
        else if (path === '/api/loot/collect') out = await game.collectLoot(user, body.id, body.x, body.z);
        else if (path === '/api/market') out = await game.market(user);
        else if (path === '/api/market/buy') out = await game.buy(user, body.listingId);
        else if (path === '/api/collection/to-bag') out = await game.moveToBag(user, body.id);
        else if (path === '/api/player/shelf') out = await game.playerShelf(body.name);
        else if (path === '/api/leaderboard') out = await game.leaderboard(user);
        else if (path === '/api/collection') out = await game.collection(user);
        else if (path === '/api/hunt/claim') out = await game.claim(user, body.choice);
        else { res.statusCode = 404; out = { message: 'not found' }; }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(out));
      });
    },
  };
};

export default defineConfig({
  root: 'src/client',
  publicDir: '../../public',
  plugins: [localApi()],
  server: { port: 5188, open: false },
});
