import type { LootKind } from '../../shared/loot';

/** small flat icons for the four loot kinds, matching the 3D pieces' colours */
export const LootIcon = ({ kind, size = 18 }: { kind: LootKind; size?: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size, flex: 'none' }}>
    {(kind === 'silver' || kind === 'gold') && (<>
      <circle cx="12" cy="12" r="9" fill={kind === 'gold' ? '#FFC93C' : '#DDE4EC'} stroke="#22183A" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="5.5" fill="none" stroke={kind === 'gold' ? '#C98A0A' : '#8C96A3'} strokeWidth="1.6" />
      <path d="M8.5 8.5l2 1" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
    </>)}
    {kind === 'jewel' && (<>
      <path d="M12 3l8 6-8 12-8-12z" fill="#FF3D6E" stroke="#22183A" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M4 9h16M12 3l-3 6 3 12 3-12z" fill="none" stroke="#B0103E" strokeWidth="1.2" strokeLinejoin="round" />
    </>)}
    {kind === 'diamond' && (<>
      <path d="M6 4h12l4 5-10 12L2 9z" fill="#A6F4FF" stroke="#22183A" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M2 9h20M8 4l4 5 4-5M12 9v12" fill="none" stroke="#3EB6D0" strokeWidth="1.2" strokeLinejoin="round" />
    </>)}
  </svg>
);
