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

const BN = [52, 501, 960, 777].map((i) => rareItem(i));
/** DEV only (?banner): subreddit banner, 1920x384 */
export function Banner() {
  return (
    <div className="bn" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}splash/forest.jpg)` }}>
      <div className="bn-shade" />
      <div className="bn-items bn-l">{BN.slice(0, 2).map((it) => <div key={it.id} className="promo-ring"><TreasureArt glyph={it.object.glyph} palette={it.material.palette} size={92} /></div>)}</div>
      <div className="bn-mid">
        <div className="bn-logo"><Logo width="100%" /></div>
        <p className="bn-tag">A new treasure is buried every day · <b>You get 2 digs</b></p>
      </div>
      <div className="bn-items bn-r">{BN.slice(2).map((it) => <div key={it.id} className="promo-ring"><TreasureArt glyph={it.object.glyph} palette={it.material.palette} size={92} /></div>)}</div>
    </div>
  );
}

/** DEV only (?icon): subreddit icon, 512x512 (a gem in a gold bezel) */
export function Icon() {
  return (
    <div className="ic" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}splash/forest.jpg)` }}>
      <svg viewBox="-60 -60 120 120" className="ic-gem">
        <defs>
          <linearGradient id="icg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFF8D2" /><stop offset="0.4" stopColor="#FFD75E" /><stop offset="0.75" stopColor="#F4A11E" /><stop offset="1" stopColor="#C2600C" /></linearGradient>
          <radialGradient id="icgem" cx="0.38" cy="0.3" r="0.8"><stop offset="0" stopColor="#fff" /><stop offset="0.25" stopColor="#9FF3FF" /><stop offset="0.6" stopColor="#2FB7E8" /><stop offset="1" stopColor="#1A4FA8" /></radialGradient>
        </defs>
        <circle r="50" fill="#2A1430" />
        <circle r="45" fill="url(#icg)" stroke="#3A1A12" strokeWidth="3" />
        <circle r="31" fill="#2A1430" />
        <path d="M0 -26 L22 -7 L14 22 L-14 22 L-22 -7 Z" fill="url(#icgem)" stroke="#0E2A5C" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M0 -26 L7 -7 L0 22 L-7 -7 Z M-22 -7 L22 -7" fill="none" stroke="#E6FBFF" strokeOpacity="0.7" strokeWidth="1.6" />
        <path d="M-11 -15 L-4 -15 L-7.5 -5 Z" fill="#fff" stroke="none" opacity="0.9" />
      </svg>
    </div>
  );
}
