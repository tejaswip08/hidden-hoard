import { useEffect, useState } from 'react';
import type { BagItem, CollectedItem, CollectionResponse, DrinkResult } from '../../shared/api';
import { CONFIG } from '../../shared/config';
import { BagIcon } from './Bag';
import { InfoTip } from './InfoTip';
import { api } from '../api';
import { TreasureArt } from './TreasureArt';
import { TreasureCard } from './TreasureCard';

const POTION_TIER = { rare: 'Common', epic: 'Uncommon', legendary: 'Rare', mythic: '★ Very rare' } as const;
const TIER = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' } as const;
const fmtDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The player's shelf of kept treasures: a grid of tiles; tap one to see its full card. */
export const Collection = ({ onClose, bagCount, onBag, say, onDrink }: {
  onClose: () => void; bagCount: number; onBag: (bag: BagItem[]) => void; say: (text: string) => void; onDrink: (d: DrinkResult) => void;
}) => {
  const [data, setData] = useState<CollectionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<CollectedItem | null>(null);
  const [moving, setMoving] = useState(false);
  const [potions, setPotions] = useState<BagItem[]>([]);
  useEffect(() => { api.potionShelf().then((r) => setPotions(r.shelf)).catch(() => {}); }, []);
  const potionAction = async (id: string, kind: 'drink' | 'bag') => {
    setMoving(true);
    try {
      const r = kind === 'drink' ? await api.drinkPotion('home', id) : await api.movePotion(id, 'bag');
      setPotions(r.shelf); onBag(r.bag);
      if (!r.ok) say(r.error ?? 'Couldn’t do that.');
      else if (kind === 'drink' && r.drank) { onDrink(r.drank); onClose(); }
      else say(`Moved to your bag (${r.bag.length}/${CONFIG.bagSize}).`);
    } catch (e) { say((e as Error).message); } finally { setMoving(false); }
  };
  const bagFull = bagCount >= CONFIG.bagSize;
  const moveToBag = async (it: CollectedItem) => {
    setMoving(true);
    try {
      const r = await api.moveToBag(it.id);
      onBag(r.bag);
      setData({ items: r.items, totalValue: r.totalValue });
      if (r.error) say(r.error);
      else { say(`The ${it.name} is in your bag (${r.bag.length}/${CONFIG.bagSize}).`); setOpen(null); }
    } catch (e) { say((e as Error).message); } finally { setMoving(false); }
  };
  useEffect(() => { api.collection().then(setData).catch((e: Error) => setError(e.message)); }, []);
  return (
    <div className="coll-shade" onClick={onClose}>
      <section className="coll" role="dialog" aria-label="My collection" onClick={(e) => e.stopPropagation()}>
        <header className="coll-head">
          <div>
            <p className="coll-eyebrow">✦ Your home ✦</p>
            <h2>My Collection</h2>
          </div>
          <button className="coll-x" onClick={onClose} aria-label="Close">✕</button>
        </header>
        {data && (
          <div className="coll-stats">
            <div><small>Collected</small><b>{data.items.length}<span> {data.items.length === 1 ? 'treasure' : 'treasures'}</span></b></div>
            <div><small>Shelf value</small><b>◆ {data.totalValue.toLocaleString()}</b></div>
          </div>
        )}
        <div className="coll-stars" aria-hidden="true" />
        <div className="coll-body">
          {potions.length > 0 && (
            <div className="potion-shelf">
              <p className="coll-eyebrow">🧪 Potion Shelf · {potions.length}</p>
              <div className="potion-shelf-row">
                {potions.map((p) => (
                  <div key={p.id} className={`coll-tile potion-case tier-${p.rarity}`} style={{ ['--c1' as string]: p.palette[0], ['--c2' as string]: p.palette[1] }} title={p.lore}>
                    <span className="case-spot" aria-hidden="true" />
                    <span className="case-glints" aria-hidden="true"><i /><i /><i /></span>
                    <span className="case-tier">{POTION_TIER[p.rarity]}</span>
                    <InfoTip item={p} where="potions" />
                    <span className="coll-tile-art"><TreasureArt glyph={p.glyph} palette={p.palette} size={70} /></span>
                    <span className="case-pedestal" aria-hidden="true" />
                    <span className="case-plaque">
                      <span className="coll-tile-name">{p.name}</span>
                      <span className="coll-tile-meta">◆ {p.value}</span>
                    </span>
                    <div className="potion-slot-btns">
                      <button className="btn prem-sell" disabled={moving} onClick={() => potionAction(p.id, 'drink')}>🧪 Drink</button>
                      <button className="btn prem-keep" disabled={moving || bagCount > 0} onClick={() => potionAction(p.id, 'bag')} title={bagCount > 0 ? 'A potion needs an empty bag' : 'Move to bag'}>🎒</button>
                    </div>
                    <span className="case-shine" aria-hidden="true" />
                  </div>
                ))}
              </div>
            </div>
          )}
          {error && <p className="coll-empty">Couldn’t open your collection: {error}</p>}
          {!data && !error && <p className="coll-empty">Opening your shelf…</p>}
          {data && data.items.length === 0 && (
            <div className="coll-empty">
              <div className="coll-empty-icon">⌂</div>
              <b>Your shelf is empty.</b>
              <p>Find today’s treasure and choose “Keep it safe” to display it here.</p>
            </div>
          )}
          {data && data.items.length > 0 && (
            <div className="coll-grid">
              {data.items.map((it) => (
                <div key={it.index + it.foundOn} className={`coll-tile tier-${it.rarity}`} onClick={() => setOpen(it)} role="button" tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(it); } }}
                  style={{ ['--c1' as string]: it.palette[0], ['--c2' as string]: it.palette[1], cursor: 'pointer' }}>
                  <span className="case-spot" aria-hidden="true" />
                  <span className="case-glints" aria-hidden="true"><i /><i /><i /></span>
                  <span className="case-tier">{it.rarity === 'mythic' ? '★ ' : ''}{TIER[it.rarity]}</span>
                  <InfoTip item={it} where="shelf" />
                  <span className="coll-tile-art"><TreasureArt glyph={it.glyph} palette={it.palette} size={64} /></span>
                  <span className="case-pedestal" aria-hidden="true" />
                  <span className="case-plaque">
                    <span className="coll-tile-name">{it.name}</span>
                    <span className="coll-tile-meta">Found {fmtDay(it.foundOn)}</span>
                  </span>
                  <span className="case-shine" aria-hidden="true" />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      {open && (
        <div className="coll-zoom" onClick={(e) => { e.stopPropagation(); setOpen(null); }}
          style={{ ['--c1' as string]: open.palette[0], ['--c2' as string]: open.palette[1] }}>
          <div className="coll-zoom-burst" aria-hidden="true" />
          <div className="coll-zoom-inner" onClick={(e) => e.stopPropagation()}>
            <div className="prem-ribbon"><span>✦ From your shelf ✦</span></div>
            <TreasureCard t={open} found />
            <p className="coll-found">Found on <b>{fmtDay(open.foundOn)}</b> · worth <b>◆ {open.value}</b></p>
            <button className="btn prem-sell coll-back" onClick={() => moveToBag(open)} disabled={moving || bagFull}>
              <BagIcon size={20} /><span>{bagFull ? `Your bag is full (${CONFIG.bagSize}/${CONFIG.bagSize})` : moving ? 'Packing…' : `Move to your bag · ${bagCount}/${CONFIG.bagSize}`}</span>
            </button>
            <button className="btn prem-keep coll-back2" onClick={() => setOpen(null)}>Keep it on the shelf</button>
            <p className="coll-bag-hint">Items in your bag can be sold at the Gem Shop.</p>
          </div>
        </div>
      )}
    </div>
  );
};
