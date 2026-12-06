"""Append approved art, replace selected preview instances, export a separate GLB.
Never regenerates original assets or changes orange tree assignments.
"""
import bpy,json,os,math,hashlib
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'))
os.chdir(ROOT)
L=json.load(open('src/shared/layout.json'));S=json.load(open('src/shared/forest_style.json'))
placements=[]
for i,(t,s) in enumerate(zip(L['trees'],S['trees'])):
    if t['kind']!='round' or s['v']==6 or t.get('far'):continue
    x,z=t['p'];kind=None
    if math.hypot((x+40)/12,(z+12)/13)<1:kind='dead'
    elif math.hypot((x-6)/14,(z+36)/10)<1:kind='mystic'
    elif math.hypot((x+28)/13,(z-22)/13)<1:kind='palm'
    elif s['v']==7:kind='birch'
    elif s['v']==5 and i%3==0:kind='birch_pink'
    elif s['v'] in (0,1) and i%13==0:kind='birch_lime' if i%2 else 'birch_silver'
    if kind:placements.append({'index':i,'species':kind})
parts={k:['wood','leaves'] for k in ['birch','birch_pink','birch_lime','birch_silver','palm','mystic']};parts['dead']=['wood','twigs'];parts['mystic'].append('seeds')
manifest={'parts':parts,'placements':placements}
json.dump(manifest,open('src/shared/approved_trees.json','w'),indent=2)
bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
assert not bpy.data.collections.get('Approved tree species'), 'Already integrated; restore backed-up scene before rebuilding'
C=bpy.data.collections.new('Approved tree species');bpy.context.scene.collection.children.link(C)
names=['review_'+k+'_'+p for k,ps in parts.items() for p in ps]
with bpy.data.libraries.load(ROOT+'/art/tree_review/new_species.blend',link=False) as (src,dst):dst.objects=names
protos={}
for o in dst.objects:
    C.objects.link(o);o.location=(0,0,0);o.rotation_euler=(0,0,0);o.scale=(1,1,1);o.hide_render=False;o.hide_set(False);protos[o.name]=o
# Export ONLY new prototypes; original props.glb is deliberately never touched.
bpy.ops.object.select_all(action='DESELECT')
for o in protos.values():o.select_set(True)
bpy.ops.export_scene.gltf(filepath=ROOT+'/public/models/approved_trees.glb',use_selection=True,export_format='GLB',export_yup=True)
preview=bpy.data.collections['World_Preview']
for entry in placements:
    t=L['trees'][entry['index']];x,z=t['p']
    old=[o for o in preview.objects if o.type=='MESH' and o.name.startswith(('canopy','trunk')) and abs(o.location.x-x)<.02 and abs(o.location.y+z)<.02]
    assert old,('Missing existing tree',entry,x,z)
    height=old[0].location.z
    for o in old:o.hide_render=True;o.hide_set(True)
    for p in parts[entry['species']]:
        src=protos['review_'+entry['species']+'_'+p];o=src.copy();C.objects.link(o);o.name='planted_'+str(entry['index'])+'_'+p;o.location=(x,-z,height);o.rotation_euler.z=t['r'];o.scale=(t['s'],)*3
for o in protos.values():o.hide_render=True;o.hide_set(True)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
print('INTEGRATED',len(placements),'TREES', {k:sum(p['species']==k for p in placements) for k in parts})
