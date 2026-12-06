import { useEffect, useState } from 'react';
import type { BagItem, BuyDigResponse, HuntState, ShopListing } from '../../shared/api';
import { DigShop } from './DigShop';
import { InfoTip } from './InfoTip';
import { bagLoad } from '../../shared/potions';
import { api } from '../api';
import { CONFIG } from '../../shared/config';
import { TreasureArt } from './TreasureArt';

const TIER = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' } as const;
const POTION_TIER = { rare: 'Common', epic: 'Uncommon', legendary: 'Rare', mythic: 'Very rare' } as const;
const tierLabel = (it: { rarity: keyof typeof TIER; potion?: unknown }) => (it.rarity === 'mythic' ? '★ ' : '') + (it.potion ? POTION_TIER : TIER)[it.rarity];

/** Bag icon (satchel) used on the HUD button and the panel title. */
export const BagIcon = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size }}>
    <path d="M8 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M4.5 9.5A1.5 1.5 0 0 1 6 8h12a1.5 1.5 0 0 1 1.5 1.5l-1 10A2 2 0 0 1 16.5 21h-9a2 2 0 0 1-2-1.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M9 12.5h6" stroke="#22183A" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/**
 * The bag: up to CONFIG.bagSize treasures carried to sell later. In 'shop' mode (opened at the
 * Gem Shop) every item gets a Sell button, plus "Sell everything".
 */
export const BagPanel = ({ items, mode, busy, gems, atHome, hunt, onDigs, onSell, onBought, onShelf, onDrink, onPotionHome, onClose, say }: {
  onDrink: (id: string) => void; onPotionHome: (id: string) => void;
  hunt: HuntState | null; onDigs: (r: BuyDigResponse) => void;
  items: BagItem[]; mode: 'view' | 'shop'; busy: boolean; gems: number; atHome: boolean;
  onSell: (req: { id?: string; all?: boolean }) => void; onBought: (gems: number) => void;
  onShelf: (id: string) => void; onClose: () => void; say: (text: string) => void;
}) => {
  const total = items.reduce((n, it) => n + it.value, 0);
  const [tab, setTab] = useState<'sell' | 'buy' | 'digs'>(hunt && hunt.status === 'failed' ? 'digs' : 'sell');
  const [listings, setListings] = useState<ShopListing[] | null>(null);
  const [you, setYou] = useState('');
  const [buying, setBuying] = useState<string | null>(null);
  // refresh the shop shelf when the Buy tab opens and after anything is sold
  useEffect(() => {
    if (mode !== 'shop' || tab !== 'buy') return;
    api.market().then((m) => { setListings(m.listings); setYou(m.you); }).catch((e: Error) => say(e.message));
  }, [mode, tab, items.length, say]);
  const buy = async (l: ShopListing) => {
    setBuying(l.listingId);
    try {
      const r = await api.buy(l.listingId);
      setListings(r.listings); onBought(r.gems);
      say(r.error ?? `You bought the ${r.bought}! It’s on your shelf at home.`);
    } catch (e) { say((e as Error).message); } finally { setBuying(null); }
  };
  // a potion fills the bag: no empty slots to show then
  const slots = items.some((i) => i.potion) ? items : Array.from({ length: CONFIG.bagSize }, (_, i) => items[i] ?? null);
  return (
    <div className="coll-shade" onClick={onClose}>
      <section className={`coll bag ${mode}`} role="dialog" aria-label={mode === 'shop' ? 'Gem Shop' : 'Your bag'} onClick={(e) => e.stopPropagation()}>
        <div className="coll-stars" aria-hidden="true" />
        <header className="coll-head">
          <div>
            <h2>{mode === 'shop' ? 'The Gem Shop' : 'Your Bag'}</h2>
          </div>
          <button className="coll-x" onClick={onClose} aria-label="Close">✕</button>
        </header>
        {mode === 'shop' && (
          <div className="shop-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'sell'} className={tab === 'sell' ? 'on' : ''} onClick={() => setTab('sell')}>Sell</button>
            <button role="tab" aria-selected={tab === 'buy'} className={tab === 'buy' ? 'on' : ''} onClick={() => setTab('buy')}>Buy</button>
            <button role="tab" aria-selected={tab === 'digs'} className={tab === 'digs' ? 'on' : ''} onClick={() => setTab('digs')}>Digs</button>
          </div>
        )}
        {mode === 'shop' && tab === 'digs' ? <DigShop hunt={hunt} gems={gems} bag={items} onDigs={onDigs} say={say} /> : (<>
        {/* one compact summary line instead of stat boxes */}
        <p className="panel-summary">
          {tab === 'buy' && mode === 'shop'
            ? <>You have <b>◆ {gems.toLocaleString()}</b> · {listings ? listings.reduce((n, l) => n + (l.count ?? 1), 0) : '…'} for sale</>
            : <>Bag <b>{bagLoad(items, CONFIG.bagSize)}/{CONFIG.bagSize}</b> · worth <b>◆ {total.toLocaleString()}</b>{items.some((i) => i.potion) && <> · a potion fills the bag</>}</>}
        </p>
        {tab === 'buy' && mode === 'shop' ? (
          <div className="coll-body">
            {!listings && <p className="coll-empty">Opening the shelves…</p>}
            {listings && listings.length === 0 && (
              <div className="coll-empty">
                <div className="coll-empty-icon">◆</div>
                <b>Nothing for sale yet.</b>
                <p>Items appear here when players sell them.</p>
              </div>
            )}
            {listings && listings.length > 0 && (
              <div className="bag-slots">
                {listings.map((l) => {
                  const short = l.price - gems;
                  return (
                    <div key={l.listingId} className={`coll-tile bag-slot tier-${l.item.rarity}`} style={{ ['--c1' as string]: l.item.palette[0], ['--c2' as string]: l.item.palette[1] }}>
                      <span className="case-spot" aria-hidden="true" />
                      <span className="case-tier">{tierLabel(l.item)}</span>
                      <InfoTip item={{ ...l.item, id: l.listingId }} where="shop" />
                      <span className="coll-tile-art"><TreasureArt glyph={l.item.glyph} palette={l.item.palette} size={54} /></span>
                      {(l.count ?? 1) > 1 && <span className="stack-count" aria-label={`${l.count} in stock`}>×{l.count}</span>}
                      <span className="case-pedestal" aria-hidden="true" />
                      <span className="case-plaque">
                        <span className="coll-tile-name">{l.item.name}</span>
                        <SellerLine sellers={l.sellers ?? Array(l.count ?? 1).fill(l.seller)} you={you} />
                      </span>
                      <button className="btn prem-sell bag-sell" disabled={short > 0 || buying !== null || busy} onClick={() => buy(l)}>
                        {buying === l.listingId ? 'Buying…' : short > 0 ? `Need ◆ ${short} more` : `Buy for ◆ ${l.price}`}
                      </button>
                      <span className="case-shine" aria-hidden="true" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <div className="coll-body">
          {items.length === 0 && mode === 'shop' ? (
            <div className="coll-empty">
              <div className="coll-empty-icon"><BagIcon size={44} /></div>
              <b>Your bag is empty.</b>
              <p>Put treasures or potions in your bag, then sell them here.</p>
            </div>
          ) : (
            <div className="bag-slots">
              {slots.map((it, i) => it ? (
                <div key={it.id} className={`coll-tile bag-slot tier-${it.rarity}`} style={{ ['--c1' as string]: it.palette[0], ['--c2' as string]: it.palette[1] }}>
                  <span className="case-spot" aria-hidden="true" />
                  <span className="case-tier">{tierLabel(it)}</span>
                  <InfoTip item={it} where="bag" />
                  <span className="coll-tile-art"><TreasureArt glyph={it.glyph} palette={it.palette} size={54} /></span>
                  <span className="case-pedestal" aria-hidden="true" />
                  <span className="case-plaque">
                    <span className="coll-tile-name">{it.name}</span>
                    <span className="coll-tile-meta">◆ {it.value}</span>
                  </span>
                  {mode === 'shop' && <button className="btn prem-sell bag-sell" disabled={busy} onClick={() => onSell({ id: it.id })}>Sell</button>}
                  {mode === 'view' && it.potion && <button className="btn prem-sell bag-sell" disabled={busy} onClick={() => onDrink(it.id)}>🧪 Drink</button>}
                  {mode === 'view' && atHome && it.potion && <button className="btn prem-keep bag-sell" disabled={busy} onClick={() => onPotionHome(it.id)}>⌂ Store at home</button>}
                  {mode === 'view' && atHome && !it.potion && <button className="btn prem-sell bag-sell" disabled={busy} onClick={() => onShelf(it.id)}>⌂ Put on your shelf</button>}
                  <span className="case-shine" aria-hidden="true" />
                </div>
              ) : (
                <div key={`empty-${i}`} className="bag-slot bag-empty"><span>Empty slot</span></div>
              ))}
            </div>
          )}
        </div>
        )}
        </>)}
        {mode === 'shop' && tab === 'sell' && items.length > 1 && (
          <button className="btn prem-sell bag-sell-all" disabled={busy} onClick={() => onSell({ all: true })}>Sell everything for ◆ {total.toLocaleString()}</button>
        )}
        {mode === 'view' && <p className="bag-hint">Sell at the Gem Shop (west) · store at home · tap ⓘ to learn more</p>}
      </section>
    </div>
  );
};

/** "Sold by u/x" — with several sellers, tap to see everyone who sold one (and how many each) */
function SellerLine({ sellers, you }: { sellers: string[]; you: string }) {
  const [open, setOpen] = useState(false);
  const counts = new Map<string, number>();
  for (const s of sellers) counts.set(s, (counts.get(s) ?? 0) + 1);
  const names = [...counts.keys()];
  const label = (n: string) => (n === you ? 'You' : `u/${n}`);
  if (names.length <= 1) {
    const n = names[0] ?? '';
    return <span className="coll-tile-meta">{n === you ? 'You sold this' : `Sold by u/${n}`}</span>;
  }
  return (
    <span className="coll-tile-meta seller-line">
      <button type="button" className="seller-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Sold by {label(names[0]!)} +{names.length - 1} more ▾
      </button>
      {open && (
        <span className="seller-pop" role="list">
          {[...counts].map(([n, c]) => <span key={n} role="listitem">{label(n)}{c > 1 ? ` ×${c}` : ''}</span>)}
        </span>
      )}
    </span>
  );
}
