import { CONFIG } from '../../shared/config';
import { FOUNTAIN, LAYOUT, PET_SHOP, ROAMING_BOUNDS, crossingAt, gemShopLocal, underBuilding, waterField } from '../../shared/layout';
import shopMeta from '../../shared/gem_shop_meta.json';

/** The gem shop's front stairs: a walkable notch in its round footprint (local +z = front). */
export const SHOP_STEPS = { halfWidth: 1.35, inner: 2.7, rim: shopMeta.rimRadius, top: 0.98, landing: 3.4 };

type Circle = { x: number; z: number; r: number };

/** Static colliders: trunks, rocks, bushes, landmarks, the river (except at crossings) and the map edge. */
export class Collision {
  circles: Circle[] = [];
  private grid = new Map<string, Circle[]>();
  private cell = 4;

  constructor() {
    const R = CONFIG.heroRadius;
    for (const t of LAYOUT.trees) if ((!t.far || (t.p[0] >= ROAMING_BOUNDS.x0 && t.p[0] <= ROAMING_BOUNDS.x1 && t.p[1] >= ROAMING_BOUNDS.z0 && t.p[1] <= ROAMING_BOUNDS.z1)) && !underBuilding(...t.p)) this.add(t.p[0], t.p[1], (t.kind === 'pine' ? 0.3 : 0.26) * t.s + R);
    for (const r of LAYOUT.rocks) if (!underBuilding(...r.p)) this.add(r.p[0], r.p[1], 0.48 * r.s + R * 0.5);
    for (const b of LAYOUT.bushes) if (!underBuilding(...b.p)) this.add(b.p[0], b.p[1], 0.32 * b.s + R * 0.4);
    this.add(PET_SHOP.p[0], PET_SHOP.p[1], PET_SHOP.radius - 0.6 + R); // pet shop: solid round base
    this.add(FOUNTAIN.p[0], FOUNTAIN.p[1], FOUNTAIN.radius + R); // goddess fountain basin
    for (const l of LAYOUT.landmarks) this.add(l.p[0], l.p[1], l.radius * 0.8 + R);
    for (const pr of LAYOUT.props) {
      if (!pr.col || underBuilding(...pr.p)) continue;
      if (pr.len) { // logs and fences: a row of circles along the length (model's long axis is Blender Y = game -Z)
        const n = Math.max(2, Math.round(pr.len / 0.8));
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) / n - 0.5) * pr.len * pr.s;
          this.add(pr.p[0] - Math.sin(pr.r) * t, pr.p[1] - Math.cos(pr.r) * t, pr.col * pr.s + R * 0.6);
        }
      } else this.add(pr.p[0], pr.p[1], pr.col * pr.s + R * 0.6);
    }
  }

  private key(x: number, z: number) { return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; }
  private add(x: number, z: number, r: number) {
    const c = { x, z, r };
    this.circles.push(c);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const k = this.key(x + dx * this.cell, z + dz * this.cell);
      (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(c);
    }
  }

  private worldToHouse(x: number, z: number): [number, number] {
    const h = LAYOUT.house, dx = x - h.p[0], dz = z - h.p[1], c = Math.cos(h.r), s = Math.sin(h.r);
    return [dx * c - dz * s, dx * s + dz * c];
  }
  private houseToWorld(x: number, z: number): [number, number] {
    const h = LAYOUT.house, c = Math.cos(h.r), s = Math.sin(h.r);
    return [h.p[0] + x * c + z * s, h.p[1] - x * s + z * c];
  }

  /** inside the gem shop's walls/platform, except the front stairs */
  inGemShop(x: number, z: number) {
    const R = CONFIG.heroRadius, [lx, lz] = gemShopLocal(x, z);
    if (Math.hypot(lx, lz) >= SHOP_STEPS.rim + R) return false;
    return !(Math.abs(lx) < SHOP_STEPS.halfWidth - R && lz > SHOP_STEPS.inner);
  }

  /** the cottage footprint in its local frame (front/door side = +z); entering is a button, not a doorway */
  static houseRect() {
    const h = LAYOUT.house;
    return { x0: -h.width / 2, x1: h.width / 2, z0: -h.depth / 2, z1: h.doorZ };
  }
  /** solid cottage: push the hero out along the shallowest side, so walking into it slides along the wall */
  private pushOutOfHouse(x: number, z: number): [number, number] {
    const R = CONFIG.heroRadius, r = Collision.houseRect();
    const [lx, lz] = this.worldToHouse(x, z);
    const inX = lx > r.x0 - R && lx < r.x1 + R, inZ = lz > r.z0 - R && lz < r.z1 + R;
    if (!inX || !inZ) return [x, z];
    const pen = [lx - (r.x0 - R), r.x1 + R - lx, lz - (r.z0 - R), r.z1 + R - lz];
    const m = Math.min(...pen), k = pen.indexOf(m);
    const out: [number, number] = k === 0 ? [r.x0 - R - 0.01, lz] : k === 1 ? [r.x1 + R + 0.01, lz] : k === 2 ? [lx, r.z0 - R - 0.01] : [lx, r.z1 + R + 0.01];
    return this.houseToWorld(out[0], out[1]);
  }
  /** the witch's hut: a solid rotated box (10 x 9.2 m model, collider a little inside the eaves) */
  private pushOutOfWitchHut(x: number, z: number): [number, number] {
    const W = LAYOUT.witchHouse, R = CONFIG.heroRadius, c = Math.cos(W.r), s = Math.sin(W.r);
    const dx = x - W.p[0], dz = z - W.p[1];
    const lx = dx * c - dz * s, lz = dx * s + dz * c, hx = 4.3 + R, hz = 3.9 + R;
    if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) return [x, z];
    const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
    const ox = px < pz ? Math.sign(lx || 1) * (hx + 0.01) : lx, oz = px < pz ? lz : Math.sign(lz || 1) * (hz + 0.01);
    return [W.p[0] + ox * c + oz * s, W.p[1] - ox * s + oz * c];
  }

  /** metres from (x, z) to the cottage's outer walls (0 when touching) */
  distanceToHouse(x: number, z: number) {
    const r = Collision.houseRect(), [lx, lz] = this.worldToHouse(x, z);
    const dx = Math.max(r.x0 - lx, 0, lx - r.x1), dz = Math.max(r.z0 - lz, 0, lz - r.z1);
    return Math.hypot(dx, dz);
  }

  /** deep enough to block walking, and not on a bridge or stepping stones */
  inWater(x: number, z: number) {
    return waterField(x, z) < -0.35 && !crossingAt(x, z);
  }

  /** Resolve a move from (x0,z0) to (x,z); slides along obstacles. */
  move(x0: number, z0: number, x: number, z: number): [number, number] {
    const P = ROAMING_BOUNDS;
    for (let it = 0; it < 3; it++) {
      for (const c of this.grid.get(this.key(x, z)) ?? []) {
        const dx = x - c.x, dz = z - c.z;
        const d = Math.hypot(dx, dz);
        if (d < c.r && d > 1e-5) { x = c.x + (dx / d) * c.r; z = c.z + (dz / d) * c.r; }
      }
      [x, z] = this.pushOutOfHouse(x, z);
      [x, z] = this.pushOutOfWitchHut(x, z);
      x = Math.min(P.x1, Math.max(P.x0, x));
      z = Math.min(P.z1, Math.max(P.z0, z));
    }
    if (this.inGemShop(x, z)) {
      if (!this.inGemShop(x, z0)) z = z0;
      else if (!this.inGemShop(x0, z)) x = x0;
      else return [x0, z0];
    }
    return [x, z];
  }
}
