/**
 * The world beyond the map edge: the playable forest is the top of a floating island in a sea of
 * clouds. Purely decorative: no collision, gameplay or layout data changes, and the walkable area
 * (LAYOUT.play + the roaming margin) is untouched. The coast comes from shared/island.ts.
 *
 *  - terrain / river water beyond the organic coast are clipped in their shaders (clipToCoast)
 *  - a grassy rim fills the gap between the rectangular terrain mesh and headlands past it
 *  - layered rock cliffs hang below the coast, with roots and vines, tapering to a rocky point
 *  - rivers pour off the edge as waterfalls into mist
 *  - a gradient sky dome, a sea of clouds far below, drifting cloud banks, and distant floating
 *    islands (some with waterfalls, two joined by rope bridges, a few tall rock spires)
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSETS } from '../assets';
import { LAYOUT } from '../../shared/layout';
import { ISLAND_RADII, ISLAND_SAMPLES, RIVER_EXITS, islandRadiusAt } from '../../shared/island';
import type { Sky } from './daycycle';

const TAU = Math.PI * 2;
const W = LAYOUT.world;
const WATER_Y = -0.34;

// ---------------------------------------------------------------- coast clip (shared texture)
const coastTex = (() => {
  const t = new THREE.DataTexture(new Float32Array(ISLAND_RADII), ISLAND_SAMPLES, 1, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
})();
const CLIP_GLSL = /* glsl */ `
  uniform sampler2D uCoast;
  bool outsideCoast(vec3 w) {
    float f = fract(atan(w.z, w.x) / 6.28318531) * ${ISLAND_SAMPLES.toFixed(1)};
    int i = int(floor(f));
    float r = mix(texelFetch(uCoast, ivec2(i % ${ISLAND_SAMPLES}, 0), 0).r, texelFetch(uCoast, ivec2((i + 1) % ${ISLAND_SAMPLES}, 0), 0).r, fract(f));
    return length(w.xz) > r + 0.04;
  }
`;
/** discard every fragment past the organic coast (terrain, river water) */
export const clipToCoast = (mat: THREE.Material) => {
  if (mat instanceof THREE.ShaderMaterial) {
    // our river shader already carries a world-position varying
    mat.uniforms.uCoast = { value: coastTex };
    mat.fragmentShader = mat.fragmentShader.replace('void main() {', `${CLIP_GLSL}\nvoid main() {\n  if (outsideCoast(vWorld)) discard;`);
    mat.needsUpdate = true;
    return;
  }
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uCoast = { value: coastTex };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vIslW;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vIslW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vIslW;\n${CLIP_GLSL}\nvoid main() {\n  if (outsideCoast(vIslW)) discard;`);
  };
  mat.customProgramCacheKey = () => 'coastclip';
  mat.needsUpdate = true;
};

// ---------------------------------------------------------------- helpers
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** smooth value noise in 1D around a loop (for coast-angle variation) */
const loopNoise = (a: number, freq: number, seed: number) => {
  const f = (a / TAU) * freq, i = Math.floor(f), k = f - i, s = k * k * (3 - 2 * k);
  return hash2(((i % freq) + freq) % freq, seed) * (1 - s) + hash2((((i + 1) % freq) + freq) % freq, seed) * s;
};
const C = (h: string) => new THREE.Color(h);
const GRASS = C('#6E9440');

/** distant objects: a hand-rolled aerial haze instead of the scene fog (which would hide them) */
const haze = { uHaze: { value: new THREE.Color('#BFE4EE') }, uHazeNear: { value: 50 }, uHazeFar: { value: 420 }, uHazeMax: { value: 0.72 } };
/** lift: fraction of the albedo added as self-light, so faces turned away from the sun don't go muddy */
const hazy = <M extends THREE.MeshStandardMaterial>(m: M, lift = 0): M => {
  m.fog = false;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, haze);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 uHaze; uniform float uHazeNear, uHazeFar, uHazeMax;\nvoid main() {')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${lift.toFixed(3)};`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, uHazeMax * smoothstep(uHazeNear, uHazeFar, length(vViewPosition)));');
  };
  m.customProgramCacheKey = () => 'islandhaze' + lift;
  return m;
};

/** soft lumpy cloud puff texture */
const puffTexture = (() => {
  let tex: THREE.CanvasTexture | null = null;
  return () => {
    if (tex) return tex;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!, r = rng(91);
    for (let i = 0; i < 14; i++) {
      const x = 30 + r() * 68, y = 44 + r() * 44, rad = 18 + r() * 26;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(255,255,255,0.8)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
    tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
})();


/** many camera-facing cloud puffs in ONE draw call (sprites would cost a draw each) */
class Billboards {
  readonly mesh: THREE.InstancedMesh;
  readonly uniforms = { map: { value: null as THREE.Texture | null }, uColor: { value: new THREE.Color('#FFFFFF') }, uOpacity: { value: 1 } };
  private n = 0;
  private m = new THREE.Matrix4();
  constructor(max: number, opacity: number) {
    this.uniforms.map.value = puffTexture(); this.uniforms.uOpacity.value = opacity;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.uniforms,
      vertexShader: /* glsl */ `varying vec2 vUv; void main() {
        vUv = uv;
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        c.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        gl_Position = projectionMatrix * c; }`,
      fragmentShader: /* glsl */ `uniform sampler2D map; uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
        void main() { vec4 t = texture2D(map, vUv); gl_FragColor = vec4(uColor * t.rgb, t.a * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), max);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
  }
  add(x: number, y: number, z: number, sx: number, sy: number) { const i = this.n++; this.mesh.count = this.n; this.set(i, x, y, z, sx, sy); return i; }
  set(i: number, x: number, y: number, z: number, sx: number, sy: number) {
    this.m.makeScale(sx, sy, 1).setPosition(x, y, z); this.mesh.setMatrixAt(i, this.m); this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- waterfalls
const fallMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color('#EAF7FF') }, uNight: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uNight; uniform vec3 uTint; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      float s = n(vec2(vUv.x * 14.0, vUv.y * 9.0 - uTime * 2.6)) * 0.6 + n(vec2(vUv.x * 30.0, vUv.y * 22.0 - uTime * 4.2)) * 0.4;
      float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
      float a = edge * (0.55 + 0.45 * s) * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.03, vUv.y);
      vec3 col = mix(vec3(0.55, 0.75, 0.9), uTint, 0.55 + 0.45 * s);
      col *= mix(1.0, 0.45, uNight);
      gl_FragColor = vec4(col, a * 0.92);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
/** a curved ribbon from the lip (x,y,z) falling outwards along (dx,dz) */
const fallGeometry = (x: number, y: number, z: number, dx: number, dz: number, width: number, drop: number, out = 1) => {
  const segs = 28, px = -dz, pz = dx, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, d = t * drop, o = out * (0.9 * Math.sqrt(d) + d * 0.08) + 0.3;
    const wv = width * (1 + t * 0.6);
    for (const s of [-0.5, 0.5]) {
      pos.push(x + dx * o + px * wv * s, y - d, z + dz * o + pz * wv * s);
      uv.push(s + 0.5, t);
    }
    if (j < segs) { const k = j * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
};

// ---------------------------------------------------------------- main builder
export type SkyWorld = { group: THREE.Group; update(dt: number, t: number): void; setSky(S: Sky): void };

export function buildSkyWorld(terrain: GLTF, props: GLTF, island: GLTF, heightAt: (x: number, z: number) => number): SkyWorld {
  const group = new THREE.Group(); group.name = 'Sky island world';
  const r = rng(5501);
  const falls: THREE.ShaderMaterial[] = [];
  const drifting: { i: number; a: number; rad: number; y: number; sx: number; sy: number; speed: number; bob: number }[] = [];
  const bobbing: { o: THREE.Object3D; y: number; ph: number; amp: number }[] = [];

  // ---- terrain edge colours (so the rim continues the painted ground seamlessly)
  terrain.scene.updateMatrixWorld(true);
  const edgeCols: { x: number; z: number; c: THREE.Color }[] = [];
  const v = new THREE.Vector3();
  terrain.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name.startsWith('water')) return;
    const p = m.geometry.attributes.position, c = m.geometry.attributes.color;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      if (Math.min(W.x1 - Math.abs(v.x), W.z1 - Math.abs(v.z)) > 0.3) continue;
      edgeCols.push({ x: v.x, z: v.z, c: c ? new THREE.Color().fromBufferAttribute(c, i) : GRASS.clone() });
    }
  });
  const edgeCol = (x: number, z: number) => {
    let best = GRASS, d = Infinity;
    for (const e of edgeCols) { const q = (e.x - x) ** 2 + (e.z - z) ** 2; if (q < d) { d = q; best = e.c; } }
    return best;
  };
  const rectRay = (c: number, s: number) => Math.min((W.x1 - 0.02) / Math.max(1e-6, Math.abs(c)), (W.z1 - 0.02) / Math.max(1e-6, Math.abs(s)));
  /** ground height anywhere on the island: the real heightfield inside the terrain, a gentle rim past it */
  const groundAt = (x: number, z: number) => {
    if (Math.abs(x) <= W.x1 && Math.abs(z) <= W.z1) return heightAt(x, z);
    const a = Math.atan2(z, x), c = Math.cos(a), s = Math.sin(a), rr = rectRay(c, s), R = islandRadiusAt(a);
    const t = THREE.MathUtils.clamp((Math.hypot(x, z) - rr) / Math.max(0.5, R - rr), 0, 1);
    const h0 = heightAt(c * rr, s * rr);
    return h0 + Math.sin(t * Math.PI) * (0.5 + 0.6 * loopNoise(a, 13, 4)) - t * t * 0.35;
  };

  // ---- grassy rim between the rectangular terrain and headlands beyond it
  {
    const n = ISLAND_SAMPLES, steps = 6, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a), rr = rectRay(c, s) - 0.35, R = ISLAND_RADII[i]!;
      const e = edgeCol(c * rr, s * rr);
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, rad = rr + (Math.max(R, rr) - rr) * t, x = c * rad, z = s * rad;
        pos.push(x, (j === 0 ? heightAt(x, z) : groundAt(x, z)) - 0.03, z);
        const cc = e.clone().lerp(GRASS, t * 0.55).multiplyScalar(0.93 + 0.1 * hash2(i, j));
        col.push(cc.r, cc.g, cc.b);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < steps; j++) {
      const a = i * (steps + 1) + j, b = ((i + 1) % n) * (steps + 1) + j;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const rim = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }));
    clipToCoast(rim.material);
    rim.name = 'Island rim'; rim.receiveShadow = true;
    group.add(rim);
  }

  // ---- the main island's underside, roots and waterfalls: modelled in Blender
  //      (tools/blender/build_sky_island.py), fitted to this exact coast
  const colorOf = (g: THREE.BufferGeometry) => { if (g.attributes.color_1 && !g.attributes.color) { g.setAttribute('color', g.attributes.color_1); g.deleteAttribute('color_1'); } return g; };
  const part = (n: string) => island.scene.getObjectByName(n) as THREE.Mesh | undefined;
  const rockMat = hazy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 }), 0.28);
  const body = part('island_body');
  if (body) {
    const g = colorOf(body.geometry), pos = g.attributes.position as THREE.BufferAttribute, col = g.attributes.color as THREE.BufferAttribute | undefined;
    // the grass lip takes the exact colour of the ground it meets, so the edge has no seam
    if (col) for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x), R = islandRadiusAt(a);
      const top = groundAt(Math.cos(a) * R, Math.sin(a) * R);
      if (y < top - 0.45 || Math.hypot(x, z) < R - 2.5) continue;
      const e = edgeCol(THREE.MathUtils.clamp(x, -W.x1, W.x1), THREE.MathUtils.clamp(z, -W.z1, W.z1));
      const k = THREE.MathUtils.smoothstep(y, top - 0.45, top - 0.1);
      col.setXYZ(i, THREE.MathUtils.lerp(col.getX(i), e.r, k), THREE.MathUtils.lerp(col.getY(i), e.g, k), THREE.MathUtils.lerp(col.getZ(i), e.b, k));
    }
    const m = new THREE.Mesh(g, rockMat); m.name = 'Island cliffs'; m.receiveShadow = true;
    group.add(m);
  }
  const foliage = part('island_foliage');
  if (foliage) { const m = new THREE.Mesh(colorOf(foliage.geometry), hazy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 0.22)); m.name = 'Roots and vines'; group.add(m); }

  // waterfalls: sheets cascading down each erosion channel, then falling free into the clouds
  const fallMat = fallMaterial(); falls.push(fallMat);
  const mist = new Billboards(RIVER_EXITS.length * 7, 0.5); mist.mesh.renderOrder = 4; mist.mesh.name = 'Waterfall mist'; group.add(mist.mesh);
  RIVER_EXITS.forEach((ex, wi) => {
    const sheet = part(`waterfall_${wi}`);
    if (sheet) { const f = new THREE.Mesh(sheet.geometry, fallMat); f.renderOrder = 3; f.name = 'Waterfall'; group.add(f); }
    const R = islandRadiusAt(ex.angle), x = Math.cos(ex.angle) * R, z = Math.sin(ex.angle) * R, ox = Math.cos(ex.angle), oz = Math.sin(ex.angle);
    // white spray on the lip, splash where the cascade leaves the rock, mist lower down
    mist.add(x + ox * 0.4, WATER_Y + 0.2, z + oz * 0.4, ex.w * 1.3, ex.w * 0.8);
    for (let k = 1; k < 5; k++) { const d = 24 + k * 8, sz = 4 + k * 1.6; mist.add(x + ox * (2.5 + k * 0.4), WATER_Y - d, z + oz * (2.5 + k * 0.4), sz, sz); }
  });

  // ---- sky dome
  const skyUniforms = {
    uTop: { value: new THREE.Color('#6FB4E8') }, uHorizon: { value: new THREE.Color('#BFE4EE') }, uBelow: { value: new THREE.Color('#E8F2F8') },
    uSunDir: { value: new THREE.Vector3(-0.4, 0.6, 0.3).normalize() }, uSunCol: { value: new THREE.Color('#FFE9C0') }, uNight: { value: 0 },
  };
  {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(440, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uBelow, uSunDir, uSunCol; uniform float uNight; varying vec3 vDir;
        float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = d.y > 0.0 ? mix(uHorizon, uTop, pow(clamp(d.y, 0.0, 1.0), 0.55)) : mix(uHorizon, uBelow, smoothstep(0.0, -0.25, d.y));
          float sun = max(dot(d, uSunDir), 0.0);
          col += uSunCol * (pow(sun, 8.0) * 0.25 + pow(sun, 200.0) * 0.6) * (1.0 - uNight);
          // a scatter of stars at night
          float st = step(0.9975, h(floor(d * 300.0))) * smoothstep(0.05, 0.4, d.y) * uNight;
          col += vec3(st);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    dome.name = 'Sky dome'; dome.renderOrder = -10; dome.frustumCulled = false;
    group.add(dome);
  }

  // ---- the sea of clouds far below
  const seaUniforms = { uTime: { value: 0 }, uLight: { value: new THREE.Color('#FFFFFF') }, uShade: { value: new THREE.Color('#AFC3DA') }, uHorizon: skyUniforms.uHorizon };
  {
    const sea = new THREE.Mesh(new THREE.CircleGeometry(430, 72), new THREE.ShaderMaterial({
      fog: false, uniforms: seaUniforms,
      vertexShader: /* glsl */ `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uLight, uShade, uHorizon; varying vec3 vW;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
        void main() {
          vec2 p = vW.xz * 0.018 + vec2(uTime * 0.006, uTime * 0.003);
          float c = fbm(p), c2 = fbm(p * 2.4 + vec2(-uTime * 0.01, 0.0));
          float lit = smoothstep(0.38, 0.68, c * 0.7 + c2 * 0.3);
          vec3 col = mix(uShade, uLight, lit);
          float dist = length(vW.xz - cameraPosition.xz);
          col = mix(col, uHorizon, smoothstep(200.0, 430.0, dist) * 0.8);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = -58; sea.name = 'Sea of clouds';
    group.add(sea);
  }

  // ---- cloud banks: around the cliffs (drifting) and wisps far out
  const clouds = new Billboards(90 + 14 * 3, 0.72); clouds.mesh.name = 'Cloud banks'; group.add(clouds.mesh);
  for (let k = 0; k < 90; k++) {
    const a = r() * TAU, low = r() < 0.7;
    const rad = islandRadiusAt(a) + (low ? -10 + r() * 28 : 18 + r() * 60), y = low ? -24 - r() * 32 : -6 - r() * 14;
    const sz = low ? 14 + r() * 22 : 10 + r() * 16;
    const i = clouds.add(Math.cos(a) * rad, y, Math.sin(a) * rad, sz * 1.6, sz);
    drifting.push({ i, a, rad, y, sx: sz * 1.6, sy: sz, speed: (0.002 + r() * 0.004) * (r() < 0.5 ? 1 : -1), bob: r() * TAU });
  }

  // ---- distant floating islands, spires, waterfalls, rope bridges
  const distFallMat = fallMaterial(); falls.push(distFallMat);
  const pineSrc = props.scene.getObjectByName(ASSETS.propMeshes.pines[0]!) as THREE.Mesh | undefined;
  const pineMat = pineSrc ? hazy((pineSrc.material as THREE.MeshStandardMaterial).clone()) : null;
  if (pineMat && pineSrc) { pineMat.vertexColors = !!pineSrc.geometry.attributes.color; pineMat.transparent = false; pineMat.opacity = 1; }
  type Isle = { x: number; y: number; z: number; size: number; spire?: boolean; fall?: boolean; trees?: number; bob?: boolean };
  // the gameplay camera looks towards -x/-z (top of the screen), so most islands sit that way
  const fwd = Math.atan2(-Math.cos(0.62), -Math.sin(0.62));
  const isles: Isle[] = [];
  const at = (a: number, d: number, y: number, size: number, extra: Partial<Isle> = {}): Isle => ({ x: Math.cos(a) * d, z: Math.sin(a) * d, y, size, ...extra });
  isles.push(
    at(fwd - 0.25, 112, -16, 13, { fall: true, trees: 9, bob: true }),
    at(fwd + 0.38, 128, -6, 9, { trees: 6 }),
    at(fwd + 0.6, 150, -10, 10, { trees: 7, fall: true }),          // bridged to the one before
    at(fwd - 0.75, 140, -26, 16, { trees: 12, fall: true, bob: true }),
    at(fwd - 1.15, 105, -34, 7, { trees: 3, bob: true }),
    at(fwd + 1.2, 118, -30, 11, { trees: 7, fall: true, bob: true }),
    at(fwd + 0.05, 230, 6, 26, { spire: true, trees: 10 }),
    at(fwd - 0.5, 260, 0, 30, { spire: true, trees: 12, fall: true }),
    at(fwd + 0.85, 245, -4, 22, { spire: true, trees: 8 }),
    at(fwd + Math.PI - 0.4, 125, -22, 12, { trees: 8, fall: true, bob: true }),
    at(fwd + Math.PI + 0.5, 140, -14, 10, { trees: 6 }),
    at(fwd + Math.PI + 0.75, 168, -18, 8, { trees: 5 }),               // bridged to the one before
    at(fwd + Math.PI / 2 + 0.3, 135, -28, 9, { trees: 5, bob: true }),
    at(fwd - Math.PI / 2 - 0.2, 150, -24, 11, { trees: 7, fall: true, bob: true }),
  );
  const tops: { x: number; y: number; z: number; R: (a: number) => number }[] = [];
  isles.forEach((isl, idx) => {
    const holder = new THREE.Group(); holder.position.set(isl.x, isl.y, isl.z);
    const sz = isl.size;
    // one of three Blender-sculpted variants (unit ~10 m radius), scaled and turned
    const src = part(isl.spire ? 'isle_spire' : idx % 2 ? 'isle_b' : 'isle_a');
    if (!src) return;
    const mesh = new THREE.Mesh(colorOf(src.geometry), rockMat); mesh.name = 'Floating island';
    mesh.scale.setScalar(sz / 10); mesh.rotation.y = idx * 1.7;
    holder.add(mesh);
    holder.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), hit = new THREE.Vector3();
    /** ground height on top of this island (local), by casting down onto the sculpt */
    const topY = (x: number, z: number) => {
      ray.set(hit.set(isl.x + x, isl.y + 80, isl.z + z), down);
      const h = ray.intersectObject(mesh, false)[0];
      return h ? h.point.y - isl.y : 0;
    };
    const radius = (_a: number) => sz * 0.78;
    // trees on top
    if (pineSrc && pineMat && isl.trees) {
      const inst = new THREE.InstancedMesh(pineSrc.geometry, pineMat, isl.trees);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
      pineSrc.updateMatrix();
      for (let k = 0; k < isl.trees; k++) {
        const a = r() * TAU, f = isl.spire ? 0.05 + r() * 0.2 : 0.15 + r() * 0.6, R = radius(a) * f, x = Math.cos(a) * R, z = Math.sin(a) * R;
        p.set(x, topY(x, z) - 0.1, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * TAU); sc.setScalar(0.7 + r() * 0.8 + sz * 0.02);
        inst.setMatrixAt(k, m.compose(p, q, sc).multiply(pineSrc.matrix));
      }
      holder.add(inst);
    }
    // a little waterfall spilling over the edge
    if (isl.fall) {
      const ta = Math.atan2(-isl.z, -isl.x) + (r() - 0.5) * 1.4;
      const R = radius(ta) - 0.2, x = Math.cos(ta) * R, z = Math.sin(ta) * R;
      const f = new THREE.Mesh(fallGeometry(x, topY(x, z) - 0.05, z, Math.cos(ta), Math.sin(ta), sz * 0.16, sz * 2.4, 0.6), distFallMat);
      f.renderOrder = 3; holder.add(f);
    }
    // cloud wisps hugging the underside
    for (let k = 0; k < 3; k++) {
      const a = r() * TAU;
      clouds.add(isl.x + Math.cos(a) * sz * 0.9, isl.y - sz * (0.4 + r() * 0.9), isl.z + Math.sin(a) * sz * 0.9, sz * 2.4, sz * 1.3);
    }
    group.add(holder);
    if (isl.bob) bobbing.push({ o: holder, y: isl.y, ph: r() * TAU, amp: 0.5 + r() * 0.6 });
    tops.push({ x: isl.x, y: isl.y, z: isl.z, R: (a) => radius(a) });
  });

  // rope bridges between two pairs of islands (neither end bobs)
  const plankMat = hazy(new THREE.MeshStandardMaterial({ color: '#8A6640', roughness: 0.95 }));
  const ropeMat = hazy(new THREE.MeshStandardMaterial({ color: '#C9AE7C', roughness: 1 }));
  const bridge = (ia: number, ib: number) => {
    const A = tops[ia]!, B = tops[ib]!, dirA = Math.atan2(B.z - A.z, B.x - A.x), dirB = dirA + Math.PI;
    const pa = new THREE.Vector3(A.x + Math.cos(dirA) * A.R(dirA) * 0.92, A.y + 0.3, A.z + Math.sin(dirA) * A.R(dirA) * 0.92);
    const pb = new THREE.Vector3(B.x + Math.cos(dirB) * B.R(dirB) * 0.92, B.y + 0.3, B.z + Math.sin(dirB) * B.R(dirB) * 0.92);
    const len = pa.distanceTo(pb), sag = len * 0.12, pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) { const t = k / 24; pts.push(pa.clone().lerp(pb, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * sag, 0))); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const count = Math.floor(len / 0.55), planks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.07, 1.5), plankMat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
    const tan = new THREE.Vector3();
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count, p = curve.getPoint(t); curve.getTangent(t, tan);
      side.crossVectors(up, tan).normalize();
      m.makeBasis(tan, up.clone().crossVectors(tan, side).negate().normalize(), side).setPosition(p);
      q.setFromRotationMatrix(m);
      planks.setMatrixAt(k, m.compose(p, q, new THREE.Vector3(1, 1, 1)));
    }
    group.add(planks);
    side.set(-(pb.z - pa.z), 0, pb.x - pa.x).normalize();
    for (const sgn of [-0.72, 0.72]) for (const hgt of [0.05, 0.95]) {
      const rope = new THREE.CatmullRomCurve3(pts.map((p, k) => p.clone().addScaledVector(side, sgn).add(new THREE.Vector3(0, hgt + (hgt > 0.5 ? Math.sin((k / 24) * Math.PI) * sag * 0.08 : 0), 0))));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(rope, 40, 0.045, 4), ropeMat));
    }
    for (const p of [pa, pb]) for (const sgn of [-0.72, 0.72]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.4, 5), plankMat);
      post.position.copy(p).addScaledVector(side, sgn).add(new THREE.Vector3(0, 0.5, 0));
      group.add(post);
    }
  };
  bridge(1, 2);
  bridge(10, 11);

  return {
    group,
    update(dt, t) {
      for (const f of falls) f.uniforms.uTime!.value = t;
      seaUniforms.uTime.value = t;
      for (const d of drifting) {
        d.a += d.speed * dt;
        clouds.set(d.i, Math.cos(d.a) * d.rad, d.y + Math.sin(t * 0.2 + d.bob) * 0.8, Math.sin(d.a) * d.rad, d.sx, d.sy);
      }
      for (const b of bobbing) b.o.position.y = b.y + Math.sin(t * 0.35 + b.ph) * b.amp;
    },
    setSky(S) {
      skyUniforms.uHorizon.value.copy(S.fog);
      skyUniforms.uTop.value.copy(S.sky).lerp(C('#2E6FC0'), 0.35 * (1 - S.night)).multiplyScalar(1 - 0.35 * S.night);
      skyUniforms.uBelow.value.copy(S.fog).lerp(C('#FFFFFF'), 0.3 * (1 - S.night));
      skyUniforms.uSunCol.value.copy(S.sun);
      skyUniforms.uNight.value = S.night;
      const lit = 1 - 0.72 * S.night;
      seaUniforms.uLight.value.set('#FFFFFF').lerp(S.sun, 0.25).multiplyScalar(lit);
      seaUniforms.uShade.value.set('#8FA8CC').lerp(S.fog, 0.2).multiplyScalar(lit);
      clouds.uniforms.uColor.value.setScalar(lit).lerp(S.sun, 0.15 * (1 - S.night));
      mist.uniforms.uColor.value.setScalar(0.4 + 0.6 * lit);
      haze.uHaze.value.copy(S.fog);
      for (const f of falls) f.uniforms.uNight!.value = S.night;
    },
  };
}
