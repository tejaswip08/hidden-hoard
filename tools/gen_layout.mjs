// Generates src/shared/layout.json: the Hidden Hoard world map.
//
// Art direction: a vibrant isometric fantasy forest. Turquoise rivers wind
// between raised grassy land, colour-grouped clusters of fluffy autumn trees
// (red, orange, gold, magenta) mix with pines, paths link open clearings to
// landmarks (a hut, a domed temple, a ruin), and stepping stones and a
// bridge cross the water. The map fills the screen; hills and haze hide the edge.
//
// Read by Blender (terrain, rivers, heightfield), the client (instancing,
// collision, crossings) and the server (hiding spots).
import { writeFileSync } from 'node:fs';

let seed = 20261204;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const r2 = (v) => +v.toFixed(2);

const WORLD = { x0: -60, x1: 60, z0: -52, z1: 52 };
const play = { x0: -52, x1: 52, z0: -44, z1: 44 };

/** Chaikin-smooth a control polyline of [x, z, width] into a winding curve. */
const smoothLine = (pts, iters = 3) => {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      out.push(a.map((v, j) => v * 0.75 + b[j] * 0.25), a.map((v, j) => v * 0.25 + b[j] * 0.75));
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p.map((q) => q.map(r2));
};

// ---------------------------------------------------------------- water
const rivers = [
  // main river: enters top-right, S-bends through the middle, leaves bottom-left
  smoothLine([[52, -58, 5.0], [40, -44, 4.8], [24, -32, 4.6], [12, -20, 4.4], [16, -8, 4.4], [28, 2, 4.6], [22, 14, 4.6], [6, 22, 4.8], [-10, 30, 5.0], [-22, 44, 5.2], [-30, 60, 5.4]]),
  // west branch: splits from the main bend and winds off to the west
  smoothLine([[12, -20, 3.2], [0, -26, 3.0], [-14, -27, 3.0], [-26, -22, 2.8], [-38, -26, 2.8], [-50, -34, 3.0], [-66, -32, 3.2]]),
  // creek: from the western hills down to the main river
  smoothLine([[-66, 6, 2.4], [-48, 10, 2.2], [-36, 16, 2.2], [-28, 26, 2.2], [-16, 32, 2.6]]),
];
const polyDist = (pts, x, z) => {
  let best = [1e9, 1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az, aw] = pts[i], [bx, bz, bw] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best[0]) best = [d, (aw + (bw - aw) * t) / 2];
  }
  return best;
};
const waterDist = (x, z) => Math.min(...rivers.map((r) => { const [d, w] = polyDist(r, x, z); return d - w; }));

// ---------------------------------------------------------------- places
const start = [2, 8];
const clearings = [
  [0, 4, 12], [38, 8, 8], [-24, -38, 8], [-36, 0, 9], [30, -28, 7], [-30, 36, 7], [8, -36, 6], [-6, 40, 6], [44, 32, 8],
].map((c) => c.map(r2));
const landmarks = [
  { kind: 'hut', p: [40, 6], r: 0.6, s: 1, radius: 3.2, name: 'the woodcutter’s hut' },
  { kind: 'temple', p: [-24, -40], r: 0.2, s: 1, radius: 3.6, name: 'the golden temple' },
  { kind: 'ruin', p: [-32, 38], r: -0.4, s: 1, radius: 3.4, name: 'the old ruin' },
];
// Meshy cottage sits in plain view 15 m from the start clearing, between the west and
// north paths, front facing the west path (and the camera); the same point feeds rendering/collision
// and the minimap without changing any existing map placements.
const house = { p: [-9, -3], r: -0.15, width: 8, depth: 8, doorX: 2.55, doorZ: 3.35, doorWidth: 1.5 };
// Meshy gem shop: far west (86 m from the cottage), just past the end of the west
// meadow path, on flat dry ground clear of paths, water, spots and landmarks. Its
// steps face east toward the path end. Uses no random numbers, so every other
// placement stays identical; trees under the footprint are skipped at runtime.
const gemShop = { p: [-43, 0], r: r2(Math.PI / 2), radius: 5 };
// Witch's hut (Meshy): the pine clearing by the south-east river bend, far from the cottage and the
// gem shop. Its front (door, cauldron, skull) faces the game camera (yaw 0.62) so players see it; the
// witch's home spot is out front. Every hiding spot stays >= 9.8 m from its walls. No random numbers,
// so every other placement stays identical.
const witchR = 0.62; // = the isometric camera's yaw
const WH = [32.5, -27.5];
const witchHouse = { p: WH, r: r2(witchR), radius: 5.5,
  witch: [r2(WH[0] + Math.sin(witchR) * 6.4 - Math.cos(witchR) * 1.6), r2(WH[1] + Math.cos(witchR) * 6.4 + Math.sin(witchR) * 1.6)] };
// paths link the start clearing to the landmarks and across the water
const paths = [
  smoothLine([[2, 6, 1.6], [12, 6, 1.5], [20, 7, 1.4], [30, 8, 1.4], [37, 7, 1.4]], 2),            // east, over the bridge
  smoothLine([[0, 2, 1.5], [-4, -10, 1.4], [-10, -20, 1.3], [-14, -30, 1.3], [-22, -36, 1.3]], 2),  // north, stepping stones
  smoothLine([[0, 8, 1.5], [-6, 18, 1.4], [-6, 30, 1.3], [-18, 36, 1.3], [-28, 38, 1.3]], 2),       // south, stepping stones
  smoothLine([[-2, 4, 1.5], [-14, 2, 1.4], [-26, 1, 1.3], [-36, 0, 1.3]], 2),                       // west meadow
  smoothLine([[38, 8, 1.3], [42, 20, 1.2], [44, 30, 1.2]], 2),                                      // hut to the east meadow
];
// where paths meet water, the river is walkable (bridge or stepping stones)
const crossings = [];
for (const pth of paths) {
  for (let i = 0; i < pth.length - 1; i++) {
    const [ax, az] = pth[i], [bx, bz] = pth[i + 1];
    const wa = waterDist(ax, az), wb = waterDist(bx, bz);
    if (wa > 0 && wb <= 0) {
      // walk forward to the far bank to centre the crossing
      let j = i + 1;
      while (j < pth.length - 1 && waterDist(pth[j][0], pth[j][1]) <= 0) j++;
      const [cx, cz] = [(pth[i][0] + pth[j][0]) / 2, (pth[i][1] + pth[j][1]) / 2];
      const len = Math.hypot(pth[j][0] - pth[i][0], pth[j][1] - pth[i][1]);
      const kind = crossings.length === 0 ? 'bridge' : 'stones';
      crossings.push({ kind, p: [r2(cx), r2(cz)], angle: r2(Math.atan2(pth[j][0] - pth[i][0], pth[j][1] - pth[i][1])), length: r2(len + 2), radius: r2(len / 2 + 1.2) });
    }
  }
}

const pathDist = (x, z) => Math.min(...paths.map((p) => { const [d, w] = polyDist(p, x, z); return d - w; }));
const clearingIn = (x, z, pad = 0) => clearings.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + pad);
const landmarkNear = (x, z, pad = 0) => landmarks.some((l) => Math.hypot(x - l.p[0], z - l.p[1]) < l.radius + pad);


// ---------------------------------------------------------------- discovery areas (abandoned-forest vignettes)
// Each is a small composed scene; objects carry a collision radius (col) and logs/fences a length (len).
const vignetteDefs = [
  { kind: 'camp', at: [-15, 13], spot: 'At the abandoned campsite' },
  { kind: 'cottage', at: [40, -14], spot: 'Inside the broken cottage' },
  { kind: 'graveyard', at: [-40, -12], spot: 'Beside the old skeleton' },
  { kind: 'shrine', at: [6, -36], spot: 'Behind the ancient statue' },
  { kind: 'cave', at: [-46, 26], spot: 'Deep in the small cave' },
  { kind: 'wellyard', at: [47, 15], spot: 'Down the old well' },
  { kind: 'pillars', at: [-8, -44], spot: 'Among the ancient pillars' },
  { kind: 'wreck', at: [16, 30], spot: 'Under the abandoned cart' },
];
const vignettes = vignetteDefs.map((v) => {
  // nudge each area onto dry land, clear of paths
  let [x, z] = v.at;
  for (let k = 0; k < 80 && (waterDist(x, z) < 6.5 || pathDist(x, z) < 3.5); k++) { x += Math.cos(k * 2.4) * 1.2; z += Math.sin(k * 2.4) * 1.2; }
  return { ...v, p: [r2(x), r2(z)] };
});
const vignetteNear = (x, z, pad = 0) => vignettes.some((v) => Math.hypot(x - v.p[0], z - v.p[1]) < 7 + pad);

// ---------------------------------------------------------------- hiding spots (16), placed before the trees
const spotDefs = [
  ['Under the riverside boulders', 10, 0, 'rock'], ['Behind the hut woodpile', 43, 9, 'landmark'], ['Beneath the temple steps', -20, -37, 'landmark'],
  ['Inside the ruined arch', -28, 36, 'landmark'], ['Among the golden trees', -12, 10, 'tree'], ['In the berry bush', 6, -6, 'bush'],
  ['By the stepping stones', -4, -24, 'rock'], ['Under the old pine', 18, 22, 'tree'], ['In the west meadow flowers', -38, 4, 'flower'],
  ['At the river bend rocks', 22, -18, 'rock'], ['In the red grove', 30, -24, 'tree'], ['Under the bridge planks', 21, 4, 'bridge'],
  ['Behind the mossy stones', -16, -14, 'rock'], ['In the east meadow bush', 46, 28, 'bush'], ['At the creek mouth', -14, 26, 'rock'],
  ['Inside the hollow log', 4, 18, 'tree'],
];
// eight spots live in the discovery areas (houses, skeletons, caves, chests...)
const replaced = new Set(['Among the golden trees', 'In the berry bush', 'Under the old pine', 'In the red grove', 'Behind the mossy stones',
  'In the east meadow bush', 'Inside the hollow log', 'In the west meadow flowers']);
const baseSpots = spotDefs.filter(([name]) => !replaced.has(name));
for (const v of vignettes) baseSpots.push([v.spot, v.p[0] + 1.6, v.p[1] + 1.2, v.kind]);
const spots = baseSpots.map(([name, x, z, kind]) => {
  // nudge any spot that landed in water back onto land
  let px = x, pz = z;
  for (let k = 0; k < 40 && waterDist(px, pz) < 1.0; k++) { px += (px - 0) * -0.03 + 0.4; pz += 0.3; }
  return { name, p: [r2(px), r2(pz)], kind };
});

// ---------------------------------------------------------------- trees in colour-grouped clusters
// Low-frequency cells pick each group's palette, so neighbouring trees share colours like the reference.
// all-green forest (art direction: lush painted reference). The vertex colours carry baked AO and a
// warm/cool hue ramp, so these tints are mid-to-bright greens that multiply on top.
const GREENS = [
  ['#7FCB45', '#72BE3F', '#8CD64C'],           // leaf green
  ['#9ADB4A', '#8ED044', '#A8E354'],           // fresh green
  ['#B6E352', '#ABDA4C', '#C2EA5C'],           // lime
  ['#63B845', '#58AB3F', '#6FC24C'],           // deep green
];
const AUTUMN = GREENS;
const hashCell = (cx, cz) => { let h = (cx * 374761393 + cz * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const groupAt = (x, z) => {
  const cs = 13;
  const cx = Math.floor((x + 3 * Math.sin(z * 0.07)) / cs), cz = Math.floor((z + 3 * Math.sin(x * 0.07)) / cs);
  const h = hashCell(cx, cz);
  if (h < 0.17) return { pine: true };
  const h2 = hashCell(cz + 7, cx - 3);
  // ~75% green groves, the rest autumn colour accents
  return { pine: false, pal: GREENS[Math.floor(h2 * GREENS.length) % GREENS.length] };
};

const trees = [], bushes = [], rocks = [], flowers = [], ferns = [], stones = [], props = [];
const taken = [...spots.map((s) => s.p), start];
const free = (x, z, r) => taken.every(([tx, tz]) => Math.hypot(tx - x, tz - z) > r);
const inWorld = (x, z) => x > WORLD.x0 + 1 && x < WORLD.x1 - 1 && z > WORLD.z0 + 1 && z < WORLD.z1 - 1;
const insidePlay = (x, z) => x > play.x0 && x < play.x1 && z > play.z0 && z < play.z1;

for (let gz = WORLD.z0; gz <= WORLD.z1; gz += 2.9) {
  for (let gx = WORLD.x0; gx <= WORLD.x1; gx += 2.9) {
    const x = gx + (rnd() - 0.5) * 2.6, z = gz + (rnd() - 0.5) * 2.6;
    if (!inWorld(x, z)) continue;
    if (waterDist(x, z) < 1.6 || pathDist(x, z) < 1.3 || landmarkNear(x, z, 2.5) || vignetteNear(x, z, -1)) continue;
    if (clearingIn(x, z, insidePlay(x, z) ? 0 : -4)) { // clearings stay open, with the odd lone tree at the rim
      if (!clearingIn(x, z, -2) && rnd() < 0.08) {} else {
        if (rnd() < 0.22) flowers.push({ p: [r2(x), r2(z)], r: r2(rnd() * 6.28), s: r2(1.6 + rnd()), c: ['#FF6B8A', '#FFD34D', '#FFFFFF', '#7EC8FF', '#FF8F3D', '#C98BFF'][Math.floor(rnd() * 6)] });
        continue;
      }
    }
    if (!free(x, z, 2.3)) continue;
    const g = groupAt(x, z);
    // thin the glade around the start so the hero has space to roam
    if (Math.hypot(x - start[0], z - start[1]) < 16 && rnd() < 0.45) continue;
    if (rnd() < 0.16) { // undergrowth and obstacles instead of a tree
      const roll = rnd(), P = [r2(x), r2(z)], R = r2(rnd() * 6.28);
      if (roll < 0.3) bushes.push({ p: P, s: r2(1.1 + rnd() * 0.9), r: R, c: ['#5DAA35', '#7CC23A', '#A6C93A', '#4E9A33'][Math.floor(rnd() * 4)] });
      else if (roll < 0.45) rocks.push({ p: P, s: r2(0.7 + rnd() * 1.1), r: R, v: Math.floor(rnd() * 3) });
      else if (roll < 0.58) props.push({ m: 'stump', p: P, r: R, s: r2(0.9 + rnd() * 0.5), col: 0.5 });
      else if (roll < 0.7 && pathDist(x, z) > 3.5) props.push({ m: 'log', p: P, r: R, s: r2(0.9 + rnd() * 0.4), col: 0.45, len: 3.6 });
      else if (roll < 0.82) props.push({ m: 'thorn_bush', p: P, r: R, s: r2(0.9 + rnd() * 0.5), col: 0.7 });
      else if (roll < 0.9) props.push({ m: 'dead_branch', p: P, r: R, s: r2(0.9 + rnd() * 0.4), col: 0 });
      else if (roll < 0.95) props.push({ m: 'roots', p: P, r: R, s: r2(0.9 + rnd() * 0.4), col: 0.6 });
      else props.push({ m: 'rock_formation', p: P, r: R, s: r2(0.8 + rnd() * 0.5), col: 1.6 });
      continue;
    }
    taken.push([x, z]);
    const far = !insidePlay(x, z) ? 1 : 0;
    if (g.pine) trees.push({ kind: 'pine', p: [r2(x), r2(z)], s: r2(0.95 + rnd() * 0.45), r: r2(rnd() * 6.28), v: rnd() < 0.5 ? 0 : 1, far });
    else trees.push({ kind: 'round', p: [r2(x), r2(z)], s: r2(0.95 + rnd() * 0.4), r: r2(rnd() * 6.28), v: Math.floor(rnd() * 5), c: g.pal[Math.floor(rnd() * 3)], far });
  }
}

// ---------------------------------------------------------------- compose the discovery areas
const TEMPLATES = {
  camp: [['tent', 0, 0, 0.4, 1.6], ['campfire', 2.4, 1.2, 0, 0.6], ['crate', -1.8, 1.6, 0.3, 0.55], ['barrel', -2.4, 0.4, 0, 0.45],
    ['lantern_post', 3.6, -1.4, 0, 0.25], ['log', 2.6, 3.4, 1.4, 0.4, 3.0], ['chest', -1.0, 2.8, 2.5, 0.5]],
  cottage: [['cottage', 0, 0, 0.3, 3.0], ['fence', 4.5, 1.5, 1.57, 0.2, 4], ['fence', 3.2, 4.4, 0.3, 0.2, 4], ['barrel', -3.4, 1.8, 0, 0.45],
    ['barrel', -3.0, 2.6, 0, 0.45], ['crate', -3.8, -1.0, 0.5, 0.55], ['signboard', 4.6, -2.6, -0.4, 0.2]],
  graveyard: [['skeleton', 0, 0, 0.8, 0], ['skeleton', 3.0, 2.0, 2.4, 0], ['signboard', -2.2, -1.6, 0.6, 0.2], ['dead_branch', 1.6, -2.4, 1.0, 0],
    ['dead_branch', -2.6, 2.4, 2.0, 0], ['lantern_post', -3.2, 0.8, 0, 0.25], ['ruin_wall', 1.5, -4.2, 0.2, 1.4], ['broken_house', -5.2, -3.0, 0.9, 2.6]],
  shrine: [['statue', 0, 0, 0, 1.0], ['pillar', -3.0, -1.5, 0, 0.6], ['pillar', 3.0, -1.5, 0, 0.6], ['pillar_broken', -3.0, 2.0, 0, 0.6],
    ['pillar_broken', 3.0, 2.0, 0.4, 0.6], ['crystal', -1.6, 3.2, 0, 0.4], ['chest', 1.4, 2.4, 3.3, 0.5], ['ruin_wall', 0, -3.6, 0, 1.4]],
  cave: [['cave', 0, 0, 0.5, 3.4], ['rock_formation', 4.2, -1.6, 0.2, 1.6], ['roots', -3.6, 2.4, 1.2, 0.6], ['crystal', 1.5, 3.4, 0, 0.4],
    ['skeleton', -1.4, 3.6, 2.0, 0], ['stump', 4.6, 3.0, 0, 0.5]],
  wellyard: [['well', 0, 0, 0, 1.1], ['fence', -3.0, 3.2, 0, 0.2, 4], ['fence', 1.2, 3.6, 0.15, 0.2, 4], ['crate', 2.4, -1.6, 0.2, 0.55],
    ['barrel', 2.8, -0.6, 0, 0.45], ['cart', -3.4, -1.8, 0.7, 1.4]],
  pillars: [['pillar', -2.5, -2.5, 0, 0.6], ['pillar', 2.5, -2.5, 0, 0.6], ['pillar', -2.5, 2.5, 0, 0.6], ['pillar_broken', 2.5, 2.5, 0.8, 0.6],
    ['statue', 0, -4.6, 0, 1.0], ['crystal', 0, 0, 0, 0.4], ['ruin_wall', 5.2, 0, 1.57, 1.4]],
  wreck: [['cart', 0, 0, 0.9, 1.4], ['barrel', 2.2, 1.2, 0, 0.45], ['crate', -2.0, 1.4, 0.4, 0.55], ['crate', -2.6, 0.6, 1.1, 0.55],
    ['broken_house', 4.6, -3.4, -0.5, 2.6], ['fence', -4.2, -2.6, 0.5, 0.2, 4], ['signboard', 2.6, -2.4, 0.3, 0.2]],
};
for (const v of vignettes) {
  const rot = hashCell(Math.round(v.p[0]), Math.round(v.p[1])) * 6.28;
  const [c, sn] = [Math.cos(rot), Math.sin(rot)];
  for (const [m, dx, dz, r, col, len] of TEMPLATES[v.kind]) {
    const x = v.p[0] + dx * c - dz * sn, z = v.p[1] + dx * sn + dz * c;
    if (waterDist(x, z) < 0.8) continue;
    props.push({ m, p: [r2(x), r2(z)], r: r2(r + rot), s: m === 'skeleton' ? 1.7 : 1, col, ...(len ? { len } : {}) });
  }
}
// a collapsed bridge where the creek bends: scenery, not a crossing
{
  const cr = rivers[2][Math.floor(rivers[2].length * 0.35)];
  props.push({ m: 'collapsed_bridge', p: [r2(cr[0]), r2(cr[1])], r: 0.4, s: 1, col: 0 });
}
// old lantern posts along the paths (every ~14 m, alternating sides)
for (const pth of paths) {
  let acc = 0, side = 1;
  for (let i = 1; i < pth.length; i++) {
    const [ax, az] = pth[i - 1], [bx, bz, w] = pth[i];
    acc += Math.hypot(bx - ax, bz - az);
    if (acc < 14) continue;
    acc = 0; side = -side;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const x = bx + (-dz / l) * (w / 2 + 1.1) * side, z = bz + (dx / l) * (w / 2 + 1.1) * side;
    if (waterDist(x, z) < 1 || landmarkNear(x, z, 0.5)) continue;
    props.push({ m: 'lantern_post', p: [r2(x), r2(z)], r: r2(Math.atan2(dx, dz)), s: 1, col: 0.25 });
  }
}
// mysterious glowing crystals hidden in the deeper forest
for (let k = 0; k < 9; k++) {
  for (let t = 0; t < 40; t++) {
    const x = play.x0 + rnd() * (play.x1 - play.x0), z = play.z0 + rnd() * (play.z1 - play.z0);
    if (waterDist(x, z) < 2 || pathDist(x, z) < 2 || clearingIn(x, z) || vignetteNear(x, z) || !free(x, z, 1.6)) continue;
    props.push({ m: 'crystal', p: [r2(x), r2(z)], r: r2(rnd() * 6.28), s: r2(0.8 + rnd() * 0.5), col: 0.4 });
    taken.push([x, z]);
    break;
  }
}

// boulders and ferns along the river banks; stepping stones at stone crossings
for (const rv of rivers) {
  for (let i = 0; i < rv.length; i += 2) {
    const [x, z, w] = rv[i];
    const [nx, nz] = i + 1 < rv.length ? [rv[i + 1][1] - z, -(rv[i + 1][0] - x)] : [1, 0];
    const l = Math.hypot(nx, nz) || 1;
    for (const side of [-1, 1]) {
      if (rnd() > 0.45) continue;
      const off = w / 2 + 0.6 + rnd() * 1.2;
      const px = x + (nx / l) * off * side, pz = z + (nz / l) * off * side;
      if (!inWorld(px, pz) || pathDist(px, pz) < 1 || landmarkNear(px, pz, 1)) continue;
      if (rnd() < 0.6) rocks.push({ p: [r2(px), r2(pz)], s: r2(0.8 + rnd() * 1.3), r: r2(rnd() * 6.28), v: Math.floor(rnd() * 3) });
      else ferns.push({ p: [r2(px), r2(pz)], s: r2(1.2 + rnd() * 0.5), r: r2(rnd() * 6.28) });
    }
  }
}
for (const c of crossings) {
  if (c.kind !== 'stones') continue;
  const n = Math.round(c.length / 1.3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    stones.push({ p: [r2(c.p[0] + Math.sin(c.angle) * t * c.length + (rnd() - 0.5) * 0.3), r2(c.p[1] + Math.cos(c.angle) * t * c.length + (rnd() - 0.5) * 0.3)], s: r2(0.9 + rnd() * 0.3), r: r2(rnd() * 6.28) });
  }
}
// rocks and bushes that mark the hiding spots
for (const s of spots) {
  const [x, z] = s.p;
  if (s.kind === 'rock') rocks.push({ p: [r2(x + 0.9), r2(z - 0.6)], s: 1.6, r: r2(rnd() * 6.28), v: Math.floor(rnd() * 3) }, { p: [r2(x - 0.8), r2(z - 0.9)], s: 1.0, r: 1, v: 1 });
  if (s.kind === 'bush') bushes.push({ p: [r2(x + 0.8), r2(z - 0.7)], s: 1.7, r: 0.3, c: '#5DAA35' });
  if (s.kind === 'flower') for (let k = 0; k < 8; k++) flowers.push({ p: [r2(x + (rnd() - 0.5) * 3), r2(z + (rnd() - 0.5) * 3)], r: r2(rnd() * 6.28), s: 2, c: '#FF6B8A' });
}

// ---------------------------------------------------------------- undergrowth (own RNG: earlier placements unchanged)
{
  let s2 = 777;
  const r2n = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
  const near = trees.filter((t) => !t.far);
  for (const t of near) {   // tropical plants and shrubs tucked against tree bases
    if (r2n() > 0.55) continue;
    const a = r2n() * 6.28, d = 1.2 + r2n() * 1.2;
    const x = t.p[0] + Math.cos(a) * d, z = t.p[1] + Math.sin(a) * d;
    if (waterDist(x, z) < 0.6 || pathDist(x, z) < 0.6 || clearingIn(x, z, -3) || landmarkNear(x, z, 1) || vignetteNear(x, z, -2)) continue;
    if (Math.hypot(x - start[0], z - start[1]) < 7) continue;
    ferns.push({ p: [r2(x), r2(z)], s: r2(0.9 + r2n() * 0.7), r: r2(r2n() * 6.28) });
  }
  for (const rv of rivers) for (let i = 0; i < rv.length; i++) {   // lush riverbanks
    const [x, z, w] = rv[i];
    const j = Math.min(rv.length - 1, i + 1), k0 = Math.max(0, i - 1);
    const tx = rv[j][0] - rv[k0][0], tz = rv[j][1] - rv[k0][1], l = Math.hypot(tx, tz) || 1;
    for (const side of [-1, 1]) {
      if (r2n() > 0.5) continue;
      const off = w / 2 + 0.5 + r2n() * 1.4;
      const px = x + (-tz / l) * off * side, pz = z + (tx / l) * off * side;
      if (!inWorld(px, pz) || pathDist(px, pz) < 1 || landmarkNear(px, pz, 1) || waterDist(px, pz) < 0.3) continue;
      if (crossings.some((c) => Math.hypot(px - c.p[0], pz - c.p[1]) < c.radius + 1.5)) continue;
      ferns.push({ p: [r2(px), r2(pz)], s: r2(1.0 + r2n() * 0.8), r: r2(r2n() * 6.28) });
    }
  }
}

const out = {
  world: WORLD, play, rivers, paths, clearings, crossings, landmarks, house, gemShop, witchHouse,
  trees, bushes, rocks, ferns, flowers, stones, props, vignettes: vignettes.map(({ kind, p, spot }) => ({ kind, p, name: spot })), spots, start,
};
writeFileSync('src/shared/layout.json', JSON.stringify(out));
console.log('layout ok', {
  trees: trees.length, round: trees.filter((t) => t.kind === 'round').length, pines: trees.filter((t) => t.kind === 'pine').length,
  far: trees.filter((t) => t.far).length, bushes: bushes.length, rocks: rocks.length, flowers: flowers.length, stones: stones.length,
  crossings: crossings.map((c) => c.kind + '@' + c.p), props: props.length, vignettes: vignettes.map((v) => v.kind + '@' + v.p), spotsInWater: spots.filter((s) => waterDist(...s.p) < 0.5).length,
});
