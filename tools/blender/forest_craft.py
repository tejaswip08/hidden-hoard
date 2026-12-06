"""Sculpted environment forms. Loaded into build_world's modeling namespace.
No changes to placement, landmark identities, treasure spots or collision footprints.
Foliage is authored as jagged triangulated crown fans, not convex balls.
"""
import math,random
import bmesh
from mathutils import Vector,Matrix

# Each crown has deliberately separated, asymmetrical branch destinations.
def tree_spec(v):
    specs=[
      [((-.15,.1,4.12),1.0,(1.1,1,.78)),((1.38,.2,3.42),.87,(1.12,.9,.7)),((-1.42,.1,3.35),.94,(1,.95,.72)),((-.45,-1.25,3.06),.8,(1.15,.92,.7)),((.45,1.36,3.62),.85,(1,.9,.75))],
      [((-.28,0,3.05),.88,(1,.85,.85)),((.3,.12,4.18),.8,(.95,.95,.85)),((.04,-.08,5.05),.63,(1,.85,.8))],
      [((.1,.25,4.3),1.0,(1.35,1,.55)),((1.65,.25,3.82),.95,(1.2,.95,.52)),((-1.58,-.22,3.65),.93,(1.25,.9,.55)),((.1,-1.5,3.7),.72,(1.3,1,.6)),((-.45,1.3,3.72),.8,(1.1,1,.6))],
      [((-.22,0,3.35),1.05,(1,.95,.8)),((1.03,.36,2.72),.74,(1,.9,.7)),((-.95,-.45,2.73),.7,(1,.9,.7))],
      [((.82,.15,3.65),1.0,(1.25,.9,.68)),((1.95,.55,3.12),.76,(1.3,.9,.6)),((-.42,-.35,2.9),.74,(1.1,.9,.65)),((1.15,-.85,4.1),.62,(1.2,.85,.7))]
    ]
    return specs[v]


def crown_fan(bm,col,centre,r,sc,seed,tone=1,far=False):
    """Closed leaf-mass with scalloped/notched perimeter, off-centre ridge,
    staggered triangle planes and a thin, irregular folded underside."""
    rng=random.Random(seed); c=Vector(centre); sides=7 if far else 9
    tmp=bmesh.new(); rings=[]
    irregular=[rng.uniform(.8,1.14)*(0.74 if i%4==0 else 1) for i in range(sides)]
    for row,(radius,z) in enumerate(((.64,-.32),(1,0),(.7,.55),(.26,.79))):
        ring=[]
        for i in range(sides):
            a=i*math.tau/sides + (0.12 if row==2 else 0)
            rr=r*radius*irregular[i]
            p=Vector((math.cos(a)*rr*sc[0]+r*.13*row/3,math.sin(a)*rr*sc[1],r*(z+rng.uniform(-.055,.055))*sc[2]))
            ring.append(tmp.verts.new(c+p))
        rings.append(ring)
    for row in range(3):
        for i in range(sides):
            j=(i+1)%sides;a,b=rings[row][i],rings[row][j];d,e=rings[row+1][i],rings[row+1][j]
            if (i+row)%2: tmp.faces.new((a,b,d));tmp.faces.new((b,e,d))
            else: tmp.faces.new((a,b,e));tmp.faces.new((a,e,d))
    top=tmp.verts.new(c+Vector((r*.17,-r*.1,r*.9*sc[2])))
    bottom=tmp.verts.new(c+Vector((0,0,-r*.38*sc[2])))
    for i in range(sides):
        j=(i+1)%sides;tmp.faces.new((rings[-1][i],rings[-1][j],top));tmp.faces.new((rings[0][j],rings[0][i],bottom))
    bmesh.ops.recalc_face_normals(tmp,faces=list(tmp.faces)); cl=tmp.loops.layers.float_color.new('Col')
    for f in tmp.faces:
        h=(f.calc_center_median().z-c.z)/max(.01,r*sc[2]); ao=.68 if h<-.05 else .88+min(.1,h*.2)
        # Material variations only: live lights supply directional shading.
        k=tone*ao*rng.uniform(.94,1.04)
        rgb=(k*(.91 if h<0 else 1.0),k,min(1,k*(.78 if h>0 else .95)))
        for lp in f.loops:lp[cl]=(*rgb,1)
    merge(bm,tmp,col)


def make_canopy_faceted(v,coll,far=False):
    bm=bmesh.new();col=color_layer(bm);rng=random.Random(302+v)
    for j,(c,r,sc) in enumerate(tree_spec(v)):
        c=Vector(c)
        # Three uneven shelves; crown breaks reveal the forks underneath.
        crown_fan(bm,col,c,r*.78,sc,700+v*90+j,tone=.86,far=far)
        count=6 if far else 10
        for k in range(count):
            a=k*2.39996+j*.7
            rad=r*(.48 if k%3 else .74)
            p=c+Vector((math.cos(a)*rad*sc[0],math.sin(a)*rad*sc[1],r*(-.02+(k%3)*.22)))
            crown_fan(bm,col,p,r*rng.uniform(.40,.57),sc,1000+v*200+j*20+k,tone=rng.uniform(.91,1.07),far=far)
        if not far:
            for k in range(5):
                a=k*math.tau/5+j*.8
                p=c+Vector((math.cos(a)*r*.9*sc[0],math.sin(a)*r*.9*sc[1],-r*.08))
                crown_fan(bm,col,p,r*.34,(1,.85,1.25),2100+v*100+j*8+k,tone=.82)
    return bm_to_obj(bm,f'canopy_far_{v}' if far else f'canopy_{v}',coll)


def sweep_branch(bm,col,points,radii,seed=0,colour=None):
    """Continuous tapered curved branch with shared cross-section rings and bark flutes."""
    rng=random.Random(seed);original=[Vector(p) for p in points];pts=[];rs=[];rows=[];sides=9
    for j in range(len(original)-1):
        a=original[max(0,j-1)];b=original[j];c=original[j+1];d=original[min(len(original)-1,j+2)]
        for k in range(3):
            t=k/3
            pts.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t))
            rs.append(radii[j]*(1-t)+radii[j+1]*t)
    pts.append(original[-1]);rs.append(radii[-1]);radii=rs
    for j,p in enumerate(pts):
        d=(pts[min(j+1,len(pts)-1)]-pts[max(j-1,0)]).normalized()
        u=Vector((1,0,0));u=(u-d*u.dot(d)).normalized();vaxis=d.cross(u).normalized()
        ring=[]
        for i in range(sides):
            a=i*math.tau/sides+.1*j;r=radii[j]*(1.10 if i%3==0 else .94)
            ring.append(bm.verts.new(p+u*math.cos(a)*r+vaxis*math.sin(a)*r))
        rows.append(ring)
    for j in range(len(rows)-1):
        for i in range(sides):
            n=(i+1)%sides;f=bm.faces.new((rows[j][i],rows[j][n],rows[j+1][n],rows[j+1][i]))
            # alternating narrow bark ridges, rather than a uniformly dark trunk
            rgb=colour or srgb([0x775036,0x8F5E3C,0xA37348,0x815236][i%4]);paint_face(f,col,[x*rng.uniform(.94,1.04) for x in rgb])
    for row in (rows[0][::-1],rows[-1]):paint_face(bm.faces.new(row),col,colour or srgb(0xAF8654))


def make_trunk_faceted(v,coll):
    bm=bmesh.new();col=color_layer(bm);spec=tree_spec(v);rng=random.Random(900+v)
    lean=.35 if v==4 else -.08
    spine=[(0,0,-.13),(-.06,.04,.35),(.08,-.02,1.05),(lean,.07,1.8),(lean+.17,.06,2.45),spec[0][0]]
    sweep_branch(bm,col,spine,[.39,.32,.25,.21,.15,.045],v)
    for i in range(6):
        a=i*math.tau/6+.15*v;L=rng.uniform(.67,.96)
        sweep_branch(bm,col,[(0,0,.43),(math.cos(a)*.32,math.sin(a)*.32,.19),(math.cos(a)*L,math.sin(a)*L,-.09)],[.15,.13,.014],20+i)
    for j,(c,r,sc) in enumerate(spec):
        c=Vector(c);base=Vector(spine[3 if j else 4]);elbow=base.lerp(c,.48)+Vector((0,0,-.24))
        end=c+Vector((0,0,.08));sweep_branch(bm,col,[base,elbow,elbow.lerp(end,.65),end],[.18,.13,.075,.025],40+j)
        for k in range(3):
            a=k*2.1+j*.8;tip=c+Vector((math.cos(a)*r*.7,math.sin(a)*r*.7,r*.28))
            start=elbow.lerp(c,.53);mid=start.lerp(tip,.6)+Vector((0,0,-.1))
            sweep_branch(bm,col,[start,mid,tip],[.065,.04,.008],80+j*3+k)
    return bm_to_obj(bm,f'trunk_{v}',coll)


def sculpted_rock(bm,col,c,r,sc,seed,rgb=None,moss=0,n=26,flat=.45):
    """Cut stone: broad sloping planes, asymmetric strata, chipped corners,
    narrow bevel faces and a raised, partial moss crust."""
    rng=random.Random(seed);tmp=bmesh.new();bmesh.ops.create_cube(tmp,size=2)
    for v in tmp.verts:
        z=v.co.z
        v.co.x=v.co.x*(.85 if z>0 else 1)+.22*z
        v.co.y=v.co.y*(.9 if z>0 else 1)-.1*z
        v.co.z=z*.78
    cuts=[((1,.3,.6),1.02), ((-.8,.15,.8),.96), ((.1,-1,.4),1.0), ((-.5,-.7,-.1),1.13), ((.2,.1,1),.73), ((1,-.6,-.2),.91), ((-.7,.9,.2),.91), ((.3,-.4,-1),.72)]
    for normal,limit in cuts:
        normal=Vector(normal).normalized();normal=Matrix.Rotation(rng.uniform(-.25,.25),3,'Z')@normal
        ret=bmesh.ops.bisect_plane(tmp,geom=list(tmp.verts)+list(tmp.edges)+list(tmp.faces),dist=.0001,plane_co=normal*limit,plane_no=normal,clear_outer=True)
        edges=[e for e in ret['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
        if edges:bmesh.ops.holes_fill(tmp,edges=edges,sides=0)
    bmesh.ops.recalc_face_normals(tmp,faces=list(tmp.faces))
    bmesh.ops.bevel(tmp,geom=list(tmp.edges),offset=.065,segments=1,affect='EDGES',clamp_overlap=True)
    for v in tmp.verts:
        v.co.x*=r*sc[0];v.co.y*=r*sc[1];v.co.z*=r*sc[2];v.co+=Vector(c)
    bmesh.ops.recalc_face_normals(tmp,faces=list(tmp.faces));cl=tmp.loops.layers.float_color.new('Col')
    base=rgb or srgb(0x96949B)
    patches=[]
    for f in list(tmp.faces):
        h=(f.calc_center_median().z-c[2])/max(.01,r*sc[2]);k=rng.uniform(.92,1.07)*(.76 if h<-.25 else 1)
        tone=[base[i]*k for i in range(3)]
        if f.normal.z>.35:tone=[x*1.08 for x in tone]
        for lp in f.loops:lp[cl]=(*tone,1)
        if moss and f.normal.z>.65 and f.calc_area()>r*r*.1 and rng.random()<moss:
            patches.append(([v.co.copy() for v in f.verts],f.normal.copy()))
    for coords,normal in patches:
        centre=sum(coords,Vector())/len(coords);ring=[]
        # Small ragged islands conform to the parent facet with almost no lift.
        for j,p in enumerate(coords):
            nxt=coords[(j+1)%len(coords)]
            for t in (0,.3,.55,.78):
                edge=p.lerp(nxt,t)
                ring.append(tmp.verts.new(centre+(edge-centre)*rng.uniform(.67,.96)+normal*r*.003))
        f=tmp.faces.new(ring)
        for lp in f.loops:lp[cl]=(*srgb(0x607B38),1)
    merge(bm,tmp,col)


def make_rock_variant(name):
    bm=bmesh.new();col=color_layer(bm)
    if name=='rock_0':
        sculpted_rock(bm,col,(0,0,.46),.64,(1.05,.82,.9),61,moss=.7)
        sculpted_rock(bm,col,(.57,.27,.15),.24,(1,.9,.75),62,moss=.15)
    elif name=='rock_1':
        sculpted_rock(bm,col,(0,0,.54),.58,(.8,.88,1.12),71,moss=.6)
        sculpted_rock(bm,col,(-.42,-.25,.13),.2,(1.1,.8,.7),72)
    else:
        for i,(x,y,r) in enumerate(((0,0,.42),(.46,.26,.29),(-.42,.22,.25))):
            sculpted_rock(bm,col,(x,y,r*.4),r,(1.15,.95,.6),81+i,moss=.3)
    return bm_to_obj(bm,name,c_props)


def make_bush(coll):
    bm=bmesh.new();col=color_layer(bm)
    for i,(c,r) in enumerate((((0,0,.5),.65),((.42,.1,.32),.42),((-.35,-.2,.25),.36))):
        crown_fan(bm,col,c,r,(1,1,.9),901+i,tone=.9)
        for j in range(4):
            a=j*2.4+i;c2=Vector(c)+Vector((math.cos(a)*r*.5,math.sin(a)*r*.5,r*.25))
            crown_fan(bm,col,c2,r*.48,(1,.9,1),950+i*10+j)
    return bm_to_obj(bm,'bush_0',coll)

# Retain existing cottage/ruin/camp designs; refine their shared building materials.
def stone(bm,col,c,r,sc=(1,1,.75),rgb=None,seed=0,n=14,flat=.55):
    sculpted_rock(bm,col,c,r,sc,seed,rgb,moss=.25,n=n,flat=flat)


def box(bm,col,c,s,rgb,rz=0.,rx=0.,ry=0.,lo=.68,var=.04,seed=0,taper=0.):
    """Weathered boards/masonry: tapered silhouette, worn corners and edge highlights."""
    tmp=bmesh.new();bmesh.ops.create_cube(tmp,size=1)
    rng=random.Random(seed+int(abs(c[0]*97+c[1]*57+c[2]*31)))
    for v in tmp.verts:
        v.co=Vector((v.co.x*s[0],v.co.y*s[1],v.co.z*s[2]))
        if v.co.z>0:v.co.x*=1-taper;v.co.y*=1-taper
        # slight uneven ends, bounded to keep architectural joints intact
        v.co.z+=rng.uniform(-1,1)*min(s)*.07
    bmesh.ops.bevel(tmp,geom=list(tmp.edges),offset=min(s)*.12,segments=1,affect='EDGES',clamp_overlap=True)
    R=Matrix.Rotation(rz,3,'Z')@Matrix.Rotation(ry,3,'Y')@Matrix.Rotation(rx,3,'X')
    bmesh.ops.rotate(tmp,verts=list(tmp.verts),cent=(0,0,0),matrix=R)
    bmesh.ops.translate(tmp,verts=list(tmp.verts),vec=Vector(c))
    bmesh.ops.recalc_face_normals(tmp,faces=list(tmp.faces))
    _paint(tmp,lambda f:[min(1,x*rng.uniform(1-var,1+var)*(.83 if f.normal.z<-.25 else 1)) for x in rgb])
    merge(bm,tmp,col)


# Soil follows the existing path and river fields; no navigation layout changes.
G1,G2,G3=srgb(0x8BAE3E),srgb(0x779B37),srgb(0xA6B94B)
DARK=srgb(0x476A30)
DIRT,DIRT2=srgb(0xB89762),srgb(0xC7A977)
BANK,BANK2=srgb(0x94734E),srgb(0xB69A6B)

def ground_color(x,z):
    n=noise.noise(Vector((x*.09,z*.09,5)))
    fine=noise.noise(Vector((x*.85,z*.85,9)))
    patch=noise.noise(Vector((x*.32,z*.32,3)))
    c=lerp(lerp(G2,G1,.5+.5*n),G3,max(0,patch)*.55)
    c=lerp(c,DARK,canopy_shade(x,z)*.48)
    ps=path_s(x,z)+fine*.16
    c=lerp(c,lerp(DIRT,DIRT2,.5+.5*fine),1-smooth(-.25,.65,ps))
    s=water_s(x,z)
    c=lerp(c,lerp(BANK,BANK2,.5+.5*patch),1-smooth(-.05,.65+fine*.15,s))
    c=lerp(c,BED,1-smooth(-.9,-.45,s))
    return [ch*(.96+.07*fine) for ch in c]


def river_flow(x,z):
    best=1e12;direction=(1,0)
    for river in L['rivers']:
        for a,b in zip(river,river[1:]):
            dx,dz=b[0]-a[0],b[1]-a[1];ll=dx*dx+dz*dz
            t=max(0,min(1,((x-a[0])*dx+(z-a[1])*dz)/max(ll,.0001)))
            dd=(x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2
            if dd<best:
                best=dd;l=math.sqrt(ll);direction=(dx/max(l,.001),dz/max(l,.001))
    return direction


def build_water(coll):
    # Bank geometry remains buried under terrain, but the shader now receives actual river tangents.
    bm=grid(W['x1']-W['x0']+8,W['z1']-W['z0']+8,0,0,.5)
    dead=[f for f in bm.faces if water_s(f.calc_center_median().x,-f.calc_center_median().y)>.25]
    bmesh.ops.delete(bm,geom=dead,context='FACES')
    col=color_layer(bm);data={}
    for v in bm.verts:
        v.co.z=-.32;x,z=v.co.x,-v.co.y
        dx,dz=river_flow(x,z);data[v]=(smooth(-1.6,.2,water_s(x,z)),dx*.5+.5,dz*.5+.5,1)
    for f in bm.faces:
        for lp in f.loops:lp[col]=data[lp.vert]
    return bm_to_obj(bm,'water',coll,mat('water_vc',vc=True,rough=.16))


def preview_water(water):
    """Blender-only water look. Runtime exports keep the river data attribute untouched."""
    m=bpy.data.materials.new('River — Blender preview');m.use_nodes=True
    nt=m.node_tree;p=nt.nodes.get('Principled BSDF');p.inputs['Roughness'].default_value=.22;p.inputs['Metallic'].default_value=.18
    vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='Col'
    split=nt.nodes.new('ShaderNodeSeparateColor');nt.links.new(vc.outputs['Color'],split.inputs['Color'])
    ramp=nt.nodes.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].color=(*srgb(0x126878),1);ramp.color_ramp.elements[1].color=(*srgb(0x65B6A7),1)
    nt.links.new(split.outputs['Red'],ramp.inputs[0]);nt.links.new(ramp.outputs['Color'],p.inputs['Base Color'])
    tex=nt.nodes.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=3;tex.inputs['Detail'].default_value=2
    bump=nt.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.18;bump.inputs['Distance'].default_value=.07
    nt.links.new(tex.outputs['Fac'],bump.inputs['Height']);nt.links.new(bump.outputs['Normal'],p.inputs['Normal'])
    water.data.materials.clear();water.data.materials.append(m)


def bent_limb(bm,col,pts,r0,r1,rgb,segs=6,seed=0):
    sweep_branch(bm,col,pts,[r0+(r1-r0)*i/max(1,len(pts)-1) for i in range(len(pts))],seed,colour=rgb)


def make_pine(v,coll):
    bm=bmesh.new();col=color_layer(bm)
    sweep_branch(bm,col,[(0,0,-.15),(.04,0,1.5),(-.06,.03,3.2),(.1,0,5.4+v*.5)],[.25,.18,.1,.015],v)
    start=set(bm.faces)
    for tier in range(6):
        z=1.6+tier*.68+v*.1;r=1.03-tier*.13
        crown_fan(bm,col,(.05*math.sin(tier),0,z),r,(1,1,1),8000+v*100+tier,tone=.8)
        for j in range(5):
            a=j*math.tau/5+tier*.6
            crown_fan(bm,col,(math.cos(a)*r*.66,math.sin(a)*r*.66,z-.12),r*.48,(1,.9,1.3),8100+tier*10+j,tone=.9)
    green=srgb(0x4B823C)
    for f in bm.faces:
        if f not in start:
            for lp in f.loops:
                c=lp[col];lp[col]=(c[0]*green[0],c[1]*green[1],c[2]*green[2],1)
    return bm_to_obj(bm,f'pine_{v}',coll)

_height_before_craft=height
def height(x,z):
    h=_height_before_craft(x,z)
    # Low forest-floor hummocks; paths, river crossings and the open centre stay level.
    bank=water_s(x,z);path=path_s(x,z)
    mask=smooth(.8,3.5,bank)*smooth(.5,2.5,path)*canopy_shade(x,z)
    h+=mask*(.18+.24*noise.noise(Vector((x*.27,z*.27,14))))
    return h


def make_floor_detail(coll,name):
    bm=bmesh.new();col=color_layer(bm);rng=random.Random(872 if name=='leaf_litter' else 988)
    for i in range(7):
        x,y=rng.uniform(-.45,.45),rng.uniform(-.45,.45)
        if name=='bank_gravel':
            sculpted_rock(bm,col,(x,y,.025),rng.uniform(.04,.11),(1,.75,.4),i,rgb=srgb(0xA49E87))
        else:
            a=rng.random()*math.tau;d=Vector((math.cos(a),math.sin(a),0));side=Vector((-d.y,d.x,0))
            c=Vector((x,y,.028));l=rng.uniform(.09,.16)
            vs=[bm.verts.new(p) for p in (c-d*l,c+side*l*.42,c+d*l,c-side*l*.42,c+Vector((0,0,.025)))]
            for j in range(4):
                f=bm.faces.new((vs[j],vs[(j+1)%4],vs[4]));paint_face(f,col,srgb([0x85713B,0xB29B4D,0x6C813A][i%3]))
    return bm_to_obj(bm,name,coll)


def make_cave(coll):
    """A continuous eroded rock vault, with an actual recessed tunnel and chipped rim."""
    bm=bmesh.new();col=color_layer(bm);rng=random.Random(411);N=14
    def ring(y,width,h,j):
        out=[]
        for i in range(N+1):
            a=i*math.pi/N;wave=1+rng.uniform(-.045,.045)
            out.append(bm.verts.new((math.cos(a)*width*wave,y+rng.uniform(-.08,.08),max(-.12,math.sin(a)*h*wave-.08))))
        return out
    outer=[ring(y,w,h,j) for j,(y,w,h) in enumerate(((-1.12,2.7,2.8),(-.05,3.05,3.35),(1.25,2.75,3.1),(2.5,1.8,1.6)))]
    inner=[ring(y,w,h,j) for j,(y,w,h) in enumerate(((-1.3,1.08,1.7),(-.1,.98,1.6),(1.05,.72,1.3)))]
    def face(vs,rgb):
        f=bm.faces.new(vs);paint_face(f,col,[x*rng.uniform(.95,1.04) for x in rgb]);return f
    for j in range(len(outer)-1):
        for i in range(N):
            vs=(outer[j][i],outer[j][i+1],outer[j+1][i+1],outer[j+1][i])
            rgb=ST_M if i%3 else ST_L
            if 4<i<10 and j==1:rgb=lerp(ST_M,MOSS_D,.5)
            if (i+j)%3==0:
                face(vs[:3],rgb);face((vs[0],vs[2],vs[3]),rgb)
            else:face(vs,rgb)
    for i in range(N):
        face((outer[0][i],inner[0][i],inner[0][i+1],outer[0][i+1]),ST_L if i%3 else ST_M)
    for j in range(len(inner)-1):
        for i in range(N):face((inner[j][i],inner[j+1][i],inner[j+1][i+1],inner[j][i+1]),[x*(.55-j*.17) for x in ST_D])
    face(inner[-1],srgb(0x272922));face(outer[-1][::-1],ST_D)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    # Weathered lip facets, with no stacked primitive boulders making up the cave body.
    bmesh.ops.bevel(bm,geom=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>.5],offset=.045,segments=1,affect='EDGES',clamp_overlap=True)
    for f in bm.faces:
        for lp in f.loops:
            if lp[col][3]<.1:lp[col]=(*ST_M,1)
    for i in range(6):
        x=-.95+i*.38
        bent_limb(bm,col,[(x,-1.29,1.9),(x+.07,-1.4,1.55),(x-.05,-1.41,1.1+rng.random()*.25)],.025,.008,BARK_D,seed=i)
    for i in range(9):
        x=rng.uniform(-2.6,2.6);y=rng.uniform(-2.2,-1.45)
        stone(bm,col,(x,y,.1),rng.uniform(.12,.31),seed=430+i)
    return bm_to_obj(bm,'prop_cave',coll)
