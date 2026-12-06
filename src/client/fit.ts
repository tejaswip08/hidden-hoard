/**
 * Keeps dialogs inside the screen on every size (phones, short Reddit modals, desktops):
 * any open card taller than the space below the status bar is zoomed down until it fits,
 * so nothing is cut off and nothing hides under the top bar.
 */
const FIT = '.sheet, .sleep-card, .locked-card, .coll';
const TOP_RESERVE = 70; // the status bar
const GAP = 10;

let queued = false;
const fitAll = () => {
  queued = false;
  const H = window.innerHeight;
  document.querySelectorAll<HTMLElement>(FIT).forEach((el) => {
    const isColl = el.classList.contains('coll');
    el.style.zoom = '1';
    if (!isColl) { el.style.maxHeight = 'none'; el.style.overflow = 'visible'; }
    const avail = H - (isColl ? GAP * 2 : TOP_RESERVE + GAP);
    const need = isColl ? Math.min(el.scrollHeight, 720) : el.scrollHeight;
    const z = need > avail ? Math.max(0.55, avail / need) : 1;
    el.style.zoom = z < 1 ? String(z) : '';
    if (!isColl && z <= 0.55) { el.style.maxHeight = `${Math.floor(avail / z)}px`; el.style.overflow = 'auto'; }
  });
};
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(fitAll); } };

export const startFitting = (root: HTMLElement) => {
  new MutationObserver(queue).observe(root, { childList: true, subtree: true });
  window.addEventListener('resize', queue);
  queue();
};
