/** Teaser for tomorrow's treasure: a mystery. Its name and rarity stay secret on the server until the day arrives. */
export const Tomorrow = ({ countdown }: { dayKey?: string; countdown: string }) => (
  <div className="tomorrow tier-mystery" style={{ ['--c1' as string]: '#C9A8FF', ['--c2' as string]: '#7B5BD6' }}>
    <div className="tomorrow-art">
      <span className="tomorrow-glow" aria-hidden="true" />
      <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true" className="tomorrow-mystery">
        <path d="M10 28h44v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="#6A4FB8" stroke="#120C26" strokeWidth="3" strokeLinejoin="round" />
        <path d="M10 28c0-11 9-17 22-17s22 6 22 17z" fill="#8C6FE0" stroke="#120C26" strokeWidth="3" strokeLinejoin="round" />
        <rect x="27" y="30" width="10" height="11" rx="2" fill="#C9A8FF" stroke="#120C26" strokeWidth="2.4" />
      </svg>
      <span className="tomorrow-q" aria-hidden="true">?</span>
    </div>
    <div className="tomorrow-text">
      <small>Tomorrow’s treasure</small>
      <b>A mystery…</b>
      <span>Revealed in <b className="tomorrow-time">{countdown}</b></span>
    </div>
  </div>
);
