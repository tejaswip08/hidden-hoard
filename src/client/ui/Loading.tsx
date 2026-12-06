import { useEffect, useState, type CSSProperties } from 'react';
import { Logo } from './Logo';

/**
 * The game's loading screen: "the treasure map unfurls".
 * Dusk forest backdrop with drifting light, swaying leaf silhouettes framing the corners, a gold title
 * logo, and a carved progress bar,
 * a treasure chest riding the gold progress bar. When loading completes the bar bursts into gold and it all fades.
 */
const BG = `${import.meta.env.BASE_URL}splash/forest.jpg`;
const TIPS = [
  'Only one glowing spot hides the treasure. Choose your 2 digs wisely.',
  'Stay away from the Witch’s Hut. She steals from your bag!',
  'Potions can fade away false glowing spots.',
  'Healing mushrooms restore your health.',
  'Sell treasures at the Gem Shop, or keep them on your shelf at home.',
  'A brand new treasure is buried every day. Keep your streak alive!',
];
const STAGES: [number, string][] = [[0, 'Growing the forest'], [0.3, 'Filling the rivers'], [0.6, 'Burying today’s treasure'], [0.9, 'Lighting the lanterns']];
const FLIES = Array.from({ length: 26 }, (_, i) => ({
  left: `${(i * 41 + 7) % 100}%`, top: `${(i * 29 + 13) % 95}%`, size: 2.5 + (i % 4) * 1.2, delay: `${(i * 0.53) % 7}s`, dur: `${6 + (i % 5) * 1.3}s`,
}));
const SPARKS = Array.from({ length: 18 }, (_, i) => ({ a: (i / 18) * 360 + (i % 3) * 7, d: 46 + (i % 4) * 14, s: 4 + (i % 3) * 2 }));

/** a fan of jungle leaves growing out of a corner (origin bottom-left) */
const FRONDS = [[-8, 230, 1], [8, 200, 0.92], [24, 175, 1.05], [42, 150, 0.85], [60, 125, 0.95], [78, 100, 0.8]];
const Fronds = () => (
  <g>
    {FRONDS.map(([ang, len, w], i) => (
      <g key={i} transform={`translate(0 260) rotate(${-ang})`}>
        <path d={`M0 0 C ${len * 0.3} ${-26 * w}, ${len * 0.75} ${-30 * w}, ${len} 0 C ${len * 0.75} ${22 * w}, ${len * 0.3} ${18 * w}, 0 0 Z`} className="ld-frond" />
        <path d={`M4 0 L ${len - 8} 0`} className="ld-rib" />
      </g>
    ))}
  </g>
);

export function Loading({ progress, done = false }: { progress: number; done?: boolean }) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => { const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3400); return () => clearInterval(id); }, []);
  // ease the shown progress so the trail glides instead of jumping between load steps
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const step = () => { setShown((s) => { const target = done ? 1 : progress; const n = s + (target - s) * (done ? 0.3 : 0.18); return Math.abs(target - n) < 0.002 ? target : n; }); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [progress, done]);
  const pct = Math.round(shown * 100);
  const stage = done ? 'The hunt begins!' : [...STAGES].reverse().find(([p]) => progress >= p)![1];
  return (
    <div className={`ld${done ? ' ld-done' : ''}`} role="status" aria-label={`Loading ${pct}%`}>
      <div className="ld-bg" style={{ backgroundImage: `url(${BG})` }} aria-hidden="true" />
      <div className="ld-rays" aria-hidden="true" />
      <div className="ld-shade" aria-hidden="true" />
      <div className="ld-flies" aria-hidden="true">
        {FLIES.map((f, i) => <i key={i} style={{ left: f.left, top: f.top, width: f.size, height: f.size, animationDelay: f.delay, animationDuration: f.dur } as CSSProperties} />)}
      </div>
      {/* leaf silhouettes framing the corners, gently swaying */}
      <svg className="ld-leaves ld-leaves-l" viewBox="0 0 260 260" aria-hidden="true"><Fronds /></svg>
      <svg className="ld-leaves ld-leaves-r" viewBox="0 0 260 260" aria-hidden="true"><Fronds /></svg>

      <div className="ld-content">
        <p className="ld-eyebrow">✦ A new treasure buried every day ✦</p>
        <h1 className="ld-logo-wrap"><Logo width="100%" /></h1>

        {/* the progress bar: a gold bar filling a carved track, a treasure chest riding its tip */}
        <div className="ld-bar">
          <div className="ld-track">
            <div className="ld-fill" style={{ width: `${shown * 100}%` }}><span className="ld-fill-shine" /></div>
            {[0.25, 0.5, 0.75].map((m) => <i key={m} className={`ld-notch${shown >= m ? ' lit' : ''}`} style={{ left: `${m * 100}%` }} />)}
          </div>
          <span className="ld-rider" style={{ left: `${shown * 100}%` }} aria-hidden="true">
            <svg viewBox="0 0 40 34" width="38" height="32">
              <path d="M4 14 Q4 4 20 4 Q36 4 36 14 Z" fill="#B8692A" stroke="#3A1A08" strokeWidth="2.4" strokeLinejoin="round" />
              <rect x="4" y="14" width="32" height="16" rx="2" fill="#8A4A1C" stroke="#3A1A08" strokeWidth="2.4" />
              <path d="M4 14 H36 M12 4.8 V30 M28 4.8 V30" stroke="#F2C24A" strokeWidth="2.6" fill="none" />
              <rect x="17" y="12" width="6" height="8" rx="1.5" fill="#FFD95C" stroke="#3A1A08" strokeWidth="1.8" />
            </svg>
            <span className="ld-rider-glow" />
          </span>
          {done && (
            <div className="ld-burst-wrap" aria-hidden="true">
              {SPARKS.map((sp, i) => <i key={i} style={{ ['--a' as string]: `${sp.a}deg`, ['--d' as string]: `${sp.d}px`, width: sp.s, height: sp.s } as CSSProperties} />)}
            </div>
          )}
        </div>

        <p className="ld-stage"><span key={stage} className="ld-stage-text">{stage}{done ? '' : '…'}</span><b>{pct}%</b></p>
        <p className="ld-tip" key={tip}><span>Tip</span> {TIPS[tip]}</p>
      </div>
    </div>
  );
}
