import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api';
import type { Board, BoardRow, CollectedItem, LeaderboardResponse, PlayerShelfResponse } from '../../shared/api';
import { TreasureArt } from './TreasureArt';

/**
 * "Hall of Hoarders": the leaderboard. Four boards (today's fastest finders, streaks, shelf value,
 * all-time finds), a podium for the top three and the player's own standing pinned at the bottom.
 */
type Tab = 'today' | 'streak' | 'hoard' | 'finds';
const TABS: { id: Tab; label: string; icon: string; blurb: string }[] = [
  { id: 'today', label: 'Today', icon: '⚡', blurb: 'Fastest to find today’s treasure' },
  { id: 'streak', label: 'Streak', icon: '🔥', blurb: 'Most days hunted in a row' },
  { id: 'hoard', label: 'Hoard', icon: '💎', blurb: 'Richest treasure shelf' },
  { id: 'finds', label: 'Finds', icon: '🏆', blurb: 'Most treasures ever found' },
];

const time = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m`;
};
const score = (tab: Tab, v: number): [string, string] =>
  tab === 'today' ? [time(v), ''] : tab === 'streak' ? [String(v), v === 1 ? 'day' : 'days'] : tab === 'hoard' ? [`◆ ${v.toLocaleString()}`, ''] : [String(v), v === 1 ? 'find' : 'finds'];

/** a heraldic crest per player: colours and emblem picked from their name, so it's always the same */
const HUES = [8, 28, 45, 95, 150, 180, 205, 235, 265, 295, 330];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function Crest({ name, size = 40 }: { name: string; size?: number }) {
  const h = hash(name), hue = HUES[h % HUES.length]!;
  return (
    <span className="lb-crest" style={{ width: size, height: size, fontSize: size * 0.46, ['--h' as string]: hue } as CSSProperties} aria-hidden="true">
      {(name.replace(/[^a-z0-9]/gi, '')[0] ?? '?').toUpperCase()}
    </span>
  );
}

function Podium({ rows, tab, me, onPick }: { rows: BoardRow[]; tab: Tab; me: string; onPick: (n: string) => void }) {
  const order = [rows[1], rows[0], rows[2]]; // silver, gold, bronze
  return (
    <div className="lb-podium">
      <div className="lb-podium-rays" aria-hidden="true" />
      {order.map((r, i) => {
        const place = i === 1 ? 1 : i === 0 ? 2 : 3;
        if (!r) return <div key={place} className={`lb-step lb-p${place} lb-empty-step`}><div className="lb-block"><span className="lb-place">{place}</span></div></div>;
        const [big, unit] = score(tab, r.score);
        return (
          <button type="button" key={place} onClick={() => onPick(r.name)} aria-label={`See u/${r.name}'s treasures`} className={`lb-step lb-p${place}${r.name === me ? ' lb-is-me' : ''}`} style={{ animationDelay: `${0.15 + (place === 1 ? 0.25 : place === 2 ? 0 : 0.1)}s` }}>
            {place === 1 && <span className="lb-crown" aria-hidden="true">👑</span>}
            <div className="lb-medallion"><Crest name={r.name} size={place === 1 ? 58 : 46} /></div>
            <b className="lb-pname" title={`u/${r.name}`}>{r.name}</b>
            <span className="lb-pscore">{big}{unit && <small> {unit}</small>}</span>
            <div className="lb-block"><span className="lb-place">{place}</span></div>
          </button>
        );
      })}
    </div>
  );
}

function Row({ r, tab, me, i, onPick }: { r: BoardRow; tab: Tab; me: boolean; i: number; onPick: (n: string) => void }) {
  const [big, unit] = score(tab, r.score);
  return (
    <li className={`lb-row${me ? ' lb-row-me' : ''}`} style={{ animationDelay: `${0.35 + i * 0.04}s` }} onClick={() => onPick(r.name)}
      role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPick(r.name)} aria-label={`See u/${r.name}'s treasures`}>
      <span className="lb-rank">{r.rank}</span>
      <Crest name={r.name} size={34} />
      <span className="lb-name">u/{r.name}{me && <em>You</em>}</span>
      <span className="lb-score">{big}{unit && <small> {unit}</small>}</span>
      <span className="lb-chev" aria-hidden="true">›</span>
    </li>
  );
}

export function Leaderboard({ me, onClose }: { me: string; onClose: () => void }) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [err, setErr] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [viewing, setViewing] = useState<string | null>(null);
  useEffect(() => { api.leaderboard().then(setData).catch(() => setErr(true)); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (viewing) setViewing(null); else onClose(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose, viewing]);

  const board: Board | null = data ? data[tab] : null;
  const info = TABS.find((t) => t.id === tab)!;
  const mine = board?.me;
  const meInView = !!mine && mine.rank <= (board?.rows.length ?? 0);
  return (
    <div className="lb-shade" onClick={onClose}>
      <section className="lb" role="dialog" aria-label="Leaderboard" onClick={(e) => e.stopPropagation()}>
        <div className="lb-sparkles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 43 + 9) % 100}%`, top: `${(i * 31 + 5) % 60}%`, animationDelay: `${(i * 0.37) % 4}s` }} />)}</div>
        <button className="lb-close" onClick={onClose} aria-label="Close leaderboard">✕</button>
        {viewing && <PlayerShelf name={viewing} isMe={viewing === me} onBack={() => setViewing(null)} />}
        <header className="lb-head">
          <p className="lb-eyebrow">✦ Hidden Hoard ✦</p>
          <h2 className="lb-title">Hall of Hoarders</h2>
          {data && (
            <p className="lb-today">
              <TreasureArt glyph={data.treasure.glyph} palette={data.treasure.palette} size={22} />
              <span>Today: <b>{data.treasure.name}</b> · {data.hunters} hunting</span>
            </p>
          )}
        </header>

        <nav className="lb-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
              <span aria-hidden="true">{t.icon}</span>{t.label}
            </button>
          ))}
        </nav>
        <p className="lb-blurb">{info.blurb} · <span>tap a hunter to see their treasures</span></p>

        <div className="lb-body" key={tab}>
          {err && <p className="lb-empty">Couldn’t load the leaderboard. Try again in a moment.</p>}
          {!data && !err && <div className="lb-spinner" aria-label="Loading" />}
          {board && board.rows.length === 0 && (
            <div className="lb-empty">
              <span className="lb-empty-icon" aria-hidden="true">{info.icon}</span>
              <b>{tab === 'today' ? 'No one has found today’s treasure yet' : 'The hall is still empty'}</b>
              <span>{tab === 'today' ? 'Be the first, and claim the golden throne!' : 'Hunt today and carve your name here.'}</span>
            </div>
          )}
          {board && board.rows.length > 0 && (<>
            <Podium rows={board.rows} tab={tab} me={me} onPick={setViewing} />
            {board.rows.length > 3 && <ol className="lb-list">{board.rows.slice(3).map((r, i) => <Row key={r.name} r={r} tab={tab} me={r.name === me} i={i} onPick={setViewing} />)}</ol>}
          </>)}
        </div>

        {board && (
          <footer className="lb-me">
            {mine ? (<>
              <span className="lb-rank">{mine.rank}</span>
              <Crest name={me} size={34} />
              <span className="lb-name">Your rank{!meInView && board.total > 0 && <small> of {board.total}</small>}</span>
              <span className="lb-score">{score(tab, mine.score)[0]}{score(tab, mine.score)[1] && <small> {score(tab, mine.score)[1]}</small>}</span>
            </>) : (
              <span className="lb-me-none">{tab === 'today' ? 'Find today’s treasure to get on this board!' : tab === 'hoard' ? 'Keep a treasure on your shelf to join this board.' : 'Hunt today to join this board!'}</span>
            )}
          </footer>
        )}
      </section>
    </div>
  );
}

const TIER_LABEL: Record<string, string> = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' };
const fmtDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** a hunter's trophy cabinet: their best treasure on a pedestal, the rest in glass cases */
function PlayerShelf({ name, isMe, onBack }: { name: string; isMe: boolean; onBack: () => void }) {
  const [d, setD] = useState<PlayerShelfResponse | null>(null);
  const [err, setErr] = useState(false);
  const [pick, setPick] = useState<CollectedItem | null>(null);
  const [filter, setFilter] = useState<string>('all');
  useEffect(() => { api.playerShelf(name).then((r) => { setD(r); setPick(r.items[0] ?? null); }).catch(() => setErr(true)); }, [name]);
  const tiers = d ? (['mythic', 'legendary', 'epic', 'rare'] as const).map((t) => [t, d.items.filter((i) => i.rarity === t).length] as const).filter(([, n]) => n > 0) : [];
  return (
    <div className="ps" role="dialog" aria-label={`u/${name}'s treasures`}>
      <button className="ps-back" onClick={onBack}>‹ Leaderboard</button>
      <header className="ps-head">
        <Crest name={name} size={64} />
        <div className="ps-who">
          <p className="ps-eyebrow">{isMe ? 'Your trophy cabinet' : 'Trophy cabinet of'}</p>
          <h3>u/{name}</h3>
          {d && (
            <div className="ps-chips">
              <span>◆ <b>{d.totalValue.toLocaleString()}</b></span>
              <span>🏆 <b>{d.finds}</b> {d.finds === 1 ? 'find' : 'finds'}</span>
              <span>🔥 <b>{d.streak}</b>-day streak</span>
            </div>
          )}
        </div>
      </header>
      <div className="ps-body">
        {err && <p className="lb-empty">Couldn’t open this cabinet. Try again in a moment.</p>}
        {!d && !err && <div className="lb-spinner" aria-label="Loading" />}
        {d && d.items.length === 0 && (
          <div className="lb-empty">
            <span className="lb-empty-icon" aria-hidden="true">🗝️</span>
            <b>{isMe ? 'Your shelf is empty' : 'This cabinet is empty… for now'}</b>
            <span>{isMe ? 'Keep a treasure on your shelf and it will shine here.' : 'They sold or carry everything they found.'}</span>
          </div>
        )}
        {d && pick && (<>
          <div className={`ps-feature tier-${pick.rarity}`} key={pick.id} style={{ ['--c1' as string]: pick.palette[0], ['--c2' as string]: pick.palette[1], ['--c3' as string]: pick.palette[2] } as CSSProperties}>
            <div className="ps-feature-rays" aria-hidden="true" />
            {pick === d.items[0] && <span className="ps-crown-tag">✦ Crown jewel ✦</span>}
            <div className="ps-feature-art"><TreasureArt glyph={pick.glyph} palette={pick.palette} size={104} /></div>
            <div className="ps-pedestal" aria-hidden="true" />
            <span className={`ps-tier ps-t-${pick.rarity}`}>{TIER_LABEL[pick.rarity] ?? pick.rarity}</span>
            <h4>{pick.name}</h4>
            <p className="ps-lore">“{pick.lore}”</p>
            <p className="ps-meta">Found {fmtDay(pick.foundOn)} · worth <b>◆ {pick.value}</b></p>
          </div>
          <div className="ps-tally" role="tablist" aria-label="Filter by rarity">
            <button role="tab" aria-selected={filter === 'all'} className={`ps-dot ps-all${filter === 'all' ? ' on' : ''}`} onClick={() => setFilter('all')}>All {d.items.length}</button>
            {tiers.map(([t, n]) => (
              <button key={t} role="tab" aria-selected={filter === t} className={`ps-dot ps-t-${t}${filter === t ? ' on' : ''}`}
                onClick={() => { setFilter(t); const first = d.items.find((i) => i.rarity === t); if (first) setPick(first); }}>{n} {TIER_LABEL[t]}</button>
            ))}
          </div>
          <ul className="ps-grid" key={filter}>
            {d.items.filter((it) => filter === 'all' || it.rarity === filter).map((it, i) => (
              <li key={it.id} style={{ animationDelay: `${0.05 + i * 0.035}s`, ['--c1' as string]: it.palette[0], ['--c2' as string]: it.palette[1] } as CSSProperties}>
                <button className={`ps-case tier-${it.rarity}${pick.id === it.id ? ' on' : ''}`} onClick={() => setPick(it)} aria-label={`${it.name}, ${it.rarity}, worth ${it.value} gems`}>
                  <span className="ps-case-art"><TreasureArt glyph={it.glyph} palette={it.palette} size={46} /></span>
                  <span className="ps-case-name">{it.name}</span>
                  <span className="ps-case-val">◆ {it.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </>)}
      </div>
    </div>
  );
}
