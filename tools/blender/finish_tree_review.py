import bpy,os,math,json
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'));bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/tree_review/new_species.blend');sc=bpy.context.scene
C=bpy.data.collections['New species — approval samples']
def rgb(h):
    c=[((h>>s)&255)/255 for s in (16,8,0)];return tuple(x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4 for x in c)
# Crooked secondary branches strengthen the dead tree's silhouette at gameplay distance.
def twig_mesh():
    verts=[];faces=[]
    for j in range(12):
        a=j*2.399;z=1.8+(j%5)*.5;d=Vector((math.cos(a),math.sin(a),0));side=Vector((-d.y,d.x,0))
        pts=[d*.8+Vector((0,0,z)),d*1.25+side*.13+Vector((0,0,z+.1)),d*1.65-side*.12+Vector((0,0,z+.35)),d*1.75+side*.05+Vector((0,0,z+.68)),d*1.95+Vector((0,0,z+.74))]
        rings=[]
        for k,point in enumerate(pts):
            direction=(pts[min(k+1,4)]-pts[max(0,k-1)]).normalized();u=direction.cross(Vector((0,0,1))).normalized();v=direction.cross(u);r=[.05,.043,.03,.017,.002][k];ring=[]
            for i in range(7):ring.append(len(verts));verts.append(point+r*(u*math.cos(i*math.tau/7)+v*math.sin(i*math.tau/7)))
            rings.append(ring)
        for k in range(4):
            for i in range(7):faces.append((rings[k][i],rings[k][(i+1)%7],rings[k+1][(i+1)%7],rings[k+1][i]))
    me=bpy.data.meshes.new('Crooked terminal branches');me.from_pydata(verts,[],faces);o=bpy.data.objects.new('review_dead_twigs',me);C.objects.link(o)
    m=bpy.data.materials.new('Weathered branch tips');m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*rgb(0x59463C),1);me.materials.append(m)
twig_mesh()
# Three restrained amber seed lights, actual faceted geometry rather than point lights everywhere.
verts=[];faces=[]
for x,y,z in ((.8,0,3.45),(-.9,-.1,2.8),(.1,-.8,4)):
    n=len(verts);verts.extend([(x,y,z+.12),(x-.07,y,z),(x,y-.07,z),(x+.07,y,z),(x,y+.07,z),(x,y,z-.14)])
    for j in range(4):faces.extend([(n,n+1+j,n+1+(j+1)%4),(n+5,n+1+(j+1)%4,n+1+j)])
me=bpy.data.meshes.new('Carved luminous seeds');me.from_pydata(verts,[],faces);o=bpy.data.objects.new('review_mystic_seeds',me);C.objects.link(o);m=bpy.data.materials.new('Restrained amber bioluminescence');m.use_nodes=True;p=m.node_tree.nodes['Principled BSDF'];p.inputs['Base Color'].default_value=(*rgb(0xE9BA67),1);p.inputs['Emission Color'].default_value=(*rgb(0xF9C775),1);p.inputs['Emission Strength'].default_value=.65;me.materials.append(m)
# Named material variants stay editable and separate from the protected orange tree.
for name,hexv in [('pink',0xC9779C),('lime',0xA7BB65),('silver',0xC7D1CD)]:
    for part in ('wood','leaves'):
        source=bpy.data.objects['review_birch_'+part];d=source.copy();d.data=source.data.copy();d.name='review_birch_'+name+'_'+part;C.objects.link(d);d.hide_render=True
        if part=='leaves':
            tint=rgb(hexv);attr=d.data.color_attributes['Col']
            for v in attr.data:
                old=v.color;k=max(.25,min(1.15,old[0]/.65));v.color=(*(min(1,x*k) for x in tint),1)
ground=bpy.data.objects.get('Review ground');ground.data.materials[0].use_nodes=True;ground.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*rgb(0x779B37),1)
side=Vector((math.cos(.62),math.sin(.62),0));cam=sc.camera;target=Vector((0,0,1.2));cam.location=target+Vector((math.sin(.62)*math.cos(.96),-math.cos(.62)*math.cos(.96),math.sin(.96)))*34;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
for j,kind in enumerate(('birch','palm','dead','mystic')):
    for o in C.objects:
        if o.name in ('review_'+kind+'_wood','review_'+kind+'_leaves','review_'+kind+'_seeds','review_'+kind+'_twigs'):o.hide_render=False;o.location=side*(j-1.5)*6
for o in C.objects:
    if o.name in ('canopy_6','trunk_6'):o.hide_render=True
sc.render.resolution_x=2200;sc.render.resolution_y=1100;sc.render.filepath=ROOT+'/art/tree_review/four_species.png';bpy.ops.render.render(write_still=True)
for o in C.objects:o.hide_render=True
for j,name in enumerate(('', 'pink_', 'lime_', 'silver_')):
    for part in ('wood','leaves'):
        o=bpy.data.objects['review_birch_'+name+part];o.hide_render=False;o.location=side*(j-1.5)*5
sc.render.filepath=ROOT+'/art/tree_review/birch_palettes.png';bpy.ops.render.render(write_still=True)
# Save a readable editable library; the game scene remains untouched.
for j,kind in enumerate(('birch','palm','dead','mystic')):
    for o in C.objects:
        if o.name.startswith('review_'+kind+'_'):o.hide_render=False;o.location=(j*7,8 if any(x in o.name for x in ('pink','lime','silver')) else 0,0)
stats={o.name:sum(len(p.vertices)-2 for p in o.data.polygons) for o in C.objects if o.type=='MESH'}
json.dump(stats,open(ROOT+'/art/tree_review/triangle_counts.json','w'),indent=2)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/tree_review/new_species.blend')
