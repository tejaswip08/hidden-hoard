"""Replace only the review palm. All approved trees and game assets remain unchanged."""
import bpy,bmesh,math,os,random,json,hashlib,shutil
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
path=ROOT+'/art/tree_review/new_species.blend';shutil.copy2(path,ROOT+'/art/tree_review/before_palm_refinement.blend')
bpy.ops.wm.open_mainfile(filepath=path)
C=bpy.data.collections['New species — approval samples'];rng=random.Random(470)
def fingerprint(o):
    return hashlib.sha256(str(([tuple(v.co) for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])).encode()).hexdigest()
protected={o.name:fingerprint(o) for o in C.objects if o.type=='MESH' and not o.name.startswith('review_palm_')}
for o in list(C.objects):
    if o.name.startswith('review_palm_'):bpy.data.objects.remove(o,do_unlink=True)
def rgb(h):
    a=[((h>>s)&255)/255 for s in (16,8,0)];return tuple(x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4 for x in a)
class Mesh:
    def __init__(self):self.v=[];self.f=[];self.c=[]
    def vert(self,p):self.v.append(tuple(p));return len(self.v)-1
    def face(self,v,c):self.f.append(v);self.c.append(c)
    def save(self,name):
        me=bpy.data.meshes.new(name);me.from_pydata(self.v,[],self.f);me.update();attr=me.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='CORNER')
        for f,c in zip(me.polygons,self.c):
            for li in f.loop_indices:attr.data[li].color=(*c,1)
        o=bpy.data.objects.new(name,me);C.objects.link(o);m=bpy.data.materials.new(name+' material');m.use_nodes=True;nt=m.node_tree;p=nt.nodes['Principled BSDF'];vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='Col';nt.links.new(vc.outputs['Color'],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.78;p.inputs['Specular IOR Level'].default_value=.25;me.materials.append(m);return o
wood=Mesh();leaves=Mesh()
def bez(p,t):return p[0]*(1-t)**3+p[1]*3*t*(1-t)**2+p[2]*3*t*t*(1-t)+p[3]*t**3
trunks=[([Vector(p) for p in ((-.22,0,0),(-.25,.08,1.65),(-2.7,.1,1.65),(-2.25,.12,4.4))],.28),([Vector(p) for p in ((.36,.12,0),(.62,.12,1.15),(-.05,.18,2.1),(.35,.25,3.65))],.23)]
for stem,(p,base) in enumerate(trunks):
    rings=[];N=64;S=12
    for j in range(N+1):
        t=j/N;centre=bez(p,t);d=(bez(p,min(1,t+.002))-bez(p,max(0,t-.002))).normalized();u=Vector((0,1,0));u=(u-d*d.dot(u)).normalized();v=d.cross(u);r=base*(1-.58*t)*(1+.13*math.exp(-t*24))
        # Thin raised growth bands integrated into the continuous trunk surface.
        band=j%4;rr=r*(1.055 if band==0 else .99);ring=[]
        for k in range(S):
            a=k*math.tau/S;ring.append(wood.vert(centre+rr*(math.cos(a)*u+math.sin(a)*v)))
        rings.append(ring)
        if j:
            for k in range(S):
                c=rgb(0x79562D if band==1 else 0xBE9656 if band==0 else [0xAA8349,0x9A713B,0xB18A4F][k%3]);wood.face((rings[j-1][k],rings[j-1][(k+1)%S],ring[(k+1)%S],ring[k]),c)
    wood.face(rings[-1],rgb(0x9A914B));crown=bez(p,1)
    for fr in range(10):
        a=fr*2.399+stem*.8;L=rng.uniform(1.7,2.45)*(1 if stem==0 else .85);W=rng.uniform(.30,.42);d=Vector((math.cos(a),math.sin(a),0));side=Vector((-d.y,d.x,0));lift=.9 if fr%4==0 else .45;fall=.25 if fr%4==0 else .6
        # Broad, folded banana-like palm blade with asymmetric tears; no spherical canopy.
        left=[];right=[];ridge=[];N=16
        for j in range(N+1):
            t=j/N;mid=crown+d*(L*t)+Vector((0,0,L*(lift*t-(lift+fall)*t*t*.78)))
            width=W*(math.sin(math.pi*t)**.55 if 0<t<1 else .008)
            notchL=.58 if j in (5,9,13) else 1;notchR=.66 if j in (4,8,12,14) else 1
            roll=.055*math.sin(a+t*3);z=-width*.19
            left.append(leaves.vert(mid-side*width*notchL+Vector((0,0,z+roll))))
            right.append(leaves.vert(mid+side*width*notchR+Vector((0,0,z-roll))))
            ridge.append(leaves.vert(mid+Vector((0,0,.025*math.sin(math.pi*t)))))
        shade=[0x517E34,0x618E3C,0x729844,0x467334][fr%4]
        for j in range(N):
            c=rgb(shade);k=.86+.13*j/N
            leaves.face((left[j],left[j+1],ridge[j+1],ridge[j]),tuple(x*k for x in c));leaves.face((ridge[j],ridge[j+1],right[j+1],right[j]),tuple(x*1.06 for x in c))
            # Narrow golden-green rim follows torn edges as actual surface strips.
            for edge in (left,right):
                p0=Vector(leaves.v[edge[j]]);p1=Vector(leaves.v[edge[j+1]]);r0=Vector(leaves.v[ridge[j]]);r1=Vector(leaves.v[ridge[j+1]])
                a0=leaves.vert(p0.lerp(r0,.045)+Vector((0,0,.003)));a1=leaves.vert(p1.lerp(r1,.045)+Vector((0,0,.003)))
                leaves.face((edge[j],edge[j+1],a1,a0),rgb(0x9DAA53))
            # Visible central rib; highlights remain restrained.
            p0=Vector(leaves.v[ridge[j]]);p1=Vector(leaves.v[ridge[j+1]]);w=.011*(1-j/N)
            leaves.face(tuple(leaves.vert(q) for q in (p0-side*w,p1-side*w,p1+side*w,p0+side*w)),rgb(0xACB563))
    # Small pointed basal shoots replace the previous oversized exposed roots.
    basep=p[0]
    for k in range(5):
        a=k*2.4;d=Vector((math.cos(a),math.sin(a),0));side=Vector((-d.y,d.x,0));mid=basep+d*.28+Vector((0,0,.24));tip=basep+d*.42+Vector((0,0,.48));start=basep+Vector((0,0,.02));r=leaves.vert(mid+Vector((0,0,.04)))
        vs=[leaves.vert(q) for q in (start,mid-side*.07,tip,mid+side*.07)]
        for i in range(4):leaves.face((vs[i],vs[(i+1)%4],r),rgb(0x66843D))
objects=[wood.save('review_palm_wood'),leaves.save('review_palm_leaves')]
for name,h in protected.items():assert fingerprint(bpy.data.objects[name])==h,name
for o in C.objects:o.hide_render=not o.name.startswith('review_palm_')
for o in objects:o.location=(0,0,0)
sc=bpy.context.scene;cam=sc.camera;target=Vector((-.6,0,2.25));cam.location=(8,-14,8);cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=8
sc.render.resolution_x=1100;sc.render.resolution_y=1100;sc.cycles.samples=32;sc.render.filepath=ROOT+'/art/tree_review/palm_refined_close.png';bpy.ops.render.render(write_still=True)
cam.data.type='PERSP';cam.data.sensor_fit='VERTICAL';cam.data.angle=math.radians(38);target=Vector((-.6,0,.9));cam.location=target+Vector((math.sin(.62)*math.cos(.96),-math.cos(.62)*math.cos(.96),math.sin(.96)))*34;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();sc.render.filepath=ROOT+'/art/tree_review/palm_refined_gameplay.png';bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=path)
json.dump({'approved_tree_meshes_unchanged':True,'palm_triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in objects)},open(ROOT+'/art/tree_review/palm_verification.json','w'),indent=2)
