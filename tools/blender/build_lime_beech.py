"""One standalone Fantasy Lime Beech study. Does not alter the game or forest."""
import os
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'))
helpers=open(ROOT+'/tools/blender/build_oval_trees.py').read().split('def leaf(')[0]
helpers=helpers.replace('0x825326,0xA57632,0x946229,0xB28239,0x704821','0x92612E,0xA97538,0x9D6A32,0xB27F42,0x895B2C')
exec(compile(helpers,'mesh_helpers','exec'))
rng=random.Random(821);wood=Mesh();fol=Mesh();veins=Mesh();leaf_count=0
# Every blade is a thin curved sheet, pointed at both ends, not an inflated oval.
def almond(p,heading,L,tilt,color,roll=0):
 global leaf_count
 leaf_count+=1;d=Vector((math.cos(heading)*math.cos(tilt),math.sin(heading)*math.cos(tilt),math.sin(tilt)));side=Vector((-math.sin(heading),math.cos(heading),0));n=d.cross(side).normalized();side=side*math.cos(roll)+n*math.sin(roll);n=d.cross(side).normalized();rows=[];mid=[]
 for i in range(9):
  t=i/8;w=L*.235*math.sin(math.pi*t)**1.05;c=p+d*L*t+n*L*(.12*math.sin(math.pi*t)-.075*t*t);mid.append(c)
  row=[]
  for s in (-1,0,1):row.append(fol.vert(c+side*w*s-n*w*.13*abs(s)))
  rows.append(row)
 for i in range(8):
  for j in range(2):
   ids=(rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1]);fol.face(ids,tuple(x*(.94 if j else 1) for x in color))
 # A restrained raised midrib follows the blade, tapering towards its tip.
 for i in range(1,8):
  a=mid[i]+n*.004;b=mid[i+1]+n*.004;wa=L*.009*(1-i/9);wb=L*.009*(1-(i+1)/9)
  veins.face([veins.vert(a-side*wa),veins.vert(b-side*wb),veins.vert(b+side*wb),veins.vert(a+side*wa)],tuple(min(1,x*1.14+.012) for x in color))
spine=[(0,0,-.08),(-.19,.08,.5),(-.22,.04,1.1),(.13,.04,1.85),(.25,.12,2.55),(-.03,.16,3.35),(.2,.12,4.1)]
tube(wood,spine,[.59,.47,.38,.33,.27,.17,.025],8,sides=20,steps=7)
for j in range(8):
 a=j*math.tau/8+.17;d=Vector((math.cos(a),math.sin(a),0));L=rng.uniform(1.05,1.55)
 tube(wood,[(.03,0,.65),d*.35+Vector((0,0,.35)),d*.77+Vector((0,0,.10)),d*L+Vector((0,0,-.055))],[.24,.22,.11,.006],j,sides=12,steps=6)
# Nine intentionally asymmetrical groups, leaving windows onto the curved branches.
groups=[(-.25,.2,4.25,.80),(1.15,.30,3.85,.78),(-1.35,.1,3.72,.83),(-1.9,.12,3.15,.62),(1.90,.05,3.20,.67),(.35,1.10,3.65,.75),(-.70,-.85,3.45,.68),(.90,-.65,3.08,.67),(-.10,-.2,3.75,.58)]
for g,(x,y,z,r) in enumerate(groups):
 c=Vector((x,y,z));base=Vector((.05,.09,1.55+(g%3)*.35));bend=base.lerp(c,.45)-Vector((0,0,.25));tube(wood,[base,bend,c-Vector((0,0,.25)),c],[.20,.15,.065,.014],g+30,sides=12)
 for k in range(16):
  a=k*2.399+g*.85;rr=r*math.sqrt((k+.5)/16);origin=c+Vector((math.cos(a)*rr,math.sin(a)*rr,.30*(1-rr/r)-.14*(k%3)))
  tube(wood,[c-Vector((0,0,.12)),origin,origin+Vector((math.cos(a)*.2,math.sin(a)*.2,.04))],[.014,.009,.001],g*20+k,sides=6,steps=2)
  # Seven alternating leaves on a short leafy spray, plus a terminal blade.
  for j in range(7):
   along=j//2*.11;h=a+(-1 if j%2 else 1)*rng.uniform(.50,1.18) if j<6 else a
   p=origin+Vector((math.cos(a)*along,math.sin(a)*along,.025*(j//2)))
   palette=[0xA9E236,0xBCEB48,0x8ED126] if k%3==0 else [0x62B92D,0x78C734,0x4AA52B] if k%3==1 else [0x278835,0x399B30,0x58AE2B]
   almond(p,h,rng.uniform(.43,.64),rng.uniform(-.55,.65),rgb(rng.choice(palette)),rng.uniform(-.5,.5))
# Flowing slender bark ridges follow the twisted main trunk.
for j in range(9):
 pts=[];radii=[]
 for k in range(16):
  t=k/15;z=.13+t*2.75;a=j*math.tau/9+t*.85;idx=min(4,int((z/.55)));u=min(1,max(0,(z-idx*.55)/.55));centre=Vector(spine[idx]).lerp(Vector(spine[idx+1]),u);rad=.46*(1-t)+.24*t
  pts.append((centre.x+math.cos(a)*rad,centre.y+math.sin(a)*rad,z));radii.append(.025*(math.sin(math.pi*t)*.65+.35))
 tube(wood,pts,radii,j+99,sides=5,steps=2)
objects=[wood.save('Beech twisted trunk and branches'),fol.save('Beech pointed almond leaves'),veins.save('Beech subtle leaf midribs')]
for o in objects:
 bs=o.data.materials[0].node_tree.nodes['Principled BSDF'];bs.inputs['Roughness'].default_value=.73
 if 'leaves' in o.name:bs.inputs['Subsurface Weight'].default_value=.025
bpy.ops.mesh.primitive_plane_add(size=200);ground=bpy.context.object;ground.name='Studio ground';ground.location.z=-.10;m=bpy.data.materials.new('Warm ivory');m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*rgb(0xE6E8D3),1);ground.data.materials.append(m)
world=bpy.data.worlds.new('Soft sky');world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.65,.77,.86,1);world.node_tree.nodes['Background'].inputs[1].default_value=.35;bpy.context.scene.world=world
for name,loc,energy,size,col in [('Warm key',(-4,-5,9),800,5,(1,.90,.72)),('Soft fill',(5,-1,6),300,5,(.78,.90,1)),('Leaf rim',(1,5,8),850,4,(1,1,.8))]:
 light=bpy.data.objects.new(name,bpy.data.lights.new(name,'AREA'));bpy.context.collection.objects.link(light);light.location=loc;light.rotation_euler=(Vector((0,0,2.5))-light.location).to_track_quat('-Z','Y').to_euler();light.data.energy=energy;light.data.shape='DISK';light.data.size=size;light.data.color=col
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=32;sc.cycles.use_denoising=True;sc.render.resolution_x=1200;sc.render.resolution_y=1200;sc.render.resolution_percentage=100;sc.view_settings.view_transform='AgX'
cam=bpy.data.objects.new('Portrait preview',bpy.data.cameras.new('Portrait preview'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=6.7;cam.location=(7,-12,6.4);target=Vector((0,0,2.35));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/lime_beech/fantasy_lime_beech.blend')
sc.render.filepath=ROOT+'/art/lime_beech/preview.png';bpy.ops.render.render(write_still=True)
json.dump({'tree_count':1,'foliage_groups':9,'small_clusters_per_group':16,'leaves_per_cluster':7,'total_leaves':leaf_count,'forest_modified':False},open(ROOT+'/art/lime_beech/model_notes.json','w'),indent=2)
