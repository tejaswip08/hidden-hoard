/**
 * Feed card (inline post): light, no 3D. "Play" opens the full game in Reddit's expanded view
 * (devvit.json entrypoint 'game'). A past day's post shows the ended card instead (today-only game).
 * Backdrop: a real shot of the game's forest at dusk (public/splash/forest.jpg).
 */
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type CSSProperties } from 'react';
import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './splash.css';
import { TreasureArt } from './ui/TreasureArt';
import { Logo as HHLogo } from './ui/Logo';
import { HowToPlay } from './ui/HowToPlay';
import type { InitResponse } from '../shared/api';

type Locked = { status: 'locked'; postDay: string; todayUrl?: string };
const BG = `${import.meta.env.BASE_URL}splash/forest.jpg`;

/** drifting fireflies: fixed pseudo-random layout so the card looks the same every load */
const FLIES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`, top: `${(i * 53 + 23) % 92}%`,
  size: 3 + (i % 3) * 1.5, delay: `${(i * 0.7) % 6}s`, dur: `${6 + (i % 5) * 1.3}s`,
}));

const fmt = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(t / 3600)}h ${String(Math.floor(t / 60) % 60).padStart(2, '0')}m ${String(t % 60).padStart(2, '0')}s`;
};
const longDate = (dayKey: string) =>
  new Date(dayKey + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

function Scene({ children, dim }: { children: React.ReactNode; dim?: boolean }) {
  return (
    <div className={`sp${dim ? ' sp-dim-scene' : ''}`}>
      <div className="sp-bg" style={{ backgroundImage: `url(${BG})` }} aria-hidden="true" />
      <div className="sp-rays" aria-hidden="true" />
      <div className="sp-shade" aria-hidden="true" />
      <div className="sp-flies" aria-hidden="true">
        {FLIES.map((f, i) => (
          <i key={i} style={{ left: f.left, top: f.top, width: f.size, height: f.size, animationDelay: f.delay, animationDuration: f.dur } as CSSProperties} />
        ))}
      </div>
      <div className="sp-frame" aria-hidden="true" />
      <main className="sp-content">{children}</main>
    </div>
  );
}

function Logo() {
  return <h1 className="sp-logo"><HHLogo width="100%" /></h1>;
}

function Splash() {
  const [d, setD] = useState<InitResponse | Locked | null>(null);
  const [err, setErr] = useState(false);
  const [rules, setRules] = useState(false);
  const [loadedAt] = useState(Date.now());
  const [, tick] = useState(0);
  useEffect(() => { fetch('/api/init').then((r) => r.json()).then(setD).catch(() => setErr(true)); }, []);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, []);
  // at midnight UTC this post's day ends: reload so the card shows the ended state
  useEffect(() => {
    if (!d || !('msUntilNextDay' in d)) return;
    const id = setTimeout(() => location.reload(), d.msUntilNextDay + 3000);
    return () => clearTimeout(id);
  }, [d]);

  if (err) return <Scene><Logo /><p className="sp-note">Couldn’t load today’s hunt. Pull to refresh.</p></Scene>;
  if (!d) return <Scene><Logo /><div className="sp-loader" aria-label="Loading" /></Scene>;

  if ('status' in d && d.status === 'locked') return (
    <Scene dim>
      <p className="sp-eyebrow">✦ {longDate(d.postDay)} ✦</p>
      <Logo />
      <div className="sp-medal sp-medal-locked"><span className="sp-lock">🔒</span></div>
      <h2 className="sp-ended">This hunt has ended</h2>
      <p className="sp-note">Each treasure can only be hunted on its own day.<br />A new treasure is waiting today.</p>
      {d.todayUrl && <button className="sp-play" onClick={() => navigateTo(d.todayUrl!)}>▶ Play today’s hunt</button>}
    </Scene>
  );

  const g = d as InitResponse, t = g.treasure;
  const found = g.hunt.status === 'found';
  const over = g.dead || found || g.hunt.status === 'failed';
  const left = g.msUntilNextDay - (Date.now() - loadedAt);
  return (
    <Scene>
      <p className="sp-eyebrow">✦ Daily treasure hunt · {longDate(g.dayKey)} ✦</p>
      <Logo />
      <div className={`sp-medal sp-${t.rarity}`}>
        <div className="sp-burst" aria-hidden="true" />
        <div className="sp-ring">
          <div className="sp-art"><TreasureArt glyph={t.glyph} palette={t.palette} size={72} /></div>
        </div>
        <span className="sp-rarity">{t.rarity}</span>
      </div>
      <p className="sp-today">Today’s treasure</p>
      <h2 className="sp-name">{t.name}</h2>
      {over
        ? <p className="sp-result">{found ? '🏆 You found it today!' : g.dead ? '🧹 The witch got you today' : 'Your digs are used up for today'}</p>
        : <p className="sp-tag">Buried somewhere in the forest. You have <b>2 digs</b>.</p>}
      <button className="sp-play" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
        <span className="sp-play-shine" aria-hidden="true" />
        {over ? 'Visit the forest' : '▶  Start the hunt'}
      </button>
      <div className="sp-stats">
        <span><b>{g.hunters}</b> hunting today</span>
        <span>🔥 <b>{g.streak}</b>-day streak</span>
        <span>⏳ new treasure in <b>{fmt(left)}</b></span>
      </div>
      {!over && <button className="sp-rules" onClick={() => setRules(true)}>📜 Rules</button>}
      {rules && <HowToPlay onClose={() => setRules(false)} />}
    </Scene>
  );
}
createRoot(document.getElementById('root')!).render(<Splash />);
