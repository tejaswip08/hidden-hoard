import { Logo } from './Logo';
import { TreasureArt } from './TreasureArt';
import { rareItem } from '../../shared/rareItems';

/** DEV only (?promo): a 3:2 poster for the Devpost thumbnail, captured from the browser */
const PICKS = [52, 501, 960].map((i) => rareItem(i));
export function Promo() {
  return (
    <div className="promo-wrap">
      <div className="promo" id="promo">
        <div className="promo-bg" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}splash/forest.jpg)` }} />
        <div className="promo-shade" />
        <div className="promo-in">
          <p className="promo-eyebrow">✦ A daily 3D treasure hunt on Reddit ✦</p>
          <div className="promo-logo"><Logo width="100%" /></div>
          <p className="promo-tag">A new treasure is buried every day. <b>You get 2 digs.</b></p>
          <div className="promo-items">
            {PICKS.map((it) => (
              <div key={it.id} className="promo-item">
                <div className="promo-ring"><TreasureArt glyph={it.object.glyph} palette={it.material.palette} size={84} /></div>
                <span>{it.name}</span>
              </div>
            ))}
          </div>
          <p className="promo-chips"><span>🏆 Leaderboards</span><span>🔥 Streaks</span><span>💎 1,000 treasures</span><span>🧙 Dodge the witch</span></p>
        </div>
      </div>
    </div>
  );
}
