"""Instance the exact approved Beech. Preserve every non-target scene object."""
import bpy,os,json,hashlib,struct,math
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'));os.chdir(ROOT)
files=['src/shared/layout.json','src/shared/forest_style.json','src/shared/approved_trees.json','public/models/props.glb','public/models/approved_trees.glb','public/models/terrain.glb','public/models/heights.bin','art/lime_beech/fantasy_lime_beech.blend']
sha=lambda p:hashlib.sha256(open(p,'rb').read()).hexdigest()
hashes={p:sha(p) for p in files}
bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
assert not bpy.data.collections.get('Fantasy Lime Beech planted'),'Already integrated'
L=json.load(open('src/shared/layout.json'));P=json.load(open('src/shared/oval_trees.json'))['placements']
old=[o for o in bpy.data.objects if o.name.startswith('oval_planted_')];assert len(old)==len(P)*2
oldnames={o.name for o in old}
cache={}
def fingerprint(o):
 if o.type=='MESH':
  key=o.data.as_pointer()
  if key not in cache:cache[key]=hashlib.sha256(repr(([tuple(v.co) for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])).encode()).hexdigest()
  data=(cache[key],[m.name for m in o.data.materials])
 else:data=o.data.name if o.data else None
 return repr((data,tuple(o.location),tuple(o.rotation_euler),tuple(o.scale),o.hide_render))
protected={o.name:fingerprint(o) for o in bpy.data.objects if o.name not in oldnames}
# Measure existing canopy heights so the approved tree retains each placement's height.
heights={v:max(p.co.z for p in bpy.data.objects['oval_leaves_'+str(v)].data.vertices) for v in range(3)}
C=bpy.data.collections.new('Fantasy Lime Beech planted');bpy.context.scene.collection.children.link(C)
names=['Beech twisted trunk and branches','Beech pointed almond leaves','Beech subtle leaf midribs']
with bpy.data.libraries.load(ROOT+'/art/lime_beech/fantasy_lime_beech.blend',link=False) as (src,dst):dst.objects=names
protos={}
for part,o in zip(('wood','leaves','veins'),dst.objects):
 C.objects.link(o);o.name='beech_'+part;o.location=(0,0,0);o.rotation_euler=(0,0,0);o.scale=(1,1,1);o.hide_render=False;o.hide_set(False);protos[part]=o
approved_geometry={k:fingerprint(o) for k,o in protos.items()}
height=max(v.co.z for v in protos['leaves'].data.vertices);scale=[heights[v]/height for v in range(3)]
bpy.ops.object.select_all(action='DESELECT')
for o in protos.values():o.select_set(True)
bpy.ops.export_scene.gltf(filepath=ROOT+'/public/models/lime_beech.glb',use_selection=True,export_format='GLB')
for p in P:
 i=p['index'];t=L['trees'][i];oldwood=bpy.data.objects[f'oval_planted_{i}_wood'];s=t['s']*scale[p['variant']]
 for part,src in protos.items():
  o=src.copy();C.objects.link(o);o.name=f'beech_planted_{i}_{part}';o.location=oldwood.location.copy();o.location.z-=.05;o.rotation_euler=oldwood.rotation_euler.copy();o.scale=(s,)*3;o.hide_render=False
for o in old:bpy.data.objects.remove(o,do_unlink=True)
assert all(fingerprint(bpy.data.objects[k])==v for k,v in protected.items()),'Protected object altered'
assert all(fingerprint(o)==approved_geometry[k] for k,o in protos.items()),'Approved geometry altered'
for o in protos.values():o.hide_render=True;o.hide_set(True)
assert not any(o.name.startswith('oval_planted_') for o in bpy.data.objects)
assert all(sha(p)==h for p,h in hashes.items())
json.dump({'scaleByVariant':scale},open('src/shared/beech_scale.json','w'),indent=2)
json.dump({'replacements':len(P),'protected_objects_unchanged':len(protected),'exact_approved_geometry':True,'old_green_instances_remaining':0,'scaleByVariant':scale,'unchanged_files':hashes},open('art/lime_beech/integration_audit.json','w'),indent=2)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
print('BEECH INTEGRATION COMPLETE',len(P),'scales',scale)
