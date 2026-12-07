import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSETS } from '../assets';
import { crossingAt, waterField } from '../../shared/layout';
import { CONFIG } from '../../shared/config';
import type { Collision } from './collision';

export type HeroAnim = keyof typeof ASSETS.clips;

/** The adventurer: rigged Blender model, animation state machine, movement. */
export class Hero {
  root = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<HeroAnim, THREE.AnimationAction>();
  private current: HeroAnim = 'idle';
  private heading = 0;
  private swimBlend = 0;
  private swimTime = 0;
  private swimBones: { bone: THREE.Bone; rest: THREE.Quaternion }[] = [];
  /** an animation that overrides locomotion until it ends (search) or forever (cheer/sad) */
  private override: { anim: HeroAnim; until: number } | null = null;
  private lantern: THREE.PointLight;
  /** potion boost (Swiftfoot Tonic): 1 normally */
  speedMul = 1;
  private lanternGlow: THREE.Sprite;
  /** 0 by day ... 1 at night (set by the world's day cycle) */
  lanternLevel = 0;
  speed = 0;
  /** called on each footfall while walking */
  onStep: ((kind: 'step' | 'run' | 'splash' | 'swim') => void) | null = null;
  private stride = 0;
  private fadeMaterials: { material: THREE.Material; transparent: boolean; opacity: number; depthWrite: boolean }[] = [];

  constructor(gltf: GLTF, private collision: Collision, private heightAt: (x: number, z: number) => number) {
    const model = gltf.scene;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!this.fadeMaterials.some((entry) => entry.material === mat)) {
            this.fadeMaterials.push({ material: mat, transparent: mat.transparent, opacity: mat.opacity, depthWrite: mat.depthWrite });
          }
          const s = mat as THREE.MeshStandardMaterial;
          if (s.name === 'glow') s.emissiveIntensity = 2.2;
        }
      }
    });
    model.traverse(o => { if ((o as THREE.Bone).isBone && /upperarm|forearm|thigh|shin/.test(o.name)) this.swimBones.push({ bone: o as THREE.Bone, rest: o.quaternion.clone() }); });
    this.root.add(model);
    // Scale: the hero is ~1 unit tall in Blender; the trees ~3. Slightly larger reads better on a phone.
    model.scale.setScalar(CONFIG.heroScale);
    this.mixer = new THREE.AnimationMixer(model);
    for (const [key, name] of Object.entries(ASSETS.clips) as [HeroAnim, string][]) {
      const clip = gltf.animations.find((a) => a.name === name);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      if (key === 'cheer' || key === 'sad') {
        a.setLoop(key === 'sad' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        a.clampWhenFinished = true;
      }
      this.actions.set(key, a);
    }
    this.actions.get('idle')?.play();
    // warm lantern glow on the backpack
    this.lantern = new THREE.PointLight("#FFC94D", 0, 6, 2);
    this.lantern.position.set(-0.25, 1.05, -0.3);
    this.root.add(this.lantern);
    // glow around the lantern glass, only visible at night
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,225,150,1)'); gr.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    this.lanternGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.lanternGlow.position.copy(this.lantern.position);
    this.lanternGlow.scale.setScalar(1.1);
    this.root.add(this.lanternGlow);
  }

  get x() { return this.root.position.x; }
  get z() { return this.root.position.z; }

  place(x: number, z: number, heading = 0) {
    this.root.position.set(x, this.heightAt(x, z), z);
    this.heading = heading;
    this.root.rotation.y = heading;
  }

  private play(anim: HeroAnim, fade = 0.22) {
    if (anim === this.current) return;
    const next = this.actions.get(anim);
    const prev = this.actions.get(this.current);
    if (!next) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    // match gait phase so walk <-> run blends without foot sliding
    if (prev && (anim === 'walk' || anim === 'run') && (this.current === 'walk' || this.current === 'run')) {
      next.time = (prev.time / prev.getClip().duration) * next.getClip().duration;
    }
    prev?.fadeOut(fade);
    this.current = anim;
  }

  /** Play a one-off action. Search locks movement for its duration; cheer/sad hold. */
  act(anim: HeroAnim, seconds = Infinity) {
    this.override = { anim, until: performance.now() + seconds * 1000 };
    this.play(anim, 0.15);
  }
  clearAct() { this.override = null; }
  setOpacity(opacity: number) {
    const a = THREE.MathUtils.clamp(opacity, 0, 1);
    for (const entry of this.fadeMaterials) {
      entry.material.transparent = a < 1 || entry.transparent;
      entry.material.opacity = a * entry.opacity;
      entry.material.depthWrite = a >= 1 ? entry.depthWrite : false;
      entry.material.needsUpdate = true;
    }
  }
  get busy() { return this.override !== null; }

  faceTowards(x: number, z: number) {
    this.heading = Math.atan2(x - this.x, z - this.z);
  }

  update(dt: number, input: { x: number; y: number; run: boolean }) {
    const now = performance.now();
    if (this.override && now > this.override.until) this.override = null;
    let mag = Math.min(1, Math.hypot(input.x, input.y));
    // cheer/sad are held poses: walking away ends them (search still locks movement)
    if (this.override && mag >= 0.12 && (this.override.anim === 'sad' || this.override.anim === 'cheer')) this.override = null;
    if (this.override) mag = 0;
    const run = input.run || mag > 0.8;
    const bank = crossingAt(this.x, this.z) ? 1 : waterField(this.x, this.z);
    const swimming = bank < -1.8;
    const waterSpeed = swimming ? 0.45 : bank < -0.15 ? 0.6 : 1;
    const target = mag < 0.12 ? 0 : (run ? CONFIG.runSpeed : CONFIG.walkSpeed) * Math.max(0.55, mag) * this.speedMul * waterSpeed;
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    if (mag >= 0.12) this.heading = Math.atan2(input.x, input.y);
    if (this.speed > 0.05) {
      const dx = Math.sin(this.heading) * this.speed * dt;
      const dz = Math.cos(this.heading) * this.speed * dt;
      const [nx, nz] = this.collision.move(this.x, this.z, this.x + dx, this.z + dz);
      this.root.position.x = nx;
      this.root.position.z = nz;
      this.stride += this.speed * dt;
      const strideLen = swimming ? 1.6 : run ? 1.5 : 1.1;
      if (this.stride > strideLen) { this.stride = 0; this.onStep?.(swimming ? 'swim' : bank < -0.15 ? 'splash' : run ? 'run' : 'step'); }
    }
    // ground follow, smoothed
    const nextBank = crossingAt(this.x, this.z) ? 1 : waterField(this.x, this.z);
    const immersed = THREE.MathUtils.smoothstep(-nextBank, 0, 0.8);
    const gy = nextBank < 0 ? THREE.MathUtils.lerp(this.heightAt(this.x, this.z), -1.15, immersed) : this.heightAt(this.x, this.z);
    this.root.position.y += (gy - this.root.position.y) * Math.min(1, dt * 14);
    // turn smoothly along the shortest arc
    let d = this.heading - this.root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.root.rotation.y += d * Math.min(1, dt * 12);

    if (!this.override) this.play(swimming ? 'idle' : this.speed < 0.25 ? 'idle' : this.speed > (CONFIG.walkSpeed + CONFIG.runSpeed) / 2 ? 'run' : 'walk');
    // keep the gait in step with ground speed
    const walk = this.actions.get('walk'), runA = this.actions.get('run');
    if (walk) walk.timeScale = Math.max(0.7, this.speed / CONFIG.walkSpeed);
    if (runA) runA.timeScale = Math.max(0.8, this.speed / CONFIG.runSpeed);
    const flicker = 1 + Math.sin(now * 0.008) * 0.1 + Math.sin(now * 0.021) * 0.05;
    this.lantern.visible = this.lanternLevel > 0.02; // off by day: no per-pixel cost
    this.lantern.intensity = 3.2 * flicker * this.lanternLevel;
    this.lanternGlow.material.opacity = 0.85 * flicker * this.lanternLevel;
    this.mixer.update(dt);
    this.swimTime += dt;
    this.swimBlend = THREE.MathUtils.lerp(this.swimBlend, swimming && !this.override ? 1 : 0, 1 - Math.exp(-dt * 5));
    for (const { bone, rest } of this.swimBones) {
      const side = bone.name.endsWith('L') ? 1 : -1;
      const phase = this.swimTime * (this.speed > 0.25 ? 3.8 : 2.3);
      const arm = bone.name.includes('arm');
      const bend = arm ? -0.65 + Math.sin(phase) * 0.5 : Math.sin(phase + side * Math.PI / 2) * 0.32;
      const stroke = new THREE.Quaternion().setFromEuler(new THREE.Euler(bend, 0, arm ? side * (0.65 + Math.cos(phase) * 0.4) : 0));
      const pose = rest.clone().multiply(stroke);
      bone.quaternion.slerp(pose, this.swimBlend);
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
