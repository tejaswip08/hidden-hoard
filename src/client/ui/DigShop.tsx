import { useEffect, useState } from 'react';
import type { BagItem, BuyDigResponse, CollectedItem, HuntState } from '../../shared/api';
import { CONFIG } from '../../shared/config';
import { api } from '../api';
import { Icon } from './icons';
import { TreasureArt } from './TreasureArt';

/**
 * Gem Shop "Digs" tab. Two free digs a day; once they're gone a player can buy
 * 1 dig for CONFIG.digPrice gems, or trade one treasure (bag or home shelf) for CONFIG.digsPerItem digs.
 */
export const DigShop = ({ hunt, gems, bag, onDigs, say }: {
  hunt: HuntState | null; gems: number; bag: BagItem[];
  onDigs: (r: BuyDigResponse) => void; say: (text: string) => void;
}) => {
  const [shelf, setShelf] = useState<CollectedItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.collection().then((c) => setShelf(c.items)).catch(() => setShelf([])); }, []);
  const left = hunt?.searchesLeft ?? 0;
  const why = !hunt || hunt.status === 'ready' ? 'Start today’s hunt first.'
    : hunt.status === 'found' ? 'You already found today’s treasure, so you don’t need more digs today. Come back tomorrow!'
    : left > 0 ? `You still have ${left} free ${left === 1 ? 'dig' : 'digs'}. Extra digs unlock when they run out.` : null;
  const locked = why ? (hunt?.status === 'found' ? 'Not needed today' : left > 0 ? 'Use your free digs first' : 'Start the hunt first') : null;
  const run = async (p: Promise<BuyDigResponse>, ok: string) => {
    setBusy(true);
    try {
      const r = await p;
      if (r.error) say(r.error);
      else { onDigs(r); say(ok); api.collection().then((c) => setShelf(c.items)).catch(() => {}); }
    } catch (e) { say((e as Error).message); } finally { setBusy(false); }
  };
  const items: { from: 'bag' | 'shelf'; it: BagItem | CollectedItem }[] = [
    ...bag.filter(it => !it.potion).map((it) => ({ from: 'bag' as const, it })), ...(shelf ?? []).map((it) => ({ from: 'shelf' as const, it })),
  ];
  return (
    <div className={`coll-body dig-shop ${why ? 'locked' : ''}`}>
      <div className="dig-status">
        <span className="dig-status-icon">{Icon.spade}</span>
        <div><b>{left} {left === 1 ? 'dig' : 'digs'} left</b><small>{CONFIG.searches} free digs every day</small></div>
      </div>
      {why && <p className="dig-why">{why}</p>}
      <div className="dig-offer">
        <div className="dig-offer-head"><b>1 extra dig</b><small>pay with gems</small></div>
        <button className="btn prem-sell dig-buy" disabled={!!why || busy || gems < CONFIG.digPrice} onClick={() => run(api.buyDig(), 'You bought 1 extra dig. Good luck!')}>
          {locked ?? (gems < CONFIG.digPrice ? `Need ◆ ${CONFIG.digPrice - gems} more` : `Buy for ◆ ${CONFIG.digPrice}`)}
        </button>
      </div>
      <div className="dig-offer">
        <div className="dig-offer-head"><b>{CONFIG.digsPerItem} extra digs</b><small>trade in one treasure from your bag or home shelf</small></div>
        {items.length === 0 ? <p className="dig-empty">{shelf ? 'You have no treasures to trade yet.' : 'Checking your treasures…'}</p> : (
          <div className="dig-items">
            {items.map(({ from, it }) => (
              <div key={from + it.id} className={`dig-item tier-${it.rarity}`} style={{ ['--c1' as string]: it.palette[0], ['--c2' as string]: it.palette[1] }}>
                <TreasureArt glyph={it.glyph} palette={it.palette} size={38} />
                <div className="dig-item-text"><b>{it.name}</b><small>{from === 'bag' ? 'In your bag' : 'On your shelf'} · ◆ {it.value}</small></div>
                <button className="btn prem-keep dig-trade" disabled={!!why || busy}
                  onClick={() => run(api.tradeForDigs(from, it.id), `You traded the ${it.name} for ${CONFIG.digsPerItem} digs!`)}>
                  {locked ? '🔒' : `Trade for ${CONFIG.digsPerItem}`}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
