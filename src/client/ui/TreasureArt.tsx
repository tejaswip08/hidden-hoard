import { useId } from 'react';

/**
 * Illustrated treasure art for the 1000-item catalogue: one glyph per object (40), painted in
 * the material's palette (light / main / dark) with a gloss highlight and ink outline.
 * viewBox 0 0 64 64. Body shapes use fill "B" (main gradient); accents use "D" (dark) or "L" (light).
 */
type Part = { d: string; f?: 'B' | 'D' | 'L' | 'none' | 'W'; w?: number };
const G: Record<string, Part[]> = {
  egg: [{ d: 'M32 6C46 6 53 29 53 40c0 13-9 19-21 19S11 53 11 40C11 29 18 6 32 6z' }, { d: 'M13 35l8-4 6 5 6-5 6 5 6-5 6 3', f: 'none', w: 2.5 }],
  crown: [{ d: 'M8 46L12 18l12 12 8-18 8 18 12-12 4 28z' }, { d: 'M8 46h48v8H8z', f: 'D' }, { d: 'M32 30a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM18 36a3 3 0 1 1 0 6a3 3 0 0 1 0-6zM46 36a3 3 0 1 1 0 6a3 3 0 0 1 0-6z', f: 'L' }],
  chalice: [{ d: 'M14 10h36c0 16-7 24-18 24S14 26 14 10z' }, { d: 'M29 34h6v12h-6z', f: 'D' }, { d: 'M18 56c0-6 6-10 14-10s14 4 14 10z' }, { d: 'M19 14h26', f: 'none', w: 2 }],
  amulet: [{ d: 'M18 6c0 10 6 16 14 18M46 6c0 10-6 16-14 18', f: 'none', w: 2.5 }, { d: 'M32 22l16 14-16 22-16-22z' }, { d: 'M32 30l7 7-7 10-7-10z', f: 'L' }],
  ring: [{ d: 'M32 22a18 18 0 1 1 0 36a18 18 0 0 1 0-36zm0 7a11 11 0 1 0 0 22a11 11 0 0 0 0-22z', f: 'D' }, { d: 'M22 16l5-9h10l5 9-10 10z' }],
  scepter: [{ d: 'M29 26h6l-1 32h-4z', f: 'D' }, { d: 'M32 4l10 10-10 14-10-14z' }, { d: 'M22 26h20v5H22z', f: 'D' }],
  compass: [{ d: 'M32 8a24 24 0 1 1 0 48a24 24 0 0 1 0-48z' }, { d: 'M32 14a18 18 0 1 1 0 36a18 18 0 0 1 0-36z', f: 'L' }, { d: 'M32 17l5 15-5 15-5-15z', f: 'D' }, { d: 'M32 17l5 15h-10z', f: 'W' }],
  hourglass: [{ d: 'M14 6h36v6H14zM14 52h36v6H14z', f: 'D' }, { d: 'M18 12h28c0 12-10 14-10 20s10 8 10 20H18c0-12 10-14 10-20s-10-8-10-20z', f: 'L' }, { d: 'M24 48c2-6 6-8 8-8s6 2 8 8zM22 16h20c-2 5-6 8-10 9-4-1-8-4-10-9z' }],
  lantern: [{ d: 'M24 4h16v6H24z', f: 'D' }, { d: 'M18 14h28l-4 36H22z' }, { d: 'M24 20h16l-2 24H26z', f: 'W' }, { d: 'M16 50h32v8H16zM16 10h32v6H16z', f: 'D' }],
  key: [{ d: 'M18 8a12 12 0 1 1 0 24a12 12 0 0 1 0-24zm0 6a6 6 0 1 0 0 12a6 6 0 0 0 0-12z' }, { d: 'M28 17h28v6h-4v8h-6v-8h-4v6h-6v-6h-8z', f: 'D' }],
  locket: [{ d: 'M32 4a6 6 0 0 1 0 12', f: 'none', w: 2.5 }, { d: 'M32 14c12 0 20 9 20 21S44 58 32 58 12 47 12 35s8-21 20-21z' }, { d: 'M32 26c4-6 12-2 9 5-2 4-9 9-9 9s-7-5-9-9c-3-7 5-11 9-5z', f: 'L' }],
  tiara: [{ d: 'M6 46c8-10 16-14 26-14s18 4 26 14l-4 4c-7-7-14-10-22-10s-15 3-22 10z', f: 'D' }, { d: 'M32 10l7 14-7 10-7-10z' }, { d: 'M16 24l5 9-5 7-5-7zM48 24l5 9-5 7-5-7z' }],
  orb: [{ d: 'M32 4a22 22 0 1 1 0 44a22 22 0 0 1 0-44z' }, { d: 'M14 50h36l-4 10H18z', f: 'D' }, { d: 'M24 16a10 10 0 0 1 10-4', f: 'none', w: 3 }],
  feather: [{ d: 'M48 6C28 8 14 26 14 46l4 4c20 0 36-16 30-44z' }, { d: 'M46 10L10 58', f: 'none', w: 2.5 }, { d: 'M38 20l-12 2M32 30l-12 2M26 40l-10 1', f: 'none', w: 1.8 }],
  shell: [{ d: 'M32 8c16 0 26 14 24 30-1 10-10 16-24 16S9 48 8 38C6 22 16 8 32 8z' }, { d: 'M32 54V12M32 54L18 16M32 54l14-38M32 54L10 28M32 54l22-26', f: 'none', w: 2 }, { d: 'M24 54h16v6H24z', f: 'D' }],
  acorn: [{ d: 'M14 26h36c0 18-8 32-18 32S14 44 14 26z' }, { d: 'M10 26c0-10 10-16 22-16s22 6 22 16z', f: 'D' }, { d: 'M32 10c0-4 2-6 6-8', f: 'none', w: 3 }],
  mirror: [{ d: 'M32 4c11 0 18 8 18 19s-7 19-18 19-18-8-18-19S21 4 32 4z' }, { d: 'M32 10c7 0 12 6 12 13s-5 13-12 13-12-6-12-13 5-13 12-13z', f: 'L' }, { d: 'M28 42h8l-1 18h-6z', f: 'D' }],
  harp: [{ d: 'M14 58V10c10 0 14 6 20 10s14 4 18 2c0 14-8 24-20 36z' }, { d: 'M18 20v36M24 18v32M30 21v24M36 23v16M42 24v8', f: 'none', w: 1.6 }, { d: 'M10 54h24v6H10z', f: 'D' }],
  bell: [{ d: 'M32 8c11 0 16 9 16 20v12l6 8H10l6-8V28c0-11 5-20 16-20z' }, { d: 'M28 48h8a4 4 0 0 1-8 0z', f: 'D' }, { d: 'M30 2h4v6h-4z', f: 'D' }],
  coin: [{ d: 'M32 6a26 26 0 1 1 0 52a26 26 0 0 1 0-52z' }, { d: 'M32 13a19 19 0 1 1 0 38a19 19 0 0 1 0-38z', f: 'D' }, { d: 'M32 20l3.5 7.5 8 1-6 5.5 1.5 8-7-4-7 4 1.5-8-6-5.5 8-1z', f: 'L' }],
  dagger: [{ d: 'M32 2l6 8v30h-12V10z' }, { d: 'M18 40h28v6H18z', f: 'D' }, { d: 'M28 46h8v10h-8z', f: 'D' }, { d: 'M32 54a4 4 0 1 1 0 8a4 4 0 0 1 0-8z' }],
  shield: [{ d: 'M32 4l24 8c0 24-8 40-24 48C16 52 8 36 8 12z' }, { d: 'M32 12l16 5c0 16-5 28-16 34-11-6-16-18-16-34z', f: 'D' }, { d: 'M32 20l4 8 8 1-6 6 2 8-8-4-8 4 2-8-6-6 8-1z', f: 'L' }],
  helm: [{ d: 'M12 34c0-16 9-26 20-26s20 10 20 26v18H12z' }, { d: 'M20 30h24v8H20z', f: 'D' }, { d: 'M30 38h4v14h-4z', f: 'D' }, { d: 'M32 8c4-4 10-4 12 0', f: 'none', w: 3 }],
  horn: [{ d: 'M8 20c12 0 30 6 40 22l6-2-2 18-14-8 4-4C34 34 20 30 8 30z' }, { d: 'M20 22v8M30 25v9M38 30v8', f: 'none', w: 2 }],
  watch: [{ d: 'M32 12a22 22 0 1 1 0 44a22 22 0 0 1 0-44z' }, { d: 'M32 18a16 16 0 1 1 0 32a16 16 0 0 1 0-32z', f: 'W' }, { d: 'M28 4h8v8h-8z', f: 'D' }, { d: 'M32 24v10l7 5', f: 'none', w: 2.5 }],
  musicbox: [{ d: 'M8 28h48v28H8z' }, { d: 'M8 20l48 0-4-10H12z', f: 'D' }, { d: 'M24 36v12M24 36l10-3v12', f: 'none', w: 2.5 }, { d: 'M22 48a3 3 0 1 1 0.1 0zM32 45a3 3 0 1 1 0.1 0z', f: 'D' }],
  teapot: [{ d: 'M16 28h32c2 16-6 26-16 26S14 44 16 28z' }, { d: 'M48 32c8 0 10 8 4 12M16 34L6 26', f: 'none', w: 3.5 }, { d: 'M14 24h36v6H14z', f: 'D' }, { d: 'M28 16h8l2 8H26z', f: 'D' }],
  candle: [{ d: 'M22 26h20v30H22z' }, { d: 'M14 54h36v6H14z', f: 'D' }, { d: 'M32 6c6 6 6 12 0 16-6-4-6-10 0-16z', f: 'L' }, { d: 'M32 22v4', f: 'none', w: 2 }],
  rose: [{ d: 'M32 8c10 0 16 6 16 14s-7 14-16 14-16-6-16-14S22 8 32 8z' }, { d: 'M32 16c5 0 8 3 8 6s-3 7-8 7-8-3-8-7 3-6 8-6zM24 14c4 6 12 6 16 0', f: 'none', w: 2 }, { d: 'M32 36v24M32 48c-6-6-12-4-14-2 4 4 10 4 14 2z', f: 'D', w: 2.5 }],
  butterfly: [{ d: 'M32 30C26 14 10 8 8 16c-2 8 10 14 24 14zM32 30c6-16 22-22 24-14 2 8-10 14-24 14zM32 32c-6 10-18 18-20 10-1-6 10-10 20-10zM32 32c6 10 18 18 20 10 1-6-10-10-20-10z' }, { d: 'M30 20h4v28h-4z', f: 'D' }],
  beetle: [{ d: 'M32 14c12 0 18 10 18 22s-8 22-18 22-18-10-18-22 6-22 18-22z' }, { d: 'M32 14v44', f: 'none', w: 2.5 }, { d: 'M24 8h16l-2 8H26z', f: 'D' }, { d: 'M14 30l-8-4M14 42l-8 2M50 30l8-4M50 42l8 2', f: 'none', w: 2.5 }],
  owl: [{ d: 'M14 20l6-12 6 8h12l6-8 6 12v20c0 12-8 20-18 20s-18-8-18-20z' }, { d: 'M24 22a6 6 0 1 1 0 12a6 6 0 0 1 0-12zM40 22a6 6 0 1 1 0 12a6 6 0 0 1 0-12z', f: 'W' }, { d: 'M32 34l3 4-3 3-3-3z', f: 'D' }],
  scale: [{ d: 'M32 4c14 8 22 20 22 32 0 12-10 22-22 22S10 48 10 36C10 24 18 12 32 4z' }, { d: 'M32 14c8 6 12 14 12 22s-5 14-12 14-12-6-12-14 4-16 12-22z', f: 'D' }, { d: 'M32 22c4 4 6 9 6 14', f: 'none', w: 2.5 }],
  star: [{ d: 'M32 4l8 18 20 2-15 13 5 20-18-11-18 11 5-20L4 24l20-2z' }, { d: 'M32 16l4 9 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z', f: 'L' }],
  moon: [{ d: 'M40 6C26 6 14 18 14 32s12 26 26 26c4 0 8-1 10-2-12-2-20-12-20-24S38 10 50 8c-2-1-6-2-10-2z' }, { d: 'M46 22l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z', f: 'L' }],
  bracelet: [{ d: 'M32 12a22 16 0 1 1 0 32a22 16 0 0 1 0-32zm0 6a16 10 0 1 0 0 20a16 10 0 0 0 0-20z', f: 'D' }, { d: 'M12 26a4 4 0 1 1 0.1 0zM20 16a4 4 0 1 1 0.1 0zM32 12a4 4 0 1 1 0.1 0zM44 16a4 4 0 1 1 0.1 0zM52 26a4 4 0 1 1 0.1 0zM20 40a4 4 0 1 1 0.1 0zM44 40a4 4 0 1 1 0.1 0zM32 44a4 4 0 1 1 0.1 0z' }],
  brooch: [{ d: 'M32 8l6 10 12-2-4 12 10 8-12 4 2 12-14-6-14 6 2-12-12-4 10-8-4-12 12 2z', f: 'D' }, { d: 'M32 20a12 12 0 1 1 0 24a12 12 0 0 1 0-24z' }, { d: 'M28 26a5 5 0 0 1 6-2', f: 'none', w: 2.5 }],
  scroll: [{ d: 'M14 12h36v40H14z', f: 'L' }, { d: 'M10 8h44a4 4 0 0 1 0 8H10a4 4 0 0 1 0-8zM10 48h44a4 4 0 0 1 0 8H10a4 4 0 0 1 0-8z' }, { d: 'M20 24c6 4 10-4 16 0s8 8 8 12M22 38l4 4M26 38l-4 4', f: 'none', w: 2 }],
  globe: [{ d: 'M32 4a22 22 0 1 1 0 44a22 22 0 0 1 0-44z', f: 'L' }, { d: 'M22 40l10-16 10 16z' }, { d: 'M12 48h40l-4 10H16z', f: 'D' }, { d: 'M20 14h1M40 18h1M28 10h1M44 30h1M16 28h1', f: 'none', w: 3 }],
  potion: [{ d: 'M26 6h12v6h-2v8c9 3 15 11 15 20 0 12-9 20-19 20S13 52 13 40c0-9 6-17 15-20v-8h-2z' }, { d: 'M16 40c6 4 12-4 18 0s10 2 14-1', f: 'none', w: 2 },
    { d: 'M25 2h14v6H25z', f: 'D' }, { d: 'M22 34a3 3 0 1 1 0.1 0zM40 44a2.5 2.5 0 1 1 0.1 0zM30 48a2 2 0 1 1 0.1 0z', f: 'L', w: 1.4 }],
  gem: [{ d: 'M32 58C14 44 6 34 6 22 6 12 14 6 22 6c5 0 8 3 10 6 2-3 5-6 10-6 8 0 16 6 16 16 0 12-8 22-26 36z' }, { d: 'M12 22h40M32 12v44M20 22l12 34 12-34', f: 'none', w: 1.8 }],
};

/**
 * Potion illustrations, one per bottle shape (matching the 3D bottles): glass with a sheen, glowing
 * liquid with a wavy surface, rising bubbles, gold neck ring, cork with a wax seal and sparkles.
 */
const BOTTLES: Record<string, { body: string; liquid: string; neck: [number, number, number]; cork: number }> = {
  // body outline, liquid outline, neck [x, y, width], cork top y   (viewBox 64)
  potion: { body: 'M27 22c-9 2-16 10-16 20 0 11 9 19 21 19s21-8 21-19c0-10-7-18-16-20v-8h-10z', liquid: 'M14 40c4-2 8 1 12-1s8-2 12 0 8 1 12-1c1 2 1 3 1 4 0 9-8 16-19 16S13 51 13 42c0-1 0-1 1-2z', neck: [27, 14, 10], cork: 7 },
  potion_tall: { body: 'M26 18c-2 0-4 2-4 4v32c0 3 2 6 5 6h10c3 0 5-3 5-6V22c0-2-2-4-4-4v-6H26z', liquid: 'M23 32c3-1 5 1 9 0s6-2 9 0v22c0 3-2 5-5 5h-8c-3 0-5-2-5-5z', neck: [27, 12, 10], cork: 5 },
  potion_cone: { body: 'M27 14v12L13 54c-1 3 1 6 4 6h30c3 0 5-3 4-6L37 26V14z', liquid: 'M20 42c4-1 7 1 12 0s8-1 12 0l5 12c1 2-1 4-3 4H18c-2 0-4-2-3-4z', neck: [27, 14, 10], cork: 7 },
  potion_crystal: { body: 'M27 18l-14 10-2 14 8 16h26l8-16-2-14-14-10v-6h-10z', liquid: 'M14 38c5-2 9 1 14-1s9-2 14 0 6 1 8 0l-1 4-7 15H21l-7-15z', neck: [27, 12, 10], cork: 5 },
};
const PotionArt = ({ glyph, palette, size, id }: { glyph: string; palette: readonly [string, string, string]; size: number; id: string }) => {
  const b = BOTTLES[glyph] ?? BOTTLES.potion!;
  const [l, m, d] = palette;
  const [nx, ny, nw] = b.neck;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="treasure-art potion-art-svg" style={{ width: size, height: size, overflow: 'visible' }}>
      <defs>
        <radialGradient id={`${id}glow`}><stop offset="0" stopColor={l} stopOpacity="0.9" /><stop offset="0.5" stopColor={m} stopOpacity="0.35" /><stop offset="1" stopColor={m} stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}liq`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={l} /><stop offset="0.35" stopColor={m} /><stop offset="1" stopColor={d} /></linearGradient>
        <linearGradient id={`${id}glass`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" /><stop offset="0.3" stopColor="#FFFFFF" stopOpacity="0.1" /><stop offset="0.8" stopColor="#FFFFFF" stopOpacity="0.05" /><stop offset="1" stopColor="#FFFFFF" stopOpacity="0.35" /></linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFF4C2" /><stop offset="0.5" stopColor="#F2B632" /><stop offset="1" stopColor="#9A6510" /></linearGradient>
        <clipPath id={`${id}clip`}><path d={b.body} /></clipPath>
      </defs>
      <circle cx="32" cy="40" r="30" fill={`url(#${id}glow)`} className="potion-aura" />
      {/* glass back + liquid + bubbles, clipped to the bottle */}
      <path d={b.body} fill={d} fillOpacity="0.35" />
      <g clipPath={`url(#${id}clip)`}>
        <path d={b.liquid} fill={`url(#${id}liq)`} className="potion-liquid" />
        <path d={b.liquid} fill="none" stroke={l} strokeWidth="1.6" strokeOpacity="0.9" className="potion-liquid" />
        {[[26, 52, 2.2, 0], [34, 54, 1.6, 0.6], [30, 48, 1.3, 1.2], [38, 50, 1.9, 1.8]].map(([x, y, r, delay], k) => (
          <circle key={k} cx={x} cy={y} r={r} fill="#FFFFFF" fillOpacity="0.85" className="potion-bubble" style={{ animationDelay: `${delay}s` }} />
        ))}
        <path d="M14 22 L26 22 L16 60 L8 60 Z" fill="#FFFFFF" fillOpacity="0.28" />
      </g>
      <path d={b.body} fill={`url(#${id}glass)`} stroke="#22183A" strokeWidth="2.4" strokeLinejoin="round" />
      {/* gold ring, cork, wax seal */}
      <rect x={nx - 1.5} y={ny + 1} width={nw + 3} height="3.4" rx="1.5" fill={`url(#${id}gold)`} stroke="#22183A" strokeWidth="1.4" />
      <rect x={nx + 0.5} y={b.cork} width={nw - 1} height={ny - b.cork + 1.5} rx="1.6" fill="#B07A44" stroke="#22183A" strokeWidth="1.6" />
      <path d={`M${nx - 0.5} ${b.cork + 1.5}c2-4 ${nw - 1} -4 ${nw + 1} 0c-1 2-3 1-4 3-1-1-3 0-4-1-2 1-3 0-3-2z`} fill={d} stroke="#22183A" strokeWidth="1.2" />
      {/* sparkles */}
      {[[50, 16, 3.2, 0], [12, 30, 2.4, 0.9], [54, 44, 2, 1.6]].map(([x, y, r, delay], k) => (
        <path key={k} d={`M${x} ${y - r}L${x + r * 0.3} ${y - r * 0.3}L${x + r} ${y}L${x + r * 0.3} ${y + r * 0.3}L${x} ${y + r}L${x - r * 0.3} ${y + r * 0.3}L${x - r} ${y}L${x - r * 0.3} ${y - r * 0.3}Z`}
          fill="#FFFFFF" className="potion-sparkle" style={{ animationDelay: `${delay}s` }} />
      ))}
    </svg>
  );
};

export const TreasureArt = ({ glyph, palette, size = 96, dim = false }: { glyph: string; palette: readonly [string, string, string]; size?: number; dim?: boolean }) => {
  const id = useId().replace(/:/g, '');
  if (glyph.startsWith('potion')) return <PotionArt glyph={glyph} palette={dim ? ['#C9C4D1', '#8A8494', '#4E4958'] : palette} size={size} id={id} />;
  const [l, m, d] = dim ? ['#C9C4D1', '#8A8494', '#4E4958'] as const : palette;
  const fill = (f: Part['f']) => f === 'none' ? 'none' : f === 'D' ? `url(#${id}d)` : f === 'L' ? `url(#${id}l)` : f === 'W' ? '#FFF8EC' : `url(#${id}b)`;
  const parts = G[glyph] ?? G.gem!;
  const solid = parts.filter((p) => p.f !== 'none');
  const fx = size >= 40; // the full lighting rig on cards and shelves; tiny HUD icons stay crisp
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="treasure-art" style={{ width: size, height: size }}>
      <defs>
        <linearGradient id={`${id}b`} x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stopColor={l} /><stop offset="0.32" stopColor={m} /><stop offset="0.58" stopColor={d} /><stop offset="0.8" stopColor={m} /><stop offset="1" stopColor={l} /></linearGradient>
        <linearGradient id={`${id}d`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={m} /><stop offset="1" stopColor={d} /></linearGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor={l} /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.75" /><stop offset="0.5" stopColor="#fff" stopOpacity="0" /></linearGradient>
        {/* key light from the top-left: bright core, falling into shadow at the far edge */}
        <radialGradient id={`${id}v`} cx="0.32" cy="0.26" r="0.85">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.7" /><stop offset="0.4" stopColor="#FFFFFF" stopOpacity="0.08" />
          <stop offset="0.75" stopColor="#000000" stopOpacity="0.05" /><stop offset="1" stopColor="#000000" stopOpacity="0.3" />
        </radialGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.85" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <filter id={`${id}blur`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" /></filter>
        <filter id={`${id}soft`} x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="1.6" /></filter>
        <clipPath id={`${id}c`}>{solid.map((p, i) => <path key={i} d={p.d} />)}</clipPath>
      </defs>
      {fx && <ellipse cx="32" cy="61" rx="17" ry="2.6" fill="#000" opacity="0.35" filter={`url(#${id}soft)`} />}
      {/* body colours */}
      {parts.map((p, i) => p.f === 'none' ? null : <path key={`f${i}`} d={p.d} fill={fill(p.f)} />)}
      <g clipPath={`url(#${id}c)`}>
        {/* ambient occlusion: soft darkening into every edge and crease */}
        {fx && solid.map((p, i) => <path key={`o${i}`} d={p.d} fill="none" stroke="#120A20" strokeOpacity="0.22" strokeWidth="3.5" filter={`url(#${id}blur)`} />)}
        {/* form shading from the key light */}
        <rect x="0" y="0" width="64" height="64" fill={`url(#${id}v)`} />
        {/* glossy sheen */}
        <path d="M-4 -4H40L4 44H-4z" fill={`url(#${id}s)`} style={{ mixBlendMode: 'screen' }} />
        {/* travelling gleam across the surface */}
        {fx && !dim && <rect className="ta-gleam" x="-30" y="-10" width="18" height="90" fill={`url(#${id}g)`} opacity="0.7" />}
        {/* rim light catching the top-left edges */}
        {fx && solid.map((p, i) => <path key={`r${i}`} d={p.d} fill="none" stroke="#FFFFFF" strokeOpacity="0.75" strokeWidth="1.4" transform="translate(-0.9 -0.9)" />)}
      </g>
      {/* ink outlines and line details */}
      {parts.map((p, i) => (
        <path key={i} d={p.d} fill={p.f === 'none' ? 'none' : 'none'} stroke="#22183A" strokeWidth={p.w ?? (fx ? 2.3 : 2.6)} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {/* specular glints */}
      {fx && !dim && [[22, 17, 3.4, 0], [43, 38, 2.2, 1.7]].map(([x, y, r, delay], k) => (
        <path key={`g${k}`} className="ta-glint" style={{ animationDelay: `${delay}s` }}
          d={`M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z`} fill="#FFFFFF" />
      ))}
    </svg>
  );
};
