import data from "./layout.json" with { type: "json" };

export type XZ = [number, number];
export type Line = [number, number, number][];
export type Spot = { name: string; p: XZ; kind: string };
export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Tree = { kind: 'round' | 'pine'; p: XZ; s: number; r: number; v: number; c?: string; far: number };
export type Crossing = { kind: 'bridge' | 'stones'; p: XZ; angle: number; length: number; radius: number };
export type Landmark = { kind: 'hut' | 'temple' | 'ruin'; p: XZ; r: number; s: number; radius: number; name: string };
export type Layout = {
  world: Rect;
  play: Rect;
  /** river centre lines of [x, z, width] */
  rivers: Line[];
  paths: Line[];
  /** open grassy areas [x, z, radius] */
  clearings: [number, number, number][];
  crossings: Crossing[];
  landmarks: Landmark[];
  house: { p: XZ; r: number; width: number; depth: number; doorX: number; doorZ: number; doorWidth: number };
  /** Meshy gem shop: round building, steps face local +Z (r = yaw) */
  gemShop: { p: XZ; r: number; radius: number };
  /** Meshy witch's hut (front = local +z) and where the witch stands */
  witchHouse: { p: XZ; r: number; radius: number; witch: XZ };
  trees: Tree[];
  bushes: { p: XZ; s: number; r: number; c: string }[];
  rocks: { p: XZ; s: number; r: number; v: number }[];
  ferns: { p: XZ; s: number; r: number }[];
  flowers: { p: XZ; s: number; r: number; c: string }[];
  /** stepping stones in the stone crossings */
  stones: { p: XZ; s: number; r: number }[];
  /** abandoned-forest props: m = model, col = collision radius (0 = walk-through), len = length for logs/fences */
  props: { m: string; p: XZ; r: number; s: number; col: number; len?: number }[];
  /** small discovery areas (camp, cottage, graveyard, shrine, cave, ...) */
  vignettes: { kind: string; p: XZ; name: string }[];
  spots: Spot[];
  start: XZ;
};
export const LAYOUT = data as unknown as Layout;

/** Modest exploration fringe on the existing terrain. Daily content retains LAYOUT.play. */
export const ROAMING_BOUNDS: Rect = {
  x0: LAYOUT.play.x0 - 4, x1: LAYOUT.play.x1 + 4,
  z0: LAYOUT.play.z0 - 4, z1: LAYOUT.play.z1 + 4,
};


/** true inside the gem shop's round footprint (+pad metres): no trees/props/grass grow there */
export const inGemShop = (x: number, z: number, pad = 0.8) =>
  Math.hypot(x - LAYOUT.gemShop.p[0], z - LAYOUT.gemShop.p[1]) < LAYOUT.gemShop.radius + pad;
/** true under the cottage's footprint (+pad metres) */
export const inHouse = (x: number, z: number, pad = 1.2) => {
  const h = LAYOUT.house, dx = x - h.p[0], dz = z - h.p[1], c = Math.cos(h.r), s = Math.sin(h.r);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < h.width / 2 + pad && Math.abs(lz) < h.depth / 2 + pad;
};
/** Meshy pet shop (CC BY 4.0, Meshy 6 Lite) in the north-east clearing, front (local +z) facing the path.
 *  Kept here, not in layout.json, so the shared layout stays untouched. */
export const PET_SHOP = { p: [39, 34] as XZ, r: 2.4, radius: 5.4 };
export const inPetShop = (x: number, z: number, pad = 0.8) => Math.hypot(x - PET_SHOP.p[0], z - PET_SHOP.p[1]) < PET_SHOP.radius + pad;
/** Meshy goddess fountain (CC BY 4.0) in the middle of the crossroads where all the paths meet.
 *  Within 6 m of the start, so it can never cover a dig spot. */
export const FOUNTAIN = { p: [0.5, 4.6] as XZ, r: -0.6, size: 4.4, radius: 2.1 };
export const inFountain = (x: number, z: number, pad = 0.4) => Math.hypot(x - FOUNTAIN.p[0], z - FOUNTAIN.p[1]) < FOUNTAIN.radius + pad;
/** under either building: no trees, props or grass are placed/collided there */
/** true under the witch's hut or in its open front yard, where the witch stands (+pad metres) */
export const inWitchHouse = (x: number, z: number, pad = 0.8) => {
  const W = LAYOUT.witchHouse;
  if (Math.hypot(x - W.p[0], z - W.p[1]) < W.radius + pad) return true;
  // yard: a clearing in front of the door (front = local +z), reaching past the witch
  const yx = W.p[0] + Math.sin(W.r) * 7, yz = W.p[1] + Math.cos(W.r) * 7;
  return Math.hypot(x - yx, z - yz) < 5 + pad;
};
export const underBuilding = (x: number, z: number) => inGemShop(x, z) || inHouse(x, z) || inWitchHouse(x, z) || inPetShop(x, z) || inFountain(x, z);
/** world -> gem shop local (front/steps = +z) */
export const gemShopLocal = (x: number, z: number): [number, number] => {
  const g = LAYOUT.gemShop, dx = x - g.p[0], dz = z - g.p[1], c = Math.cos(g.r), s = Math.sin(g.r);
  return [dx * c - dz * s, dx * s + dz * c];
};

/** distance from (x,z) to a polyline of [x, z, width] and the half-width there */
export const polyField = (pts: Line, x: number, z: number): [number, number] => {
  let best: [number, number] = [1e9, 1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az, aw] = pts[i];
    const [bx, bz, bw] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best[0]) best = [d, (aw + (bw - aw) * t) / 2];
  }
  return best;
};

/** signed distance to the nearest river bank: negative means in the water */
export const waterField = (x: number, z: number) => {
  let s = 1e9;
  for (const r of LAYOUT.rivers) { const [d, w] = polyField(r, x, z); s = Math.min(s, d - w); }
  return s;
};
/** signed distance to the nearest path edge: negative means on the path */
export const pathField = (x: number, z: number) => {
  let s = 1e9;
  for (const p of LAYOUT.paths) { const [d, w] = polyField(p, x, z); s = Math.min(s, d - w); }
  return s;
};
/** the crossing (bridge / stepping stones) that covers (x,z), if any */
export const crossingAt = (x: number, z: number) =>
  LAYOUT.crossings.find((c) => {
    const dx = x - c.p[0], dz = z - c.p[1];
    const along = dx * Math.sin(c.angle) + dz * Math.cos(c.angle);
    const across = dx * Math.cos(c.angle) - dz * Math.sin(c.angle);
    return Math.abs(along) < c.length / 2 && Math.abs(across) < (c.kind === 'bridge' ? 1.15 : 1.0);
  });
