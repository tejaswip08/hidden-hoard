import { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../../shared/config';
import { LAYOUT, PET_SHOP, ROAMING_BOUNDS, underBuilding } from '../../shared/layout';
import outerRivers from '../../shared/outer_rivers.json';
import { PALM_SPOTS, World } from '../three/world';

const K = 4; // base map pixels per metre
const W = LAYOUT.world;
/** the map is drawn as a round land: the forest world plus the surrounding scenery out to this radius (m) */
const ROUND = Math.ceil(Math.hypot(W.x1, W.z1)) + 6;
const MW = 2 * ROUND * K, MH = MW;
const px = (x: number) => (x + ROUND) * K;
const pz = (z: number) => (z + ROUND) * K;

/** a tiny red-capped healing mushroom marker */
function drawMushroom(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  // soft green healing glow
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.5);
  glow.addColorStop(0, 'rgba(140, 255, 170, 0.55)'); glow.addColorStop(1, 'rgba(140, 255, 170, 0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1, r * 0.2); ctx.strokeStyle = '#2A1430';
  // stem
  ctx.beginPath(); ctx.moveTo(-r * 0.28, r * 0.05); ctx.quadraticCurveTo(-r * 0.32, r * 0.7, -r * 0.18, r * 0.75); ctx.lineTo(r * 0.18, r * 0.75); ctx.quadraticCurveTo(r * 0.32, r * 0.7, r * 0.28, r * 0.05); ctx.closePath();
  ctx.fillStyle = '#FFF1DC'; ctx.fill(); ctx.stroke();
  // domed cap with a gradient
  const cap = ctx.createLinearGradient(0, -r * 0.8, 0, r * 0.1);
  cap.addColorStop(0, '#FF6B7F'); cap.addColorStop(1, '#C8243D');
  ctx.beginPath(); ctx.moveTo(-r * 0.85, r * 0.1); ctx.bezierCurveTo(-r * 0.85, -r * 0.95, r * 0.85, -r * 0.95, r * 0.85, r * 0.1); ctx.closePath();
  ctx.fillStyle = cap; ctx.fill(); ctx.stroke();
  // spots and a shine
  ctx.fillStyle = '#FFFFFF';
  for (const [dx, dy, d] of [[-0.38, -0.22, 0.13], [0.12, -0.5, 0.11], [0.45, -0.12, 0.09]]) { ctx.beginPath(); ctx.arc(dx * r, dy * r, d * r, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** The two buildings, always shown above the fog so players can find them. */
const PLACES = [
  { key: 'house', label: 'Home', p: LAYOUT.house.p, fill: '#F0903A' },
  { key: 'shop', label: 'Gem Shop', p: LAYOUT.gemShop.p, fill: '#3D8FE0' },
  { key: 'pets', label: 'Pet Shop', p: PET_SHOP.p, fill: '#B36BE0' },
  { key: 'witch', label: 'Witch’s Hut ⚠', p: LAYOUT.witchHouse.p, fill: '#8E4FD6' },
] as const;

/** the playable area: a bright green outline, drawn over the fog (outside it is scenery you can't walk into) */
const drawPlayable = (g: CanvasRenderingContext2D, lw: number) => {
  const B = ROAMING_BOUNDS;
  g.save(); g.lineJoin = 'round';
  g.strokeStyle = 'rgba(20, 40, 20, 0.6)'; g.lineWidth = lw * 2;
  g.strokeRect(px(B.x0), pz(B.z0), (B.x1 - B.x0) * K, (B.z1 - B.z0) * K);
  g.strokeStyle = '#6BFF7A'; g.lineWidth = lw; g.setLineDash([lw * 2.6, lw * 1.7]);
  g.strokeRect(px(B.x0), pz(B.z0), (B.x1 - B.x0) * K, (B.z1 - B.z0) * K);
  g.restore();
};

/** circle badge with a glyph at (x, y) in the current transform; r = badge radius in px */
const drawBadge = (g: CanvasRenderingContext2D, x: number, y: number, r: number, key: 'house' | 'shop' | 'pets' | 'witch' | 'thieves', fill: string, spin = 0) => {
  const u = r / 2.3; // glyph unit
  g.save(); g.translate(x, y); g.rotate(spin);
  g.fillStyle = fill; g.strokeStyle = '#22183A'; g.lineWidth = r * 0.22;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#FFF7E6'; g.lineWidth = r * 0.14;
  if (key === 'house') { // triangle roof over a square
    g.beginPath(); g.moveTo(-1.3 * u, -0.1 * u); g.lineTo(0, -1.3 * u); g.lineTo(1.3 * u, -0.1 * u); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.rect(-0.85 * u, -0.1 * u, 1.7 * u, 1.25 * u); g.fill(); g.stroke();
  } else if (key === 'witch') { // pointed witch hat
    g.beginPath(); g.moveTo(-1.5 * u, 0.7 * u); g.lineTo(1.5 * u, 0.7 * u); g.lineTo(0.7 * u, 0.25 * u); g.lineTo(0.2 * u, -1.4 * u); g.lineTo(-0.6 * u, 0.25 * u); g.closePath(); g.fill(); g.stroke();
  } else if (key === 'pets') { // paw print: pad + four toes
    g.beginPath(); g.ellipse(0, 0.45 * u, 0.75 * u, 0.6 * u, 0, 0, Math.PI * 2); g.fill();
    for (const [tx, ty] of [[-1.0, -0.35], [-0.38, -0.95], [0.38, -0.95], [1.0, -0.35]]) { g.beginPath(); g.arc(tx * u, ty * u, 0.32 * u, 0, Math.PI * 2); g.fill(); }
  } else if (key === 'thieves') { // burglar's eye mask
    g.beginPath(); g.ellipse(0, 0, 1.45 * u, 0.62 * u, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = fill; for (const ex of [-0.62, 0.62]) { g.beginPath(); g.ellipse(ex * u, 0, 0.38 * u, 0.26 * u, 0, 0, Math.PI * 2); g.fill(); }
  } else { // diamond
    g.beginPath(); g.moveTo(0, -1.4 * u); g.lineTo(1.05 * u, 0); g.lineTo(0, 1.4 * u); g.lineTo(-1.05 * u, 0); g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
};

const drawHero = (g: CanvasRenderingContext2D, x: number, y: number, heading: number, a: number) => {
  g.save(); g.translate(x, y); g.rotate(Math.atan2(Math.cos(heading), Math.sin(heading)));
  g.beginPath(); g.moveTo(a * 1.2, 0); g.lineTo(-a * 0.8, a * 0.75); g.lineTo(-a * 0.35, 0); g.lineTo(-a * 0.8, -a * 0.75); g.closePath();
  g.fillStyle = '#FF6B6B'; g.strokeStyle = '#FFF1DC'; g.lineWidth = a * 0.45; g.fill(); g.stroke();
  g.restore();
};

/** Draw the whole world once, top-down, from the same layout the 3D scene is built from. */
const drawBase = () => {
  const c = document.createElement('canvas');
  c.width = MW; c.height = MH;
  const g = c.getContext('2d')!;
  // round land: everything outside the circle stays transparent (the dark map background)
  g.save();
  g.beginPath(); g.arc(px(0), pz(0), ROUND * K, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#A9BE3A';
  g.fillRect(0, 0, MW, MH);
  // the scenery forest beyond the walkable world: groves in the same colours as the 3D trees
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const GROVE = ['#D9A441', '#E58FB5', '#4E9A33', '#8E5BD0', '#3E8A3A', '#E3E6EA', '#2F6F3C', '#7DBB3C'];
  const inWorld = (x: number, z: number) => x > W.x0 && x < W.x1 && z > W.z0 && z < W.z1;
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() * 2 - 1) * ROUND, z = (rnd() * 2 - 1) * ROUND;
    if (inWorld(x, z) || Math.hypot(x, z) > ROUND) continue;
    const field = 0.5 + 0.5 * Math.sin(x * 0.045 + Math.sin(z * 0.03) * 2) * Math.cos(z * 0.05 - x * 0.012);
    if (rnd() > 0.35 + field * 0.65) continue; // groves and glades
    const zone = Math.floor((0.5 + 0.5 * Math.sin(x * 0.021 + z * 0.017 + Math.sin(z * 0.04))) * GROVE.length) % GROVE.length;
    g.fillStyle = rnd() < 0.75 ? GROVE[zone]! : GROVE[Math.floor(rnd() * GROVE.length)]!;
    g.beginPath(); g.arc(px(x), pz(z), (1.1 + rnd() * 1.1) * K, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#C6CC4A';
  for (const [x, z, r] of LAYOUT.clearings) { g.beginPath(); g.arc(px(x), pz(z), r * K, 0, Math.PI * 2); g.fill(); }
  const line = (pts: [number, number, number][], color: string, extra = 0) => {
    g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      g.lineWidth = (pts[i][2] + extra) * K;
      g.beginPath(); g.moveTo(px(pts[i - 1][0]), pz(pts[i - 1][1])); g.lineTo(px(pts[i][0]), pz(pts[i][1])); g.stroke();
    }
  };
  const rivers = [...LAYOUT.rivers, ...(outerRivers as [number, number, number][][])];
  for (const r of rivers) line(r, '#C99A5C', 1.2);   // banks
  for (const r of rivers) line(r, '#2CC8DE');
  for (const p of LAYOUT.paths) line(p, '#E2C489');
  for (const c2 of LAYOUT.crossings) {
    g.save(); g.translate(px(c2.p[0]), pz(c2.p[1])); g.rotate(-c2.angle);
    g.fillStyle = c2.kind === 'bridge' ? '#8A5A2E' : '#D9D3C4';
    g.fillRect(-1.2 * K, -c2.length / 2 * K, 2.4 * K, c2.length * K);
    g.restore();
  }
  LAYOUT.trees.forEach((t, i) => {
    if (underBuilding(...t.p)) return;
    g.fillStyle = t.kind === 'pine' ? '#2F6F3C' : PALM_SPOTS.has(i) ? '#3E8A3A' : (t.c ?? '#4E9A33');
    g.beginPath(); g.arc(px(t.p[0]), pz(t.p[1]), 1.15 * t.s * K, 0, Math.PI * 2); g.fill();
  });
  g.fillStyle = '#8D8A84';
  for (const r of LAYOUT.rocks) { g.beginPath(); g.arc(px(r.p[0]), pz(r.p[1]), 0.5 * r.s * K, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#6B4A2E';
  for (const pr of LAYOUT.props) if (pr.col) { g.beginPath(); g.arc(px(pr.p[0]), pz(pr.p[1]), Math.max(0.5, pr.col) * K, 0, Math.PI * 2); g.fill(); }
  // landmarks and discovery areas as small icons
  for (const l of LAYOUT.landmarks) {
    g.fillStyle = l.kind === 'temple' ? '#F2B632' : l.kind === 'hut' ? '#C0502E' : '#B9B3A6';
    g.strokeStyle = '#22183A'; g.lineWidth = 2;
    g.beginPath(); g.arc(px(l.p[0]), pz(l.p[1]), 2.6 * K, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  // (no gold dots for discovery areas: gold dots on the map mean loot, shown only with a Gold Sense potion)
  g.restore();
  // soft rim on the round land
  g.strokeStyle = 'rgba(255, 241, 220, 0.35)'; g.lineWidth = 1.2 * K;
  g.beginPath(); g.arc(px(0), pz(0), ROUND * K - 0.6 * K, 0, Math.PI * 2); g.stroke();
  return c;
};

/** Top-right minimap: the real world, rotated like the camera, with fog-of-war over unexplored land. */
export const Minimap = ({ world, visible }: { world: React.RefObject<World | null>; visible: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [big, setBig] = useState(false);
  const state = useRef<{ base: HTMLCanvasElement; fog: HTMLCanvasElement } | null>(null);

  useEffect(() => {
    const base = drawBase();
    const fog = document.createElement('canvas');
    fog.width = MW; fog.height = MH;
    const fg = fog.getContext('2d')!;
    if (CONFIG.minimap.fog) {
      const B = ROAMING_BOUNDS;
      fg.fillStyle = 'rgba(27,31,59,0.88)'; fg.fillRect(px(B.x0), pz(B.z0), (B.x1 - B.x0) * K, (B.z1 - B.z0) * K);
    }
    state.current = { base, fog };
  }, []);

  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    const { size, radius, revealRadius } = CONFIG.minimap;
    const cv = ref.current!;
    const dpr = Math.min(window.devicePixelRatio, 2);
    cv.width = cv.height = size * dpr;
    const ctx = cv.getContext('2d')!;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const pose = world.current?.heroPose();
      const st = state.current;
      if (!pose || !st) return;
      // reveal explored land
      if (CONFIG.minimap.fog) {
        const fg = st.fog.getContext('2d')!;
        fg.globalCompositeOperation = 'destination-out';
        const gr = fg.createRadialGradient(px(pose.x), pz(pose.z), revealRadius * K * 0.6, px(pose.x), pz(pose.z), revealRadius * K);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        fg.fillStyle = gr;
        fg.beginPath(); fg.arc(px(pose.x), pz(pose.z), revealRadius * K, 0, Math.PI * 2); fg.fill();
        fg.globalCompositeOperation = 'source-over';
      }
      const s = (size * dpr) / 2 / (radius * K); // screen px per base px
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.save();
      ctx.beginPath(); ctx.arc(cv.width / 2, cv.height / 2, cv.width / 2, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#1B1F3B'; ctx.fillRect(0, 0, cv.width, cv.height);
      // world -> screen: centre on the hero, rotate so 'up' matches the camera's view
      ctx.translate(cv.width / 2, cv.height / 2);
      ctx.rotate(World.CAM_YAW);
      ctx.scale(s, s);
      ctx.translate(-px(pose.x), -pz(pose.z));
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(st.base, 0, 0);
      if (CONFIG.minimap.fog) ctx.drawImage(st.fog, 0, 0);
      drawPlayable(ctx, 1.1 * K);
      // today's 8 dig spots: identical X marks (no hint which one holds the treasure); dug ones fade
      for (const d of world.current?.digSpots() ?? []) {
        const x = px(d.x), y = pz(d.z), r = 2.6 * K;
        ctx.globalAlpha = d.dug ? 0.35 : 1;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#FFC94D'; ctx.fill();
        ctx.lineWidth = 0.6 * K; ctx.strokeStyle = '#4A2E00'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - r * 0.5, y - r * 0.5); ctx.lineTo(x + r * 0.5, y + r * 0.5); ctx.moveTo(x + r * 0.5, y - r * 0.5); ctx.lineTo(x - r * 0.5, y + r * 0.5);
        ctx.lineWidth = 0.55 * K; ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // home and shop: at their spot when in range, otherwise pinned to the rim, pointing the way
      const rim = radius * K - 12 * dpr / s;
      for (const pl of PLACES) {
        let dx = px(pl.p[0]) - px(pose.x), dz = pz(pl.p[1]) - pz(pose.z);
        const d = Math.hypot(dx, dz);
        if (d > rim) { dx *= rim / d; dz *= rim / d; }
        drawBadge(ctx, px(pose.x) + dx, pz(pose.z) + dz, 10 * dpr / s, pl.key, pl.fill, -World.CAM_YAW);
      }
      // healing mushrooms still in the forest
      for (const [mx, mz] of world.current?.mushroomPositions() ?? []) drawMushroom(ctx, px(mx), pz(mz), 3.4 * K, -World.CAM_YAW);
      // Gold Sense potion: every remaining coin/jewel shows as a gold dot
      const wnow = world.current;
      if (wnow?.effect && wnow.effect.potion === 'goldsense' && performance.now() < wnow.effect.until) {
        ctx.fillStyle = '#FFD86B'; ctx.strokeStyle = '#3A2400'; ctx.lineWidth = 0.6 * K;
        for (const [lx, lz] of wnow.lootPositions()) { ctx.beginPath(); ctx.arc(px(lx), pz(lz), 1.3 * K, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      }
      // danger zone around the witch's hut: a pulsing red ring; the witch herself while she hunts
      const wi = world.current?.witchInfo();
      if (wi) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
        ctx.save();
        ctx.beginPath(); ctx.arc(px(wi.home[0]), pz(wi.home[1]), 13 * K, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(220, 40, 70, ${0.12 + 0.1 * pulse})`; ctx.fill();
        ctx.lineWidth = 1.2 * K; ctx.strokeStyle = `rgba(255, 80, 100, ${0.55 + 0.35 * pulse})`; ctx.setLineDash([2 * K, 1.5 * K]); ctx.stroke();
        ctx.restore();
        if (wi.chasing) {
          ctx.beginPath(); ctx.arc(px(wi.x), pz(wi.z), (1.6 + pulse * 0.8) * K, 0, Math.PI * 2);
          ctx.fillStyle = '#FF3B5C'; ctx.strokeStyle = '#FFF1DC'; ctx.lineWidth = 0.8 * K; ctx.fill(); ctx.stroke();
        }
      }
      drawHero(ctx, px(pose.x), pz(pose.z), pose.heading, 2.6 * K);
      ctx.restore();
      // north marker on the rim (world -z), rotated with the map
      const nAng = World.CAM_YAW - Math.PI / 2; // direction of -z after rotation, in canvas angle terms
      const r0 = cv.width / 2 - 9 * dpr;
      ctx.fillStyle = '#FFF1DC'; ctx.font = `700 ${10 * dpr}px Fredoka, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('N', cv.width / 2 + Math.cos(nAng) * r0, cv.height / 2 + Math.sin(nAng) * r0);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [visible, world]);

  return (
    <>
      <canvas ref={ref} className={`minimap ${visible ? '' : 'hidden'}`} style={{ width: CONFIG.minimap.size, height: CONFIG.minimap.size }}
        aria-label="Minimap: tap to open the full map" role="button" onClick={() => setBig(true)} />
      {big && visible && state.current && <BigMap world={world} st={state.current} onClose={() => setBig(false)} />}
    </>
  );
};

/** Full-world map dialog: same rotation as the camera, explored fog, hero, Home and Gem Shop labelled. */
const BigMap = ({ world, st, onClose }: { world: React.RefObject<World | null>; st: { base: HTMLCanvasElement; fog: HTMLCanvasElement }; onClose: () => void }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const dpr = Math.min(window.devicePixelRatio, 2);
    const css = cv.getBoundingClientRect().width;
    cv.width = cv.height = css * dpr;
    const ctx = cv.getContext('2d')!;
    const yaw = World.CAM_YAW;
    const fit = cv.width / MW; // the round land fits the square at any rotation
    const toScreen = (x: number, z: number) => {
      const bx = px(x) - MW / 2, bz = pz(z) - MH / 2, co = Math.cos(yaw), si = Math.sin(yaw);
      return [cv.width / 2 + (bx * co - bz * si) * fit, cv.height / 2 + (bx * si + bz * co) * fit] as const;
    };
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#1B1F3B'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.save();
      ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(yaw); ctx.scale(fit, fit); ctx.translate(-MW / 2, -MH / 2);
      ctx.drawImage(st.base, 0, 0);
      if (CONFIG.minimap.fog) ctx.drawImage(st.fog, 0, 0);
      drawPlayable(ctx, 2.2 / fit * dpr);
      ctx.restore();
      // today's dig spots, all identical (no hint which one holds the treasure); dug ones fade
      for (const d of world.current?.digSpots() ?? []) {
        const [x, y] = toScreen(d.x, d.z), q = 6.5 * dpr;
        ctx.globalAlpha = d.dug ? 0.35 : 1;
        ctx.beginPath(); ctx.arc(x, y, q, 0, Math.PI * 2); ctx.fillStyle = '#FFC94D'; ctx.fill();
        ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#4A2E00'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - q * 0.45, y - q * 0.45); ctx.lineTo(x + q * 0.45, y + q * 0.45); ctx.moveTo(x + q * 0.45, y - q * 0.45); ctx.lineTo(x - q * 0.45, y + q * 0.45);
        ctx.stroke(); ctx.globalAlpha = 1;
      }
      for (const [mx, mz] of world.current?.mushroomPositions() ?? []) { const [x, y] = toScreen(mx, mz); drawMushroom(ctx, x, y, 8 * dpr); }
      const r = 13 * dpr;
      ctx.font = `700 ${13 * dpr}px Fredoka, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (const pl of PLACES) {
        const [x, y] = toScreen(pl.p[0], pl.p[1]);
        drawBadge(ctx, x, y, r, pl.key, pl.fill);
        ctx.lineWidth = 4 * dpr; ctx.strokeStyle = '#22183A'; ctx.fillStyle = '#FFF7E6';
        ctx.strokeText(pl.label, x, y + r + 3 * dpr); ctx.fillText(pl.label, x, y + r + 3 * dpr);
      }
      const pose = world.current?.heroPose();
      if (pose) { const [x, y] = toScreen(pose.x, pose.z); ctx.save(); ctx.translate(x, y); ctx.rotate(yaw); drawHero(ctx, 0, 0, pose.heading, 9 * dpr); ctx.restore(); }
      const nAng = yaw - Math.PI / 2, r0 = cv.width / 2 - 16 * dpr;
      ctx.textBaseline = 'middle'; ctx.font = `700 ${15 * dpr}px Fredoka, sans-serif`; ctx.fillStyle = '#FFF1DC';
      ctx.fillText('N', cv.width / 2 + Math.cos(nAng) * r0, cv.height / 2 + Math.sin(nAng) * r0);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [world, st]);
  return (
    <div className="bigmap-shade" onClick={onClose}>
      <section className="bigmap" role="dialog" aria-label="World map" onClick={(e) => e.stopPropagation()}>
        <h2>Map</h2>
        <canvas ref={ref} className="bigmap-canvas" />
        <div className="bigmap-legend"><span className="dot home" />Home <span className="dot shop" />Gem Shop <span className="dot witch" />Witch (danger!) <span className="dot you" />You <span className="dot dig" />Dig spot <span className="dot mush" />Healing mushroom <span className="dot play" />Playable area</div>
        <button className="btn primary big" onClick={onClose}>Close</button>
      </section>
    </div>
  );
};
