import { useId } from 'react';
import './logo.css';

/**
 * The Hidden Hoard logo: "HIDDEN" on a gold ribbon above a chunky, bevelled gold "HOARD" whose O is a
 * glowing gem, with a light sweep across the letters and twinkling sparkles. One SVG, so it stays crisp.
 */
export function Logo({ width = 340, className = '' }: { width?: number | string; className?: string }) {
  const id = useId().replace(/:/g, '');
  const g = (n: string) => `${n}-${id}`;
  const word = { fontFamily: "'Fredoka', system-ui, sans-serif", fontWeight: 700, fontSize: 92, letterSpacing: 2 } as const;
  // letters of HOARD around the gem "O" (x positions tuned for Fredoka 700 at 92px)
  const letters: [string, number][] = [['H', 62], ['A', 216], ['R', 282], ['D', 346]];
  return (
    <svg className={`hh-logo ${className}`} viewBox="0 0 400 190" width={width} role="img" aria-label="Hidden Hoard">
      <defs>
        <linearGradient id={g('gold')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF8D2" /><stop offset="0.38" stopColor="#FFD75E" /><stop offset="0.7" stopColor="#F4A11E" /><stop offset="1" stopColor="#C2600C" />
        </linearGradient>
        <linearGradient id={g('ribbon')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B4433A" /><stop offset="1" stopColor="#7A1E28" />
        </linearGradient>
        <radialGradient id={g('gem')} cx="0.38" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#FFFFFF" /><stop offset="0.25" stopColor="#9FF3FF" /><stop offset="0.6" stopColor="#2FB7E8" /><stop offset="1" stopColor="#1A4FA8" />
        </radialGradient>
        <linearGradient id={g('sweep')} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0.4" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.85" /><stop offset="0.6" stopColor="#fff" stopOpacity="0" />
          <animateTransform attributeName="gradientTransform" type="translate" values="-1 0; 1.4 0; 1.4 0" keyTimes="0; 0.55; 1" dur="3.6s" repeatCount="indefinite" />
        </linearGradient>
        <mask id={g('letters')}>
          {letters.map(([c, x]) => <text key={c} x={x} y="156" textAnchor="middle" {...word} fill="#fff">{c}</text>)}
        </mask>
        <filter id={g('glow')} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>

      {/* soft golden halo behind the word */}
      <ellipse cx="200" cy="124" rx="185" ry="52" fill="#FFB938" opacity="0.28" filter={`url(#${g('glow')})`} />

      {/* HOARD: dark outline, brown 3D extrusion, gold face, top highlight */}
      <g>
        {letters.map(([c, x]) => <text key={`o${c}`} x={x} y="164" textAnchor="middle" {...word} fill="#2A1430" stroke="#2A1430" strokeWidth="14" strokeLinejoin="round">{c}</text>)}
        {[7, 6, 5, 4, 3, 2, 1].map((d) => letters.map(([c, x]) => <text key={`e${d}${c}`} x={x} y={156 + d} textAnchor="middle" {...word} fill={d > 4 ? '#5A260A' : '#8A4210'}>{c}</text>))}
        {letters.map(([c, x]) => <text key={`f${c}`} x={x} y="156" textAnchor="middle" {...word} fill={`url(#${g('gold')})`} stroke="#3A1A12" strokeWidth="2.5" paintOrder="stroke">{c}</text>)}
        <rect x="0" y="80" width="400" height="34" fill="#fff" opacity="0.22" mask={`url(#${g('letters')})`} />
        <rect x="0" y="60" width="400" height="110" fill={`url(#${g('sweep')})`} mask={`url(#${g('letters')})`} />
      </g>

      {/* the O: a faceted gem set in a gold bezel */}
      <g transform="translate(139 124)">
        <circle r="40" fill="#2A1430" />
        <circle r="36" fill={`url(#${g('gold')})`} stroke="#3A1A12" strokeWidth="2.5" />
        <circle r="25" fill="#2A1430" />
        <g className="hh-logo-gem">
          <path d="M0 -21 L18 -6 L11 18 L-11 18 L-18 -6 Z" fill={`url(#${g('gem')})`} stroke="#0E2A5C" strokeWidth="2" strokeLinejoin="round" />
          <path d="M0 -21 L6 -6 L0 18 L-6 -6 Z M-18 -6 L18 -6" fill="none" stroke="#E6FBFF" strokeOpacity="0.7" strokeWidth="1.4" />
          <path d="M-9 -12 L-3 -12 L-6 -4 Z" fill="#fff" opacity="0.9" />
        </g>
      </g>

      {/* HIDDEN on a ribbon */}
      <g transform="translate(200 40)">
        <path d="M-150 -6 L-120 -6 L-120 26 L-150 26 L-138 10 Z" fill="#6A1820" stroke="#2A1430" strokeWidth="3" strokeLinejoin="round" />
        <path d="M150 -6 L120 -6 L120 26 L150 26 L138 10 Z" fill="#6A1820" stroke="#2A1430" strokeWidth="3" strokeLinejoin="round" />
        <path d="M-126 -20 Q0 -34 126 -20 L126 18 Q0 4 -126 18 Z" fill={`url(#${g('ribbon')})`} stroke="#2A1430" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M-118 -14 Q0 -27 118 -14" fill="none" stroke="#F3B7A0" strokeOpacity="0.45" strokeWidth="2" />
        <text x="0" y="8" textAnchor="middle" fontFamily="'Fredoka', system-ui, sans-serif" fontWeight="700" fontSize="30" letterSpacing="9"
          fill="#FFE7A6" stroke="#2A1430" strokeWidth="5" paintOrder="stroke" strokeLinejoin="round">HIDDEN</text>
      </g>

      {/* twinkles */}
      {[[372, 82, 0], [30, 110, 1.2], [180, 70, 2.1], [330, 176, 0.6]].map(([x, y, d], i) => (
        <path key={i} className="hh-logo-twinkle" style={{ animationDelay: `${d}s`, transformOrigin: `${x}px ${y}px` }}
          d={`M${x} ${y - 9} Q${x + 1.5} ${y - 1.5} ${x + 9} ${y} Q${x + 1.5} ${y + 1.5} ${x} ${y + 9} Q${x - 1.5} ${y + 1.5} ${x - 9} ${y} Q${x - 1.5} ${y - 1.5} ${x} ${y - 9} Z`} fill="#FFF6C9" />
      ))}
    </svg>
  );
}
