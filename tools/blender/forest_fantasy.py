"""Fantasy species: branch-grown blossom, pointed maple, golden birch and river willow.
Loaded after forest_craft. Keeps all placement, collision and gameplay data intact.
"""
_craft_tree_spec=globals().get('_craft_tree_spec',tree_spec)
_craft_canopy=globals().get('_craft_canopy',make_canopy_faceted)

def tree_spec(v):
    if v<5:return _craft_tree_spec(v)
    return {
      5:[((-.2,.15,3.65),1.0,(1.2,.95,.68)),((-1.35,-.15,2.95),.85,(1.2,1,.6)),((1.25,.25,3.0),.9,(1.15,.9,.6)),((.4,-1.12,3.35),.8,(1,.9,.65)),((-.4,1.2,3.2),.75,(1.1,1,.6))],
      6:[((.15,0,4.45),.8,(1,1,1)),((-.9,.1,3.55),.93,(1,.85,.85)),((.95,.25,3.65),.85,(1,.95,.8)),((.1,-.9,3.0),.82,(1,.85,.85)),((-.05,.95,3.15),.75,(1,1,.8))],
      7:[((.1,0,4.85),.58,(.85,.8,1.2)),((-.6,.05,4.1),.68,(.9,.8,1.05)),((.65,.2,3.5),.7,(1,.85,.8)),((-.65,-.25,2.85),.62,(1,.85,.8)),((.12,-.65,3.9),.65,(.9,1,1))],
      8:[((.45,.05,4.05),.85,(1.1,.9,.62)),((-1.1,.1,3.5),.8,(1.1,.9,.6)),((1.45,.35,3.4),.8,(1,.95,.6)),((.1,-1.1,3.45),.8,(1.1,.9,.6)),((.1,1.15,3.6),.8,(1,.95,.65))]
    }[v]


def pointed_leaf(bm,col,c,r,a,seed,tone=1):
    """Folded five-point maple spray; true serrated geometry, not a convex clump."""
    rng=random.Random(seed);centre=Vector(c);R=Matrix.Rotation(a,3,'Z');vs=[]
    for i in range(10):
        theta=i*math.tau/10;rr=r*(1 if i%2==0 else .43)*rng.uniform(.88,1.12)
        vs.append(bm.verts.new(centre+R@Vector((math.cos(theta)*rr,math.sin(theta)*rr,.03 if i%2 else -.045))))
    top=bm.verts.new(centre+Vector((0,0,r*.28)));bottom=bm.verts.new(centre-Vector((0,0,r*.13)))
    for i in range(10):
        for f,k in ((bm.faces.new((vs[i],vs[(i+1)%10],top)),tone),(bm.faces.new((vs[(i+1)%10],vs[i],bottom)),tone*.56)):
            paint_face(f,col,(min(1,k),min(1,k*.93),min(1,k*.84)))


def hanging_spray(bm,col,c,length,angle,seed):
    rng=random.Random(seed);c=Vector(c);d=Vector((math.cos(angle),math.sin(angle),0));side=Vector((-d.y,d.x,0))
    for j in range(5):
        root=c+d*j*.055+Vector((0,0,-length*j*.17))
        for sign in (-1,1):
            tip=root+side*sign*(.18+.07*rng.random())+d*.14+Vector((0,0,-length*.24))
            mid=root.lerp(tip,.5)+Vector((0,0,.07));width=d*.065
            vs=[bm.verts.new(p) for p in (root,mid-width,tip,mid+width,mid+Vector((0,0,.035)))]
            for i in range(4):paint_face(bm.faces.new((vs[i],vs[(i+1)%4],vs[4])),col,(.65,.86,.86))


def make_canopy_faceted(v,coll,far=False):
    if v<5:return _craft_canopy(v,coll,far)
    bm=bmesh.new();col=color_layer(bm);rng=random.Random(830+v)
    for j,(centre,r,sc) in enumerate(tree_spec(v)):
        c=Vector(centre)
        crown_fan(bm,col,c,r*.78,sc,930+v*20+j,tone=.68,far=far)
        if v==5:
            # Sweeping blossom boughs, compact angular petal cushions in shallow tiers.
            for k in range(7 if far else 12):
                a=k*2.399+j*.5;rr=r*(.25+.6*(k%4)/3)
                p=c+Vector((math.cos(a)*rr*sc[0],math.sin(a)*rr,r*(.12+.13*(k%3))))
                crown_fan(bm,col,p,r*rng.uniform(.28,.47),(1.15,.85,.72),v*1000+j*20+k,tone=rng.uniform(.76,1),far=far)
                if not far and k%2==0:pointed_leaf(bm,col,p+Vector((0,0,.2)),r*.19,a,k,tone=1)
        elif v==6:
            for k in range(12 if far else 24):
                a=k*2.399+j;rr=r*math.sqrt((k+.5)/(12 if far else 24))
                p=c+Vector((math.cos(a)*rr,math.sin(a)*rr,r*(.55-.35*rr/r)))
                pointed_leaf(bm,col,p,r*rng.uniform(.32,.49),a,k+j*40,tone=rng.uniform(.72,1))
        elif v==7:
            for k in range(5 if far else 9):
                a=k*2.399+j;p=c+Vector((math.cos(a)*r*.5,math.sin(a)*r*.5,r*(k%3)*.24))
                crown_fan(bm,col,p,r*.48,(.75,.9,1.15),700+j*20+k,tone=.85+.06*(k%3),far=far)
                if not far:pointed_leaf(bm,col,p+Vector((0,0,r*.38)),r*.25,a,710+j*20+k,tone=.95)
        else:
            for k in range(5 if far else 9):
                a=k*math.tau/(5 if far else 9)+j*.6;p=c+Vector((math.cos(a)*r*.75,math.sin(a)*r*.75,.08))
                crown_fan(bm,col,p,r*.43,(1,.9,.6),800+j*20+k,tone=.86,far=far)
                hanging_spray(bm,col,p,r*rng.uniform(.9,1.6),a,k)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    # Hue transitions: cool undersides, warmer tips, all lit by live scene lighting.
    for f in bm.faces:
        for lp in f.loops:
            p=lp.vert.co;h=smooth(2.1,4.9,p.z);old=lp[col]
            if v==5:shift=(1,.78+.20*h,.96-.10*h)
            elif v==6:shift=(1,.74+.26*h,.71+.16*h)
            elif v==7:shift=(1,.89+.11*h,.65+.18*h)
            else:shift=(.72+.15*h,1,.95)
            lp[col]=(*(max(.02,min(1,old[i]*shift[i])) for i in range(3)),1)
    o=bm_to_obj(bm,f'canopy_far_{v}' if far else f'canopy_{v}',coll)
    m=VC.copy();m.name=['Blossom satin','Copper maple','Golden birch','Jade willow'][v-5]
    bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.79;bs.inputs['Specular IOR Level'].default_value=.25
    o.data.materials.clear();o.data.materials.append(m)
    return o

_craft_trunk=globals().get('_craft_trunk',make_trunk_faceted)
def make_trunk_faceted(v,coll):
    o=_craft_trunk(v,coll)
    if v==7:
        for vert in o.data.vertices:
            taper=.73+.27*smooth(1.6,3,vert.co.z);vert.co.x*=taper;vert.co.y*=taper
        # Birch bark with irregular dark lenticel bands on the same rooted branch structure.
        attr=o.data.color_attributes.get('Col')
        for poly in o.data.polygons:
            z=sum(o.data.vertices[i].co.z for i in poly.vertices)/len(poly.vertices)
            band=math.sin(z*31+poly.center.x*8)>.87
            rgb=srgb(0x69584C if band else 0xC1BBA0)
            for li in poly.loop_indices:attr.data[li].color=(*rgb,1)
    return o


def finish_fantasy_props(proto):
    # Subtle physically shaded colour accents on existing geometry, never moving props.
    for name,o in proto.items():
        attr=o.data.color_attributes.get('Col')
        if not attr:continue
        if name=='prop_crystal':
            for poly in o.data.polygons:
                shade=srgb([0x58AFAA,0x69BAC9,0x758ACA,0x9C80BD][poly.index%4])
                for li in poly.loop_indices:attr.data[li].color=(*shade,1)
        elif name.startswith('rock_') or name=='bank_gravel':
            for d in attr.data:
                c=d.color;d.color=(c[0]*1.035,c[1]*.99,c[2]*1.025,c[3])
        elif name=='grass':
            for d in attr.data:
                c=d.color;d.color=(c[0]*.92,c[1]*.96,c[2]*1.08,c[3])
    # Give compatible crystal facets a satin mineral response.
    crystal=proto['prop_crystal'];m=VC.copy();m.name='Moonstone mineral';p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Roughness'].default_value=.36;p.inputs['Metallic'].default_value=.12;crystal.data.materials.clear();crystal.data.materials.append(m)
