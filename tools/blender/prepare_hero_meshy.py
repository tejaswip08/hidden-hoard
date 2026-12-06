"""Clean, optimize, rig and animate the supplied Meshy GLB. Keeps source materials."""
import bpy,bmesh,os,math
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'));H=1.04;TARGET_TRIS=25000
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ROOT+'/art/reference/generated/hero_meshy.glb')
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH'];assert meshes
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:o.select_set(True)
bpy.context.view_layer.objects.active=meshes[0]
if len(meshes)>1:bpy.ops.object.join()
body=bpy.context.object;body.name='Adventurer_Meshy';bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bm=bmesh.new();bm.from_mesh(body.data);bm.verts.ensure_lookup_table();seen=set();islands=[]
for v in bm.verts:
 if v in seen:continue
 stack=[v];seen.add(v);isl=[]
 while stack:
  a=stack.pop();isl.append(a)
  for e in a.link_edges:
   q=e.other_vert(a)
   if q not in seen:seen.add(q);stack.append(q)
 islands.append(isl)
largest=max(map(len,islands));remove=[]
for isl in islands:
 if len(isl)<max(80,largest*.0015):remove.extend(isl)
if remove:bmesh.ops.delete(bm,geom=remove,context='VERTS')
mn=Vector(tuple(min(v.co[i] for v in bm.verts) for i in range(3)));mx=Vector(tuple(max(v.co[i] for v in bm.verts) for i in range(3)));span=mx-mn
if span.y>span.z*1.25:
 for v in bm.verts:v.co=Vector((v.co.x,-v.co.z,v.co.y))
mn=Vector(tuple(min(v.co[i] for v in bm.verts) for i in range(3)));mx=Vector(tuple(max(v.co[i] for v in bm.verts) for i in range(3)));scale=H/(mx.z-mn.z)
for v in bm.verts:v.co=Vector(((v.co.x-(mn.x+mx.x)/2)*scale,-(v.co.y-(mn.y+mx.y)/2)*scale,(v.co.z-mn.z)*scale))
bm.to_mesh(body.data);bm.free();body.data.update()
# Orient front toward -Y. Source front is +Y, so mirror depth after centering.
for v in body.data.vertices:v.co.y=-v.co.y
tris=sum(len(p.vertices)-2 for p in body.data.polygons)
if tris>TARGET_TRIS:
 d=body.modifiers.new('Web optimized decimation','DECIMATE');d.ratio=TARGET_TRIS/tris;bpy.context.view_layer.objects.active=body;bpy.ops.object.modifier_apply(modifier=d.name)
bpy.ops.object.shade_smooth();print('tris',tris,'->',sum(len(p.vertices)-2 for p in body.data.polygons),'height',max(v.co.z for v in body.data.vertices),'feet',min(v.co.z for v in body.data.vertices))
arm=bpy.data.armatures.new('AdventurerRig');rig=bpy.data.objects.new('AdventurerRig',arm);bpy.context.scene.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
f=lambda x,y,z:(x*H,y*H,z*H)
B={'root':(f(0,0,0),f(0,0,.1),None),'hips':(f(0,0,.45),f(0,0,.52),'root'),'spine':(f(0,0,.52),f(0,0,.6),'hips'),'chest':(f(0,0,.6),f(0,0,.7),'spine'),'head':(f(0,0,.71),f(0,0,1),'chest')}
for side,k in (('L',1),('R',-1)):
 B.update({f'upperarm.{side}':(f(.125*k,0,.64),f(.165*k,0,.53),'chest'),f'forearm.{side}':(f(.165*k,0,.53),f(.185*k,-.01,.445),f'upperarm.{side}'),f'hand.{side}':(f(.185*k,-.01,.445),f(.19*k,-.015,.39),f'forearm.{side}'),f'thigh.{side}':(f(.075*k,0,.45),f(.08*k,0,.215),'hips'),f'shin.{side}':(f(.08*k,0,.215),f(.083*k,.005,.065),f'thigh.{side}'),f'foot.{side}':(f(.083*k,.005,.065),f(.083*k,-.11,.02),f'shin.{side}')})
for n,(head,tail,parent) in B.items():
 bone=arm.edit_bones.new(n);bone.head=head;bone.tail=tail
 if parent:bone.parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
# Explicit inverse-distance fallback: nearest three bone segments, normalized weights.
segs=[(bn.name,rig.matrix_world@bn.head_local,rig.matrix_world@bn.tail_local) for bn in arm.bones if bn.name!='root'];groups={n:body.vertex_groups.new(name=n) for n,_,_ in segs}
for v in body.data.vertices:
 co=body.matrix_world@v.co;ds=[]
 for n,a,b in segs:
  ab=b-a;u=max(0,min(1,(co-a).dot(ab)/max(ab.length_squared,1e-8)));ds.append((max((co-(a+ab*u)).length,1e-4),n))
 top=sorted(ds)[:3];ws=[1/d**4 for d,_ in top];total=sum(ws)
 for (_,n),w in zip(top,ws):groups[n].add([v.index],w/total,'REPLACE')
mod=body.modifiers.new('Armature','ARMATURE');mod.object=rig;body.parent=rig
source=open(ROOT+'/tools/blender/build_hero.py').read();a=source.index('# ------------------------------------------------------------------ animation');z=source.index('# ------------------------------------------------------------------ export');exec(compile(source[a:z],ROOT+'/tools/blender/build_hero.py','exec'),{'bpy':bpy,'math':math,'rig':rig,'Vector':Vector})
for im in bpy.data.images:
 if im.source=='FILE' and max(im.size)>1024:im.scale(1024,1024)
 if im.source=='FILE' and not im.packed_file:
  try:im.pack()
  except:pass
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=ROOT+'/public/models/adventurer.glb',export_format='GLB',use_selection=True,export_apply=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_force_sampling=True)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/adventurer_ai.blend');print('MESHY HERO EXPORTED',len(arm.bones),len(rig.animation_data.nla_tracks))
