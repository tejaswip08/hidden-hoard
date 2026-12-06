import type { TreasureModel } from '../../shared/items';

const INK = '#22183A';

/** Inline SVG treasure art, tinted with the day's colour. */
export const TreasureIcon = ({ model, colour, size = 96 }: { model: TreasureModel; colour: string; size?: number }) => {
  const p = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {model === 'gem' && (<>
        <path d="M14 24 L22 12 H42 L50 24 L32 52 Z" fill={colour} {...p} />
        <path d="M14 24 H50 M22 12 L28 24 L32 52 L36 24 L42 12" fill="none" {...p} strokeWidth={2} />
        <path d="M24 16 L27 22" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.8} />
      </>)}
      {model === 'ring' && (<>
        <circle cx="32" cy="38" r="15" fill="none" stroke="#E8B53A" strokeWidth={7} />
        <circle cx="32" cy="38" r="15" fill="none" {...p} strokeWidth={2} />
        <circle cx="32" cy="38" r="11" fill="none" {...p} strokeWidth={2} />
        <path d="M24 18 L28 10 H36 L40 18 L32 26 Z" fill={colour} {...p} />
      </>)}
      {model === 'egg' && (<>
        <path d="M32 8 C46 8 52 30 52 40 C52 52 43 58 32 58 C21 58 12 52 12 40 C12 30 18 8 32 8 Z" fill={colour} {...p} />
        <path d="M14 34 L22 30 L28 36 L36 30 L42 36 L50 32" fill="none" stroke="#FFF1DC" strokeWidth={3} strokeLinecap="round" />
        <path d="M24 16 C22 20 21 24 21 26" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.7} fill="none" />
      </>)}
      {model === 'crown' && (<>
        <path d="M10 46 L8 18 L22 30 L32 12 L42 30 L56 18 L54 46 Z" fill="#E8B53A" {...p} />
        <rect x="10" y="44" width="44" height="9" rx="3" fill="#E8B53A" {...p} />
        <circle cx="32" cy="35" r="5" fill={colour} {...p} strokeWidth={2} />
        <circle cx="19" cy="38" r="3.5" fill={colour} {...p} strokeWidth={2} />
        <circle cx="45" cy="38" r="3.5" fill={colour} {...p} strokeWidth={2} />
      </>)}
      {model === 'amulet' && (<>
        <path d="M18 6 C20 20 26 24 32 26 C38 24 44 20 46 6" fill="none" stroke="#E8B53A" strokeWidth={3} />
        <circle cx="32" cy="40" r="17" fill="#E8B53A" {...p} />
        <circle cx="32" cy="40" r="10" fill={colour} {...p} strokeWidth={2} />
        <path d="M27 35 L30 33" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.8} />
      </>)}
    </svg>
  );
};

export const Icon = {
  clock: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></svg>,
  search: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>,
  gem: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l3-5h8l3 5-7 11z" /><path d="M5 9h14" /></svg>,
  flame: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 2 3 2-1-3-1-5 0-7z" /></svg>,
  /** the dig button: a clear, filled spade digging into a dirt mound */
  spade: <svg className="spade" viewBox="0 0 40 40" aria-hidden="true">
    <ellipse cx="17" cy="33.5" rx="13" ry="4.2" fill="#8A5A2E" stroke="#1B0F2E" strokeWidth="2" />
    <path d="M9 32.5c2-2.4 5-3.4 8-3.4s6 1 8 3.4" fill="none" stroke="#B57A42" strokeWidth="1.8" strokeLinecap="round" />
    <g transform="rotate(38 20 20)">
      <path d="M15.2 3.2h9.6" stroke="#1B0F2E" strokeWidth="5.2" strokeLinecap="round" />
      <path d="M15.2 3.2h9.6" stroke="#E0A35A" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="18.1" y="4.4" width="3.8" height="15" rx="1.4" fill="#B9773C" stroke="#1B0F2E" strokeWidth="1.8" />
      <path d="M13.4 19.2h13.2v6.4c0 4.6-3 8.4-6.6 9.9-3.6-1.5-6.6-5.3-6.6-9.9z" fill="#D9E2EA" stroke="#1B0F2E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16.2 21.6v4c0 2.6 1.4 5 3.2 6.3" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
    </g>
  </svg>,
  shovel: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 10l6-6M18 2l4 4M14 10l-4 4c-2 2-5 2-6 1s-1-4 1-6l4-4z" /></svg>,
};
