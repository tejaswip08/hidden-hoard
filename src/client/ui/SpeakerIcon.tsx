/** Chunky cartoon speaker (ink outline, like the game's other icons). Sound waves wiggle; muted shows a red X. */
const INK = '#22183A';
export function SpeakerIcon({ muted, size = 26 }: { muted: boolean; size?: number }) {
  const p = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg className={`spk${muted ? ' spk-muted' : ''}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {/* speaker box + cone */}
      <path d="M5 15 H12 L22 7 V33 L12 25 H5 Z" fill="#8FD3FF" {...p} />
      <path d="M8 17.5 H11.5" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" opacity={0.85} />
      <path d="M19 12 V16" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" opacity={0.7} />
      {muted ? (
        <g>
          <path d="M27 14 L37 26 M37 14 L27 26" stroke={INK} strokeWidth={7} strokeLinecap="round" />
          <path d="M27 14 L37 26 M37 14 L27 26" stroke="#FF5A5A" strokeWidth={3.6} strokeLinecap="round" />
        </g>
      ) : (
        <g className="spk-waves">
          <path d="M27 15 Q30.5 20 27 25" fill="none" {...p} />
          <path d="M31 11 Q37.5 20 31 29" fill="none" {...p} />
        </g>
      )}
    </svg>
  );
}
