import * as THREE from 'three';

/**
 * Time of day from the player's own clock: morning, afternoon, evening and night, blended
 * smoothly by hour. Test any look with ?time=morning|afternoon|evening|night or ?hour=21.5
 */
export type DayPhase = 'morning' | 'afternoon' | 'evening' | 'night';

type Look = {
  sun: string; sunI: number; elev: number; // sun (moon at night) colour, intensity, height factor
  sky: string; ground: string; hemiI: number; // hemisphere fill
  fog: string; exposure: number;
  water: string; // sky tint reflected in the river
  night: number; // 0 day ... 1 full night: drives lamps, glows, fireflies
};
const LOOKS: Record<string, Look> = {
  night: { sun: '#9DB4FF', sunI: 0.75, elev: 1.25, sky: '#3A4C86', ground: '#1B2622', hemiI: 0.7, fog: '#1D2850', exposure: 0.95, water: '#6E88C8', night: 1 },
  dawn: { sun: '#FFB98A', sunI: 1.6, elev: 0.55, sky: '#F5C9B8', ground: '#4C4A44', hemiI: 0.8, fog: '#F1CDB9', exposure: 0.9, water: '#FFD9C8', night: 0.35 },
  morning: { sun: '#FFE4BC', sunI: 2.35, elev: 0.85, sky: '#DCEBFF', ground: '#4F5E4C', hemiI: 0.98, fog: '#D5ECF2', exposure: 0.9, water: '#E2F6FF', night: 0 },
  afternoon: { sun: '#FFF0D2', sunI: 2.7, elev: 1.0, sky: '#E0F0FF', ground: '#4D6250', hemiI: 1.05, fog: '#BFE4EE', exposure: 0.9, water: '#D8FBFF', night: 0 },
  evening: { sun: '#FFAA66', sunI: 2.0, elev: 0.5, sky: '#FFC8A0', ground: '#52443A', hemiI: 0.82, fog: '#F0B48A', exposure: 0.92, water: '#FFD2B0', night: 0.15 },
  dusk: { sun: '#C59BFF', sunI: 1.1, elev: 0.6, sky: '#7A6AB8', ground: '#2A2A30', hemiI: 0.72, fog: '#5B4F8C', exposure: 0.95, water: '#9C8CE0', night: 0.75 },
};
/** keyframes by hour (local time); looks in between are blended */
const KEYS: [number, keyof typeof LOOKS][] = [
  [0, 'night'], [5, 'night'], [6.2, 'dawn'], [7.5, 'morning'], [11, 'morning'], [12.5, 'afternoon'],
  [16.5, 'afternoon'], [18, 'evening'], [19.4, 'dusk'], [20.4, 'night'], [24, 'night'],
];

export const phaseAt = (h: number): DayPhase => (h >= 5.5 && h < 11.5 ? 'morning' : h >= 11.5 && h < 17 ? 'afternoon' : h >= 17 && h < 20 ? 'evening' : 'night');

const PRESET_HOUR: Record<DayPhase, number> = { morning: 8.5, afternoon: 14, evening: 18.2, night: 22.5 };
/** testing: a time of day picked in the dev switcher (null = follow the clock) */
let override: DayPhase | null = null;
export const setTimeOverride = (p: DayPhase | null) => { override = p; };
export const getTimeOverride = () => override;

/** the hour to show: dev switcher or URL override for testing, else the player's local clock */
export const currentHour = () => {
  if (override) return PRESET_HOUR[override];
  const q = new URLSearchParams(location.search);
  const t = q.get('time') as DayPhase | null, hr = Number(q.get('hour'));
  if (t && t in PRESET_HOUR) return PRESET_HOUR[t];
  if (q.has('hour') && Number.isFinite(hr)) return ((hr % 24) + 24) % 24;
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

const ca = new THREE.Color(), cb = new THREE.Color();
const mixC = (a: string, b: string, k: number, out: THREE.Color) => out.copy(ca.set(a)).lerp(cb.set(b), k);

export type Sky = {
  sun: THREE.Color; sunI: number; elev: number; sky: THREE.Color; ground: THREE.Color; hemiI: number;
  fog: THREE.Color; exposure: number; water: THREE.Color; night: number; phase: DayPhase;
};
export const skyAt = (h: number, out?: Sky): Sky => {
  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1]![0]) i++;
  const [h0, a] = KEYS[i]!, [h1, b] = KEYS[i + 1]!;
  const k0 = THREE.MathUtils.clamp((h - h0) / (h1 - h0), 0, 1), k = k0 * k0 * (3 - 2 * k0);
  const A = LOOKS[a]!, B = LOOKS[b]!;
  const o = out ?? { sun: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), fog: new THREE.Color(), water: new THREE.Color() } as Sky;
  mixC(A.sun, B.sun, k, o.sun); mixC(A.sky, B.sky, k, o.sky); mixC(A.ground, B.ground, k, o.ground);
  mixC(A.fog, B.fog, k, o.fog); mixC(A.water, B.water, k, o.water);
  const lerp = (x: number, y: number) => x + (y - x) * k;
  o.sunI = lerp(A.sunI, B.sunI); o.elev = lerp(A.elev, B.elev); o.hemiI = lerp(A.hemiI, B.hemiI);
  o.exposure = lerp(A.exposure, B.exposure); o.night = lerp(A.night, B.night); o.phase = phaseAt(h);
  return o;
};
