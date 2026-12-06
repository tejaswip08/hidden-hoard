import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Visual-only forest beyond the map edge (tools/blender/build_outer_forest.py): rolling hills, the rivers
 * carrying on down their valleys, and groves of the same tree models (lighter LOD copies), rocks and
 * undergrowth. No collision or gameplay: the hero is still held inside ROAMING_BOUNDS by Collision.
 */
export type OuterData = {
  trees: Record<string, number[][]>;          // LOD mesh name -> [x, y, z, scale, yaw]
  rocks: (string | number)[][];               // [prop mesh, x, y, z, scale, yaw]
  undergrowth: Record<string, number[][]>;    // prop mesh -> [x, y, z, scale, yaw]
};

const CELL = 36; // metres: instance batches are split into cells so off-screen ones are culled

/** sources: the game's own GLBs, so trees near the edge are the ORIGINAL meshes ('full:<node name>') */
export function buildOuterForest(outer: GLTF, data: OuterData, props: GLTF, water: THREE.Material, sources: GLTF[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Outer forest (scenery only)';
  // near ground (0.5 m grid, receives the trees' shadows) and the far rings out to the horizon
  for (const name of ['outer_ground', 'outer_far']) {
    const ground = outer.scene.getObjectByName(name) as THREE.Mesh | undefined;
    if (!ground) continue;
    const gm = ground.material as THREE.MeshStandardMaterial;
    gm.vertexColors = true; gm.roughness = 0.96; gm.metalness = 0;
    ground.receiveShadow = name === 'outer_ground';
    group.add(ground);
  }
  // rivers: a flat water sheet near the map (cut by the banks like the river inside), ribbons far away
  for (const name of ['outer_water', 'outer_water_far']) {
    const river = outer.scene.getObjectByName(name) as THREE.Mesh | undefined;
    if (river) { river.material = water; river.renderOrder = 2; group.add(river); }
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const place = (src: THREE.Mesh, list: number[][], shadow: boolean, receive = shadow) => {
    if (!src?.isMesh || !list.length) return;
    src.updateMatrix();
    const local = src.matrix.clone();
    const mat = (src.material as THREE.MeshStandardMaterial).clone();
    mat.vertexColors = !!src.geometry.attributes.color;
    const cells = new Map<string, number[][]>();
    for (const it of list) {
      const k = `${Math.floor(it[0]! / CELL)},${Math.floor(it[2]! / CELL)}`;
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(it);
    }
    for (const items of cells.values()) {
      const im = new THREE.InstancedMesh(src.geometry, mat, items.length);
      items.forEach((it, i) => {
        p.set(it[0]!, it[1]!, it[2]!); q.setFromAxisAngle(up, it[4]!); s.setScalar(it[3]!);
        im.setMatrixAt(i, m4.compose(p, q, s).multiply(local));
      });
      im.castShadow = shadow; // distant scenery casts no real-time shadows
      im.receiveShadow = receive;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      group.add(im);
    }
  };
  const original = (name: string) => {
    for (const g of sources) { const o = g.scene.getObjectByName(name) as THREE.Mesh | undefined; if (o?.isMesh) return o; }
    return undefined;
  };
  for (const [key, list] of Object.entries(data.trees)) {
    // near the edge: the original trees, casting shadows like the forest inside; far: light LOD copies
    if (key.startsWith('full:')) {
      const src = original(key.slice(5)) as THREE.Mesh;
      // no real-time shadow casting (the shadow pass was the lag): their shade is baked into the ground
      place(src, list, false, true);
    }
    else place(outer.scene.getObjectByName(key) as THREE.Mesh, list, false);
  }
  const byRock = new Map<string, number[][]>();
  for (const [m, ...rest] of data.rocks) (byRock.get(m as string) ?? byRock.set(m as string, []).get(m as string)!).push(rest as number[]);
  for (const [name, list] of byRock) place(props.scene.getObjectByName(name) as THREE.Mesh, list, false);
  for (const [name, list] of Object.entries(data.undergrowth)) place(props.scene.getObjectByName(name) as THREE.Mesh, list, false);
  return group;
}
