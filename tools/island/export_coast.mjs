// Exports the island coast (outline + ground height at the coast) and river exits for Blender.
// Run: node --experimental-strip-types --no-warnings tools/island/export_coast.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { ISLAND_RADII, ISLAND_SAMPLES, RIVER_EXITS, islandRadiusAt } from '../../src/shared/island.ts';
import { CONFIG } from '../../src/shared/config.ts';
import { LAYOUT } from '../../src/shared/layout.ts';
const buf = readFileSync(new URL('../../public/models/heights.bin', import.meta.url));
const H = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
const { x0, z0, step, nx, nz } = CONFIG.heightfield, W = LAYOUT.world;
const heightAt = (x, z) => {
  const fx = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)), fz = Math.max(0, Math.min(nz - 1.001, (z - z0) / step));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, g = (a, b) => H[b * nx + a];
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
};
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const TAU = Math.PI * 2;
const loopNoise = (a, freq, seed) => { const f = (a / TAU) * freq, i = Math.floor(f), k = f - i, s = k * k * (3 - 2 * k);
  return hash2(((i % freq) + freq) % freq, seed) * (1 - s) + hash2((((i + 1) % freq) + freq) % freq, seed) * s; };
const rectRay = (c, s) => Math.min((W.x1 - 0.02) / Math.max(1e-6, Math.abs(c)), (W.z1 - 0.02) / Math.max(1e-6, Math.abs(s)));
// must match groundAt() in src/client/three/skyisland.ts
const groundAt = (x, z) => {
  if (Math.abs(x) <= W.x1 && Math.abs(z) <= W.z1) return heightAt(x, z);
  const a = Math.atan2(z, x), c = Math.cos(a), s = Math.sin(a), rr = rectRay(c, s), R = islandRadiusAt(a);
  const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - rr) / Math.max(0.5, R - rr)));
  return heightAt(c * rr, s * rr) + Math.sin(t * Math.PI) * (0.5 + 0.6 * loopNoise(a, 13, 4)) - t * t * 0.35;
};
const coast = [];
for (let i = 0; i < ISLAND_SAMPLES; i++) { const a = (i / ISLAND_SAMPLES) * TAU, R = ISLAND_RADII[i], x = Math.cos(a) * R, z = Math.sin(a) * R; coast.push([+x.toFixed(3), +z.toFixed(3), +groundAt(x, z).toFixed(3)]); }
const exits = RIVER_EXITS.map((e) => ({ angle: e.angle, r: islandRadiusAt(e.angle), w: e.w, dir: e.dir }));
writeFileSync(new URL('./coast.json', import.meta.url), JSON.stringify({ coast, exits, waterY: -0.34 }));
console.log('coast', coast.length, 'exits', exits.length, 'h', Math.min(...coast.map((c) => c[2])).toFixed(2), Math.max(...coast.map((c) => c[2])).toFixed(2));
