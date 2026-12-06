"""Standalone sample collection. Never writes game assets or the accepted forest scene."""
import bpy,os,math,random,json
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'));__file__=ROOT+'/tools/blender/build_world.py'
exec(compile(open(__file__).read().split('# ------------------------------------------------------------------ build + export')[0],__file__,'exec'))
C=collection('New species — approval samples')

def leaf(bm,col,start,heading,length,width,rgb,rng,arch=.16,droop=.15,split=False):
    c=Vector(start);d=Vector((math.cos(heading),math.sin(heading),0));side=Vector((-d.y,d.x,0));rows=[];N=8 if split else 4
    for i in range(N+1):
        t=i/N;w=width*math.sin(math.pi*t)**.8
        if split and i%2==1:w*=.65
        mid=c+d*length*t+Vector((0,0,length*(arch*math.sin(math.pi*t)-droop*t*t)))
        rows.append([bm.verts.new(mid+side*w*s+Vector((0,0,-w*.24*abs(s)))) for s in (-1,0,1)])
    for i in range(N):
        for j in range(2):
            a,b,c1,d1=rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1]
            for vs in ((a,b,c1),(a,c1,d1)):
                f=bm.faces.new(vs);paint_face(f,col,[v*rng.uniform(.85,1.06)*(1 if j else .83) for v in rgb])

def branch(bm,col,pts,radii,seed,rgb):sweep_branch(bm,col,pts,radii,seed,colour=rgb)
def roots(bm,col,rgb,seed,spread=1):
    rng=random.Random(seed)
    for i in range(7):
        a=i*math.tau/7+rng.uniform(-.2,.2);d=Vector((math.cos(a),math.sin(a),0));branch(bm,col,[(0,0,.5),d*.35+Vector((0,0,.24)),d*.75*spread+Vector((0,0,.04)),d*1.2*spread-Vector((0,0,.08))],[.17,.14,.075,.008],i,rgb)

def sample(kind,seed=0):
    rng=random.Random(103+seed);bm=bmesh.new();col=color_layer(bm);fol=bmesh.new();fc=color_layer(fol)
    bark=srgb(0xD8D1B5 if kind=='birch' else 0x775832 if kind=='palm' else 0x51434D if kind=='mystic' else 0x493D34)
    roots(bm,col,bark,seed,.7 if kind=='birch' else 1)
    centres=[]
    if kind=='palm':
        for stem,(height,lean) in enumerate(((4.2,-.8),(3.25,1.05))):
            pts=[(lean*.12,0,-.05),(lean*.2,.03,height*.24),(lean*.7,.08,height*.5),(lean,.15,height*.77),(lean*.9,.2,height)]
            branch(bm,col,pts,[.24,.2,.17,.13,.10],seed,bark)
            # Narrow alternating leaf scars follow the bent stem instead of floating rings.
            for j in range(1,18):
                t=j/18;k=min(3,int(t*4));u=t*4-k;p=Vector(pts[k]).lerp(Vector(pts[k+1]),u);q=(Vector(pts[k+1])-Vector(pts[k])).normalized()
                branch(bm,col,[p-q*.014,p+q*.014],[.245-.13*t,.25-.13*t],j,srgb(0x9D7D46))
            crown=Vector(pts[-1]);
            for j in range(11):
                a=j*2.399+stem;L=rng.uniform(1.7,2.55);colour=srgb([0x487A32,0x66923B,0x83A84A][j%3])
                leaf(fol,fc,crown+Vector((0,0,.08*(j%3))),a,L,.36,colour,rng,arch=.32 if j%3 else .48,droop=.43 if j%3 else .22,split=True)
                d=Vector((math.cos(a),math.sin(a),0));branch(bm,col,[crown,crown+d*L*.5+Vector((0,0,L*.22)),crown+d*L+Vector((0,0,-L*.43))],[.025,.016,.003],j,srgb(0xA4A956))
    else:
        h=5.5 if kind=='birch' else 4.65
        spine=[(0,0,-.1),(.12,-.08,.8),(-.14,.05,1.7),(.24,.1,2.6),(.05,.18,3.6),(.25,.05,h)]
        branch(bm,col,spine,[.25 if kind=='birch' else .46,.21 if kind=='birch' else .39,.16 if kind=='birch' else .3,.12 if kind=='birch' else .23,.07,.012],seed,bark)
        for j in range(10 if kind=='dead' else 9):
            a=j*2.399+seed*.4;z=1.65+(j%5)*.55;r=(1.55-(z-2)*.22)*(1 if kind!='birch' else .8)
            start=Vector((.1,.05,z));end=start+Vector((math.cos(a)*r,math.sin(a)*r,.65+rng.random()*.4));mid=start.lerp(end,.5)+Vector((0,0,-.14))
            branch(bm,col,[start,mid,end],[.115 if kind!='birch' else .065,.075 if kind!='birch' else .038,.009],j,bark)
            centres.append(end)
            for k in range(3):
                aa=a+(k-1)*.7;tip=end+Vector((math.cos(aa)*(.4+rng.random()*.35),math.sin(aa)*.6,.15+rng.random()*.5))
                if kind=='dead':tip.z+=.3 if k%2 else -.35
                branch(bm,col,[mid.lerp(end,.65),end.lerp(tip,.6)+Vector((0,0,-.14)),tip],[.035,.02,.003],j*8+k,bark)
                if kind!='dead':centres.append(tip)
        if kind=='dead':
            # Long twisting bark ridges and a split lightning-scarred crown.
            for j in range(9):
                a=j*math.tau/9;pts=[]
                for k in range(7):
                    z=k*.46;r=.34*(1-z/5);pts.append((math.cos(a+z*.35)*r,math.sin(a+z*.35)*r,z))
                branch(bm,col,pts,[.045]*(len(pts)-1)+[.003],j,srgb(0x675343 if j%2 else 0x3D3432))
        else:
            palette=[0xCCA438,0xE1BC4E,0xB58D2A,0xE9CD71] if kind=='birch' else [0x64339B,0x8848B4,0xA85CC5,0x493079,0xC580D6]
            for j,c in enumerate(centres):
                for k in range(11 if kind=='birch' else 15):
                    a=k*2.399+j;rr=.15+.5*math.sqrt(k/(11 if kind=='birch' else 15));p=c+Vector((math.cos(a)*rr,math.sin(a)*rr,.16-.22*rr))
                    leaf(fol,fc,p,a+rng.uniform(-.4,.4),rng.uniform(.3,.53) if kind=='birch' else rng.uniform(.42,.72),.12 if kind=='birch' else .18,srgb(palette[(j+k)%len(palette)]),rng,arch=.17,droop=.25)
            if kind=='birch':
                for j in range(24):
                    z=.3+j*.19;centre=Vector((.05,.02,z));a=j*2.4;d=Vector((math.cos(a),math.sin(a),0));side=Vector((-d.y,d.x,0));r=.22*(1-z/7)
                    ps=[centre+d*r+side*s+Vector((0,0,dz)) for s,dz in ((-.06,0),(.09,.015),(.06,.04),(-.04,.025))]
                    paint_face(bm.faces.new([bm.verts.new(p) for p in ps]),col,srgb(0x514C46))
    objects=[]
    for mesh,name in ((bm,'wood'),(fol,'leaves')):
        if not len(mesh.faces):mesh.free();continue
        bmesh.ops.recalc_face_normals(mesh,faces=list(mesh.faces));o=bm_to_obj(mesh,f'review_{kind}_{name}',C);o.data.materials[0]=o.data.materials[0].copy();o.data.materials[0].use_nodes=True
        o.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.85
        o.data.materials[0].use_backface_culling=False
        objects.append(o)
    return objects

# Import accepted benchmark as-is; never call its generator.
with bpy.data.libraries.load(ROOT+'/art/hidden_hoard.blend',link=False) as (src,dst):dst.objects=['canopy_6','trunk_6']
for o in dst.objects:
    C.objects.link(o);o.location=(0,0,0);o.hide_render=False;o.hide_set(False)
    if o.name.startswith('canopy'):
        o.data=o.data.copy();m=o.data.materials[0].copy();o.data.materials[0]=m;nt=m.node_tree;p=nt.nodes.get('Principled BSDF');src=p.inputs['Base Color'].links[0].from_socket;mix=nt.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;mix.inputs[2].default_value=(*srgb(0xCF7939),1);nt.links.new(src,mix.inputs[1]);nt.links.new(mix.outputs[0],p.inputs['Base Color'])
for kind in ('birch','palm','dead','mystic'):sample(kind)
# Review-only floor and lights. Match the established gameplay direction and perspective.
bpy.ops.mesh.primitive_plane_add(size=200);ground=bpy.context.object;ground.name='Review ground';ground.location.z=-.15
m=bpy.data.materials.new('Review meadow');m.diffuse_color=(*srgb(0x779B37),1);ground.data.materials.append(m)
sun=bpy.data.objects.new('Review sun',bpy.data.lights.new('Review sun','SUN'));bpy.context.scene.collection.objects.link(sun);sun.data.energy=2.7;sun.data.color=srgb(0xFFF0D2);sun.data.angle=math.radians(3);sun.rotation_euler=(-Vector((-14,-10,26))).to_track_quat('-Z','Y').to_euler()
w=bpy.data.worlds.new('Review sky');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.48,.59,.72,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45;bpy.context.scene.world=w
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=24;sc.cycles.use_denoising=True;sc.render.resolution_x=1500;sc.render.resolution_y=1000;sc.render.resolution_percentage=100;sc.view_settings.view_transform='AgX'
cam=bpy.data.objects.new('Gameplay review camera',bpy.data.cameras.new('Gameplay review camera'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='PERSP';cam.data.sensor_fit='VERTICAL';cam.data.angle=math.radians(38)
side=Vector((math.cos(.62),math.sin(.62),0))
for o in C.objects:o.hide_render=True
for kind in ('birch','palm','dead','mystic'):
    for o in C.objects:
        accepted=o.name in ('canopy_6','trunk_6');active=o.name.startswith('review_'+kind+'_');o.hide_render=not(accepted or active);o.location=side*(-3.2 if accepted else 3.2)
    target=Vector((0,0,.9));cam.location=target+Vector((math.sin(.62)*math.cos(.96),-math.cos(.62)*math.cos(.96),math.sin(.96)))*34;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=ROOT+'/art/tree_review/'+kind+'_gameplay.png';bpy.ops.render.render(write_still=True)
    cam.location=target+(cam.location-target)*(18/34);cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();sc.render.filepath=ROOT+'/art/tree_review/'+kind+'_close.png';bpy.ops.render.render(write_still=True)
for j,kind in enumerate(('birch','palm','dead','mystic')):
    for o in C.objects:
        if o.name.startswith('review_'+kind+'_'):o.location=(j*6,0,0);o.hide_render=False
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/tree_review/new_species.blend')
print('SAMPLES COMPLETE')
