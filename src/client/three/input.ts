/** Virtual joystick (touch/mouse drag anywhere on the scene) plus WASD/arrow keys. */
export class Input {
  x = 0;
  y = 0;
  run = false;
  enabled = false;
  onAction: (() => void) | null = null;
  private keys = new Set<string>();
  private origin: { x: number; y: number; id: number } | null = null;
  private stick = { x: 0, y: 0 };
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  private abort = new AbortController();

  constructor(private el: HTMLElement) {
    this.base = document.createElement('div');
    this.base.className = 'joy';
    this.knob = document.createElement('div');
    this.knob.className = 'joy-knob';
    this.base.appendChild(this.knob);
    el.appendChild(this.base);
    const o = { signal: this.abort.signal };
    el.addEventListener('pointerdown', (e) => this.down(e), o);
    window.addEventListener('pointermove', (e) => this.moveP(e), o);
    window.addEventListener('pointerup', (e) => this.up(e), o);
    window.addEventListener('pointercancel', (e) => this.up(e), o);
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const k = e.key.toLowerCase();
      if ((k === ' ' || k === 'e' || k === 'enter') && !e.repeat) { e.preventDefault(); this.onAction?.(); }
      this.keys.add(k);
      this.sync();
    }, o);
    window.addEventListener('keyup', (e) => { this.keys.delete(e.key.toLowerCase()); this.sync(); }, o);
    window.addEventListener('blur', () => { this.keys.clear(); this.sync(); }, o);
  }

  private down(e: PointerEvent) {
    if (!this.enabled || this.origin) return;
    this.origin = { x: e.clientX, y: e.clientY, id: e.pointerId };
    const r = this.el.getBoundingClientRect();
    this.base.style.left = `${e.clientX - r.left}px`;
    this.base.style.top = `${e.clientY - r.top}px`;
    this.base.classList.add('on');
    this.knob.style.transform = 'translate(-50%, -50%)';
  }
  private moveP(e: PointerEvent) {
    if (!this.origin || e.pointerId !== this.origin.id) return;
    const R = 46;
    let dx = e.clientX - this.origin.x, dy = e.clientY - this.origin.y;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    this.stick = { x: dx / R, y: dy / R };
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    this.sync();
  }
  private up(e: PointerEvent) {
    if (!this.origin || e.pointerId !== this.origin.id) return;
    this.origin = null;
    this.stick = { x: 0, y: 0 };
    this.base.classList.remove('on');
    this.sync();
  }
  private sync() {
    const k = this.keys;
    const kx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const ky = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    const kl = Math.hypot(kx, ky) || 1;
    this.x = this.stick.x + kx / kl * (kx || ky ? 0.7 : 0);
    this.y = this.stick.y + ky / kl * (kx || ky ? 0.7 : 0);
    this.run = k.has('shift');
  }
  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) { this.origin = null; this.stick = { x: 0, y: 0 }; this.keys.clear(); this.base.classList.remove('on'); this.sync(); }
  }
  dispose() {
    this.abort.abort();
    this.base.remove();
  }
}
