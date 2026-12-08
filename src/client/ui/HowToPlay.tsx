import { CONFIG } from '../../shared/config';

const SEEN_KEY = 'hh_rules_seen';
export const rulesSeen = () => { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } };

/** "How to play" dialog: shown before the first hunt, and any time from the briefing card. */
export function HowToPlay({ onClose, onStart }: { onClose: () => void; onStart?: () => void }) {
  const steps: [string, string, string][] = [
    ['🚶', 'Walk the forest', 'Drag anywhere on the screen to move. The minimap shows home, the shops, dig spots and mushrooms. Tap it for the full map.'],
    ['✨', 'Find the glowing spots', `${CONFIG.glowingSpots} spots glow each day. Only ONE hides today’s treasure; the rest are decoys or empty.`],
    ['⛏️', 'Dig', `Stand on a glowing spot and tap Dig. You get ${CONFIG.searches} free digs a day, so choose carefully.`],
    ['💎', 'Keep, bag or sell', 'Put the treasure on your home shelf, carry it in your bag (5 slots), or sell it at the Gem Shop for gems.'],
    ['🏆', 'Show it off', 'Share your result as a comment and climb the leaderboard.'],
  ];
  const rules: [string, string][] = [
    ['🧙', 'Keep away from the Witch’s Hut. If she catches you she steals from your bag (or your gems). If she defeats you, your hunt ends until tomorrow.'],
    ['❤️', 'Your health is the ring around your hero. Walk over red mushrooms to heal. Sleep in your cottage to stay safe.'],
    ['🧪', 'Pick up coins, jewels and potions on the paths. Potions can speed you up, hide you from the witch, give an extra dig, or fade decoys.'],
    ['📅', 'One hunt a day, the same for everyone. A new treasure appears at 00:00 UTC; past days are locked.'],
    ['🔥', 'Play on back-to-back days to build your streak.'],
  ];
  const close = () => { markSeen(); onClose(); };
  const start = () => { markSeen(); onStart?.(); };
  return (
    <div className="htp-shade" role="dialog" aria-modal="true" aria-label="How to play" onClick={close}>
      <section className="htp-card" onClick={(e) => e.stopPropagation()}>
        <button className="htp-x" onClick={close} aria-label="Close">✕</button>
        <h2>How to play</h2>
        <ol className="htp-steps">
          {steps.map(([icon, title, text]) => (
            <li key={title}><span className="htp-ico" aria-hidden="true">{icon}</span><span><b>{title}</b>{text}</span></li>
          ))}
        </ol>
        <h3>Rules</h3>
        <ul className="htp-rules">
          {rules.map(([icon, text]) => <li key={text}><span aria-hidden="true">{icon}</span><span>{text}</span></li>)}
        </ul>
        {onStart
          ? <button className="btn primary big htp-go" onClick={start}>Got it, start the hunt!</button>
          : <button className="btn primary big htp-go" onClick={close}>Got it</button>}
      </section>
    </div>
  );
}
