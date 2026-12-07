import { buildOuterForest, type OuterData } from './outerforest';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ASSETS } from '../assets';
import forestStyle from '../../shared/forest_style.json';
import approvedTrees from '../../shared/approved_trees.json';
import ovalTrees from '../../shared/oval_trees.json';
import beechScale from '../../shared/beech_scale.json';
import { CONFIG } from '../../shared/config';
import { FOUNTAIN, LAYOUT, PET_SHOP, type Spot, ROAMING_BOUNDS, crossingAt, gemShopLocal, pathField, underBuilding, waterField } from '../../shared/layout';
import shopMeta from '../../shared/gem_shop_meta.json';
import { LOOT_PICKUP_RADIUS, type Loot } from '../../shared/loot';
import { POTIONS, POTION_PICKUP_RADIUS, type PotionId, type PotionSpawn } from '../../shared/potions';
import { MUSHROOM_PICKUP_RADIUS, type Mushroom } from '../../shared/mushrooms';
import { currentHour, setTimeOverride, skyAt, type DayPhase, type Sky } from './daycycle';
const LOOT_SCALE = 1.7;
import type { Hint, PublicTreasure, SearchResult } from '../../shared/api';
import { Collision, SHOP_STEPS } from './collision';
import { Hero } from './hero';
import { Input } from './input';
import { makeWaterMaterial } from './water';

type CamMode = 'overview' | 'follow' | 'closeup' | 'defeat';
/**
 * Performance: the approved beech is ~66k triangles, so only BEECH_COUNT of them stay,
 * spread evenly over the near forest (farthest-point sampling, deterministic). Every other
 * round-tree spot, including the rest of the beech spots, becomes the light palm.
 */
const BEECH_COUNT = 20;
const beechKept = (() => {
  const cand = ovalTrees.placements.map((p) => ({ i: p.index, p: LAYOUT.trees[p.index]!.p })).filter((c) => !LAYOUT.trees[c.i]!.far);
  const kept: typeof cand = [];
  let next = cand.reduce((a, c) => (Math.hypot(c.p[0] - LAYOUT.start[0], c.p[1] - LAYOUT.start[1]) < Math.hypot(a.p[0] - LAYOUT.start[0], a.p[1] - LAYOUT.start[1]) ? c : a));
  while (next && kept.length < BEECH_COUNT) {
    kept.push(next);
    let best: typeof next | undefined, bestD = -1;
    for (const c of cand) {
      const d = Math.min(...kept.map((k) => Math.hypot(k.p[0] - c.p[0], k.p[1] - c.p[1])));
      if (d > bestD) { bestD = d; best = c; }
    }
    next = best!;
  }
  return new Set(kept.map((k) => k.i));
})();
/** every round tree that is neither a kept beech nor another approved species -> palm */
const palmFill: number[] = (() => {
  const taken = new Set([...approvedTrees.placements.map((p) => p.index), ...beechKept]);
  return LAYOUT.trees.map((t, i) => ({ t, i })).filter(({ t, i }) => t.kind === 'round' && !taken.has(i)).map(({ i }) => i);
})();

const boundaryFill = palmFill.filter(i => { const [x,z]=LAYOUT.trees[i]!.p; const b=LAYOUT.play; return x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1; });
const boundarySet = new Set(boundaryFill);
const boundarySpecies = (i: number) => { const t=LAYOUT.trees[i]!; const k=Math.abs(Math.floor(t.p[0]/14)+Math.floor(t.p[1]/19)); return ['birch','birch_lime','birch_silver','birch_lime','birch','birch_lime','birch_silver','mystic'][k%8]!; };
/** layout tree indices drawn as palms (also used by the minimap) */
export const PALM_SPOTS = new Set([...palmFill.filter(i => !boundarySet.has(i)), ...approvedTrees.placements.filter((p) => p.species === 'palm').map((p) => p.index)]);

type Item = { p: [number, number]; s?: number; r?: number; c?: string };

const FOG = '#BFE4EE'; // sky haze: the far forest fades into a bright fantasy sky
/** isometric camera yaw (radians): the world is viewed from the south-east, like the reference map */
const CAM_YAW = 0.62;

const radialTexture = (inner: string, outer: string) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/**
 * The forest world: one continuous Blender terrain to the horizon, forest
 * instanced environment assets, warm
 * sun whose shadows follow the hero, a flowing river, haze in the distance,
 * the hero, hiding-spot glows and hint rings.
 */
export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.5, 470);
  hero!: Hero;
  input: Input;
  collision = new Collision();
  onNearSpot: ((spot: number | null) => void) | null = null;
  onNearHouse: ((near: boolean) => void) | null = null;
  onNearShop: ((near: boolean) => void) | null = null;
  /** the hero stepped onto a loot piece (App asks the server, then calls collectLootFx) */
  onLoot: ((loot: Loot) => void) | null = null;
  private loot: { l: Loot; obj: THREE.Group; pending: boolean }[] = [];
  /** Blender-made gem/coin shapes (loot.glb) */
  private lootGeo = new Map<string, THREE.BufferGeometry>();
  /** today's potion bottles near the witch's hut */
  private potions: { s: PotionSpawn; obj: THREE.Group; pending: boolean }[] = [];
  /** the witch's pink lava bolts in flight */
  private bolts: { obj: THREE.Group; vel: THREE.Vector3; life: number; trailT: number }[] = [];
  /** a lava bolt hit the hero (damage in health points) */
  onHeroHit: ((damage: number) => void) | null = null;
  /** healing mushrooms on the map */
  private mushroomModel!: THREE.Group;
  private mushrooms: { m: Mushroom; obj: THREE.Group }[] = [];
  onMushroom: ((m: Mushroom) => boolean) | null = null;
  /** the hero reached a potion: App shows the Drink / Bag / Home card */
  onPotion: ((s: PotionSpawn) => void) | null = null;
  /** active potion effect (timed ones): the world reads these */
  effect: { potion: PotionId; until: number } | null = null;
  /** glowing spots faded away by Seer's Brew / Moonlight Phial */
  private dimmed = new Set<number>();
  private nearShop = false;
  onHouseState: ((inside: boolean) => void) | null = null;

  private clock = new THREE.Clock();
  private raf = 0;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private fill!: THREE.DirectionalLight;
  // ---- day cycle
  private sky: Sky = skyAt(currentHour());
  private skyTimer = 0;
  /** multiplies every soft glow: a little stronger at night */
  private glowMul = 1;
  /** current phase, for the HUD */
  phase: DayPhase = this.sky.phase;
  onPhase: ((p: DayPhase) => void) | null = null;
  private houseLight: THREE.PointLight | null = null;
  // ---- street lamps (Blender model) and a small pool of real lights for the nearest ones
  private lamps: { light: THREE.Vector3; halo: THREE.Sprite }[] = [];
  private lampGlass: THREE.MeshStandardMaterial[] = [];
  private lampPool: THREE.PointLight[] = [];
  private heroVel = new THREE.Vector2();
  /** the witch's brain: sleep -> wake -> idle (pace) -> alert -> chase -> steal/return */
  private wz: {
    root: THREE.Group; body: THREE.Object3D; zzz: THREE.Sprite; alert: THREE.Sprite;
    home: THREE.Vector2; pos: THREE.Vector2; heading: number;
    state: 'sleep' | 'wake' | 'idle' | 'alert' | 'chase' | 'steal' | 'return' | 'flee' | 'gloat'; t: number; timer: number;
    /** seconds she ignores the hero after a chase ends, so she doesn't loop straight back */
    calm: number; startled: boolean; pace: number;
    hover: number; shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; trail: THREE.Sprite[]; trailI: number; trailT: number;
    fireT: number; castT: number; meleeT: number;
    /** where she stays during the defeat scene */
    anchor?: THREE.Vector2;
    /** which victory move she's doing (defeat scene) */
    act: number;
  } | null = null;
  /** 'chasing' when she starts the chase, 'escaped' when the hero gets away, 'calm' otherwise */
  onWitch: ((s: 'calm' | 'chasing' | 'escaped') => void) | null = null;
  /** she caught the hero: App asks the server what she stole */
  onWitchCatch: (() => void) | null = null;
  /** a positioned sound: the UI plays it, quieter the further it is from the hero */
  onSfx: ((name: string, x?: number, z?: number) => void) | null = null;
  /**
   * Defeat: the witch swoops in beside the hero and gloats. Hero on the left of the screen, witch on
   * the right, both facing the camera; the camera frames the two of them (App floats the text between).
   */
  defeatScene() {
    const w = this.wz;
    if (!w || !this.hero) return;
    const right = new THREE.Vector2(Math.cos(CAM_YAW), -Math.sin(CAM_YAW)); // screen-right on the ground
    const toCam = new THREE.Vector2(Math.sin(CAM_YAW), Math.cos(CAM_YAW));
    w.pos.set(this.hero.x + right.x * 3.4 + toCam.x * 0.4, this.hero.z + right.y * 3.4 + toCam.y * 0.4);
    w.heading = Math.atan2(toCam.x, toCam.y) - 0.45; // faces the camera, turned a little toward the hero
    w.state = 'gloat'; w.t = 0; w.hover = 0.9; w.anchor = w.pos.clone(); w.act = -1;
    this.hero.clearAct();
    this.hero.faceTowards(this.hero.x + toCam.x - right.x * 0.4, this.hero.z + toCam.y - right.y * 0.4);
    this.hero.act('sad', 1e6);
    this.camMode = 'defeat';
  }

  /** world position of her staff crystal */
  private witchStaffTip() {
    const w = this.wz!;
    return new THREE.Vector3(0.5, 1.95, 0.05).applyQuaternion(w.body.getWorldQuaternion(new THREE.Quaternion())).add(w.body.getWorldPosition(new THREE.Vector3()));
  }
  /** burst of pink magic from the staff */
  private witchSparkleBurst() {
    const p = this.witchStaffTip();
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pinkTex(), color: i % 3 ? '#FF7AD0' : '#FFFFFF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const a = (i / 18) * Math.PI * 2, el = (Math.random() - 0.3) * 1.4, sp = 1.5 + Math.random() * 1.5;
      this.scene.add(s);
      this.fx.push({ obj: s, t: 0, life: 0.9, update: (k, o) => {
        o.position.set(p.x + Math.cos(a) * sp * k, p.y + el * k + Math.sin(k * 3) * 0.2, p.z + Math.sin(a) * sp * k);
        o.scale.setScalar(0.35 * (1 - k / 0.9) + 0.05); (o as THREE.Sprite).material.opacity = 1 - k / 0.9;
      } });
    }
  }
  /** one twinkling spark near her (twirl trail) */
  private witchSpark() {
    const w = this.wz!;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pinkTex(), color: '#E7A6FF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.set(w.root.position.x + (Math.random() - 0.5) * 1.4, w.root.position.y + 0.4 + Math.random() * 1.8, w.root.position.z + (Math.random() - 0.5) * 1.4);
    this.scene.add(s);
    this.fx.push({ obj: s, t: 0, life: 0.8, update: (k, o) => { o.position.y += 0.012; o.scale.setScalar(0.25 * (1 - k / 0.8) + 0.04); (o as THREE.Sprite).material.opacity = 1 - k / 0.8; } });
  }

  /** the hero fainted / went home: the witch stops and flies back */
  witchGiveUp() {
    const w = this.wz;
    if (!w || w.state === 'gloat' || (w.state !== 'chase' && w.state !== 'alert')) return;
    w.calm = 20; w.state = 'return'; w.t = 0; this.onWitch?.('calm');
  }
  /** for the minimap: where she is and whether she's hunting the hero */
  witchInfo() { return this.wz ? { x: this.wz.pos.x, z: this.wz.pos.y, chasing: this.wz.state === 'alert' || this.wz.state === 'chase', home: LAYOUT.witchHouse.p } : null; }
  private sunOffset = new THREE.Vector3(-14, 26, 10);
  private water!: THREE.ShaderMaterial;
  /** instanced batches culled / material-switched per frame (see cullChunks) */
  private chunks: { im: THREE.InstancedMesh; fade: THREE.Material | null; plain: THREE.Material | null; sphere: THREE.Sphere }[] = [];
  private frustum = new THREE.Frustum();
  /** dynamic resolution: pixels per frame, lowered when frames are slow, raised when smooth */
  private pixelBudget = 3_200_000;
  private frameAvg = 16.7;
  private frameVar = 0;
  private smoothFor = 0;
  private lastRaiseAt = -1e9;
  private resTimer = 0;
  private resChange: { dir: 1 | -1; budget: number; avg: number } | null = null;
  private dropsBlockedUntil = 0;
  private raiseBlockedUntil = 0;
  private lastFrame = 0;
  private projScreen = new THREE.Matrix4();
  private tmpSphere = new THREE.Sphere();
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private lightDir = new THREE.Vector3();
  private canopyUniforms = { uHero: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uFade: { value: 0 } };
  private heights: Float32Array<ArrayBufferLike> = new Float32Array(1);
  private camMode: CamMode = 'overview';
  private camPos = new THREE.Vector3();
  private camTarget = new THREE.Vector3();
  private camTargetLook = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private spotGlows: THREE.Mesh[] = [];
  /** today's dig spots (shared/spots.ts); set by setSpots once the day is known */
  spots: Spot[] = LAYOUT.spots;
  private spotState: (SearchResult | null)[] = LAYOUT.spots.map(() => null);
  /** today's glowing spots (server-chosen); the rest are hidden and cannot be dug */
  private glowing = new Set<number>(LAYOUT.spots.map((_, i) => i));
  private hintMeshes: THREE.Object3D[] = [];
  private sparkles!: THREE.Points;
  private motes!: THREE.Points;
  private moteWorld = new Float32Array(0);
  private beams: THREE.Mesh[] = [];
  private fx: { obj: THREE.Object3D; t: number; life: number; update: (k: number, o: THREE.Object3D) => void }[] = [];
  private treasureProtos = new Map<string, THREE.Object3D>();
  private nearSpot: number | null = null;
  private ro: ResizeObserver;
  private disposed = false;
  private heroRing!: THREE.Mesh;
  private healthArc!: THREE.Mesh;
  private healthTrack!: THREE.Mesh;
  private healthFrac = -1;
  /** show the hero's health as a coloured arc around the ring (0..1) */
  setHealthRing(f: number) {
    f = Math.max(0, Math.min(1, f));
    if (!this.healthArc || Math.abs(f - this.healthFrac) < 0.001) return;
    this.healthFrac = f;
    this.healthArc.geometry.dispose();
    // starts at the top and fills clockwise, like a clock
    this.healthArc.geometry = new THREE.RingGeometry(1.36, 1.72, 64, 1, Math.PI / 2 - f * Math.PI * 2, Math.max(0.001, f * Math.PI * 2)).rotateX(-Math.PI / 2);
    (this.healthArc.material as THREE.MeshBasicMaterial).color.set(f > 0.6 ? '#5BE37A' : f > 0.3 ? '#FFC93C' : '#FF4D4D');
  }
  private glows: THREE.Sprite[] = [];
  private moveInput = { x: 0, y: 0, run: false };
  private houseRoot: THREE.Group | null = null;
  private houseDoor: THREE.Object3D | null = null;
  private houseZzz: THREE.Sprite | null = null;
  private nearHouse = false;
  private insideHouse = false;
  private inputBeforeHouse = false;
  private houseBusy = false;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(FOG);
    this.scene.fog = new THREE.Fog(FOG, 70, 210); // light haze: the outer forest stays readable into the distance
    host.appendChild(this.renderer.domElement);
    this.input = new Input(host);
    // window resizes: redraw right away so the cleared canvas never shows as a black frame
    this.ro = new ResizeObserver(() => { this.resize(); if (this.hero) this.renderer.render(this.scene, this.camera); });
    this.ro.observe(host);
    this.resize();
    if (import.meta.env.DEV) (window as unknown as { __w: World }).__w = this; // dev-only profiling hook
  }

  async load(onProgress?: (f: number) => void) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const mushroomP = loader.loadAsync(ASSETS.mushroom); // fetched alongside the rest, not after
    const urls = [ASSETS.terrain, ASSETS.props, ASSETS.hero, ASSETS.treasures, ASSETS.approvedTrees, ASSETS.beechTrees, ASSETS.house, ASSETS.gemShop, ASSETS.streetLamp, ASSETS.witchHouse, ASSETS.witch, ASSETS.loot, ASSETS.outerForest, ASSETS.petShop, ASSETS.fountain];
    let done = 0;
    const tick = () => onProgress?.(++done / (urls.length + 1));
    const [heights, terrain, props, hero, treasures, newTrees, beechModels, house, gemShop, streetLamp, witchHouse, witch, lootModels, outerForest, petShop, fountain, outerData] = await Promise.all([
      fetch(ASSETS.heights).then((r) => r.arrayBuffer()).then((b) => { tick(); return new Float32Array(b); }),
      ...urls.map((u) => loader.loadAsync(u).then((g) => { tick(); return g; })),
      fetch(ASSETS.outerForestData).then((r) => r.json() as Promise<OuterData>),
    ]) as unknown as [Float32Array, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, GLTF, OuterData];
    if (this.disposed) return;
    this.mushroomModel = (await mushroomP).scene;
    if (this.disposed) return;
    this.heights = heights;
    // Blender's exporter writes an empty COLOR_0 and our painted 'Col' layer as COLOR_1.
    for (const g of [terrain, props, newTrees, beechModels]) g.scene.traverse((o) => {
      const geo = (o as THREE.Mesh).geometry;
      if (geo?.attributes.color_1) { geo.setAttribute('color', geo.attributes.color_1); geo.deleteAttribute('color_1'); }
    });
    this.buildLights();
    this.buildTerrain(terrain);
    this.buildProps(props);
    this.buildExplorationFringe(props);
    // visual-only forest beyond the map edge (no collision: the play area is unchanged)
    this.scene.add(buildOuterForest(outerForest, outerData, props, this.water, [newTrees, beechModels, props]));
    this.buildHouse(house);
    this.buildGemShop(gemShop);
    this.buildStreetLamps(streetLamp);
    this.buildWitch(witchHouse, witch);
    this.buildPetShop(petShop);
    this.buildFountain(fountain);
    for (const n of ['loot_diamond', 'loot_ruby', 'loot_emerald', 'loot_gold', 'loot_silver']) {
      const m = lootModels.scene.getObjectByName(n) as THREE.Mesh | undefined;
      if (m?.isMesh) this.lootGeo.set(n, m.geometry);
    }
    this.buildApprovedTrees(newTrees);
    this.buildBeechTrees(beechModels);
    this.buildContactShadows();
    this.buildSpots();
    this.buildAtmosphere();
    for (const name of ['gem', 'ring', 'egg', 'crown', 'amulet']) {
      const o = treasures.scene.getObjectByName(`treasure_${name}`);
      if (o) this.treasureProtos.set(name, o);
    }
    this.hero = new Hero(hero, this.collision, (x, z) => this.walkHeight(x, z));
    this.hero.place(LAYOUT.start[0], LAYOUT.start[1], Math.PI + CAM_YAW);
    this.scene.add(this.hero.root);
    // a soft mint ring keeps the small hero easy to spot in the busy forest
    this.heroRing = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.3, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#7ED6C4', transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    this.heroRing.renderOrder = 3;
    this.scene.add(this.heroRing);
    this.healthArc = new THREE.Mesh(new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: '#5BE37A', transparent: true, opacity: 0.9, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.healthArc.renderOrder = 4;
    this.healthTrack = new THREE.Mesh(new THREE.RingGeometry(1.33, 1.75, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#10081E', transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    this.healthTrack.renderOrder = 3;
    this.scene.add(this.healthTrack);
    this.scene.add(this.healthArc);
    this.setHealthRing(1);
    this.overviewPose(this.camPos, this.camLook, 0);
    this.renderer.compile(this.scene, this.camera);
    // warm up the no-fade canopy variants too, so the first swap doesn't hitch
    for (const c of this.chunks) if (c.plain) c.im.material = c.plain;
    this.renderer.compile(this.scene, this.camera);
    this.clock.start();
    this.loop();
  }

  // ------------------------------------------------------------ building
  private buildLights() {
    // low sky fill + strong warm key: form and depth come from the sun and the baked vertex AO, not flat ambient
    this.hemi = new THREE.HemisphereLight('#E0F0FF', '#4D6250', 1.05);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#FFF0D2', 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 1; sc.far = 110;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    const fill = new THREE.DirectionalLight('#ADC8EB', 0.35);
    fill.position.set(10, 8, 14);
    this.scene.add(fill);
    this.fill = fill;
    // pool of lamp lights: switched off (not just dark) by day, so they cost nothing per pixel;
    // at night they sit on the street lamps nearest the camera
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight('#FFC46B', 0, 10, 2);
      l.visible = false;
      this.lampPool.push(l);
      this.scene.add(l);
    }

  }

  private buildTerrain(g: GLTF) {
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.name.startsWith('water')) {
        this.water = makeWaterMaterial(this.sunOffset);
        m.material = this.water;
        m.renderOrder = 2;
        this.trimWaterAtEdge(m);
      } else {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.vertexColors = true;
        mat.roughness = 0.96;
        m.receiveShadow = true;
        if (m.name === 'terrain') this.smoothShorelines(m);
      }
    });
    this.scene.add(g.scene);
  }

  /** The river surface's jagged end pokes past the terrain edge: drop those triangles (the outer forest's
   *  own water sheet carries the rivers on from exactly the edge). */
  private trimWaterAtEdge(mesh: THREE.Mesh) {
    const geo = mesh.geometry, pos = geo.attributes.position as THREE.BufferAttribute, idx = geo.index;
    if (!idx) return;
    mesh.updateMatrixWorld(true);
    const W = LAYOUT.world, v = new THREE.Vector3(), keep: number[] = [];
    const E = 0.55; // the outer water sheet covers the last metre inside the edge
    const out = (i: number) => { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); return v.x < W.x0 + E || v.x > W.x1 - E || v.z < W.z0 + E || v.z > W.z1 - E; };
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      if (out(a) || out(b) || out(c)) continue;
      keep.push(a, b, c);
    }
    geo.setIndex(keep);
  }

  /**
   * Visual only: soften the river banks right around the water line. The heightfield's steep bank snaps to
   * its 0.5 m grid, which drew the shoreline as a row of little triangles; a small blur of the heights in
   * that band turns it into a smooth curve. Walking heights (heights.bin) and the terrain's outer edge rows
   * (where the scenery joins) are untouched.
   */
  private smoothShorelines(mesh: THREE.Mesh) {
    const { x0, z0, step, nx, nz } = CONFIG.heightfield, H = this.heights, WL = -0.32;
    const R = 3; // cells
    const blur = new Float32Array(nx * nz);
    const wts: number[] = [];
    for (let k = -R; k <= R; k++) wts.push(Math.exp(-(k * k) / (2 * 1.3 * 1.3)));
    const tmp = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let s = 0, w = 0;
      for (let k = -R; k <= R; k++) { const ii = i + k; if (ii < 0 || ii >= nx) continue; s += H[j * nx + ii]! * wts[k + R]!; w += wts[k + R]!; }
      tmp[j * nx + i] = s / w;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let s = 0, w = 0;
      for (let k = -R; k <= R; k++) { const jj = j + k; if (jj < 0 || jj >= nz) continue; s += tmp[jj * nx + i]! * wts[k + R]!; w += wts[k + R]!; }
      blur[j * nx + i] = s / w;
    }
    const sample = (a: Float32Array, x: number, z: number) => {
      const fx = THREE.MathUtils.clamp((x - x0) / step, 0, nx - 1.001), fz = THREE.MathUtils.clamp((z - z0) / step, 0, nz - 1.001);
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      return (a[j * nx + i]! * (1 - u) + a[j * nx + i + 1]! * u) * (1 - v) + (a[(j + 1) * nx + i]! * (1 - u) + a[(j + 1) * nx + i + 1]! * u) * v;
    };
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const inv = mesh.matrixWorld.clone().invert(), v = new THREE.Vector3();
    let changed = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      // same band and blur as tools/blender/build_outer_forest.py, so the seam with the outer ground matches
      const k = 1 - THREE.MathUtils.smoothstep(Math.abs(v.y - WL), 0.35, 0.75);
      if (k <= 0) continue;
      v.y += (sample(blur, v.x, v.z) - v.y) * k;
      v.applyMatrix4(inv);
      pos.setY(i, v.y);
      changed++;
    }
    if (changed) pos.needsUpdate = true; // heights move a few cm: the authored normals still fit
  }

  heightAt(x: number, z: number) {
    const { x0, z0, step, nx, nz } = CONFIG.heightfield;
    const fx = Math.max(0, Math.min(nx - 1.001, (x - x0) / step));
    const fz = Math.max(0, Math.min(nz - 1.001, (z - z0) / step));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const h = this.heights;
    const a = h[j * nx + i] ?? 0, b = h[j * nx + i + 1] ?? 0, c = h[(j + 1) * nx + i] ?? 0, d = h[(j + 1) * nx + i + 1] ?? 0;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  /** Ground height the hero walks on: bridge decks and stepping stones lift it over the water. */
  walkHeight(x: number, z: number) {
    const h = this.heightAt(x, z);
    // gem shop stairs: four 0.25 m steps from the rim up to the entrance landing
    const [lx, lz] = gemShopLocal(x, z);
    if (Math.abs(lx) < SHOP_STEPS.halfWidth && lz > SHOP_STEPS.inner && lz < SHOP_STEPS.rim) {
      const base = this.heightAt(...LAYOUT.gemShop.p) - 0.08;
      const k = THREE.MathUtils.clamp((SHOP_STEPS.rim - lz) / (SHOP_STEPS.rim - SHOP_STEPS.landing), 0, 1);
      return Math.max(h, base + Math.ceil(k * 4 - 1e-6) / 4 * SHOP_STEPS.top);
    }
    const c = crossingAt(x, z);
    if (!c) return h;
    if (c.kind === 'stones') return Math.max(h, -0.12);
    const along = (x - c.p[0]) * Math.sin(c.angle) + (z - c.p[1]) * Math.cos(c.angle);
    const arch = 0.35 * Math.cos((along / (c.length / 2)) * Math.PI * 0.5);
    return Math.max(h, 0.22 + arch);
  }

  /** Trees dither away where they stand between the camera and the hero. */
  private canopyFade(mat: THREE.MeshStandardMaterial) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.canopyUniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
          vec4 wp4 = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp4 = instanceMatrix * wp4;
          #endif
          vWPos = (modelMatrix * wp4).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform vec3 uHero; uniform vec3 uCam; uniform float uFade;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uFade > 0.01 && vWPos.y > uHero.y + 1.0) {
            vec3 ab = uHero - uCam;
            float t = clamp(dot(vWPos - uCam, ab) / dot(ab, ab), 0.0, 1.0);
            float d = length(vWPos - (uCam + ab * t));
            float k = (1.0 - smoothstep(1.6, 3.6, d)) * step(t, 0.96) * uFade;
            ivec2 b = ivec2(mod(gl_FragCoord.xy, 4.0));
            float bayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
            if (k * 0.9 > (bayer[b.x + b.y * 4] + 0.5) / 16.0) discard;
          }`);
    };
  }

  /** Instance one prototype across all matching placements. */
  private instance(src: THREE.Mesh, list: Item[], opts: { shadow?: boolean; fade?: boolean; yOff?: number } = {}) {
    list = list.filter((it) => !underBuilding(it.p[0], it.p[1]));
    if (!list.length) return;
    const mat = (src.material as THREE.MeshStandardMaterial).clone();
    // our procedural props carry painted vertex colours; KayKit props use a texture atlas
    mat.vertexColors = !!src.geometry.attributes.color;
    // Preserve authored species/mineral materials through instancing.
    mat.roughness = (src.material as THREE.MeshStandardMaterial).roughness;
    mat.metalness = (src.material as THREE.MeshStandardMaterial).metalness;
    // identical material without the fade shader: used by chunks far from the camera->hero
    // line, where the fade can never trigger, so they keep the GPU's early depth test
    const plain = opts.fade ? mat.clone() : null;
    if (opts.fade) this.canopyFade(mat);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const tint = new THREE.Color();
    const tinted = list.some((it) => it.c);
    // compressed (quantized) GLBs keep each mesh's real size on its node: carry that into every instance
    src.updateMatrix();
    const local = src.matrix.clone();
    // Heavy batches are split into spatial cells so the camera and shadow passes can
    // frustum-cull whole cells. Same geometry, material, matrices and colours: only
    // instances that are already off-screen stop being drawn.
    const geo = src.geometry;
    const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    const cell = tris * list.length > 150_000 ? 12 : Infinity;
    const groups = new Map<string, Item[]>();
    for (const it of list) {
      const key = cell === Infinity ? '' : `${Math.floor(it.p[0] / cell)},${Math.floor(it.p[1] / cell)}`;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = []));
      g.push(it);
    }
    for (const group of groups.values()) {
      const im = new THREE.InstancedMesh(geo, mat, group.length);
      group.forEach((it, i) => {
        const [x, z] = it.p;
        p.set(x, this.heightAt(x, z) + (opts.yOff ?? -0.05), z);
        q.setFromAxisAngle(up, it.r ?? 0);
        s.setScalar(it.s ?? 1);
        im.setMatrixAt(i, m.compose(p, q, s).multiply(local));
        if (tinted) im.setColorAt(i, tint.set(it.c ?? '#FFFFFF'));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      this.scene.add(im);
      if (cell !== Infinity || plain) this.chunks.push({ im, fade: plain ? mat : null, plain, sphere: im.boundingSphere!.clone() });
    }
  }

  private buildBeechTrees(g: GLTF) {
    // One exact approved model, shared across spatially culled instance batches.
    // Per-placement scale retains the previous canopy height and natural variation.
    const trees = ovalTrees.placements.filter((p) => beechKept.has(p.index)).map((p) => {
      const { c: _c, ...tree } = LAYOUT.trees[p.index]!;
      return { ...tree, s: tree.s * beechScale.scaleByVariant[p.variant]! };
    });
    for (const part of ['wood', 'leaves', 'veins']) {
      const source = g.scene.getObjectByName(`beech_${part}`) as THREE.Mesh;
      if (!source?.isMesh) throw new Error(`Missing approved Beech: ${part}`);
      this.instance(source, trees, { fade: part !== 'wood' });
    }
  }

  private buildApprovedTrees(g: GLTF) {
    for (const [species, parts] of Object.entries(approvedTrees.parts)) {
      const idx = approvedTrees.placements.filter((p) => p.species === species).map((p) => p.index);
      if (species === 'palm') idx.push(...palmFill.filter(i => !boundarySet.has(i)));
      idx.push(...boundaryFill.filter(i => boundarySpecies(i) === species));
      const trees = idx.map((i) => { const { c: _c, ...tree } = LAYOUT.trees[i]!; return boundarySet.has(i) ? { ...tree, s: tree.s * .62 } : tree; });
      for (const part of parts) {
        const source = g.scene.getObjectByName(`review_${species}_${part}`) as THREE.Mesh;
        if (!source?.isMesh) throw new Error(`Missing approved tree: ${species}/${part}`);
        this.instance(source, trees.filter((_, n) => !boundarySet.has(idx[n]!)), { fade: part === 'leaves' });
        this.instance(source, trees.filter((_, n) => boundarySet.has(idx[n]!)), { fade: false });
      }
    }
  }

  /** Small undergrowth colonies only in the newly reachable four-metre fringe. */
  private buildExplorationFringe(g: GLTF) {
    let seed = 60821;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const b = ROAMING_BOUNDS, old = LAYOUT.play;
    const batches = new Map<string, Item[]>();
    for (let i = 0; i < 2400; i++) {
      const x = b.x0 + rnd() * (b.x1 - b.x0), z = b.z0 + rnd() * (b.z1 - b.z0);
      if (x >= old.x0 && x <= old.x1 && z >= old.z0 && z <= old.z1) continue;
      if (underBuilding(x, z) || waterField(x, z) < .7 || pathField(x, z) < .5) continue;
      if (LAYOUT.trees.some(t => Math.hypot(x-t.p[0],z-t.p[1]) < .5*t.s)) continue;
      const patch = Math.sin(x*.41+Math.cos(z*.22)) + Math.sin(z*.36);
      if (patch < -.3) continue;
      const r = rnd(), P = ASSETS.propMeshes;
      const name = r < .52 ? P.grass : r < .75 ? P.flower : r < .9 ? P.fern : r < .96 ? P.bush : P.gravel;
      const items = batches.get(name) ?? [];
      items.push({p:[x,z], s: name === P.bush ? .35+rnd()*.2 : .65+rnd()*.5, r:rnd()*Math.PI*2});
      batches.set(name, items);
    }
    for (const [name, items] of batches) {
      const mesh = g.scene.getObjectByName(name) as THREE.Mesh;
      if (mesh?.isMesh) this.instance(mesh, items, {yOff:-.025});
    }
  }

  private buildProps(g: GLTF) {
    const mesh = (n: string) => g.scene.getObjectByName(n) as THREE.Mesh;
    const P = ASSETS.propMeshes;
    // round trees are no longer drawn: their spots are palms (see palmFill)
    P.pines.forEach((n, v) => this.instance(mesh(n), LAYOUT.trees.filter((t) => t.kind === 'pine' && t.v === v), { fade: true }));
    this.instance(mesh(P.bush), LAYOUT.bushes.map((b, i) => ({ ...b, ...forestStyle.bushes[i] })));
    P.rocks.forEach((n, v) => this.instance(mesh(n), LAYOUT.rocks.filter((t) => t.v === v), { yOff: -0.12 }));
    this.instance(mesh(P.stone), LAYOUT.stones.map((st) => ({ ...st, p: st.p })), { yOff: 0, shadow: true });
    this.instance(mesh(P.fern), LAYOUT.ferns);
    // grass tufts everywhere on land, wildflowers in many colours
    const flowers: Item[] = LAYOUT.flowers.map((f) => ({ ...f, s: f.s * 0.8 }));
    const grass: Item[] = [];
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const W = LAYOUT.world;
    const COLS = ['#E2C66D', '#F0E7C5', '#D8CFA6'];
    const flowerTint = (x: number, z: number) => {
      const grove = forestStyle.zones.find((g) => Math.hypot((x - g.p[0]!) / g.r[0]!, (z - g.p[1]!) / g.r[1]!) < 1);
      return grove ? grove.colors[Math.floor(rnd() * grove.colors.length)]! : COLS[Math.floor(rnd() * COLS.length)]!;
    };
    flowers.forEach((f) => { f.c = flowerTint(...f.p); });
    for (let i = 0; i < 40000 && grass.length < 11000; i++) {
      const x = W.x0 + rnd() * (W.x1 - W.x0), z = W.z0 + rnd() * (W.z1 - W.z0);
      if (waterField(x, z) < 0.35 || pathField(x, z) < 0) continue;
      // Broad colonies and quiet clearings instead of evenly sprinkled confetti.
      const patch = 0.5 + 0.25 * Math.sin(x * 0.47 + Math.sin(z * 0.3)) + 0.25 * Math.sin(z * 0.63 - x * 0.16);
      if (rnd() > 0.18 + patch * 0.82) continue;
      grass.push({ p: [x, z], s: 0.65 + patch * 1.2 + rnd() * 0.45, r: rnd() * 6.28 });
      if (rnd() < 0.07) flowers.push({ p: [x + 0.2, z], r: rnd() * 6.28, s: 1.2 + rnd() * 0.6, c: flowerTint(x, z) });
    }
    this.instance(mesh(P.flower), flowers, { shadow: false });
    this.instance(mesh(P.grass), grass, { shadow: false });
    const litter: Item[] = [], gravel: Item[] = [];
    for (const t of LAYOUT.trees) {
      if (t.far) continue;
      for (let i = 0; i < 4; i++) {
        const angle = rnd() * Math.PI * 2, radius = 0.6 + rnd() * 1.8;
        const x = t.p[0] + Math.cos(angle) * radius, z = t.p[1] + Math.sin(angle) * radius;
        if (waterField(x, z) > 0.6) litter.push({ p: [x, z], r: angle, s: 0.8 + rnd() * 0.7 });
      }
    }
    for (let i = 0; i < 7000; i++) {
      const x = W.x0 + rnd() * (W.x1 - W.x0), z = W.z0 + rnd() * (W.z1 - W.z0);
      const bank = waterField(x, z), path = pathField(x, z);
      if ((bank > 0.15 && bank < 0.85) || (bank > 1 && path > -0.1 && path < 0.4)) gravel.push({ p: [x, z], r: rnd() * 6.28, s: 0.6 + rnd() });
    }
    this.instance(mesh(P.leafLitter), litter, { shadow: false, yOff: 0.015 });
    this.instance(mesh(P.gravel), gravel, { shadow: false, yOff: 0.005 });
    // abandoned-forest props, instanced per model; the collapsed bridge sits in the river at water level
    const byModel = new Map<string, Item[]>();
    for (const pr of LAYOUT.props) (byModel.get(pr.m) ?? byModel.set(pr.m, []).get(pr.m)!).push(pr);
    for (const [m, items] of byModel) {
      if (m === 'lantern_post') continue; // replaced by the Blender street lamp (buildStreetLamps)
      const src = mesh(P.propPrefix + m);
      if (!src) { console.warn('missing prop mesh', m); continue; }
      if (m === 'collapsed_bridge') items.forEach((it) => {
        src.updateMatrix();
        const o = src.clone();
        o.matrixAutoUpdate = false;
        o.matrix.compose(new THREE.Vector3(it.p[0], -0.05, it.p[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.r ?? 0), new THREE.Vector3().setScalar(it.s ?? 1)).multiply(src.matrix);
        o.castShadow = o.receiveShadow = true;
        this.scene.add(o);
      });
      else this.instance(src, items, { yOff: -0.02 });
    }
    // soft halos on lanterns, crystals and the campfire
    const halo = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
    for (const pr of LAYOUT.props) {
      const g = (P.glowing as Record<string, readonly [number, number, number, string, number]>)[pr.m];
      if (!g || pr.m === 'lantern_post') continue;
      const [ox, oy, oz, color, size] = g;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
      const c = Math.cos(pr.r), sn = Math.sin(pr.r);
      sp.position.set(pr.p[0] + ox * c + oz * sn, this.heightAt(...pr.p) + oy * pr.s, pr.p[1] - ox * sn + oz * c);
      sp.scale.setScalar(size * pr.s);
      sp.userData.phase = pr.p[0] * 0.7 + pr.p[1];
      this.glows.push(sp);
      this.scene.add(sp);
    }
    // Preserve glTF quantization transforms when placing one-off landmarks too.
    const place = (src: THREE.Mesh, x: number, y: number, z: number, rot: number, scale: THREE.Vector3) => {
      src.updateMatrix();
      const o = src.clone();
      o.material = (src.material as THREE.MeshStandardMaterial).clone();
      (o.material as THREE.MeshStandardMaterial).vertexColors = !!src.geometry.attributes.color;
      o.matrixAutoUpdate = false;
      o.matrix.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), scale).multiply(src.matrix);
      o.castShadow = o.receiveShadow = true;
      this.scene.add(o);
    };
    for (const l of LAYOUT.landmarks) place(mesh(P.landmarks[l.kind]), l.p[0], this.heightAt(...l.p), l.p[1], l.r, new THREE.Vector3().setScalar(l.s));
    for (const c of LAYOUT.crossings) {
      if (c.kind === 'bridge') place(mesh(P.bridge), c.p[0], 0.02, c.p[1], c.angle, new THREE.Vector3(1, 1, c.length / 8));
    }
  }

  /** the pet shop in the north-east clearing (Meshy, front = local +z toward the path) */
  private buildPetShop(g: GLTF) {
    const S = PET_SHOP, shop = g.scene;
    shop.position.set(S.p[0], this.heightAt(...S.p) - 0.12, S.p[1]);
    shop.rotation.y = S.r;
    shop.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(shop);
  }

  /** the goddess fountain at the crossroads, with a soft magical glow at night */
  private buildFountain(g: GLTF) {
    const F = FOUNTAIN, f = g.scene;
    f.scale.setScalar(F.size / 4.2);
    f.position.set(F.p[0], this.heightAt(...F.p) - 0.05, F.p[1]);
    f.rotation.y = F.r;
    f.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(f);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)'), color: '#9FE8FF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    sp.position.set(0, 1.6, 0); sp.scale.setScalar(3.2 / f.scale.x); sp.userData.phase = 0.8;
    f.add(sp); this.glows.push(sp);
  }

  /** the witch's hut in the far east meadow, and the witch waiting by her door */
  private buildWitch(hutG: GLTF, witchG: GLTF) {
    const W = LAYOUT.witchHouse;
    const hut = hutG.scene;
    hut.position.set(W.p[0], this.heightAt(...W.p) - 0.1, W.p[1]);
    hut.rotation.y = W.r;
    hut.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(hut);
    // warm window glow + purple cauldron smoke glow (local hut coords, front = +z)
    const halo = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
    const glow = (parent: THREE.Object3D, p: [number, number, number], color: string, size: number, phase: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
      sp.position.set(...p); sp.scale.setScalar(size); sp.userData.phase = phase;
      parent.add(sp); this.glows.push(sp);
    };
    glow(hut, [-2.6, 1.6, 2.6], '#B66BFF', 2.4, 0.3); // cauldron
    glow(hut, [0.3, 2.2, 3.0], '#FFB85A', 2.0, 1.1); // door lanterns
    glow(hut, [2.9, 4.1, 1.2], '#FFB85A', 1.6, 2.0); // hanging lantern in the tree
    glow(hut, [2.4, 1.0, 3.1], '#C68BFF', 1.6, 2.7); // crystals
    // the witch: root moves around the meadow, the Meshy body inside slumps (asleep), leans (chasing)
    const body = witchG.scene;
    body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    const root = new THREE.Group();
    root.add(body);
    const [wx, wz] = W.witch;
    root.position.set(wx, this.heightAt(wx, wz), wz);
    this.scene.add(root);
    glow(body, [0.5, 1.85, 0.05], '#D17BFF', 0.9, 0.5); // staff crystal
    glow(body, [-0.55, 1.2, 0.2], '#C46BFF', 0.7, 1.4); // flame in her hand
    const label = (text: string, color: string, w = 128) => {
      const c = document.createElement('canvas'); c.width = w; c.height = 64;
      const g = c.getContext('2d')!;
      g.font = '700 46px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = '#22183A'; g.strokeText(text, w / 2, 34); g.fillStyle = color; g.fillText(text, w / 2, 34);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0 }));
      sp.scale.set(w / 64 * 0.7, 0.7, 1); sp.renderOrder = 6;
      return sp;
    };
    const zzz = label('Z z z', '#E9DDFF', 192);
    const hutBounds = new THREE.Box3().setFromObject(hut);
    const roof = hut.worldToLocal(new THREE.Vector3(W.p[0], hutBounds.max.y + 0.35, W.p[1]));
    zzz.position.copy(roof); zzz.userData.baseY = roof.y; hut.add(zzz);
    root.position.set(W.p[0], this.heightAt(...W.p), W.p[1]);
    root.visible = false;
    // flight effects: a glow on the ground beneath her and a pooled purple sparkle trail
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(190,110,255,0.9)', 'rgba(120,40,200,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    shadow.renderOrder = 3;
    this.scene.add(shadow);
    const sparkTex = radialTexture('rgba(255,235,255,1)', 'rgba(190,90,255,0)');
    const trail = Array.from({ length: 28 }, () => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: '#D79BFF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      sp.visible = false; sp.userData.life = 0; this.scene.add(sp); return sp;
    });
    const alert = label('!', '#FF5A5A', 64); alert.position.set(0, 2.6, 0); alert.scale.set(0.55, 0.9, 1); root.add(alert);
    this.wz = {
      root, body, zzz, alert, home: new THREE.Vector2(wx, wz), pos: new THREE.Vector2(wx, wz), heading: W.r + 0.35,
      state: 'sleep', t: 0, timer: 40 + Math.random() * 25, calm: 0, startled: false, pace: Math.random() * 6.28,
      hover: 0, shadow, trail, trailI: 0, trailT: 0, fireT: 1.2, castT: 0, meleeT: 0, act: 0,
    };
  }

  /**
   * The witch flies: she floats above the ground and glides straight over rivers and obstacles.
   * Asleep 40-65 s (settled on the ground, slumped, Z z z), awake 30-45 s (hovering by her hut). Awake and the hero
   * within 12 m -> '!' and a chase a little faster than walking (running escapes). Close enough -> she
   * steals (App asks the server), cackles and attacks again. Once hunting she follows the hero ANYWHERE
   * (no leash) until they sleep inside their home or drink the Shadow Veil; flying back home, coming
   * within 9 m of her starts the hunt again. Walking right up to her while she sleeps wakes her, startled.
   */
  private updateWitch(dt: number, t: number) {
    const w = this.wz;
    if (!w || !this.hero) return;
    const NOTICE = 12, REGRAB = 9, WAKE_NEAR = 4, CHASE_SPEED = 4.5, WALK = 1.5, CATCH = 1.2;
    const hx = this.hero.x, hz = this.hero.z;
    const heroD = Math.hypot(hx - w.pos.x, hz - w.pos.y);
    const canAct = this.input.enabled && !this.insideHouse && !this.effectOn('veil');
    const afraid = this.effectOn('ember');
    // the ONLY escape is sleeping in your home (or the Shadow Veil potion): she follows you anywhere
    const safe = this.insideHouse;
    // the defeat scene locks her beside the hero: nothing else may move her
    const set = (s: typeof w.state) => {
      if (w.state === 'gloat' && s !== 'gloat') return;
      if (w.state === 'sleep' && s === 'wake') w.pos.copy(w.home);
      if (s !== w.state) {
        if (s === 'wake') this.onSfx?.('witchWake', w.pos.x, w.pos.y);
        else if (s === 'steal') this.onSfx?.('steal');
        else if (s === 'gloat') this.onSfx?.('witchLaugh', w.pos.x, w.pos.y);
      }
      w.state = s; w.t = 0;
    };
    const moveTo = (tx: number, tz: number, speed: number) => {
      const dx = tx - w.pos.x, dz = tz - w.pos.y, d = Math.hypot(dx, dz);
      if (d < 0.05) return d;
      const step = Math.min(d, speed * dt);
      // she flies: straight over rivers, rocks, trees and fences (only the play area bounds her)
      const P = LAYOUT.play;
      w.pos.set(THREE.MathUtils.clamp(w.pos.x + (dx / d) * step, P.x0, P.x1), THREE.MathUtils.clamp(w.pos.y + (dz / d) * step, P.z0, P.z1));
      const want = Math.atan2(dx, dz);
      w.heading += Math.atan2(Math.sin(want - w.heading), Math.cos(want - w.heading)) * Math.min(1, dt * 8);
      return d;
    };
    w.t += dt;
    w.calm = Math.max(0, w.calm - dt);
    let slump = 0, lean = 0, hop = 0, zzz = 0, alert = 0, spin = 0, hover = 0.55;
    w.castT = Math.max(0, w.castT - dt);
    w.meleeT = Math.max(0, w.meleeT - dt);
    switch (w.state) {
      case 'sleep':
        if (Math.floor(w.t / 2.6) !== Math.floor((w.t - dt) / 2.6)) this.onSfx?.('snore', w.pos.x, w.pos.y);
        slump = 1; zzz = 1; hover = 0;
        w.timer -= dt;
        if (canAct && heroD < WAKE_NEAR) { w.startled = true; set('wake'); }
        else if (w.timer <= 0) { w.startled = false; set('wake'); }
        break;
      case 'wake': { // stretch up out of the slump
        const k = Math.min(1, w.t / 0.9);
        slump = 1 - k * k * (3 - 2 * k); zzz = 1 - k; hover = 0.55 * k;
        if (k >= 1) {
          if (w.startled) set('alert');
          else { set('idle'); w.timer = 30 + Math.random() * 15; }
        }
        break;
      }
      case 'idle': { // slow pacing on a little loop in front of her door
        w.pace += dt * 0.35;
        moveTo(w.home.x + Math.cos(w.pace) * 2.2, w.home.y + Math.sin(w.pace) * 1.4, WALK * 0.6);
        hover = 0.55;
        w.timer -= dt;
        if (afraid && heroD < NOTICE) set('flee');
        else if (canAct && w.calm <= 0 && heroD < NOTICE) set('alert');
        else if (w.timer <= 0) { set('sleep'); w.timer = 40 + Math.random() * 25; }
        break;
      }
      case 'alert': { // spots the hero: turn, '!' pops, a little jump
        const want = Math.atan2(hx - w.pos.x, hz - w.pos.y);
        w.heading += Math.atan2(Math.sin(want - w.heading), Math.cos(want - w.heading)) * Math.min(1, dt * 10);
        const k = Math.min(1, w.t / 0.8);
        alert = 1; hover = 0.55 + Math.sin(k * Math.PI) * 0.6; // rises up as she spots you
        if (w.t === dt) this.onWitch?.('chasing');
        if (k >= 1) set('chase');
        break;
      }
      case 'chase': {
        if (afraid) { set('flee'); break; }
        // a menu is open: she hovers where she is, waiting (no free escape by opening the bag)
        if (this.input.enabled) moveTo(hx, hz, CHASE_SPEED);
        // her power: a pink lava bolt from the staff every ~2.2 s at medium range
        w.fireT -= dt;
        if (w.fireT <= 0 && heroD > 3 && heroD < 15 && this.input.enabled) { w.fireT = 1.6; w.castT = 0.35; this.fireBolt(); }
        lean = 1; hover = 1.0; alert = w.t < 1.2 ? 1 : 0;
        // no leash: she keeps hunting wherever you run, until you sleep at home (or drink the Veil)
        if (safe || this.effectOn('veil')) { this.onWitch?.('escaped'); w.calm = 4; set('return'); }
        else if (heroD < CATCH && w.meleeT <= 0 && this.input.enabled) {
          // she strikes up close (and grabs from the bag), then keeps attacking: she wants the hero gone
          w.meleeT = 1.4; this.onHeroHit?.(25); this.onWitchCatch?.();
          if ((w.state as string) !== 'gloat') set('steal'); // a killing blow starts the defeat scene: stay in it
        }
        break;
      }
      case 'steal': { // cackle: a gleeful spin with a hop, then off home
        const k = Math.min(1, w.t / 0.6);
        spin = k * Math.PI * 2; hover = 1.0 + Math.sin(k * Math.PI) * 0.9;
        if (k >= 1) set(!safe && !this.effectOn('veil') ? 'chase' : 'return'); // straight back into the attack
        break;
      }
      case 'flee': { // Ember Elixir: she shrieks and flies away from the hero
        const dx = w.pos.x - hx, dz = w.pos.y - hz, d = Math.hypot(dx, dz) || 1;
        moveTo(w.pos.x + (dx / d) * 6, w.pos.y + (dz / d) * 6, CHASE_SPEED * 1.1);
        lean = 1; hover = 1.4; alert = 0;
        if (!afraid) { w.calm = 6; set('return'); this.onWitch?.('calm'); }
        break;
      }
      case 'gloat': { // the hero is defeated: she floats beside them doing a little victory routine
        if (w.anchor) w.pos.copy(w.anchor);
        alert = 0;
        const MOVE = 2.6, move = Math.floor(w.t / MOVE) % 4, k = (w.t % MOVE) / MOVE; // 4 moves, 2.6 s each
        w.act = move;
        hover = 0.9 + Math.sin(t * 2.4) * 0.12;
        if (move === 0) { // cackle: quick bobbing laugh, shoulders shaking
          if (k < dt / MOVE) this.onSfx?.('witchLaugh', w.pos.x, w.pos.y);
          hover += Math.abs(Math.sin(k * Math.PI * 7)) * 0.18;
          w.body.rotation.z = Math.sin(t * 28) * 0.05 * (1 - k);
        } else if (move === 1) { // staff flourish: rears back, then a burst of pink sparkles
          w.castT = k < 0.35 ? 0.35 : Math.max(0, 0.35 - (k - 0.35) * 2);
          if (Math.abs(k - 0.4) < dt / MOVE) this.witchSparkleBurst();
        } else if (move === 2) { // taunt: leans toward the fallen hero and back
          const lean2 = Math.sin(k * Math.PI);
          lean = lean2 * 0.9;
          spin = -0.6 * lean2;
        } else { // twirl in the air
          const e = k < 0.7 ? k / 0.7 : 1;
          spin = (e * e * (3 - 2 * e)) * Math.PI * 2;
          hover += Math.sin(Math.min(1, k / 0.7) * Math.PI) * 0.5;
          if (k < 0.7 && Math.random() < 0.5) this.witchSpark();
        }
        break;
      }
      case 'return':
        hover = 0.8;
        if (afraid && heroD < NOTICE) { set('flee'); break; }
        // flying home but you come close again: she turns and hunts you again, no matter what
        if (canAct && heroD < REGRAB) { set('alert'); break; }
        if (moveTo(w.home.x, w.home.y, WALK * 1.3) < 0.3) { set('idle'); w.timer = 20 + Math.random() * 15; this.onWitch?.('calm'); }
        break;
    }
    // pose: slumped asleep, leaning into the chase, breathing all the time
    const b = w.body as THREE.Object3D & { userData: { slump?: number; lean?: number } };
    b.userData.slump = THREE.MathUtils.lerp(b.userData.slump ?? 1, slump, Math.min(1, dt * 6));
    b.userData.lean = THREE.MathUtils.lerp(b.userData.lean ?? 0, lean, Math.min(1, dt * 6));
    const s = b.userData.slump, l = b.userData.lean;
    b.rotation.x = s * 0.42 + l * 0.22 - w.castT * 0.9; // asleep: slumped; flying: leaning in; casting: rears back
    b.position.y = -s * 0.28 + hop;
    // over a building she climbs above its roof, then glides back down
    if (hover > 0) {
      const H = LAYOUT.witchHouse, G = LAYOUT.gemShop;
      const overHut = Math.hypot(w.pos.x - H.p[0], w.pos.y - H.p[1]) < 6.2;
      const overShop = Math.hypot(w.pos.x - G.p[0], w.pos.y - G.p[1]) < G.radius + 1;
      const overHome = this.collision.distanceToHouse(w.pos.x, w.pos.y) < 1;
      if (overHut) hover = Math.max(hover, 6.6); else if (overShop || overHome) hover = Math.max(hover, 7.2);
    }
    // hover height eases up and down; a slow magical bob while airborne
    w.hover = THREE.MathUtils.lerp(w.hover, hover, Math.min(1, dt * (hover > w.hover + 2 ? 6 : 3)));
    const bob = Math.sin(t * 2.1) * 0.12 * Math.min(1, w.hover / 0.4);
    b.scale.set(1, 1 + Math.sin(t * (s > 0.5 ? 1.0 : 1.6)) * (s > 0.5 ? 0.025 : 0.012), 1);
    if (!(w.state === 'gloat' && w.act === 0)) b.rotation.z = Math.sin(t * 0.9) * 0.02 * (1 - l);
    const ground = Math.max(this.heightAt(w.pos.x, w.pos.y), 0); // over the river: float above the water surface
    w.root.visible = w.state !== 'sleep';
    if (w.state === 'sleep') {
      const H = LAYOUT.witchHouse;
      w.root.position.set(H.p[0], this.heightAt(...H.p), H.p[1]);
    } else w.root.position.set(w.pos.x, ground + w.hover + bob, w.pos.y);
    // soft glow on the ground under her while she flies
    w.shadow.position.set(w.pos.x, ground + 0.05, w.pos.y);
    w.shadow.material.opacity = w.state === 'sleep' ? 0 : Math.min(0.6, w.hover * 0.7);
    w.shadow.scale.setScalar(1.6 + w.hover * 0.5);
    // purple sparkle trail while airborne and moving
    w.trailT -= dt;
    const moving = w.state === 'chase' || w.state === 'return' || w.state === 'idle';
    if (w.hover > 0.3 && moving && w.trailT <= 0) {
      w.trailT = w.state === 'chase' ? 0.04 : 0.15;
      const sp = w.trail[w.trailI++ % w.trail.length]!;
      sp.position.set(w.pos.x + (Math.random() - 0.5) * 0.5, ground + w.hover + 0.2 + Math.random() * 0.6, w.pos.y + (Math.random() - 0.5) * 0.5);
      sp.userData.life = 1;
    }
    for (const sp of w.trail) {
      if (sp.userData.life <= 0) { sp.visible = false; continue; }
      sp.visible = true;
      sp.userData.life -= dt * 1.2;
      sp.position.y += dt * 0.35;
      sp.material.opacity = Math.max(0, sp.userData.life) * 0.9;
      sp.scale.setScalar(0.25 + (1 - sp.userData.life) * 0.35);
    }
    w.root.rotation.y = w.heading + spin;
    w.zzz.material.opacity = THREE.MathUtils.lerp(w.zzz.material.opacity, zzz * 0.9, Math.min(1, dt * 4));
    w.zzz.position.y = Number(w.zzz.userData.baseY) + ((t * 0.35) % 1) * 0.6; w.zzz.position.x = 0.3 + Math.sin(t * 1.3) * 0.15;
    w.alert.material.opacity = THREE.MathUtils.lerp(w.alert.material.opacity, alert, Math.min(1, dt * 12));
    const pop = 1 + Math.max(0, 0.5 - w.t) * (w.state === 'alert' ? 1.2 : 0);
    w.alert.scale.set(0.55 * pop, 0.9 * pop, 1);
  }

  /** the Blender street lamp at every lantern-post spot; its glass glows only at night */
  private buildStreetLamps(g: GLTF) {
    const proto = g.scene;
    const lightNode = proto.getObjectByName('lamp_light');
    const lightY = lightNode ? lightNode.position.y : 2.92;
    const halo = radialTexture('rgba(255,236,190,1)', 'rgba(255,190,90,0)');
    const glass = new Set<THREE.MeshStandardMaterial>();
    for (const pr of LAYOUT.props.filter((p) => p.m === 'lantern_post')) {
      const lamp = proto.clone(true);
      lamp.position.set(pr.p[0], this.heightAt(...pr.p) - 0.04, pr.p[1]);
      lamp.rotation.y = pr.r;
      lamp.scale.setScalar(pr.s);
      lamp.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.name === 'lamp_glass') { mat.emissive.set('#FFC46B'); glass.add(mat); }
      });
      this.scene.add(lamp);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: '#FFD08A', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      const at = new THREE.Vector3(pr.p[0], this.heightAt(...pr.p) + lightY * pr.s, pr.p[1]);
      sp.position.copy(at); sp.scale.setScalar(2.4);
      this.scene.add(sp);
      this.lamps.push({ light: at, halo: sp });
    }
    this.lampGlass = [...glass];
  }

  /** testing: show a time of day right away (null = back to the player's clock) */
  setTimeOfDay(p: DayPhase | null) { setTimeOverride(p); this.skyTimer = 0; }

  /**
   * Apply the time of day: sun/moon, sky fill, fog, exposure, river, lamps, lantern, glows.
   * The sky is re-sampled every few seconds from the clock; lamps follow the camera every frame.
   */
  private applyDayCycle(dt: number) {
    this.skyTimer -= dt;
    if (this.skyTimer <= 0) {
      this.skyTimer = 5;
      skyAt(currentHour(), this.sky);
      if (this.sky.phase !== this.phase) { this.phase = this.sky.phase; this.onPhase?.(this.phase); }
      const S = this.sky, night = S.night;
      this.sun.color.copy(S.sun); this.sun.intensity = S.sunI;
      this.sunOffset.set(-14, 26 * S.elev, 10);
      this.hemi.color.copy(S.sky); this.hemi.groundColor.copy(S.ground); this.hemi.intensity = S.hemiI;
      this.fill.intensity = 0.35 * (1 - night) + 0.18 * night;
      this.fill.color.set(night > 0.5 ? '#6F86C8' : '#ADC8EB');
      (this.scene.fog as THREE.Fog).color.copy(S.fog);
      (this.scene.background as THREE.Color).copy(S.fog);
      this.renderer.toneMappingExposure = S.exposure;
      if (this.water) { this.water.uniforms.uSky.value.copy(S.water); this.water.uniforms.uNight.value = night; this.water.uniforms.uSun.value.copy(this.sunOffset).normalize(); }
      const lit = THREE.MathUtils.smoothstep(night, 0.3, 0.8); // lamps & lantern switch on at dusk
      for (const m of this.lampGlass) m.emissiveIntensity = 0.05 + lit * 2.6;
      for (const l of this.lamps) l.halo.material.opacity = 0.9 * lit;
      if (this.hero) this.hero.lanternLevel = lit;
      if (this.houseLight) { this.houseLight.visible = lit > 0.02; this.houseLight.intensity = lit * 7; } // window glow halos stay by day
      this.glowMul = 1 + 0.4 * night;
      for (const b of this.beams) b.visible = night < 0.6;
      const mm = this.motes.material as THREE.PointsMaterial;
      mm.color.set(night > 0.5 ? '#D9FF8A' : '#FFFFFF'); // pollen by day, fireflies at night
      mm.size = 0.16 + 0.1 * night;
    }
    // the lamp lights sit on the lamps nearest to what the camera looks at
    const lit = THREE.MathUtils.smoothstep(this.sky.night, 0.3, 0.8);
    const near = lit > 0.02 ? this.lamps.map((l) => ({ l, d: l.light.distanceToSquared(this.camLook) })).sort((a, b) => a.d - b.d) : [];
    // switch the pool on/off only when crossing dusk/dawn (changing the light count rebuilds shaders once)
    const on = lit > 0.02;
    if (on !== this.lampPool[0]!.visible) this.lampPool.forEach((p) => { p.visible = on; });
    if (on) this.lampPool.forEach((p, i) => {
      const n = near[i];
      if (!n) { p.intensity = 0; return; }
      p.position.copy(n.l.light);
      p.intensity = 8 * lit;
    });
  }

  /** Meshy gem shop in the west meadow; the crystal and lanterns get soft halos. */
  private buildGemShop(g: GLTF) {
    const root = g.scene, S = LAYOUT.gemShop;
    root.name = 'Meshy Gem Shop';
    root.position.set(S.p[0], this.heightAt(...S.p) - 0.08, S.p[1]);
    root.rotation.y = S.r;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
    this.scene.add(root);
    const halo = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
    const add = (p: number[], color: string, size: number, phase: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
      sp.position.set(p[0]!, p[1]!, p[2]!); sp.scale.setScalar(size); sp.userData.phase = phase;
      root.add(sp); this.glows.push(sp);
    };
    add(shopMeta.glow.crystal, '#7FF3FF', 2.6, 0);
    shopMeta.glow.lanterns.forEach((l, i) => add(l, '#FFD27A', 1.5, 1.7 + i));
  }

  /** world point at the foot of the gem shop stairs */
  private shopStepsPoint() {
    const S = LAYOUT.gemShop, d = SHOP_STEPS.rim + 0.6;
    return [S.p[0] + Math.sin(S.r) * d, S.p[1] + Math.cos(S.r) * d] as const;
  }

  private buildHouse(g: GLTF) {
    const root = g.scene;
    root.name = 'Playable Meshy House';
    root.position.set(LAYOUT.house.p[0], this.heightAt(...LAYOUT.house.p), LAYOUT.house.p[1]);
    root.rotation.y = LAYOUT.house.r;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
      // no separate door or dark doorway panel; the door node only marks the entrance point
      if (o.name === 'house_door') { this.houseDoor = o; o.visible = false; }
      if (o.name === 'house_doorway') o.visible = false;
    });
    this.houseRoot = root as THREE.Group;
    this.scene.add(root);

    // Warm interior light and window halos make the cottage readable at a distance.
    const warm = new THREE.PointLight('#FFB85A', 4.0, 12, 2);
    warm.position.set(-1.0, 2.5, 2.1);
    root.add(warm);
    this.houseLight = warm;
    const haloTex = radialTexture('rgba(255,220,150,0.95)', 'rgba(255,170,70,0)');
    for (const [x, z] of [[-1.0, 2.05], [2.8, 1.5], [-2.8, 1.5]]) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: '#FFB85A', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.65 }));
      glow.position.set(x, 2.7, z); glow.scale.set(2.4, 2.4, 1); root.add(glow); this.glows.push(glow);
      glow.userData.phase = x + z;
    }
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.font = 'bold 74px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = '#FFDFA1'; ctx.shadowBlur = 24; ctx.fillStyle = '#FFF2C7'; ctx.fillText('Z z Z', 128, 68);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    this.houseZzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0 }));
    this.houseZzz.position.set(0.5, 6.8, -0.5); this.houseZzz.scale.set(3.2, 1.6, 1); root.add(this.houseZzz);
  }

  private doorWorldPoint() {
    const p = new THREE.Vector3(0, 0, 0);
    if (this.houseDoor) {
      this.houseDoor.getWorldPosition(p);
      p.add(new THREE.Vector3(0.75, 0, 0).applyQuaternion(this.houseDoor.getWorldQuaternion(new THREE.Quaternion())));
    }
    return p;
  }
  private doorNormal() { return new THREE.Vector3(0, 0, 1).applyQuaternion(this.houseRoot!.quaternion).normalize(); }
  /**
   * After keep/sell: put the hero in front of the cottage door or the gem shop stairs, facing
   * it, snap the camera there (hidden behind the UI's iris wipe) and burst sparkles.
   */
  travelTo(dest: 'house' | 'shop') {
    this.onSfx?.('poof');
    let x: number, z: number, bx: number, bz: number;
    if (dest === 'house' && this.houseDoor) {
      const door = this.doorWorldPoint(), n = this.doorNormal();
      x = door.x + n.x * 2.8; z = door.z + n.z * 2.8; bx = door.x; bz = door.z;
    } else {
      const S = LAYOUT.gemShop, d = SHOP_STEPS.rim + 2.2;
      x = S.p[0] + Math.sin(S.r) * d; z = S.p[1] + Math.cos(S.r) * d; bx = S.p[0]; bz = S.p[1];
    }
    this.hero.clearAct(); this.hero.setOpacity(1);
    this.hero.place(x, z, Math.atan2(bx - x, bz - z));
    this.camMode = 'follow';
    this.followPose(this.camPos, this.camLook, false);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    this.arrivalBurst(x, this.heightAt(x, z), z, dest === 'house' ? '#FFC46B' : '#8FD3FF');
  }

  /** a ring of sparkles spiralling up around the hero */
  private arrivalBurst(x: number, y: number, z: number, color: string) {
    const tex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    for (let i = 0; i < 22; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i % 3 ? color : '#FFFFFF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const a0 = (i / 22) * Math.PI * 2, rise = 1.5 + (i % 5) * 0.5, delay = (i % 4) * 0.08;
      this.scene.add(s);
      this.fx.push({ obj: s, t: 0, life: 1.6, update: (k, o) => {
        const q = Math.max(0, k - delay), a = a0 + q * 3, r = 0.6 + q * 1.4;
        o.position.set(x + Math.cos(a) * r, y + 0.2 + q * rise, z + Math.sin(a) * r);
        o.scale.setScalar(0.35 + Math.sin(Math.min(1, q / 1.4) * Math.PI) * 0.5);
        (o as THREE.Sprite).material.opacity = q <= 0 ? 0 : Math.max(0, 1 - q / 1.4);
      } });
    }
  }

  // ------------------------------------------------------------ the witch's lava bolts
  private _pinkTex: THREE.Texture | null = null;
  /** shared glow texture for bolts, embers and splashes (built once) */
  private pinkTex() { return this._pinkTex ??= radialTexture('rgba(255,255,255,1)', 'rgba(255,60,170,0)'); }
  /** a glowing pink lava ball from her staff, aimed a little ahead of the hero */
  private fireBolt() {
    const w = this.wz!;
    const from = new THREE.Vector3(0.5, 2.1, 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), w.root.rotation.y).add(w.root.position);
    const target = new THREE.Vector3(this.hero.x, this.hero.root.position.y + 1.0, this.hero.z);
    const speed = 11, flight = from.distanceTo(target) / speed;
    // lead the target by its current motion
    const hv = this.heroVel;
    target.x += hv.x * flight * 0.8; target.z += hv.y * flight * 0.8;
    const vel = target.sub(from).normalize().multiplyScalar(speed);
    const g = new THREE.Group();
    const tex = this.pinkTex();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: '#FFD1EC' }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#FF3DA8', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95 }));
    glow.scale.setScalar(1.3);
    const outer = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#B03CFF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
    outer.scale.setScalar(2.2);
    g.add(core, glow, outer);
    g.position.copy(from);
    this.scene.add(g);
    this.bolts.push({ obj: g, vel, life: 2.4, trailT: 0 });
    this.puff(from.x, from.y - 0.4, from.z, '#FF6FC8'); // muzzle sparkle at the staff
    this.onSfx?.('bolt', from.x, from.z);
  }
  private updateBolts(dt: number) {
    if (!this.bolts.length) return;
    const tex = this.pinkTex();
    this.bolts = this.bolts.filter((b) => {
      b.life -= dt;
      b.obj.position.addScaledVector(b.vel, dt);
      b.vel.y -= 2.5 * dt; // a slight lob
      const p = b.obj.position;
      // trailing embers
      b.trailT -= dt;
      if (b.trailT <= 0) {
        b.trailT = 0.025;
        const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: Math.random() < 0.5 ? '#FF3DA8' : '#FF9AD5', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        e.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2));
        this.scene.add(e);
        this.fx.push({ obj: e, t: 0, life: 0.45, update: (k, o) => { const q = k / 0.45; o.scale.setScalar(0.5 * (1 - q) + 0.1); (o as THREE.Sprite).material.opacity = 1 - q; o.position.y -= 0.01; } });
      }
      const hx = this.hero.x, hy = this.hero.root.position.y + 0.9, hz = this.hero.z;
      const hit = Math.hypot(p.x - hx, p.y - hy, p.z - hz) < 0.9 && !this.insideHouse;
      const ground = p.y <= this.heightAt(p.x, p.z) + 0.1;
      if (hit || ground || b.life <= 0) {
        this.lavaSplash(p.x, Math.max(this.heightAt(p.x, p.z), p.y - 0.5), p.z, hit);
        this.onSfx?.('boom', p.x, p.z);
        if (hit) this.onHeroHit?.(15);
        this.scene.remove(b.obj);
        return false;
      }
      return true;
    });
  }
  /** pink lava burst; on the ground it leaves a glowing puddle that fades */
  private lavaSplash(x: number, y: number, z: number, onHero: boolean) {
    const tex = this.pinkTex();
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i % 2 ? '#FF3DA8' : '#FFB3E0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const a = (i / 14) * Math.PI * 2, up = 1.5 + Math.random() * 2.5, out = 1.5 + Math.random() * 2;
      this.scene.add(s);
      this.fx.push({ obj: s, t: 0, life: 0.7, update: (k, o) => {
        o.position.set(x + Math.cos(a) * out * k, y + 0.3 + up * k - 6 * k * k, z + Math.sin(a) * out * k);
        o.scale.setScalar(0.45 * (1 - k / 0.7) + 0.1); (o as THREE.Sprite).material.opacity = 1 - k / 0.7;
      } });
    }
    if (onHero) return;
    const puddle = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: tex, color: '#FF3DA8', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    puddle.position.set(x, this.heightAt(x, z) + 0.05, z); puddle.renderOrder = 3;
    this.scene.add(puddle);
    this.fx.push({ obj: puddle, t: 0, life: 1.8, update: (k, o) => { (o as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.9 * (1 - k / 1.8); o.scale.setScalar(1 + k * 0.3); } });
  }

  // ------------------------------------------------------------ healing mushrooms
  /** red-capped, white-spotted glowing mushrooms; walk over one to heal */
  setMushrooms(list: Mushroom[], taken: string[]) {
    for (const it of this.mushrooms) this.scene.remove(it.obj);
    this.mushrooms = [];
    const done = new Set(taken);
    const halo = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
    for (const m of list) {
      if (done.has(m.id)) continue;
      const g = new THREE.Group();
      const body = this.mushroomModel.clone(true); body.name = 'body';
      body.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: '#FF6B8A', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
      glow.position.y = 0.4; glow.scale.setScalar(1.8); glow.name = 'halo';
      const plus = (() => { // a floating green + so it reads as healing
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const x = c.getContext('2d')!; x.fillStyle = '#7CFF9B'; x.strokeStyle = '#163A20'; x.lineWidth = 6;
        x.beginPath(); x.rect(24, 8, 16, 48); x.rect(8, 24, 48, 16); x.fill(); x.stroke();
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
        sp.scale.setScalar(0.4); sp.position.y = 1.15; sp.name = 'plus'; return sp;
      })();
      g.add(body, glow, plus);
      g.scale.setScalar(1.8);
      g.position.set(m.p[0], this.heightAt(...m.p), m.p[1]);
      g.userData.phase = m.p[0];
      this.scene.add(g);
      this.mushrooms.push({ m, obj: g });
    }
  }
  private updateMushrooms(t: number) {
    for (const it of [...this.mushrooms]) {
      const o = it.obj, ph = o.userData.phase as number;
      o.getObjectByName('body')!.scale.setScalar(1 + Math.sin(t * 2.2 + ph) * 0.05);
      (o.getObjectByName('halo') as THREE.Sprite).material.opacity = Math.min(1, (0.5 + Math.sin(t * 2.5 + ph) * 0.2) * this.glowMul);
      o.getObjectByName('plus')!.position.y = 1.15 + Math.sin(t * 2 + ph) * 0.08;
      if (this.hero && this.input.enabled && Math.hypot(it.m.p[0] - this.hero.x, it.m.p[1] - this.hero.z) <= MUSHROOM_PICKUP_RADIUS) {
        if (!this.onMushroom?.(it.m)) continue;
        this.mushrooms = this.mushrooms.filter((x) => x !== it);
        this.puff(o.position.x, o.position.y, o.position.z, '#7CFF9B');
        const y0 = o.position.y;
        this.fx.push({ obj: o, t: 0, life: 0.5, update: (k, ob) => { const e = k / 0.5; ob.position.y = y0 + e * 1.2; ob.scale.setScalar(1.8 * (1 - e)); } });
      }
    }
  }

  // ------------------------------------------------------------ witch's potions
  /**
   * Witch's potion bottles: lathe-turned glass in four shapes (round flask, tall vial, conical flask,
   * faceted crystal), glowing liquid that sloshes, rising bubbles, a gold neck ring, cork + wax seal,
   * a rotating rune circle on the ground and a soft light pillar. All built in code, no textures to load.
   */
  setPotions(spawns: PotionSpawn[], taken: string[]) {
    for (const it of this.potions) { this.scene.remove(it.obj); this.scene.remove(it.obj.userData.rune as THREE.Object3D); }
    this.potions = [];
    const done = new Set(taken);
    const V = (x: number, y: number) => new THREE.Vector2(x, y);
    // bottle profiles (radius, height); the neck starts where the shoulder ends
    const PROFILES = {
      round: [V(0, 0), V(0.17, 0.01), V(0.27, 0.1), V(0.31, 0.24), V(0.28, 0.38), V(0.17, 0.48), V(0.085, 0.53), V(0.08, 0.7), V(0.105, 0.72), V(0.105, 0.75)],
      tall: [V(0, 0), V(0.14, 0.01), V(0.16, 0.06), V(0.16, 0.52), V(0.13, 0.6), V(0.075, 0.65), V(0.072, 0.8), V(0.095, 0.82), V(0.095, 0.85)],
      cone: [V(0, 0), V(0.3, 0.01), V(0.31, 0.06), V(0.13, 0.46), V(0.078, 0.52), V(0.075, 0.68), V(0.1, 0.7), V(0.1, 0.73)],
    };
    const SHAPE: Record<PotionId, { prof: keyof typeof PROFILES; seg: number }> = {
      swift: { prof: 'tall', seg: 32 }, veil: { prof: 'round', seg: 32 }, goldsense: { prof: 'cone', seg: 32 }, ember: { prof: 'cone', seg: 32 },
      heart: { prof: 'round', seg: 32 }, seer: { prof: 'tall', seg: 8 }, moon: { prof: 'round', seg: 7 }, heal: { prof: 'round', seg: 32 },
    };
    const glass = new THREE.MeshPhysicalMaterial({ color: '#F4FBFF', transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
    const gold = new THREE.MeshStandardMaterial({ color: '#F2B632', metalness: 0.95, roughness: 0.22, emissive: '#5A3A00', emissiveIntensity: 0.25 });
    const corkMat = new THREE.MeshStandardMaterial({ color: '#9A6A3A', roughness: 0.95 });
    const halo = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
    const bubbleTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    // rune circle drawn once on a canvas: two rings, little stars and runes
    const runeTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d')!; g.translate(128, 128); g.strokeStyle = '#fff'; g.fillStyle = '#fff';
      g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 96, 0, Math.PI * 2); g.stroke();
      g.font = '700 20px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const runes = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃ';
      for (let i = 0; i < 12; i++) { g.save(); g.rotate((i / 12) * Math.PI * 2); g.fillText(runes[i]!, 0, -107); g.restore(); }
      for (let i = 0; i < 6; i++) { // hexagram points
        const a = (i / 6) * Math.PI * 2, b = ((i + 2) / 6) * Math.PI * 2;
        g.beginPath(); g.moveTo(Math.sin(a) * 90, -Math.cos(a) * 90); g.lineTo(Math.sin(b) * 90, -Math.cos(b) * 90); g.lineWidth = 1.6; g.stroke();
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const pillarTex = (() => {
      const c = document.createElement('canvas'); c.width = 32; c.height = 128;
      const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 128, 0, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
      const gx = g.createLinearGradient(0, 0, 32, 0);
      gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, 32, 128);
      return new THREE.CanvasTexture(c);
    })();
    spawns.forEach((sp, i) => {
      if (done.has(sp.id)) return;
      const def = POTIONS[sp.potion], shape = SHAPE[sp.potion], prof = PROFILES[shape.prof];
      const color = new THREE.Color(def.palette[1]);
      const g = new THREE.Group();
      const bottle = new THREE.Group(); bottle.name = 'body';
      // glass shell
      bottle.add(new THREE.Mesh(new THREE.LatheGeometry(prof, shape.seg), glass));
      // liquid: the same profile, slightly inset, filled to ~70% of the body
      const fillTop = prof.find((p, k) => k > 2 && p.x < 0.1)!.y * 0.78;
      const liquidProf = prof.filter((p) => p.y <= fillTop).map((p) => V(Math.max(0, p.x - 0.022), p.y + 0.012));
      liquidProf.push(V(Math.max(0, (liquidProf.at(-1)?.x ?? 0.1) * 0.98), fillTop), V(0, fillTop));
      const liquidMat = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(def.palette[2]).lerp(color, 0.6), emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.1 });
      const liquid = new THREE.Mesh(new THREE.LatheGeometry(liquidProf, shape.seg), liquidMat); liquid.name = 'liquid';
      bottle.add(liquid);
      // inner glow core so the bottle reads as lit from inside
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: def.palette[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
      core.position.y = fillTop * 0.45; core.scale.setScalar(0.4); core.material.opacity = 0.55; bottle.add(core);
      // neck ring, cork, wax seal
      const neckY = prof.find((p, k) => k > 2 && p.x < 0.1)!.y;
      const neckR = prof.find((p, k) => k > 2 && p.x < 0.1)!.x;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(neckR + 0.012, 0.018, 8, 24), gold); ring.rotation.x = Math.PI / 2; ring.position.y = neckY + 0.02; bottle.add(ring);
      const top = prof.at(-1)!.y;
      const cork = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 0.95, neckR * 0.85, 0.12, 12), corkMat); cork.position.y = top + 0.04; bottle.add(cork);
      const wax = new THREE.Mesh(new THREE.SphereGeometry(neckR * 1.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: def.palette[2], roughness: 0.4, emissive: def.palette[2], emissiveIntensity: 0.2 }));
      wax.position.y = top + 0.09; bottle.add(wax);
      // bubbles rising inside
      const bubbles: THREE.Sprite[] = [];
      for (let k = 0; k < 5; k++) {
        const bub = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex, color: def.palette[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
        bub.scale.setScalar(0.05 + Math.random() * 0.03); bub.userData = { off: Math.random(), x: (Math.random() - 0.5) * 0.18, z: (Math.random() - 0.5) * 0.18, top: fillTop };
        bubbles.push(bub); bottle.add(bub);
      }
      bottle.userData.bubbles = bubbles;
      bottle.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      // outer halo, rune circle on the ground, light pillar
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
      glow.position.y = 0.3; glow.scale.setScalar(sp.potion === 'moon' ? 2.3 : 1.7); glow.name = 'halo';
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: runeTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 }));
      rune.scale.setScalar(sp.potion === 'moon' ? 1.7 : 1.45);
      rune.name = 'rune'; rune.renderOrder = 3;
      const pillar = new THREE.Group(); pillar.name = 'pillar';
      for (const r of [0, Math.PI / 2]) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 4.2), new THREE.MeshBasicMaterial({ map: pillarTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35, side: THREE.DoubleSide }));
        pl.position.y = 2.1; pl.rotation.y = r; pillar.add(pl);
      }
      bottle.position.y = 0.45;
      g.add(bottle, glow, pillar);
      const scale = sp.potion === 'moon' ? 2.7 : 2.3; // readable from the isometric camera
      bottle.scale.setScalar(scale); glow.scale.multiplyScalar(1);
      g.position.set(sp.p[0], this.heightAt(...sp.p), sp.p[1]);
      rune.position.set(sp.p[0], this.heightAt(...sp.p) + 0.04, sp.p[1]);
      this.scene.add(rune);
      g.userData.phase = i * 1.3; g.userData.rune = rune;
      this.scene.add(g);
      this.potions.push({ s: sp, obj: g, pending: false });
    });
  }
  /** server answered: picked (fly up + fade) or not (release so it can be tried again later) */
  collectPotionFx(id: string, ok: boolean) {
    const it = this.potions.find((x) => x.s.id === id);
    if (!it) return;
    if (!ok) { it.pending = false; return; }
    this.potions = this.potions.filter((x) => x !== it);
    this.scene.remove(it.obj.userData.rune as THREE.Object3D);
    const o = it.obj, y0 = o.position.y;
    this.puff(o.position.x, y0 - 0.4, o.position.z, POTIONS[it.s.potion].palette[0]);
    this.fx.push({ obj: o, t: 0, life: 0.6, update: (k, obj) => {
      const e = k / 0.6;
      obj.position.y = y0 + e * 1.8; obj.rotation.y += 0.4; obj.scale.setScalar(1 + e * 0.5);
      obj.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.Material | undefined; if (m) { m.transparent = true; m.opacity = (m.opacity ?? 1) * (1 - e * 0.3); } });
    } });
  }
  /** the card was closed without picking: allow it again once the hero steps away */
  releasePotion(id: string) {
    const it = this.potions.find((x) => x.s.id === id);
    if (it) it.pending = 'away' as unknown as boolean;
  }
  private updatePotions(t: number) {
    for (const it of this.potions) {
      const o = it.obj, ph = o.userData.phase as number;
      const bottle = o.getObjectByName('body')!;
      bottle.rotation.y = t * 0.9 + ph;
      bottle.rotation.z = Math.sin(t * 1.3 + ph) * 0.06; // a gentle sway
      bottle.position.y = 0.55 + Math.sin(t * 2 + ph) * 0.12;
      const liquid = bottle.getObjectByName('liquid')!;
      liquid.rotation.z = Math.sin(t * 2.6 + ph) * 0.05; liquid.rotation.x = Math.cos(t * 2.2 + ph) * 0.05; // slosh
      for (const b of bottle.userData.bubbles as THREE.Sprite[]) {
        const u = b.userData as { off: number; x: number; z: number; top: number };
        const k = (t * 0.45 + u.off) % 1;
        b.position.set(u.x * (1 - k * 0.4), 0.04 + k * (u.top - 0.06), u.z * (1 - k * 0.4));
        b.material.opacity = Math.sin(k * Math.PI) * 0.9;
      }
      (o.getObjectByName('halo') as THREE.Sprite).material.opacity = Math.min(1, (0.5 + Math.sin(t * 3 + ph) * 0.18) * this.glowMul);
      const rune = o.userData.rune as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      rune.rotation.y = t * 0.5 + ph; rune.material.opacity = Math.min(1, (0.55 + Math.sin(t * 2 + ph) * 0.2) * this.glowMul);
      const pillar = o.getObjectByName('pillar')!;
      pillar.children.forEach((c) => { ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (0.4 + Math.sin(t * 1.5 + ph) * 0.12) * this.glowMul; });
      const d = this.hero ? Math.hypot(it.s.p[0] - this.hero.x, it.s.p[1] - this.hero.z) : 99;
      if ((it.pending as unknown) === 'away') { if (d > POTION_PICKUP_RADIUS + 1.2) it.pending = false; continue; }
      if (!it.pending && this.input.enabled && d <= POTION_PICKUP_RADIUS) { it.pending = true; this.onPotion?.(it.s); }
    }
  }

  // ------------------------------------------------------------ daily loot
  /** show today's coins and gems (minus the ones already collected) */
  setLoot(pieces: Loot[], collected: string[]) {
    for (const it of this.loot) this.scene.remove(it.obj);
    this.loot = [];
    const taken = new Set(collected);
    const halo = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
    // gems: flat-shaded facets with clearcoat so every facet flashes as they spin; coins: warm metal
    const gem = (color: string, glowC: string, glowI: number) => new THREE.MeshPhysicalMaterial({
      color, emissive: glowC, emissiveIntensity: glowI, roughness: 0.05, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02,
      flatShading: true, transparent: true, opacity: 0.94 });
    const metal = (color: string, glowC: string, glowI: number) => new THREE.MeshStandardMaterial({ color, emissive: glowC, emissiveIntensity: glowI, metalness: 0.55, roughness: 0.28, flatShading: true });
    const M = {
      gold: metal('#FFD24D', '#B87A00', 0.55), silver: metal('#F2F6FA', '#7E8FA6', 0.45),
      diamond: gem('#E6FBFF', '#7FE6FF', 0.45), jewelR: gem('#FF2E5E', '#B0103E', 0.55), jewelG: gem('#2FE08A', '#0E7A45', 0.55),
    };
    const fallback = new THREE.OctahedronGeometry(0.3);
    const geo = (n: string) => this.lootGeo.get(n) ?? fallback;
    const glint = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    const glow = { gold: '#FFD86B', silver: '#E8F0FF', diamond: '#8FF0FF', jewel: '#FF8FB0' } as const;
    pieces.forEach((l, i) => {
      if (taken.has(l.id)) return;
      const g = new THREE.Group();
      let body: THREE.Object3D;
      if (l.kind === 'gold' || l.kind === 'silver') body = new THREE.Mesh(geo(`loot_${l.kind}`), M[l.kind]);
      else if (l.kind === 'diamond') body = new THREE.Mesh(geo('loot_diamond'), M.diamond);
      else body = i % 2 ? new THREE.Mesh(geo('loot_emerald'), M.jewelG) : new THREE.Mesh(geo('loot_ruby'), M.jewelR);
      // gems sit point-down like a jewel on display; tilt slightly so the table catches the camera
      if (l.kind === 'diamond' || l.kind === 'jewel') body.rotation.x = 0.25;
      body.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      body.name = 'body';
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: glow[l.kind], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
      sp.scale.setScalar(l.kind === 'diamond' ? 1.6 : 1.2); sp.name = 'halo';
      // two little star glints that twinkle around each piece
      const glints = [0, 1].map((k) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint, color: '#FFFFFF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
        s.position.set(k ? -0.22 : 0.24, k ? 0.05 : 0.22, 0.1); s.scale.setScalar(0.22); s.name = `glint${k}`; return s;
      });
      g.add(body, sp, ...glints);
      g.position.set(l.p[0], this.heightAt(...l.p) + 0.7, l.p[1]);
      g.scale.setScalar(LOOT_SCALE); // readable from the isometric gameplay camera
      g.userData.phase = i * 1.7;
      this.scene.add(g);
      this.loot.push({ l, obj: g, pending: false });
    });
  }

  /** server confirmed the pickup: the piece flies up, spins fast and fades out with sparkles */
  collectLootFx(id: string, ok: boolean | 'retry') {
    const it = this.loot.find((x) => x.l.id === id);
    if (!it) return;
    if (ok === 'retry') { setTimeout(() => { it.pending = false; }, 1500); return; } // network hiccup
    if (!ok) { this.scene.remove(it.obj); this.loot = this.loot.filter((x) => x !== it); return; } // server says it's gone
    this.loot = this.loot.filter((x) => x !== it);
    const o = it.obj, y0 = o.position.y;
    this.puff(o.position.x, y0 - 0.4, o.position.z, it.l.kind === 'gold' ? '#FFE08A' : it.l.kind === 'silver' ? '#F2F6FF' : '#BFF6FF');
    this.fx.push({ obj: o, t: 0, life: 0.55, update: (k, obj) => {
      const e = k / 0.55;
      obj.position.y = y0 + e * 1.6;
      obj.rotation.y += 0.5;
      obj.scale.setScalar(LOOT_SCALE * (1 + e * 0.6));
      obj.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.Material | undefined; if (m) { m.transparent = true; m.opacity = 1 - e; } });
    } });
  }

  private updateLoot(t: number) {
    for (const it of this.loot) {
      const o = it.obj;
      o.getObjectByName('body')!.rotation.y = t * 2.2 + o.userData.phase;
      o.position.y = this.heightAt(...it.l.p) + 0.7 + Math.sin(t * 2.4 + o.userData.phase) * 0.08;
      (o.getObjectByName('halo') as THREE.Sprite).material.opacity = Math.min(1, (0.45 + Math.sin(t * 3 + o.userData.phase) * 0.15) * this.glowMul);
      for (let k = 0; k < 2; k++) { // sharp twinkles, out of step with each other
        const gl = o.getObjectByName(`glint${k}`) as THREE.Sprite | undefined;
        if (gl) { const v = Math.max(0, Math.sin(t * 3.1 + o.userData.phase * 2 + k * 2.4)); gl.material.opacity = v ** 6; gl.scale.setScalar(0.12 + v ** 6 * 0.25); }
      }
      if (!it.pending && this.input.enabled && this.hero && Math.hypot(it.l.p[0] - this.hero.x, it.l.p[1] - this.hero.z) <= LOOT_PICKUP_RADIUS) {
        it.pending = true;
        this.onLoot?.(it.l);
      }
    }
  }

  /** Enter instantly: the hero disappears inside, no door or walk animation. */
  async enterHouse() {
    if (this.houseBusy || this.insideHouse || !this.houseRoot) return;
    this.inputBeforeHouse = this.input.enabled; this.input.setEnabled(false);
    this.onSfx?.('door');
    this.hero.setOpacity(0);
    this.insideHouse = true; this.onHouseState?.(true);
  }
  /** After a reload: put the hero back to bed (standing at the door, then inside). */
  async sleepAtHome() {
    if (!this.houseRoot) return;
    const door = this.doorWorldPoint(), n = this.doorNormal();
    this.hero.place(door.x + n.x * 1.7, door.z + n.z * 1.7, Math.atan2(n.x, n.z));
    await this.enterHouse();
  }
  /** Wake instantly: the hero reappears just outside the doorway, facing out. */
  async wakeHouse() {
    if (this.houseBusy || !this.insideHouse || !this.houseRoot) return;
    const door = this.doorWorldPoint(), n = this.doorNormal();
    this.hero.place(door.x + n.x * 1.7, door.z + n.z * 1.7, Math.atan2(n.x, n.z)); this.hero.setOpacity(1);
    this.onSfx?.('door');
    this.insideHouse = false; this.input.setEnabled(this.inputBeforeHouse); this.onHouseState?.(false);
  }
  /** Soft local occlusion anchors vegetation and stones without a full-screen pass. */
  private buildContactShadows() {
    const items = [...LAYOUT.trees.map((t) => ({ ...t, s: t.s * 1.25 })), ...LAYOUT.rocks, ...LAYOUT.bushes].filter((it) => !underBuilding(it.p[0], it.p[1]));
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(14,30,10,0.45)', 'rgba(14,30,10,0)'),
      transparent: true, depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    const transform = new THREE.Object3D();
    items.forEach((it, i) => {
      transform.position.set(it.p[0], this.heightAt(...it.p) + 0.035, it.p[1]);
      transform.scale.setScalar(it.s * 2.0);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
  }

  private buildSpots() {
    const glow = radialTexture('rgba(255,201,77,0.85)', 'rgba(255,201,77,0)');
    const geo = new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2);
    this.spots.forEach((s) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, fog: false }));
      m.position.set(s.p[0], this.heightAt(s.p[0], s.p[1]) + 0.06, s.p[1]);
      m.renderOrder = 3;
      this.scene.add(m);
      this.spotGlows.push(m);
    });
    const n = Math.max(LAYOUT.spots.length, CONFIG.glowingSpots) * 5;
    const geoP = new THREE.BufferGeometry();
    geoP.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.sparkles = new THREE.Points(geoP, new THREE.PointsMaterial({
      size: 0.22, map: radialTexture('rgba(255,255,230,1)', 'rgba(255,220,120,0)'), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, color: '#FFE7A0',
    }));
    this.sparkles.frustumCulled = false;
    this.sparkles.renderOrder = 4;
    this.scene.add(this.sparkles);
  }

  private buildAtmosphere() {
    // pollen / fireflies drifting in a box that travels with the hero
    const n = 160;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 36;
      pos[i * 3 + 1] = 0.4 + Math.random() * 5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.16, map: radialTexture('rgba(255,240,200,1)', 'rgba(255,210,120,0)'), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.85,
    }));
    this.motes.frustumCulled = false;
    this.moteWorld = pos.slice();
    this.scene.add(this.motes);
    // sunbeams slanting through gaps in the canopy around the meadow
    const c = document.createElement('canvas');
    c.width = 64; c.height = 256;
    const x = c.getContext('2d')!;
    const gr = x.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, 'rgba(255,230,170,0)'); gr.addColorStop(0.35, 'rgba(255,230,170,0.5)'); gr.addColorStop(1, 'rgba(255,230,170,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 256);
    const gx = x.createLinearGradient(0, 0, 64, 0);
    gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = gx; x.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    [[-6, -4, 3], [2, -6, 4], [8, -2, 2.6], [-9, 1, 2.4], [-2, 2, 2], [12, -7, 3]].forEach(([bx, bz, w], i) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, 13), new THREE.MeshBasicMaterial({
        map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2, side: THREE.DoubleSide, fog: false,
      }));
      b.position.set(bx, this.heightAt(bx, bz) + 5.5, bz);
      b.rotation.set(0, 0.5, 0.5);
      b.userData.phase = i * 1.7;
      this.scene.add(b);
      this.beams.push(b);
    });
  }

  // ------------------------------------------------------------ game hooks
  /** Player pose for the minimap: world x/z and heading (radians, 0 = +z). */
  heroPose() { return this.hero ? { x: this.hero.x, z: this.hero.z, heading: this.hero.root.rotation.y } : null; }
  static readonly CAM_YAW = CAM_YAW;

  setCamera(mode: CamMode) {
    this.camMode = mode;
    // closeup: the hero stands calmly facing the camera
    // closeup: the hero stands calmly, turned three-quarters toward the result card on his right
    if (mode === 'closeup' && this.hero) {
      this.hero.clearAct();
      const fx = Math.sin(CAM_YAW) * 0.55 + Math.cos(CAM_YAW) * 0.85, fz = Math.cos(CAM_YAW) * 0.55 - Math.sin(CAM_YAW) * 0.85;
      this.hero.faceTowards(this.hero.x + fx, this.hero.z + fz);
    }
  }

  /** spots faded by potions: hidden and not diggable */
  setDimmed(spots: number[]) {
    this.dimmed = new Set(spots);
    this.spotGlows.forEach((m, i) => { m.visible = this.glowing.has(i) && !this.dimmed.has(i); });
  }
  /** minimap: today's diggable spots, all drawn the same (never hints which one hides the treasure) */
  digSpots() {
    return this.spots.flatMap((s, i) => !this.glowing.has(i) || this.dimmed.has(i) ? [] : [{ x: s.p[0], z: s.p[1], dug: this.spotState[i] !== null && this.spotState[i] !== undefined }]);
  }
  /** for Gold Sense: where today's remaining loot is */
  lootPositions() { return this.loot.map((it) => it.l.p); }
  /** healing mushrooms still waiting to be picked (for the minimap) */
  mushroomPositions() { return this.mushrooms.map((it) => it.m.p); }
  /** a timed potion effect starts now */
  startEffect(potion: PotionId) {
    const d = POTIONS[potion].duration;
    this.effect = d ? { potion, until: performance.now() + d * 1000 } : null;
    if (potion === 'veil' && this.wz && (this.wz.state === 'chase' || this.wz.state === 'alert')) { this.onWitch?.('escaped'); this.wz.calm = 2; this.wz.state = 'return'; this.wz.t = 0; }
  }
  private effectOn(p: PotionId) { return !!this.effect && this.effect.potion === p && performance.now() < this.effect.until; }

  /** today's dig spots: move the glows there (they change every day) */
  setSpots(spots: Spot[]) {
    this.spots = spots;
    this.spotState = spots.map(() => null);
    this.spotGlows.forEach((m, i) => {
      const s = spots[i];
      m.visible = !!s;
      if (s) m.position.set(s.p[0], this.heightAt(s.p[0], s.p[1]) + 0.06, s.p[1]);
    });
    const sp = this.sparkles.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = spots.length * 5; i < sp.count; i++) sp.setXYZ(i, 0, -80, 0);
    sp.needsUpdate = true;
  }
  /** only these spots glow, sparkle and can be dug today */
  setGlowing(spots: number[]) {
    this.glowing = new Set(spots);
    this.spotGlows.forEach((m, i) => { m.visible = i < this.spots.length && this.glowing.has(i); });
  }

  markSpot(spot: number, result: SearchResult) {
    this.spotState[spot] = result;
    const m = this.spotGlows[spot].material as THREE.MeshBasicMaterial;
    m.color.set(result === 'treasure' ? '#FFFFFF' : '#555555');
    m.opacity = result === 'treasure' ? 0.9 : 0.25;
  }

  setHints(hints: Hint[]) {
    for (const h of this.hintMeshes) this.scene.remove(h);
    this.hintMeshes = hints.map((h, i) => {
      const last = i === hints.length - 1;
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(h.radius - 0.16, h.radius, 96).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#7ED6C4', transparent: true, depthWrite: false, opacity: last ? 0.95 : 0.4, fog: false }));
      const fill = new THREE.Mesh(new THREE.CircleGeometry(h.radius, 96).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#7ED6C4', transparent: true, depthWrite: false, opacity: last ? 0.16 : 0.06, fog: false }));
      g.add(ring, fill);
      // follow the ground roughly: lift to the highest point under the ring
      let y = -10;
      for (let a = 0; a < 6.28; a += 0.5) y = Math.max(y, this.heightAt(h.x + Math.cos(a) * h.radius, h.z + Math.sin(a) * h.radius));
      g.position.set(h.x, Math.max(y, this.heightAt(h.x, h.z)) + 0.08 + i * 0.01, h.z);
      g.renderOrder = 3;
      this.scene.add(g);
      return g;
    });
  }

  revealAt(spot: number | null, result: SearchResult, treasure?: PublicTreasure) {
    const [x, z] = spot === null ? [this.hero.x, this.hero.z] : this.spots[spot]!.p;
    const y = this.heightAt(x, z);
    this.puff(x, y, z, result === 'treasure' ? '#FFE7A0' : '#C8B48A');
    // the found treasure is shown as its UI card; no 3D model pops out of the ground
    if (result === 'treasure' || !treasure) return;
    const proto = this.treasureProtos.get(treasure.model);
    if (!proto) return;
    const t = proto.clone(true);
    t.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mm) => {
        const c = (mm as THREE.MeshStandardMaterial).clone();
        if (c.name === 'treasure') { c.color.set(treasure.colour); c.emissive.set(treasure.colour); c.emissiveIntensity = 0.45; }
        return c;
      });
      m.material = Array.isArray(m.material) ? mats : mats[0];
      m.castShadow = true;
    });
    t.scale.setScalar(3.6);
    const holder = new THREE.Group();
    holder.add(t);
    const light = new THREE.PointLight(treasure.colour, 5, 6, 2);
    light.position.y = 0.5;
    holder.add(light);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture('rgba(255,236,170,0.9)', 'rgba(255,201,77,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.scale.setScalar(2.6);
    holder.add(halo);
    holder.position.set(x, y, z);
    this.scene.add(holder);
    this.fx.push({ obj: holder, t: 0, life: Infinity, update: (k, o) => {
      const e = 1 - Math.pow(1 - Math.min(1, k / 1.1), 3);
      o.position.y = y + 0.3 + e * 2.2 + Math.sin(k * 2.2) * 0.1;
      t.rotation.y = k * 1.6;
      halo.material.opacity = 0.6 + Math.sin(k * 3) * 0.2;
    } });
  }

  private puff(x: number, y: number, z: number, color: string) {
    const tex = radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false }));
      const a = (i / 8) * Math.PI * 2;
      this.scene.add(s);
      this.fx.push({ obj: s, t: 0, life: 0.8, update: (k, o) => {
        o.position.set(x + Math.cos(a) * k * 1.6, y + 0.3 + k * 1.0, z + Math.sin(a) * k * 1.6);
        o.scale.setScalar(0.5 + k * 1.2);
        (o as THREE.Sprite).material.opacity = 1 - k / 0.8;
      } });
    }
  }

  private findNearSpot() {
    let best: number | null = null, bd: number = CONFIG.searchRadius;
    this.spots.forEach((s, i) => {
      if (this.spotState[i] || !this.glowing.has(i) || this.dimmed.has(i)) return;
      const d = Math.hypot(s.p[0] - this.hero.x, s.p[1] - this.hero.z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  // ------------------------------------------------------------ camera
  /** Briefing: a slow, high drift over the start clearing so the forest fills the screen. */
  private overviewPose(pos: THREE.Vector3, look: THREE.Vector3, t: number) {
    const portrait = this.camera.aspect < 1;
    const yaw = CAM_YAW + Math.sin(t * 0.06) * 0.18;
    look.set((this.hero?.x ?? LAYOUT.start[0]) + Math.sin(t * 0.05) * 1.5, 0.5, (this.hero?.z ?? LAYOUT.start[1]) - 3);
    const d = portrait ? 52 : 46, pitch = 0.9;
    pos.set(look.x + Math.sin(yaw) * Math.cos(pitch) * d, look.y + Math.sin(pitch) * d, look.z + Math.cos(yaw) * Math.cos(pitch) * d);
  }
  /** Gameplay: elevated isometric view following the hero, rotated like the reference map. */
  private followPose(pos: THREE.Vector3, look: THREE.Vector3, close: boolean) {
    const portrait = this.camera.aspect < 1;
    const d = close ? 5.6 : portrait ? 40 : 34; // closeup: hero fills more of the frame
    const pitch = close ? 0.55 : 0.96; // radians above the horizon
    look.set(this.hero.x, this.hero.root.position.y + 0.9, this.hero.z);
    if (close) {
      // frame the hero off-centre so the result card has room: landscape -> hero on the left
      // (look point shifted to screen-right), portrait -> hero in the upper half
      if (!portrait) {
        // centre the hero in the free space left of the ~450 px result panel (wide screens)
        // hero stands just left of the centred result panel (panel left edge = 50% - 80 px)
        const W = this.host.clientWidth || 1;
        const fx = W >= 700 ? 0.5 - 200 / W : 0.5; // hero's wanted screen x (0-1)
        const halfW = d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
        look.add(this.tmpV.set(Math.cos(CAM_YAW), 0, -Math.sin(CAM_YAW)).multiplyScalar((0.5 - fx) * 2 * halfW));
      }
      else look.y -= d * 0.28;
    }
    pos.set(look.x + Math.sin(CAM_YAW) * Math.cos(pitch) * d, look.y + Math.sin(pitch) * d, look.z + Math.cos(CAM_YAW) * Math.cos(pitch) * d);
  }

  private updateCamera(dt: number, t: number) {
    const pos = this.camTarget, look = this.camTargetLook;
    if (this.camMode === 'overview' || !this.hero) this.overviewPose(pos, look, t);
    else if (this.camMode === 'defeat' && this.wz) {
      // frame hero (left) and witch (right): look at the midpoint, a low close camera
      const wx = this.wz.pos.x, wz = this.wz.pos.y;
      look.set((this.hero.x + wx) / 2, this.hero.root.position.y + 1.6, (this.hero.z + wz) / 2);
      const d = 8.6, pitch = 0.28; // a little headroom so her speech bubble fits
      pos.set(look.x + Math.sin(CAM_YAW) * Math.cos(pitch) * d, look.y + Math.sin(pitch) * d, look.z + Math.cos(CAM_YAW) * Math.cos(pitch) * d);
    }
    else this.followPose(pos, look, this.camMode === 'closeup');
    const k = 1 - Math.exp(-dt * (this.camMode === 'overview' ? 1.5 : 3.5));
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    // never dip below the hills between camera and target
    this.camPos.y = Math.max(this.camPos.y, this.heightAt(this.camPos.x, this.camPos.z) + 2.5);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    // shadows follow what the camera looks at
    this.sun.target.position.copy(this.camLook);
    this.sun.position.copy(this.camLook).add(this.sunOffset);
  }

  // ------------------------------------------------------------ loop
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    // joystick 'up' means 'away from the camera': rotate the stick into the isometric view
    const c = Math.cos(CAM_YAW), sn = Math.sin(CAM_YAW);
    this.moveInput.x = this.input.x * c + this.input.y * sn;
    this.moveInput.y = -this.input.x * sn + this.input.y * c;
    this.moveInput.run = this.input.run;
    const hx0 = this.hero.x, hz0 = this.hero.z;
    this.hero.update(dt, this.moveInput);
    if (dt > 0) this.heroVel.set((this.hero.x - hx0) / dt, (this.hero.z - hz0) / dt);
    this.heroRing.position.set(this.hero.x, this.hero.root.position.y + 0.06, this.hero.z);
    (this.heroRing.material as THREE.MeshBasicMaterial).opacity = this.camMode === 'follow' ? 0.55 + Math.sin(t * 3) * 0.2 : 0;
    this.healthArc.position.copy(this.heroRing.position); this.healthArc.position.y += 0.01;
    this.healthTrack.position.copy(this.heroRing.position);
    (this.healthTrack.material as THREE.MeshBasicMaterial).opacity = this.camMode === 'follow' ? 0.55 : 0;
    (this.healthArc.material as THREE.MeshBasicMaterial).opacity = this.camMode === 'follow' ? (this.healthFrac <= 0.3 ? 0.6 + Math.sin(t * 8) * 0.35 : 0.9) : 0;
    const near = this.input.enabled ? this.findNearSpot() : null;
    if (near !== this.nearSpot) { this.nearSpot = near; this.onNearSpot?.(near); }
    const door = this.houseDoor ? this.doorWorldPoint() : null;
    // any side of the cottage counts; a little hysteresis so the buttons don't flicker at the edge
    const houseDist = this.collision.distanceToHouse(this.hero.x, this.hero.z);
    const nearHouse = !!door && !this.insideHouse && !this.houseBusy && this.input.enabled && houseDist <= (this.nearHouse ? 3.0 : 2.2);
    if (nearHouse !== this.nearHouse) { this.nearHouse = nearHouse; this.onNearHouse?.(nearHouse); }
    const [sx, sz] = this.shopStepsPoint();
    const [slx, slz] = gemShopLocal(this.hero.x, this.hero.z);
    const onStairs = Math.abs(slx) < SHOP_STEPS.halfWidth && slz > SHOP_STEPS.inner && slz < SHOP_STEPS.rim + 0.5;
    const nearShop = this.input.enabled && !this.insideHouse && (onStairs || Math.hypot(sx - this.hero.x, sz - this.hero.z) <= 3);
    if (nearShop !== this.nearShop) { this.nearShop = nearShop; this.onNearShop?.(nearShop); }
    this.updateCamera(dt, t);
    this.applyDayCycle(dt);
    this.water.uniforms.uTime.value = t;
    this.canopyUniforms.uHero.value.copy(this.hero.root.position);
    this.canopyUniforms.uCam.value.copy(this.camera.position);
    this.canopyUniforms.uFade.value += (1 - this.canopyUniforms.uFade.value) * Math.min(1, dt * 4);
    this.spotGlows.forEach((m, i) => {
      if (this.spotState[i]) return;
      (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, ((i === near ? 0.95 : 0.45) + Math.sin(t * 2.4 + i) * 0.12) * this.glowMul);
      m.scale.setScalar(i === near ? 1.25 : 1);
    });
    const sp = this.sparkles.geometry.attributes.position as THREE.BufferAttribute;
    this.spots.forEach((s, i) => {
      const gy = this.heightAt(s.p[0], s.p[1]);
      for (let j = 0; j < 5; j++) {
        const ph = t * 0.8 + j * 1.26 + i;
        sp.setXYZ(i * 5 + j, s.p[0] + Math.cos(ph) * 0.6, gy + 0.5 + ((t * 0.4 + j * 0.2 + i * 0.1) % 1) * 1.2 + (this.spotState[i] || !this.glowing.has(i) || this.dimmed.has(i) ? -80 : 0), s.p[1] + Math.sin(ph) * 0.6);
      }
    });
    sp.needsUpdate = true;
    // motes live at fixed world spots (drifting gently); only those that fall out of the view box wrap to its far side
    const mp = this.motes.geometry.attributes.position as THREE.BufferAttribute;
    const W = this.moteWorld, cx = this.camLook.x, cz = this.camLook.z;
    for (let i = 0; i < mp.count; i++) {
      let x = W[i * 3] + Math.sin(t * 0.5 + i) * dt * 0.25, z = W[i * 3 + 2];
      const ly = 0.4 + ((W[i * 3 + 1] - 0.4 + dt * 0.12) % 5);
      if (x - cx > 18) x -= 36; else if (x - cx < -18) x += 36;
      if (z - cz > 14) z -= 28; else if (z - cz < -14) z += 28;
      W[i * 3] = x; W[i * 3 + 1] = ly; W[i * 3 + 2] = z;
      mp.setXYZ(i, x, this.heightAt(x, z) + ly, z);
    }
    mp.needsUpdate = true;
    this.hintMeshes.forEach((m, i) => { m.rotation.y = t * 0.2 * (i % 2 ? -1 : 1); });
    for (const g of this.glows) g.material.opacity = Math.min(1, (0.55 + Math.sin(t * 2.2 + g.userData.phase) * 0.18) * this.glowMul);
    this.updateLoot(t);
    this.updatePotions(t);
    this.updateBolts(dt);
    this.updateMushrooms(t);
    if (this.hero) this.hero.speedMul = this.effectOn('swift') ? 1.4 : 1;
    this.updateWitch(dt, t);
    if (this.houseZzz) {
      this.houseZzz.visible = this.insideHouse;
      this.houseZzz.position.y = 6.8 + Math.sin(t * 1.2) * 0.2;
      this.houseZzz.material.opacity = this.insideHouse ? 0.75 + Math.sin(t * 1.7) * 0.18 : 0;
    }
    for (const b of this.beams) (b.material as THREE.MeshBasicMaterial).opacity = 0.13 + Math.sin(t * 0.6 + b.userData.phase) * 0.06;
    this.fx = this.fx.filter((f) => {
      f.t += dt;
      f.update(f.t, f.obj);
      if (f.t >= f.life) { this.scene.remove(f.obj); return false; }
      return true;
    });
    // resize BEFORE drawing: resizing clears the canvas, so doing it after render shows a black frame
    this.adaptResolution();
    this.cullChunks();
    this.renderer.render(this.scene, this.camera);
  };

  /**
   * Dynamic resolution, aiming for a steady 60 fps. Every 1.5 s window it looks at the average
   * frame time and how much it jitters:
   * - slower than ~58 fps and NOT a frame-rate cap -> drop the pixel budget 15 %;
   * - a cap (macOS Low Power Mode, battery saver, a 30 Hz screen) shows as very even frames at
   *   ~33 ms; then lowering resolution can't help, so it stays sharp;
   * - a drop that made no difference at all is undone (also a cap sign), drops pause 20 s;
   * - smooth at 60 for 5 s -> raise 8 %; a raise that brings the slowness back is undone and
   *   raises pause 30 s, so it never flickers between two sizes.
   */
  private adaptResolution() {
    const now = performance.now(), ft = now - (this.lastFrame || now);
    this.lastFrame = now;
    if (ft <= 0 || ft > 250 || document.hidden) return; // tab switches / hitches are not a signal
    this.frameAvg += (ft - this.frameAvg) * 0.05;
    this.frameVar += ((ft - this.frameAvg) ** 2 - this.frameVar) * 0.05;
    this.resTimer += ft;
    if (this.resTimer < 1500) return;
    const avg = this.frameAvg, jitter = Math.sqrt(this.frameVar);
    const MIN = 900_000, MAX = 3_200_000;
    const set = (b: number) => { this.pixelBudget = b; this.resize(); };
    const last = this.resChange;
    this.resChange = null;
    const windowLong = this.resTimer;
    this.resTimer = 0;
    if (last) {
      if (last.dir < 0 && avg > last.avg * 0.98) { set(last.budget); this.dropsBlockedUntil = now + 20_000; return; } // no gain: capped
      if (last.dir > 0 && avg > Math.max(17.15, last.avg * 1.05)) { set(last.budget); this.raiseBlockedUntil = now + 30_000; return; } // raise made frames slower
    }
    const capped = now < this.dropsBlockedUntil || (avg > 24 && jitter < 1.5); // even ~33 ms frames = a cap, not the GPU
    if (avg > 17.15 && !capped && this.pixelBudget > MIN) {
      // dropping soon after a raise means we found the limit: settle there for a while
      if (now - this.lastRaiseAt < 8000) this.raiseBlockedUntil = now + 30_000;
      this.resChange = { dir: -1, budget: this.pixelBudget, avg };
      set(Math.max(MIN, this.pixelBudget * 0.85));
    } else if ((avg < 16.95 || capped) && windowLong >= 1500 && now > this.raiseBlockedUntil && this.pixelBudget < MAX) {
      this.smoothFor += windowLong;
      if (this.smoothFor >= 5000 || capped) {
        this.smoothFor = 0;
        this.resChange = { dir: 1, budget: this.pixelBudget, avg };
        this.lastRaiseAt = now;
        set(Math.min(MAX, this.pixelBudget * (capped ? 1.2 : 1.08)));
      }
    } else this.smoothFor = 0;
  }

  /**
   * Per-frame, pixel-identical work reduction for the heavy instanced chunks:
   * - shadow pass: a chunk only casts if its shadow (swept from the chunk down along the
   *   sun direction to below the lowest ground) can reach the camera frustum;
   * - canopy chunks away from the camera->hero line swap to the same material without
   *   the dither-fade `discard`, which otherwise disables early depth testing.
   */
  private cullChunks() {
    this.camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    const L = this.lightDir.copy(this.sunOffset).negate().normalize(); // sun -> ground
    const cam = this.canopyUniforms.uCam.value, hero = this.canopyUniforms.uHero.value;
    const ab = this.tmpV2.subVectors(hero, cam), abLen2 = ab.lengthSq();
    for (const c of this.chunks) {
      const { center, radius } = c.sphere;
      // shadow sweep: from the sphere centre until it is below y = -6 (under any valley floor)
      const len = Math.max(0, (center.y + radius + 6) / -L.y);
      const step = Math.max(radius, 1);
      let casts = false;
      for (let d = 0; d <= len + step && !casts; d += step) {
        this.tmpSphere.center.copy(center).addScaledVector(L, Math.min(d, len));
        this.tmpSphere.radius = radius * 1.15 + 0.5;
        casts = this.frustum.intersectsSphere(this.tmpSphere);
      }
      c.im.castShadow = casts;
      if (c.fade && c.plain) {
        // distance from the chunk to the camera->hero segment (fade radius is 3.6 m)
        const t = THREE.MathUtils.clamp(this.tmpV.subVectors(center, cam).dot(ab) / abLen2, 0, 1);
        const dist = this.tmpV.copy(cam).addScaledVector(ab, t).distanceTo(center) - radius;
        c.im.material = dist < 6 ? c.fade : c.plain;
      }
    }
  }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    // Pixel budget (adapted at runtime by adaptResolution): the browser scales the 3D canvas
    // up to the window, while the HTML UI stays sharp.
    this.renderer.setPixelRatio(Math.max(0.6, Math.min(window.devicePixelRatio, 2, Math.sqrt(this.pixelBudget / (w * h)))));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // portrait phones: widen the view a little so the forest still surrounds the hero
    this.camera.fov = this.camera.aspect < 1 ? 46 : 38;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.input.dispose();
    this.hero?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) { (mat as THREE.MeshBasicMaterial).map?.dispose(); mat.dispose(); }
    });
    // the canopy material variant not currently assigned isn't reached by the traverse above
    for (const c of this.chunks) { c.fade?.dispose(); c.plain?.dispose(); }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
