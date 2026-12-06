import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSETS } from '../assets';
import { LAYOUT, polyField, type Line } from '../../shared/layout';

/** Decorative exterior only: no collision, gameplay or layout data is changed. */
export function buildSurroundings(terrain: GLTF, props: GLTF, approved: GLTF, waterMaterial: THREE.ShaderMaterial): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Distant wilderness';
  terrain.scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const samples: { x: number; y: number; z: number; color: THREE.Color }[] = [];
  const meshes: THREE.Mesh[] = [];
  terrain.scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !m.name.startsWith('water')) { meshes.push(m); box.expandByObject(m); }
  });
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    const col = mesh.geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (Math.min(Math.abs(v.x-box.min.x), Math.abs(v.x-box.max.x), Math.abs(v.z-box.min.z), Math.abs(v.z-box.max.z)) > 0.08) continue;
      samples.push({ x:v.x, y:v.y, z:v.z, color: col ? new THREE.Color().fromBufferAttribute(col,i) : new THREE.Color('#719538') });
    }
  }
  if (!samples.length) return group;
  const edge = (x:number,z:number) => {
    let best = samples[0]!, d = Infinity;
    for (const p of samples) { const n=(x-p.x)**2+(z-p.z)**2; if(n<d){d=n;best=p;} }
    return best;
  };
  const outside = (x:number,z:number) => Math.max(box.min.x-x,x-box.max.x,box.min.z-z,z-box.max.z);
  const rivers: Line[]=[];
  for(const river of LAYOUT.rivers) for(const reverse of [false,true]) {
    const points=reverse?[...river].reverse():river;
    const a=points[0]!, b=points[Math.min(5,points.length-1)]!;
    if(outside(a[0],a[1]) < -1)continue;
    const dx=a[0]-b[0],dz=a[1]-b[1],len=Math.hypot(dx,dz), ux=dx/len,uz=dz/len;
    const line:Line=[...points.slice(0,6).reverse()];
    for(let d=3;d<=155;d+=3){const bend=Math.sin(d*.035)*Math.min(d*.16,9);line.push([a[0]+ux*d-uz*bend,a[1]+uz*d+ux*bend,a[2]*(1+.15*Math.sin(d*.04))]);}
    rivers.push(line);
  }
  const bank=(x:number,z:number)=>rivers.reduce((best,r)=>{const [d,w]=polyField(r,x,z);return Math.min(best,d-w);},Infinity);
  const height = (x:number,z:number) => {
    const bx=THREE.MathUtils.clamp(x,box.min.x,box.max.x), bz=THREE.MathUtils.clamp(z,box.min.z,box.max.z);
    const d=Math.hypot(x-bx,z-bz), e=edge(bx,bz);
    const hills=3+3*Math.sin(x*.055+z*.031)**2+2*Math.cos(z*.081-x*.023);
    const mountains=13+18*Math.abs(Math.sin(x*.021+z*.017))*Math.abs(Math.cos(z*.027-x*.014));
    const rolling=THREE.MathUtils.lerp(e.y,hills,THREE.MathUtils.smoothstep(d,0,22)) + mountains*THREE.MathUtils.smoothstep(d,40,110);
    const valley=THREE.MathUtils.lerp(-.88,rolling,THREE.MathUtils.smoothstep(bank(x,z),-.3,10));
    return THREE.MathUtils.lerp(e.y,valley,THREE.MathUtils.smoothstep(d,0,2));
  };
  // Matching perimeter vertices keep the original terrain edge sealed.
  const perimeter: [number,number][]=[];
  const nx=Math.ceil((box.max.x-box.min.x)/.5), nz=Math.ceil((box.max.z-box.min.z)/.5);
  for(let i=0;i<nx;i++)perimeter.push([THREE.MathUtils.lerp(box.min.x,box.max.x,i/nx),box.min.z]);
  for(let i=0;i<nz;i++)perimeter.push([box.max.x,THREE.MathUtils.lerp(box.min.z,box.max.z,i/nz)]);
  for(let i=0;i<nx;i++)perimeter.push([THREE.MathUtils.lerp(box.max.x,box.min.x,i/nx),box.max.z]);
  for(let i=0;i<nz;i++)perimeter.push([box.min.x,THREE.MathUtils.lerp(box.max.z,box.min.z,i/nz)]);
  const rings=[0,.5,1,...Array.from({length:25},(_,i)=>2+i*2),60,72,88,108,132,160];
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const cx=(box.min.x+box.max.x)/2, cz=(box.min.z+box.max.z)/2;
  for(const distance of rings) for(const [bx,bz] of perimeter){
    const x=cx+(bx-cx)*(1+distance/((box.max.x-box.min.x)/2));
    const z=cz+(bz-cz)*(1+distance/((box.max.z-box.min.z)/2));
    positions.push(x,height(x,z),z);
    const color=edge(bx,bz).color.clone().lerp(new THREE.Color('#486548'),THREE.MathUtils.smoothstep(distance,3,60));
    const riverBank=bank(x,z);
    color.lerp(new THREE.Color('#A48E59'),(1-THREE.MathUtils.smoothstep(riverBank,0,3))*THREE.MathUtils.smoothstep(distance,0,3));
    color.multiplyScalar(.94+.06*Math.sin(x*.3+Math.sin(z*.2)));
    colors.push(color.r,color.g,color.b);
  }
  const n=perimeter.length;
  for(let r=0;r<rings.length-1;r++)for(let i=0;i<n;i++){
    const a=r*n+i,b=r*n+(i+1)%n,c=a+n,d=b+n;
    indices.push(a,c,b,b,c,d);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const ground=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,side:THREE.DoubleSide}));
  ground.name='Continuous exterior hills'; ground.receiveShadow=true; group.add(ground);
  // Continue only the water beyond the original mesh; reuse its animated material.
  const wp:number[]=[], wi:number[]=[], wc:number[]=[];
  for(const river of rivers)for(let i=1;i<river.length;i++){
    let a=river[i-1]!; const b=river[i]!;
    if(outside(b[0],b[1])<1.8)continue;
    if(outside(a[0],a[1])<1.8){const t=(1.8-outside(a[0],a[1]))/(outside(b[0],b[1])-outside(a[0],a[1]));a=[THREE.MathUtils.lerp(a[0],b[0],t),THREE.MathUtils.lerp(a[1],b[1],t),THREE.MathUtils.lerp(a[2],b[2],t)];}
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),nx=-dz/len,nz=dx/len;
    const k=wp.length/3;
    for(const t of [a,b])for(const sign of [-1,1]){wp.push(t[0]+nx*t[2]*.5*sign,-.32,t[1]+nz*t[2]*.5*sign);wc.push(.45,(dx/len+1)/2,(dz/len+1)/2);}
    wi.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(wp,3));wg.setAttribute('color',new THREE.Float32BufferAttribute(wc,3));wg.setIndex(wi);wg.computeVertexNormals();
  const water=new THREE.Mesh(wg,waterMaterial);water.name='Distant river continuation';water.renderOrder=2;group.add(water);
  let seed=84721;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const batches=new Map<string,{src:THREE.Mesh;matrices:THREE.Matrix4[]}>();
  const q=new THREE.Quaternion(), scale=new THREE.Vector3(), p=new THREE.Vector3(), up=new THREE.Vector3(0,1,0);
  const add=(src:THREE.Mesh,x:number,z:number,s:number,angle:number)=>{
    if(!src?.isMesh)return;
    const key=`${src.name}:${Math.floor(x/28)}:${Math.floor(z/28)}`;
    const batch=batches.get(key)??{src,matrices:[]}; src.updateMatrix();
    p.set(x,height(x,z)-.06,z);q.setFromAxisAngle(up,angle);scale.setScalar(s);
    batch.matrices.push(new THREE.Matrix4().compose(p,q,scale).multiply(src.matrix));batches.set(key,batch);
  };
  const prop=(name:string)=>props.scene.getObjectByName(name) as THREE.Mesh;
  const placed:[number,number,number][]=[];
  // Groves follow broad irregular habitat patches, with deliberate meadow gaps.
  for(let attempt=0;attempt<4200;attempt++){
    const x=box.min.x-95+random()*(box.max.x-box.min.x+190),z=box.min.z-95+random()*(box.max.z-box.min.z+190),d=outside(x,z);
    if(d<3||d>92||bank(x,z)<3)continue;
    const colony=Math.sin(x*.073+Math.sin(z*.041)*2)+Math.cos(z*.091-x*.024);
    if(colony<-.5 || random()>.68)continue;
    const size=THREE.MathUtils.lerp(.85,.48,THREE.MathUtils.smoothstep(d,15,90))*(.8+random()*.5);
    const spacing=d<30?7.5:5.5;
    if(placed.some(t=>Math.hypot(x-t[0],z-t[1])<spacing))continue;
    placed.push([x,z,size]);
    const angle=random()*Math.PI*2;
    const species=d>50?'pine': ['birch_lime','birch','birch_silver','birch_lime','birch','birch_lime','birch_silver','mystic'][Math.abs(Math.floor(x/23)+Math.floor(z/27))%8]!;
    if(species==='pine')add(prop(ASSETS.propMeshes.pines[random()>.5?1:0]),x,z,size,angle);
    else for(const part of ['wood','leaves'])add(approved.scene.getObjectByName(`review_${species}_${part}`) as THREE.Mesh,x,z,size,angle);
    if(d<35 && random()<.45)add(prop(ASSETS.propMeshes.bush),x+2,z+1,.7+random()*.6,angle);
  }
  for(let i=0;i<2800;i++){
    const x=box.min.x-38+random()*(box.max.x-box.min.x+76),z=box.min.z-38+random()*(box.max.z-box.min.z+76),d=outside(x,z);
    if(d<1||d>36||bank(x,z)<.8)continue;
    const patch=Math.sin(x*.19+Math.cos(z*.12))+Math.cos(z*.22);
    if(patch<-.1)continue;
    const r=random(),name=r<.55?ASSETS.propMeshes.grass:r<.77?ASSETS.propMeshes.flower:r<.89?ASSETS.propMeshes.bush:r<.98?ASSETS.propMeshes.rocks[i%3]!: 'prop_log';
    add(prop(name),x,z,.55+random()*.8,random()*Math.PI*2);
  }
  for(const {src,matrices} of batches.values()){
    const material=(src.material as THREE.MeshStandardMaterial).clone();
    material.vertexColors=!!src.geometry.attributes.color;
    material.transparent=false;material.opacity=1;material.depthWrite=true;
    // Exterior trees never use the playable canopy-fade shader.
    const mesh=new THREE.InstancedMesh(src.geometry,material,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.computeBoundingSphere();
    mesh.name='Wilderness grove';mesh.receiveShadow=true;group.add(mesh);
  }
  return group;
}
