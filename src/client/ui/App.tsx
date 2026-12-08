import { navigateTo } from '@devvit/web/client';
import { Loading } from './Loading';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from '../../shared/config';

import { spotsForDay } from '../../shared/spots';
import type { HuntState, InitResponse } from '../../shared/api';
import { api } from '../api';
import { World } from '../three/world';
import { Icon } from './icons';
import { TreasureArt } from './TreasureArt';
import { TreasureCard } from './TreasureCard';
import { Collection } from './Collection';
import { BagIcon, BagPanel } from './Bag';
import { Tomorrow } from './Tomorrow';
import { POTIONS, bagLoad, dailyPotions, type PotionId } from '../../shared/potions';
import { MUSHROOM_HEAL, dailyMushrooms } from '../../shared/mushrooms';
import type { DrinkResult } from '../../shared/api';
import { LOOT_TYPES, dailyLoot } from '../../shared/loot';
import { LootIcon } from './LootIcon';
import type { BagItem } from '../../shared/api';
import { Fps } from './Fps';
import { Minimap } from './Minimap';
import { Leaderboard } from './Leaderboard';
import { initSfx, play, setMuted, isMuted, onMuteChange, setDayPhase as sfxPhase, setTense, setIndoors, type Sfx } from '../sfx';
import { SpeakerIcon } from './SpeakerIcon';
import { HowToPlay, rulesSeen } from './HowToPlay';

type Phase = 'loading' | 'briefing' | 'hunting' | 'result' | 'travel' | 'done' | 'dead' | 'error';

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const App = () => {
  const hostRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<World | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const phaseRef = useRef<Phase>('loading');
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  const [progress, setProgress] = useState(0);
  const [data, setData] = useState<InitResponse | null>(null);
  /** the loader stays a moment after loading to play its finale (the X bursts, then it fades out) */
  const [loaderGone, setLoaderGone] = useState(false);
  useEffect(() => {
    if (phase === 'loading' || loaderGone) return;
    const id = window.setTimeout(() => setLoaderGone(true), 750);
    return () => clearTimeout(id);
  }, [phase, loaderGone]);
  /** end-of-day card: can be hidden; "share my result" posts a comment on the post */
  const [doneHidden, setDoneHidden] = useState(false);
  const [shared, setShared] = useState<'idle' | 'busy' | 'done'>('idle');
  const shareResult = async () => {
    setShared('busy');
    try { await api.share(); setShared('done'); say('💬 Your result is in the comments!'); }
    catch (e) { const m = (e as Error).message; setShared(m.includes('already') ? 'done' : 'idle'); say(m); }
  };
  /** a past day's post (or today's ended while open): the game is locked, only today's post plays */
  const [locked, setLocked] = useState<string | null>(null);
  const [lockedUrl, setLockedUrl] = useState<string | null>(null);
  useEffect(() => {
    const on = () => setLocked((l) => l ?? (dayRef.current || 'past'));
    window.addEventListener('hh-locked', on);
    return () => window.removeEventListener('hh-locked', on);
  }, []);
  const [hunt, setHunt] = useState<HuntState | null>(null);
  const [near, setNear] = useState<number | null>(null);
  const [nearHouse, setNearHouse] = useState(false);
  const [nearShop, setNearShop] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [bag, setBag] = useState<BagItem[]>([]);
  const bagRef = useRef(0);
  useEffect(() => { bagRef.current = bag.length; }, [bag]);
  const load = bagLoad(bag, CONFIG.bagSize); // a potion fills the whole bag
  const [bagOpen, setBagOpen] = useState(false);
  const [bagPulse, setBagPulse] = useState(0);
  const [lootTaken, setLootTaken] = useState<string[]>([]);
  const [witchChase, setWitchChase] = useState(false);
  // health 0-100, kept per day in this browser (refills each new day)
  const [health, setHealthState] = useState(100);
  // low health: a heartbeat thumps (faster when nearly out)
  useEffect(() => {
    if (health > 30 || health <= 0) return;
    const id = setInterval(() => play('heartbeat', 0.8), health <= 15 ? 650 : 1000);
    return () => clearInterval(id);
  }, [health]);
  const healthRef = useRef(100);
  const [hurt, setHurt] = useState(0);
  const dayRef = useRef('');
  const setHealth = useCallback((v: number) => {
    const h = Math.max(0, Math.min(100, Math.round(v)));
    healthRef.current = h; setHealthState(h);
    // saved on the server (debounced: lava hits come in bursts), so it survives reloads and devices
    if (dayRef.current && h !== savedHealth.current) {
      clearTimeout(healthTimer.current);
      healthTimer.current = window.setTimeout(() => { savedHealth.current = h; api.saveHealth(h).catch(() => { savedHealth.current = -1; }); }, h === 0 ? 0 : 1200);
    }
  }, []);
  useEffect(() => { worldRef.current?.setHealthRing(health / 100); }, [health, phase]);
  const savedHealth = useRef(100);
  const healthTimer = useRef<number | undefined>(undefined);
  const [effect, setEffect] = useState<{ potion: PotionId; until: number } | null>(null);
  const [witchHit, setWitchHit] = useState(0);
  const [timeTest, setTimeTest] = useState<'morning' | 'afternoon' | 'evening' | 'night' | null>(null);
  const [dayPhase, setDayPhase] = useState<'morning' | 'afternoon' | 'evening' | 'night'>('afternoon');
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [lbOpen, setLbOpen] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  useEffect(() => {
    initSfx();
    const off = onMuteChange(setMutedState);
    // a soft click on every button press
    const onClick = (e: MouseEvent) => { if ((e.target as HTMLElement).closest?.('button')) play('click'); };
    document.addEventListener('click', onClick, true);
    // every panel/dialog (leaderboard, bag, map, shop, collection, result card...) pops open with a "bloop"
    const isDialog = (n: Node) => n instanceof HTMLElement && (n.matches('[role="dialog"], [class*="-shade"]') || !!n.querySelector('[role="dialog"]'));
    const mo = new MutationObserver((muts) => {
      let opened = false, closed = false;
      for (const m of muts) {
        m.addedNodes.forEach((n) => { if (isDialog(n)) opened = true; });
        m.removedNodes.forEach((n) => { if (isDialog(n)) closed = true; });
      }
      if (opened) play('open'); else if (closed) play('close');
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { off(); mo.disconnect(); document.removeEventListener('click', onClick, true); };
  }, []);
  const [insideHouse, setInsideHouse] = useState(false);
  const [sleepHidden, setSleepHidden] = useState(false);
  useEffect(() => { if (!insideHouse) setSleepHidden(false); }, [insideHouse]);
  const [houseBusy, setHouseBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [fasterThan, setFasterThan] = useState<number | null>(null);
  const [gems, setGems] = useState(0);
  const [error, setError] = useState('');
  const clock = useRef({ offset: 0, loadedAt: Date.now() });
  const timers = useRef<number[]>([]);

  const say = useCallback((text: string) => setToast({ text, id: Math.random() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  // boot: world + today's data in parallel
  useEffect(() => {
    const world = new World(hostRef.current!);
    worldRef.current = world;
    if (import.meta.env.DEV) (window as unknown as { __world: World }).__world = world;
    world.onNearSpot = setNear;
    world.onNearHouse = setNearHouse;
    world.onNearShop = (n) => { setNearShop(n); if (!n) setShopOpen(false); };
    world.onHouseState = (inside) => { setInsideHouse(inside); setIndoors(inside); setHouseBusy(false); api.setSleeping(inside).catch(() => {}); };
    Promise.all([world.load(setProgress), api.init()])
      .then(([, d]) => {
        const lk = d as unknown as { status?: string; postDay?: string; todayUrl?: string };
        if (lk.status === 'locked') { setLocked(lk.postDay ?? 'past'); setLockedUrl(lk.todayUrl ?? null); setPhase('briefing'); return; }
        // the day ends at UTC midnight: lock this post then too
        window.setTimeout(() => setLocked(d.dayKey), d.msUntilNextDay + 1000);
        clock.current = { offset: d.serverNow - Date.now(), loadedAt: Date.now() };
        setData(d);
        setHunt(d.hunt);
        setGems(d.gems);
        setBag(d.bag ?? []);
        world.setSpots(spotsForDay(d.dayKey));
        world.setGlowing(d.glowing ?? []);
        setDayPhase(world.phase); sfxPhase(world.phase); world.onPhase = (p) => { setDayPhase(p); sfxPhase(p); };
        world.hero.onStep = (k) => play(k === 'run' ? 'stepRun' : k);
        // positioned sounds: fade with distance from the hero and pan left/right on screen
        world.onSfx = (name, x, z) => {
          if (x === undefined || z === undefined) { play(name as Sfx); return; }
          const dx = x - world.hero.x, dz = z - world.hero.z, d = Math.hypot(dx, dz);
          const vol = Math.max(0, 1 - d / 28) ** 1.5;
          play(name as Sfx, vol, Math.max(-0.8, Math.min(0.8, (dx - dz) / 20)));
        };
        world.setLoot(dailyLoot(d.dayKey), d.lootCollected ?? []);
        setLootTaken(d.lootCollected ?? []);
        world.setPotions(dailyPotions(d.dayKey), d.potionsTaken ?? []);
        dayRef.current = d.dayKey;
        savedHealth.current = d.health ?? 100;
        setHealth(d.health ?? 100);
        world.setMushrooms(dailyMushrooms(d.dayKey), d.mushroomsTaken ?? []);
        world.onMushroom = (m) => {
          if (healthRef.current >= 100) return false;
          const before = healthRef.current;
          clearTimeout(healthTimer.current);
          savedHealth.current = Math.min(100, before + MUSHROOM_HEAL);
          healthRef.current = savedHealth.current; setHealthState(savedHealth.current);
          // the server records the mushroom as eaten and saves the healed health in one call
          play('heal');
          api.saveHealth(before, m.id).catch(() => { savedHealth.current = -1; });
          say(`🍄 Healing mushroom: +${Math.min(MUSHROOM_HEAL, 100 - before)} health`);
          return true;
        };
        world.onHeroHit = (dmg) => {
          setHurt((n) => n + 1); play('hurt');
          const left = healthRef.current - dmg;
          setHealth(left);
          if (left <= 0) die();
        };
        world.setDimmed(d.dimmed ?? []);
        // walking over a potion picks it up straight away: into the bag, or the home shelf if the bag is full
        world.onPotion = async (spawn) => {
          const w = worldRef.current!;
          try {
            const name = POTIONS[spawn.potion].name;
            // one potion at a time: it only goes into an empty bag
            if (bagRef.current > 0) { w.releasePotion(spawn.id); say(`🧪 ${name}: your bag is full. Drink, sell or store what you carry first.`); return; }
            const r = await api.pickPotion(spawn.id, w.hero.x, w.hero.z, 'bag');
            if (!r.ok) {
              if (r.error && /gone/i.test(r.error)) { w.collectPotionFx(spawn.id, true); say(`${name} was already collected today.`); }
              else { w.releasePotion(spawn.id); if (r.error) say(r.error); }
              return;
            }
            play('potion'); w.collectPotionFx(spawn.id, true); setBag(r.bag); setBagPulse((n) => n + 1);
            say(`🧪 ${name} fills your bag (${CONFIG.bagSize}/${CONFIG.bagSize}). Drink it, sell it or store it at home.`);
          } catch { w.releasePotion(spawn.id); }
        };
        world.onWitch = (s) => {
          setWitchChase(s === 'chasing'); setTense(s === 'chasing');
          if (s === 'chasing') play('witch');
          if (s === 'chasing') say('🧹 The witch is hunting you! Run home and sleep: only your house is safe.');
          if (s === 'escaped') say('Phew! You’re safe. The witch flies home… don’t get close again!');
        };
        world.onWitchCatch = async () => {
          setWitchHit((n) => n + 1);
          try {
            const r = await api.witchSteal();
            setBag(r.bag); setGems(r.gems); setBagPulse((n) => n + 1);
            say(r.stolen ? `🧙‍♀️ The witch snatched your ${r.stolen}!` : r.gemsTaken ? `🧙‍♀️ The witch snatched ◆ ${r.gemsTaken}!` : '🧙‍♀️ The witch cackles… your pockets are empty!');
          } catch { say('🧙‍♀️ The witch cackles and flies off!'); }
        };
        world.onLoot = async (l) => {
          try {
            const r = await api.collectLoot(l.id, worldRef.current!.hero.x, worldRef.current!.hero.z);
            worldRef.current?.collectLootFx(l.id, r.ok);
            if (r.ok) { play('coin'); setGems(r.gems); setLootTaken(r.collected); say(`+${r.value} ◆  ${LOOT_TYPES[l.kind].name}!`); }
          } catch { worldRef.current?.collectLootFx(l.id, 'retry'); }
        };
        d.hunt.searched.forEach((s) => world.markSpot(s.spot, s.result));
        world.setHints(d.hints);
        if (d.dead) { world.defeatScene(); setPhase('dead'); }
        else if (d.hunt.status === 'ready') setPhase('briefing');
        else if (d.hunt.status === 'hunting') beginHunt(d.hunt);
        else {
          world.setCamera('closeup');
          if (d.hunt.status === 'found') {
            const spot = d.hunt.searched.find((s) => s.result === 'treasure')?.spot ?? null;
            world.revealAt(spot, 'treasure', d.treasure);
          } else world.hero.act('sad');
          const done = !(d.hunt.status === 'found' && !d.hunt.claimed);
          // after the day's hunt the forest stays walkable (e.g. to visit home and the collection)
          if (done) { world.setCamera('follow'); world.input.setEnabled(true); }
          setPhase(done ? 'done' : 'result');
        }
        // asleep in the cottage when the game was closed: stay asleep
        if (d.sleeping && !d.dead && (d.hunt.status === 'hunting' || (d.hunt.status !== 'ready' && !(d.hunt.status === 'found' && !d.hunt.claimed)))) void world.sleepAtHome();
      })
      .catch((e: Error) => { setError(e.message); setPhase('error'); });
    return () => { timers.current.forEach(clearTimeout); world.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fail = useCallback(async () => {
    const w = worldRef.current!;
    w.input.setEnabled(false);
    w.hero.act('sad'); play('fail');
    w.setCamera('closeup');
    await sleep(1400);
    setPhase('result');
  }, []);

  const beginHunt = useCallback((h: HuntState) => {
    const w = worldRef.current!;
    setHunt(h);
    setPhase('hunting');
    w.setCamera('follow');
    w.input.setEnabled(true);
    if (CONFIG.lives - h.searchesLeft > 0) void api.hint().then((r) => w.setHints(r.hints));
  }, [data]);

  const [htp, setHtp] = useState<null | 'info' | 'start'>(null);
  const start = async () => {
    setBusy(true);
    try {
      const r = await api.start();
      clock.current.offset = r.serverNow - Date.now();
      play('start'); beginHunt(r.hunt);
    } catch (e) { say((e as Error).message); } finally { setBusy(false); }
  };

  const search = useCallback(async () => {
    const w = worldRef.current;
    if (!w || busy || phase !== 'hunting') return;
    setBusy(true);
    if (near !== null) w.hero.faceTowards(...w.spots[near]!.p);
    w.hero.act('search', 1.1); play('dig');
    try {
      const [r] = await Promise.all([api.search(w.hero.x, w.hero.z), sleep(900)]);
      setHunt(r.hunt);
      if (r.result !== 'too-far' && r.result !== 'already') worldRef.current?.setHints((await api.hint()).hints);
      if (r.spot !== null && r.result !== 'already' && r.result !== 'too-far') w.markSpot(r.spot, r.result as 'treasure' | 'decoy' | 'empty');
      if (r.result === 'treasure') {
        w.input.setEnabled(false);
        w.revealAt(r.spot, 'treasure', data!.treasure); play('treasure');
        w.setCamera('closeup');
        setFasterThan(r.fasterThan ?? null);
        await sleep(2000);
        setPhase('result');
        return;
      }
      if (r.result === 'decoy') { w.revealAt(r.spot, 'decoy'); play('decoy'); say(r.decoyText ?? 'Just a pebble!'); }
      else if (r.result === 'empty') { w.revealAt(r.spot, 'empty'); play('empty'); say(r.spot === null ? 'Only grass here. Try a glowing spot!' : 'Nothing here…'); }
      else if (r.result === 'already') say('You already searched here.');
      if (r.hunt.status === 'failed') await fail();
    } catch (e) { say((e as Error).message); } finally { setBusy(false); }
  }, [busy, phase, near, data, say, fail]);

  const enterHouse = useCallback(async () => {
    const w = worldRef.current;
    if (!w || !nearHouse || insideHouse || houseBusy) return;
    setHouseBusy(true);
    await w.enterHouse();
  }, [nearHouse, insideHouse, houseBusy]);
  const wakeHouse = useCallback(async () => {
    const w = worldRef.current;
    if (!w || !insideHouse || houseBusy) return;
    setHouseBusy(true);
    await w.wakeHouse();
  }, [insideHouse, houseBusy]);

  useEffect(() => {
    if (worldRef.current) worldRef.current.input.onAction = () => {
      if (insideHouse) void wakeHouse();
      else if (nearHouse) void enterHouse();
      else void search();
    };
  }, [search, nearHouse, insideHouse, enterHouse, wakeHouse]);

  // keep -> the treasure goes home; sell -> to the gem shop. The card flies off, an iris wipe
  // closes, the hero reappears at the cottage door / shop stairs, then a reward banner pops.
  const [flyOut, setFlyOut] = useState<'keep' | 'sell' | 'bag' | null>(null);
  const [iris, setIris] = useState<'close' | 'open' | null>(null);
  const [arrival, setArrival] = useState<'keep' | 'sell' | 'bag' | null>(null);
  const claim = async (choice: 'keep' | 'sell' | 'bag') => {
    setBusy(true);
    try {
      const r = await api.claim(choice);
      if (r.error) { say(r.error); return; }
      setHunt(r.hunt);
      setFlyOut(choice); play('whoosh');
      if (choice === 'bag') {
        // no travel: the card drops into the bag button, which bounces
        await sleep(650);
        const w = worldRef.current!;
        setBag(r.bag); setBagPulse((n) => n + 1);
        setPhase('travel'); setFlyOut(null);
        w.setCamera('follow');
        setArrival('bag'); play('wow');
        await sleep(2600);
        setArrival(null);
        w.input.setEnabled(true);
        setPhase('done');
        return;
      }
      await sleep(620);
      setIris('close');
      await sleep(480);
      const w = worldRef.current!;
      w.travelTo(choice === 'keep' ? 'house' : 'shop');
      setPhase('travel'); setFlyOut(null);
      setIris('open');
      await sleep(650);
      setIris(null);
      setArrival(choice); play('wow');
      if (choice === 'sell') { setGems(r.gems); setTimeout(() => play('sell'), 1300); }
      await sleep(2800);
      setArrival(null);
      setGems(r.gems);
      w.input.setEnabled(true);
      setPhase('done');
    } catch (e) { say((e as Error).message); setIris(null); setFlyOut(null); } finally { setBusy(false); }
  };

  /** health hit 0: the witch wins. The day is over (the server remembers) until tomorrow. */
  const die = () => {
    const w = worldRef.current!;
    if (phaseRef.current === 'dead') return;
    setWitchChase(false); setTense(false); play('defeat');
    w.input.setEnabled(false); w.defeatScene();
    void api.die().catch(() => {});
    setPhase('dead');
  };
  /** a potion was drunk: timed effects start in the world; instant ones already happened on the server */
  const applyDrink = (d: DrinkResult) => {
    const p = POTIONS[d.potion], w = worldRef.current!;
    w.startEffect(d.potion); setTimeout(() => play('magic'), 500);
    if (p.duration) setEffect({ potion: d.potion, until: Date.now() + p.duration * 1000 });
    if (d.dimmed) w.setDimmed(d.dimmed);
    if (d.potion === 'heal') setHealth(100);
    if (d.hunt) { setHunt(d.hunt); if (phase === 'done' || phase === 'result') beginHunt(d.hunt); }
    say(`🧪 ${p.name}: ${p.effect}`);
  };
  // tick the potion timer once a second while an effect runs
  useEffect(() => {
    if (!effect) return;
    const id = window.setInterval(() => { if (effect.until <= Date.now()) setEffect(null); else tick((n) => n + 1); }, 1000);
    return () => clearInterval(id);
  }, [effect]);

  const t = data?.treasure;
  const nextDay = data ? data.msUntilNextDay - (Date.now() - clock.current.loadedAt) : 0;
  const [, tick] = useState(0);
  useEffect(() => {
    if (phase !== 'done' && phase !== 'result' && phase !== 'dead') return; // countdowns tick on these screens
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);
  const found = hunt?.status === 'found';

  return (
    <div className="app">
      <div className="stage" ref={hostRef} />

      {(phase === 'loading' || !loaderGone) && phase !== 'error' && (
        <Loading progress={progress} done={phase !== 'loading'} />
      )}
      {locked && (
        <div className="locked-shade" role="alert">
          <div className="locked-card">
            <div className="locked-icon" aria-hidden="true">🔒</div>
            <p className="locked-eyebrow">Hidden Hoard · {locked}</p>
            <h2>This hunt has ended</h2>
            <p>Each day’s treasure can only be hunted on its own day. A new treasure is waiting today.</p>
            {lockedUrl && <button className="btn primary locked-play" onClick={() => navigateTo(lockedUrl)}>▶ Play today’s hunt</button>}
          </div>
        </div>
      )}
      {phase === 'error' && <div className="loading"><p>Couldn’t load today’s hunt.</p><small>{error}</small></div>}

      {phase === 'briefing' && t && (
        <section className="sheet briefing">
          <p className="eyebrow">Today’s treasure · {data!.dayKey}</p>
          <TreasureCard t={t} size="compact" />
          <p className="rules"><b>{CONFIG.searches} free digs</b> · <b>{CONFIG.glowingSpots} glowing spots</b> · only one hides the treasure</p>
          <p className="howto">Drag anywhere to walk. Stand by a <span className="dot" /> glowing spot and tap <b>Dig</b>.</p>
          <button className="btn primary big" onClick={() => (rulesSeen() ? start() : setHtp('start'))} disabled={busy}>Start hunt</button>
          <button className="htp-link" onClick={() => setHtp('info')}>❓ How to play &amp; rules</button>
          <p className="meta">
            <span>{Icon.flame} {data!.streak}-day streak</span>
            <span>{Icon.gem} {gems}</span>
            <span>{data!.hunters} hunting today</span>
          </p>
        </section>
      )}

      {phase === 'hunting' && t && (
        <>
          {!insideHouse && <button className={`btn primary search ${near !== null ? 'ready' : ''}`} onClick={search} disabled={busy}>
            {Icon.spade}
            <span>{near !== null ? 'Dig here!' : 'Dig'}</span>
            {near !== null && <small>{worldRef.current?.spots[near]?.name}</small>}
          </button>}
        </>
      )}

      {nearHouse && !insideHouse && phase !== 'loading' && (
        <div className="house-actions">
          <button className="btn house-coll" onClick={() => setCollectionOpen(true)}>
            <span>✦</span><span>View your collection</span>
          </button>
          <button className="btn primary house-enter" onClick={enterHouse} disabled={houseBusy}>
            <span>⌂</span><span>{houseBusy ? 'Entering…' : 'Enter the house'}</span>
          </button>
        </div>
      )}
      {nearShop && !insideHouse && !shopOpen && phase !== 'loading' && (
        <button className="btn primary enter-house shop-btn" onClick={() => setShopOpen(true)}>
          <span>{Icon.gem}</span><span>Gem Shop</span>
        </button>
      )}
      {(shopOpen || bagOpen) && (
        <BagPanel items={bag} mode={shopOpen ? 'shop' : 'view'} busy={busy} gems={gems} say={say} onBought={setGems} atHome={nearHouse}
          hunt={hunt}
          onDigs={(r) => {
            setGems(r.gems); if (r.bag) setBag(r.bag);
            setShopOpen(false); beginHunt(r.hunt); // hunt is open again: back to digging
          }}
          onDrink={async (id) => {
            setBusy(true);
            try {
              const r = await api.drinkPotion('bag', id);
              setBag(r.bag);
              if (!r.ok) say(r.error ?? 'Couldn’t drink that.'); else if (r.drank) { play('drink'); applyDrink(r.drank); setBagOpen(false); }
            } catch (e) { say((e as Error).message); } finally { setBusy(false); }
          }}
          onPotionHome={async (id) => {
            setBusy(true);
            try { const r = await api.movePotion(id, 'home'); setBag(r.bag); say(r.ok ? 'Stored on your Potion Shelf at home.' : r.error ?? 'Couldn’t store it.'); }
            catch (e) { say((e as Error).message); } finally { setBusy(false); }
          }}
          onShelf={async (id) => {
            setBusy(true);
            try {
              const item = bag.find((b) => b.id === id);
              const r = await api.moveToShelf(id);
              setBag(r.bag);
              say(r.error ?? `The ${item?.name ?? 'treasure'} is on your home shelf.`);
            } catch (e) { say((e as Error).message); } finally { setBusy(false); }
          }}
          onClose={() => { setShopOpen(false); setBagOpen(false); }}
          onSell={async (req) => {
            setBusy(true);
            try {
              const sold = req.all ? bag : bag.filter((b) => b.id === req.id);
              const r = await api.sellFromBag(req);
              setBag(r.bag); setGems(r.gems);
              const value = sold.reduce((n, b) => n + b.value, 0);
              if (value) say(sold.length > 1 ? `Sold ${sold.length} treasures for ◆ ${value}!` : `Sold the ${sold[0]!.name} for ◆ ${value}!`);
            } catch (e) { say((e as Error).message); } finally { setBusy(false); }
          }} />
      )}
      {phase !== 'loading' && phase !== 'error' && phase !== 'briefing' && (
        <div className="status-bar" role="group" aria-label="Your status">
          <div className={`stat-cell health ${health <= 30 ? 'low' : ''}`} title="Health: the witch's lava hurts. Mushrooms and the Healing Draught restore it."
            role="meter" aria-label="Health" aria-valuemin={0} aria-valuemax={100} aria-valuenow={health}>
            <span aria-hidden="true">❤</span>
            <span className="health-track"><i style={{ width: `${health}%`, background: health > 60 ? 'linear-gradient(90deg,#5FE08A,#9BF06A)' : health > 30 ? 'linear-gradient(90deg,#FFC94D,#FFE27A)' : 'linear-gradient(90deg,#FF4D5E,#FF8A6A)' }} /></span>
            <b>{health}</b>
          </div>
          {phase === 'hunting' && (
            <div className="stat-cell" title="Digs left" aria-label={`${hunt?.searchesLeft ?? 0} digs left`}>{Icon.spade}<b>{hunt?.searchesLeft ?? 0}</b></div>
          )}
          {data && (() => {
            // today's loot (coins, jewels, diamonds) as one counter: found / placed
            const today = dailyLoot(data.dayKey), got = today.filter((l) => lootTaken.includes(l.id)).length;
            return (
              <div className={`stat-cell loot ${got === today.length ? 'complete' : ''}`} title="Loot found today: coins, jewels and diamonds"
                aria-label={`Loot: ${got} of ${today.length} found today`}>
                <LootIcon kind="gold" /><span className="loot-word">Loot</span><b>{got}<span>/{today.length}</span></b>
              </div>
            );
          })()}
          <div className={`stat-cell daytime ${dayPhase}`} title="Time of day (your local time)">
            <span aria-hidden="true">{dayPhase === 'morning' ? '🌅' : dayPhase === 'afternoon' ? '☀️' : dayPhase === 'evening' ? '🌇' : '🌙'}</span>
            <span className="daytime-word">{dayPhase[0]!.toUpperCase() + dayPhase.slice(1)}</span>
          </div>
          {effect && effect.until > Date.now() && (
            <div className="stat-cell potion-timer" title={POTIONS[effect.potion].effect} style={{ ['--c2' as string]: POTIONS[effect.potion].palette[1] }}>
              <span aria-hidden="true">🧪</span><b>{Math.max(0, Math.ceil((effect.until - Date.now()) / 1000))}s</b>
            </div>
          )}
          <div className="stat-cell gems" title="Gems" aria-label={`${gems} gems`}>{Icon.gem}<b>{gems.toLocaleString()}</b></div>
          <button key={bagPulse} className={`stat-cell bag ${bagPulse ? 'pulse' : ''} ${load >= CONFIG.bagSize ? 'full' : ''}`} onClick={() => setBagOpen(true)}
            title="Open your bag" aria-label={`Open your bag: ${load} of ${CONFIG.bagSize}`}>
            <BagIcon size={20} /><b>{load}/{CONFIG.bagSize}</b>
          </button>
        </div>
      )}
      {insideHouse && sleepHidden && (
        <button className={`btn wake-pill${phase === 'done' && doneHidden ? ' above' : ''}`} onClick={wakeHouse} disabled={houseBusy}>
          <span aria-hidden="true">☀️</span>{houseBusy ? 'Waking…' : 'Wake up'}
        </button>
      )}
      {insideHouse && !sleepHidden && (
        <>
          <div className="sleep-shade" aria-hidden="true" />
          <section className="sleep-card" role="dialog" aria-label="Sleeping in the cottage">
            <button className="sheet-close" onClick={() => setSleepHidden(true)} aria-label="Hide">×</button>
            <div className="sleep-zzz">Z z Z</div>
            <h2>Resting safely</h2>
            <p>A little quiet beneath the forest roof.</p>
            {phase === 'hunting' && <small>The hunt clock keeps ticking while you sleep.</small>}
            <button className="btn primary big" onClick={wakeHouse} disabled={houseBusy}>{houseBusy ? 'Waking…' : 'Wake up'}</button>
          </section>
        </>
      )}

      {CONFIG.devReset && phase !== 'loading' && (
        <div className="dev-time" role="group" aria-label="Test: time of day">
          <small>Test time</small>
          {([['auto', '🕒'], ['morning', '🌅'], ['afternoon', '☀️'], ['evening', '🌇'], ['night', '🌙']] as const).map(([k, icon]) => (
            <button key={k} className={(timeTest ?? 'auto') === k ? 'on' : ''} title={k === 'auto' ? 'Follow my clock' : k[0]!.toUpperCase() + k.slice(1)}
              onClick={() => { const p = k === 'auto' ? null : k; setTimeTest(p); worldRef.current?.setTimeOfDay(p); }}>{icon}</button>
          ))}
        </div>
      )}
      {CONFIG.devReset && phase !== 'loading' && (
        <button className="btn reset" onClick={async () => { await api.reset(); Object.keys(localStorage).filter((k) => k.startsWith('hh_')).forEach((k) => localStorage.removeItem(k)); location.reload(); }}>Reset</button>
      )}

      {CONFIG.showFps && <Fps />}
      {/* top-right stack: today's objective, then the leaderboard button below it (never overlapping) */}
      {(phase === 'hunting' || phase === 'done' || phase === 'dead') && (
        <div className="top-right">
          {phase === 'hunting' && t && (
            <header className="hud">
              <div className="pill target" aria-label={`Objective: find the ${t.name}`}>
                <TreasureArt glyph={t.glyph} palette={t.palette} size={30} />
                <span className="target-text"><small>Find today’s treasure</small><b>{t.name}</b></span>
              </div>
            </header>
          )}
          <div className="tr-row">
          <button className={`mute-btn${muted ? ' off' : ''}`} onClick={() => setMuted(!muted)} aria-label={muted ? 'Turn sound on' : 'Mute sound'} title={muted ? 'Sound off' : 'Sound on'}><SpeakerIcon muted={muted} /></button>
          {!insideHouse && <button className="lb-open" onClick={() => setLbOpen(true)} aria-label="Open the leaderboard"><span className="lb-cup" aria-hidden="true">🏆</span><span className="lb-word">Leaderboard</span></button>}
          </div>
        </div>
      )}
      {htp && <HowToPlay onClose={() => setHtp(null)} onStart={htp === 'start' ? () => { setHtp(null); start(); } : undefined} />}
      {lbOpen && <Leaderboard me={data?.username ?? ''} onClose={() => setLbOpen(false)} />}
      <Minimap world={worldRef} visible={phase === 'hunting' || phase === 'done' || phase === 'dead'} />

      {toast && <div className="toast" key={toast.id} role="status">{toast.text}</div>}

      {phase === 'result' && t && found && <div className="hero-bubble" aria-hidden="true">Look what I found!</div>}
      {phase === 'result' && t && (
        <section className={`sheet result ${found ? `premium tier-${t.rarity}` : ''} ${flyOut ? `fly-${flyOut}` : ''}`}
          style={found ? { ['--c1' as string]: t.palette[0], ['--c2' as string]: t.palette[1], ['--c3' as string]: t.palette[2] } : undefined}>
          {found ? (<>
            <div className="prem-burst" aria-hidden="true" />
            {Array.from({ length: 14 }, (_, i) => <i key={i} className="prem-confetti" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.35}s` }} aria-hidden="true" />)}
            <div className="prem-ribbon"><span>✦ Treasure Found ✦</span></div>
            <TreasureCard t={t} found />
            <div className="prem-stats">
              <div><small>Time</small><b>{((hunt?.foundAtMs ?? 0) / 1000).toFixed(1)}s</b></div>
              {fasterThan !== null && <div><small>Faster than</small><b>{fasterThan}%</b></div>}
              <div><small>Worth</small><b>◆ {t.value}</b></div>
            </div>
            <div className="prem-choices">
              <button className="btn prem-keep" onClick={() => claim('keep')} disabled={busy}><span className="prem-btn-icon">⌂</span><span>Keep it safe<small>in your home</small></span></button>
              <button className="btn prem-keep" onClick={() => claim('bag')} disabled={busy || load >= CONFIG.bagSize}>
                <span className="prem-btn-icon"><BagIcon /></span>
                <span>Add to your bag<small>{load >= CONFIG.bagSize ? `Bag full (${CONFIG.bagSize}/${CONFIG.bagSize})` : `sell it later · ${load}/${CONFIG.bagSize}`}</small></span>
              </button>
              <button className="btn prem-sell" onClick={() => claim('sell')} disabled={busy}><span className="prem-btn-icon">{Icon.gem}</span><span>Sell to the shop<small>for ◆ {t.value} now</small></span></button>
            </div>
          </>) : (<>
            <p className="eyebrow">Out of digs</p>
            <h1>The {t.name} is still out there…</h1>
            <p className="stat">Get more digs at the Gem Shop in the west meadow: <b>◆ {CONFIG.digPrice} for 1 dig</b>, or <b>trade a treasure for {CONFIG.digsPerItem} digs</b>.</p>
            <button className="btn primary" onClick={() => { const w = worldRef.current!; w.setCamera('follow'); w.input.setEnabled(true); setPhase('done'); }}>OK, find the Gem Shop</button>
          </>)}
          <Tomorrow dayKey={data!.dayKey} countdown={fmt(nextDay)} />
        </section>
      )}

      {witchChase && (<>
        <div className="witch-danger" aria-hidden="true" />
        <div className="witch-banner" role="alert"><span>⚠</span> The witch is after you! <b>Run home!</b></div>
      </>)}
      {witchHit > 0 && <div key={witchHit} className="witch-hit" aria-hidden="true" />}
      {hurt > 0 && <div key={`hurt${hurt}`} className="hero-hurt" aria-hidden="true" />}
      {phase === 'dead' && t && (
        <div className="dead-scene" role="alert">
          <div className="dead-vignette" aria-hidden="true" />
          <div className="dead-text">
            <p className="dead-eyebrow">✦ Defeated ✦</p>
            <h2>The witch<br />got you!</h2>
            <p className="dead-sub">Your hunt is over for today.</p>
            <div className="dead-timer"><small>Back in</small><b>{fmt(nextDay)}</b></div>
          </div>
          <div className="dead-tomorrow"><Tomorrow dayKey={data!.dayKey} countdown={fmt(nextDay)} /></div>
        </div>
      )}
      {collectionOpen && <Collection onDrink={applyDrink} onClose={() => setCollectionOpen(false)} bagCount={load} onBag={(b) => { setBag(b); setBagPulse((n) => n + 1); }} say={say} />}
      {iris && <div className={`iris iris-${iris}`} aria-hidden="true" />}
      {arrival && t && (
        <div className={`arrival arrival-${arrival}`} role="status">
          <div className="arrival-art"><TreasureArt glyph={t.glyph} palette={t.palette} size={64} /></div>
          <div>
            <b>{arrival === 'keep' ? 'Safe at home!' : arrival === 'bag' ? 'Added to your bag!' : 'Sold to the Gem Shop!'}</b>
            <small>{arrival === 'keep' ? `The ${t.name} is on your shelf` : arrival === 'bag' ? `${bag.length}/${CONFIG.bagSize} slots used · sell it at the Gem Shop` : <>+{t.value} gems · {t.name}</>}</small>
          </div>
          {arrival === 'sell' && <span className="arrival-gems">+◆ {t.value}</span>}
        </div>
      )}

      {phase === 'done' && t && doneHidden && (
        <button className="btn done-reopen" onClick={() => setDoneHidden(false)}>{Icon.flame} Today’s result</button>
      )}
      {phase === 'done' && t && !doneHidden && (
        <section className="sheet done">
          <button className="sheet-close" onClick={() => setDoneHidden(true)} aria-label="Hide">×</button>
          <p className="eyebrow">{found ? (hunt?.claimed === 'sold' ? 'Sold!' : hunt?.claimed === 'bagged' ? 'In your bag' : 'Added to your shelf') : 'Out of digs: visit the Gem Shop for more'}</p>
          <div className="treasure-row">
            <div className={`glow-disc ${found ? '' : 'dim'}`}><TreasureArt glyph={t.glyph} palette={t.palette} dim={!found} size={64} /></div>
            <div>
              <h1>{found ? t.name : 'Get more digs at the Gem Shop'}</h1>
              <p className="meta"><span>{Icon.gem} {gems} gems</span><span>{Icon.flame} {data!.streak || 1}-day streak</span></p>
            </div>
          </div>
          <button className="btn share-btn" onClick={shareResult} disabled={shared !== 'idle'}>
            <span aria-hidden="true">💬</span>
            {shared === 'done' ? 'Shared in the comments!' : shared === 'busy' ? 'Posting…' : 'Share my result'}
          </button>
          <Tomorrow dayKey={data!.dayKey} countdown={fmt(nextDay)} />
        </section>
      )}
    </div>
  );
};
