import { MATERIALS, OBJECTS, RARE_ITEM_COUNT, modelFor, rareItem } from '../../shared/rareItems';
import type { PublicTreasure } from '../../shared/api';
import { TreasureCard } from './TreasureCard';

const toTreasure = (i: number): PublicTreasure => {
  const it = rareItem(i);
  return { name: it.name, model: modelFor(it.object.id), colour: it.material.palette[1], rarity: it.tier, value: it.value,
    index: it.index, glyph: it.object.glyph, palette: it.material.palette, lore: it.lore };
};

/** Dev-only review page (game.html?gallery): every object, one card per tier, then the mythics. */
export const Gallery = () => {
  const all = Array.from({ length: RARE_ITEM_COUNT }, (_, i) => rareItem(i));
  const showcase = ['rare', 'epic', 'legendary', 'mythic'].map((t) => all.find((it) => it.tier === t)!.index);
  return (
    <div className="gallery">
      <h1>Hidden Hoard: card gallery</h1>
      <h2>One card per tier</h2>
      <div className="gallery-grid">{showcase.map((i) => <TreasureCard key={i} t={toTreasure(i)} />)}</div>
      <h2>All 40 treasures ({MATERIALS.length} materials each)</h2>
      <div className="gallery-grid small">{OBJECTS.map((o, k) => <TreasureCard key={o.id} t={toTreasure(((k * 7) % MATERIALS.length) * OBJECTS.length + k)} size="compact" />)}</div>
      <h2>★ The 20 Mythics</h2>
      <div className="gallery-grid small">{all.filter((it) => it.tier === 'mythic').map((it) => <TreasureCard key={it.index} t={toTreasure(it.index)} size="compact" />)}</div>
    </div>
  );
};
