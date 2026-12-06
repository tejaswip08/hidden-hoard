import bpy, math, os, random
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'))
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(21)
def mat(name,color,rough=.65):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Roughness'].default_value=rough;return m
red=mat('Velvet cranberry',(.55,.025,.065),.38);light=mat('Coral cap rim',(.92,.12,.13));cream=mat('Warm ivory',(.92,.78,.53));gill=mat('Rose underside',(.42,.16,.12));spot=mat('Pearl freckles',(1,.92,.71),.4)
parts=[]
def surface(name,profile,cx,cy,scale,material):
 verts=[];faces=[];N=40
 for j,(r,z) in enumerate(profile):
  for i in range(N):
   a=i*math.tau/N;w=1+.045*math.sin(a*3+.4)+.025*math.cos(a*7);verts.append((cx+scale*(r*w*math.cos(a)+.035*z*z),cy+scale*r*w*math.sin(a),scale*(z+.013*math.sin(a*5)*r)))
 for j in range(len(profile)-1):
  for i in range(N):a=j*N+i;b=j*N+(i+1)%N;faces.append((a,b,b+N,a+N))
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update();obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj);obj.data.materials.append(material);parts.append(obj)
 for p in mesh.polygons:p.use_smooth=True
 return obj
for cx,cy,s in [(0,0,1),(.36,.18,.62),(-.28,.24,.45)]:
 surface('Curved tapered stem',[(0,0),(.12,.015),(.10,.07),(.075,.2),(.065,.33),(.09,.42),(0,.44)],cx,cy,s,cream)
 cap=surface('Sculpted scalloped cap',[(0,.39),(.12,.365),(.25,.36),(.33,.39),(.345,.43),(.32,.49),(.26,.57),(.16,.63),(0,.65)],cx,cy,s,red)
 cap.data.materials.append(light);cap.data.materials.append(gill)
 for p in cap.data.polygons:
  band=p.index//40;p.material_index=2 if band<2 else 1 if band<4 else 0
 for i in range(24):
  a=i*math.tau/24
  curve=bpy.data.curves.new('Radial gill','CURVE');curve.dimensions='3D';curve.bevel_depth=.0035*s;curve.bevel_resolution=0;sp=curve.splines.new('POLY');sp.points.add(2)
  for point,(r,z) in zip(sp.points,[(.08,.385),(.18,.36),(.30,.385)]):point.co=(cx+r*s*math.cos(a),cy+r*s*math.sin(a),z*s,1)
  o=bpy.data.objects.new('Underside gill',curve);bpy.context.collection.objects.link(o);o.data.materials.append(cream);parts.append(o)
 for i in range(18):
  a=i*2.399;r=.29*math.sqrt((i+.5)/18)
  profile=[(0,.65),(.16,.63),(.26,.57),(.32,.49),(.345,.43)]
  rr=r/(1+.045*math.sin(a*3+.4)+.025*math.cos(a*7))
  lo,hi=next((profile[j],profile[j+1]) for j in range(len(profile)-1) if profile[j][0]<=rr<=profile[j+1][0])
  z=lo[1]+(hi[1]-lo[1])*(rr-lo[0])/(hi[0]-lo[0])+.014
  bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=(cx+s*(r*math.cos(a)+.035*z*z),cy+s*r*math.sin(a),s*z))
  o=bpy.context.object;o.name='Raised ivory cap freckle';size=s*random.uniform(.018,.036);o.scale=(size,size*.8,.009*s);o.data.materials.append(spot);parts.append(o)
# Export just the authored mushroom cluster; stage is preview only.
bpy.ops.object.select_all(action='DESELECT')
for o in parts:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=ROOT+'/public/models/healing_mushroom.glb',export_format='GLB',use_selection=True,export_animations=False)
bpy.ops.object.camera_add(location=(1.65,-2.25,1.65));cam=bpy.context.object;cam.rotation_euler=(Vector((.02,.08,.3))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=1.75;bpy.context.scene.camera=cam
for pos,energy,size in [((1,-2,3),170,3),((-2,0,2),90,2)]:
 bpy.ops.object.light_add(type='AREA',location=pos);o=bpy.context.object;o.data.energy=energy;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
scene=bpy.context.scene;scene.world=bpy.data.worlds.new('Mushroom studio');scene.world.color=(.16,.18,.21);scene.render.engine='CYCLES';scene.cycles.samples=32;scene.render.resolution_x=700;scene.render.resolution_y=700;scene.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/healing_mushroom.blend');scene.render.filepath=ROOT+'/art/healing_mushroom_preview.png';bpy.ops.render.render(write_still=True)
