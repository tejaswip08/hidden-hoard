import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BagItem, CollectedItem } from '../../shared/api';

const TIER = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: '★ Mythic' } as const;
const POTION_TIER = { rare: 'Common', epic: 'Uncommon', legendary: 'Rare', mythic: '★ Very rare' } as const;

/** One plain explanation for any treasure or potion: what it is, what it's worth, what to do with it. */
export const explain = (it: BagItem | CollectedItem, where: 'bag' | 'shelf' | 'shop' | 'potions') => {
  const potion = !!it.potion;
  const kind = potion ? `${POTION_TIER[it.rarity]} potion` : `${TIER[it.rarity]} treasure`;
  const what = potion ? `Effect: ${it.lore}` : it.lore;
  const use = potion
    ? where === 'shop' ? 'Buy it to put it on your Potion Shelf at home. You can drink it or carry it later.'
      : where === 'bag' ? 'Drink it for its effect, sell it at the Gem Shop, or store it at home. A potion fills your whole bag.'
      : 'Drink it for its effect, or move it to your bag to sell it at the Gem Shop.'
    : where === 'shop' ? 'Buy it to add it to your collection at home.'
      : where === 'bag' ? 'Sell it at the Gem Shop, or put it on your shelf at home. The witch can steal from your bag!'
      : 'It’s safe on your shelf. Move it to your bag if you want to sell it.';
  return { kind, what, use, value: it.value };
};

/** Small ⓘ button for a card; tap to show what the item is. Closes on any tap outside. */
export const InfoTip = ({ item, where }: { item: BagItem | CollectedItem; where: 'bag' | 'shelf' | 'shop' | 'potions' }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const ref = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const e = explain(item, where);
  return (
    <span className="info-tip" ref={ref} onClick={(ev) => ev.stopPropagation()}>
      <button className="info-btn" aria-label={`What is the ${item.name}?`} aria-expanded={open} onClick={(ev) => {
        // the popup is fixed to the screen so a card's edges never clip it; keep it on screen
        const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(), W = 220;
        setPos({ top: Math.min(window.innerHeight - 190, r.bottom + 6), left: Math.max(8, Math.min(window.innerWidth - W - 8, r.right - W)) });
        setOpen((o) => !o);
      }}>i</button>
      {/* rendered on <body> so no card edge or animated panel can clip it */}
      {open && createPortal(
        <span className="info-pop" role="tooltip" ref={popRef} style={{ top: pos.top, left: pos.left }}>
          <b>{item.name}</b>
          <small>{e.kind} · worth ◆ {e.value}</small>
          <span>{e.what}</span>
          <em>{e.use}</em>
        </span>, document.body)}
    </span>
  );
};
