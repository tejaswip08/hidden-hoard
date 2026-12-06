/** dev only (?items): every treasure design: the 40 objects, the 25 materials, and the full 1000-item catalogue */
import { MATERIALS, OBJECTS, RARE_ITEM_COUNT, rareItem } from '../../shared/rareItems';
import { TreasureArt } from './TreasureArt';

const TIER_COL = { rare: '#9FB7D9', epic: '#C79BFF', legendary: '#FFC94A', mythic: '#FF8FD0' } as const;

export function ItemsGallery() {
  const view = new URLSearchParams(location.search).get('items') || 'objects';
  return (
    <div className="ig">
      {view === 'objects' && (<>
        <h1>All 40 treasure objects</h1>
        <div className="ig-grid big">
          {OBJECTS.map((o, i) => {
            const m = MATERIALS[(i * 7) % MATERIALS.length]!;
            return <div key={o.id} className="ig-cell"><TreasureArt glyph={o.glyph} palette={m.palette} size={96} /><b>{o.name}</b></div>;
          })}
        </div>
      </>)}
      {view === 'materials' && (<>
        <h1>All 25 materials</h1>
        <div className="ig-grid big">
          {MATERIALS.map((m, i) => (
            <div key={m.id} className="ig-cell"><TreasureArt glyph={OBJECTS[(i * 3) % OBJECTS.length]!.glyph} palette={m.palette} size={96} /><b>{m.name}</b>
              <span className="ig-sw">{m.palette.map((c) => <i key={c} style={{ background: c }} />)}</span></div>
          ))}
        </div>
      </>)}
      {view === 'all' && (<>
        <h1>Full catalogue: {RARE_ITEM_COUNT} treasures</h1>
        <div className="ig-grid small">
          {Array.from({ length: RARE_ITEM_COUNT }, (_, i) => rareItem(i)).map((it) => (
            <div key={it.index} className="ig-mini" title={`${it.name} · ${it.tier}`} style={{ borderColor: TIER_COL[it.tier] }}>
              <TreasureArt glyph={it.object.glyph} palette={it.material.palette} size={44} />
            </div>
          ))}
        </div>
      </>)}
    </div>
  );
}
