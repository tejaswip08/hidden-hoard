import type { PublicTreasure } from '../../shared/api';
import { TreasureArt } from './TreasureArt';

const TIER_LABEL = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' } as const;
const SPARKLES = [[14, 18, 0], [82, 14, 0.6], [88, 64, 1.2], [10, 70, 1.8], [50, 6, 0.9], [70, 86, 1.5]] as const;

/**
 * Collectible card for the day's treasure: tier frame (silver rare, violet epic, gold
 * legendary, animated prism mythic), rotating light rays and sparkles behind the art,
 * name and lore.
 */
export const TreasureCard = ({ t, size = 'full', found = false }: { t: PublicTreasure; size?: 'full' | 'compact'; found?: boolean }) => (
  <article className={`tcard tier-${t.rarity} ${size} ${found ? 'found' : ''}`} style={{ ['--c1' as string]: t.palette[0], ['--c2' as string]: t.palette[1], ['--c3' as string]: t.palette[2] }}>
    <div className="tcard-inner">
      <header className="tcard-top">
        <span className="tcard-tier">{t.rarity === 'mythic' && '★ '}{TIER_LABEL[t.rarity]}</span>
        <span className="tcard-no">✦ Hidden Hoard</span>
      </header>
      <div className="tcard-stage">
        <div className="tcard-rays" />
        <div className="tcard-halo" />
        {SPARKLES.map(([x, y, delay], i) => <i key={i} className="tcard-spark" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${delay}s` }} />)}
        <div className="tcard-art"><TreasureArt glyph={t.glyph} palette={t.palette} size={size === 'full' ? 132 : 92} /></div>
      </div>
      <h2 className="tcard-name">{t.name}</h2>
      {size === 'full' && <p className="tcard-lore">“{t.lore}”</p>}
      <footer className="tcard-foot"><span className="tcard-value">◆ {t.value}</span></footer>
    </div>
  </article>
);
