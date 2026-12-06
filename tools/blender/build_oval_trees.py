"""Hand-shaped oval leaf blades and swept, fluted trunks. Separate replacement library."""
import bpy, math, random, os, json
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'));os.chdir(ROOT)
bpy.ops.wm.read_factory_settings(use_empty=True)
def rgb(h):
 return tuple(((h>>s&255)/255/12.92 if (h>>s&255)/255<.04045 else (((h>>s&255)/255+.055)/1.055)**2.4) for s in (16,8,0))
class Mesh:
 def __init__(self):self.v=[];self.f=[];self.c=[]
 def vert(self,p):self.v.append(tuple(p));return len(self.v)-1
 def face(self,idx,c):self.f.append(idx);self.c.append(c)
 def save(self,name):
  m=bpy.data.meshes.new(name);m.from_pydata(self.v,[],self.f);m.update();a=m.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='CORNER')
  for f,c in zip(m.polygons,self.c):
   for i in f.loop_indices:a.data[i].color=(*c,1)
  m.color_attributes.active_color=a
  for poly in m.polygons:poly.use_smooth=True
  o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o)
  mat=bpy.data.materials.new(name);mat.use_nodes=True;n=mat.node_tree;bs=n.nodes['Principled BSDF'];vc=n.nodes.new('ShaderNodeVertexColor');vc.layer_name='Col';n.links.new(vc.outputs['Color'],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.72;bs.inputs['Specular IOR Level'].default_value=.28;m.materials.append(mat);return o

def tube(mesh,points,radii,seed,sides=10,steps=5):
 rng=random.Random(seed);P=list(map(Vector,points));rows=[]
 for j in range(len(P)-1):
  a,b,c,d=P[max(0,j-1)],P[j],P[j+1],P[min(len(P)-1,j+2)]
  for k in range(steps+(j==len(P)-2)):
   t=k/steps;pos=.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
   tangent=(-a+c)+2*(2*a-5*b+4*c-d)*t+3*(-a+3*b-3*c+d)*t*t;tangent.normalize();u=tangent.cross(Vector((0,1,0))).normalized();v=tangent.cross(u);r=radii[j]*(1-t)+radii[j+1]*t;row=[]
   for i in range(sides):
    ang=i*math.tau/sides+(j+t)*.21;rad=r*(1+.13*math.cos(ang*5));row.append(mesh.vert(pos+rad*(u*math.cos(ang)+v*math.sin(ang))))
   rows.append(row)
 palette=list(map(rgb,[0x825326,0xA57632,0x946229,0xB28239,0x704821]))
 for j in range(len(rows)-1):
  for i in range(sides):mesh.face((rows[j][i],rows[j][(i+1)%sides],rows[j+1][(i+1)%sides],rows[j+1][i]),palette[i%len(palette)])
 mesh.face(rows[0][::-1],palette[0]);mesh.face(rows[-1],palette[1])

def leaf(m,p,d,L,W,color):
 # Closed oval blade: eight curved outline points, a convex midrib and a shallow underside.
 d=d.normalized();side=d.cross(Vector((0,0,1))).normalized();n=side.cross(d).normalized();mid=p+d*L*.5
 ring=[]
 for i in range(12):
  a=i*math.tau/12;long=math.cos(a);wide=math.sin(a);ring.append(m.vert(mid+d*(long*L*.5)+side*(wide*W)+n*(-.035*abs(long))))
 top=m.vert(mid+n*W*.30);bottom=m.vert(mid-n*W*.10)
 for i in range(12):
  k=1 if i<6 else .89
  m.face((ring[i],ring[(i+1)%12],top),tuple(min(1,x*k) for x in color));m.face((ring[(i+1)%12],ring[i],bottom),tuple(x*.64 for x in color))

def tree(v):
 rng=random.Random(1301+v*71);wood=Mesh();fol=Mesh();far=Mesh()
 spine=[(0,0,-.08),(-.1,.04,.45),(.16,-.03,1.2),(-.12,.12,2.0),(.24,.12,2.8),(.1,0,4.05)]
 tube(wood,spine,[.43,.36,.29,.24,.16,.025],v,sides=14)
 for j in range(7):
  a=j*math.tau/7+v*.4;d=Vector((math.cos(a),math.sin(a),0));tube(wood,[(0,0,.48),d*.37+Vector((0,0,.22)),d*.8+Vector((0,0,.02)),d*rng.uniform(1.0,1.2)+Vector((0,0,-.09))],[.19,.17,.08,.004],j,steps=4)
 centres=[(Vector((.12,0,4.25)),.86)]
 for j in range(6):
  a=j*2.399+v*.6;r=rng.uniform(1.05,1.55)*(1.12 if v==1 else .94 if v==2 else 1);z=rng.uniform(3.2,3.9)
  c=Vector((math.cos(a)*r,math.sin(a)*r,z));centres.append((c,rng.uniform(.65,.86)))
  base=Vector((.02,.08,1.55+j%3*.24));elbow=base.lerp(c,.53)-Vector((0,0,.22))
  tube(wood,[base,elbow,c-Vector((0,0,.15)),c+Vector((0,0,.24))],[.20,.14,.065,.008],j+20)
  for k in range(2):
   aa=a+(k-.5)*1.4;tip=c+Vector((math.cos(aa)*.6,math.sin(aa)*.6,.16));tube(wood,[elbow.lerp(c,.7),c.lerp(tip,.6),tip],[.052,.028,.003],j*3+k)
 for j,(c,r) in enumerate(centres):
  # Offset domed tiers of individually oriented leaves; no solid canopy filler.
  for k in range(96):
   a=k*2.39996+j*.82;rad=math.sqrt((k+.5)/96)*r;h=.54*math.sqrt(max(0,1-(rad/r)**2))
   layer=k%3;p=c+Vector((math.cos(a)*rad,math.sin(a)*rad,h-.17*layer+rng.uniform(-.08,.08)))
   d=Vector((math.cos(a+rng.uniform(-.65,.65)),math.sin(a+rng.uniform(-.65,.65)),rng.uniform(-.2,.75)))
   L=rng.uniform(.34,.55);W=L*rng.uniform(.28,.37)
   pal=[0xA7DC30,0xCCEE43,0x83C62B,0xB6E33A] if layer==0 else [0x328F29,0x51AC28,0x75C52D,0x8ACF30] if layer==1 else [0x23713A,0x3D8A30,0x559E2D]
   col=rgb(rng.choice(pal));leaf(fol,p,d,L,W,col)
   if k%2==0:leaf(far,p,d,L*1.12,W*1.12,col)
 return [wood.save('oval_wood_'+str(v)),fol.save('oval_leaves_'+str(v)),far.save('oval_far_'+str(v))]
models=[tree(v) for v in range(3)]
bpy.ops.object.select_all(action='SELECT');bpy.ops.export_scene.gltf(filepath=ROOT+'/public/models/oval_trees.glb',use_selection=True,export_format='GLB')
# Review render only: established gameplay sunlight, projection and camera orientation.
bpy.ops.mesh.primitive_plane_add(size=200);ground=bpy.context.object;ground.name='Review ground';mat=bpy.data.materials.new('Meadow');mat.use_nodes=True;mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*rgb(0x779B37),1);ground.data.materials.append(mat);ground.location.z=-.12
sun=bpy.data.objects.new('Sun',bpy.data.lights.new('Sun','SUN'));bpy.context.collection.objects.link(sun);sun.data.energy=2.7;sun.data.color=rgb(0xFFF0D2);sun.data.angle=math.radians(3);sun.rotation_euler=(-Vector((-14,-10,26))).to_track_quat('-Z','Y').to_euler()
w=bpy.data.worlds.new('Sky');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.48,.59,.72,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45;bpy.context.scene.world=w
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=32;sc.cycles.use_denoising=True;sc.render.resolution_x=1600;sc.render.resolution_y=1000;sc.render.resolution_percentage=100
cam=bpy.data.objects.new('Gameplay camera',bpy.data.cameras.new('Gameplay camera'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='PERSP';cam.data.sensor_fit='VERTICAL';cam.data.angle=math.radians(38)
side=Vector((math.cos(.62),math.sin(.62),0))
for j,group in enumerate(models):
 for o in group:o.location=side*(j-1)*5.5;o.hide_render=o.name.startswith('oval_far')
target=Vector((0,0,1));direction=Vector((math.sin(.62)*math.cos(.96),-math.cos(.62)*math.cos(.96),math.sin(.96)))
for label,dist in [('gameplay',34),('close',21)]:
 cam.location=target+direction*dist;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();sc.render.filepath=ROOT+'/art/oval_tree_upgrade/'+label+'.png';bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/oval_tree_upgrade/oval_trees.blend')
json.dump({o.name:sum(len(p.vertices)-2 for p in o.data.polygons) for g in models for o in g},open('art/oval_tree_upgrade/triangles.json','w'),indent=2)
