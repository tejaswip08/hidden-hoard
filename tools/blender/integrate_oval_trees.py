"""Replace only audited old canopy families 0..5, excluding accepted replacements."""
import bpy,json,os,hashlib,math
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'));os.chdir(ROOT)
L=json.load(open('src/shared/layout.json'));S=json.load(open('src/shared/forest_style.json'))['trees'];A=json.load(open('src/shared/approved_trees.json'));exclude={p['index'] for p in A['placements']}
bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
assert not bpy.data.collections.get('Oval leaf replacements'),'Already integrated'
preview=bpy.data.collections['World_Preview'];placements=[];old=[]
for i,t in enumerate(L['trees']):
 if t['kind']!='round' or i in exclude or S[i]['v'] not in range(6):continue
 v=S[i]['v'];x,z=t['p'];prefix='canopy_far_' if t.get('far') else 'canopy_';prototype=bpy.data.objects[prefix+str(v)]
 # Check actual shared mesh identity, not colour or a name-based guess at the instance.
 matches=[o for o in preview.objects if o.type=='MESH' and o.data==prototype.data and abs(o.location.x-x)<.02 and abs(o.location.y+z)<.02]
 assert len(matches)==1,(i,len(matches));canopy=matches[0]
 trunkproto=bpy.data.objects['trunk_'+str(v)];trunks=[o for o in preview.objects if o.type=='MESH' and o.data==trunkproto.data and abs(o.location.x-x)<.02 and abs(o.location.y+z)<.02]
 assert len(trunks)==1;old.extend(matches+trunks);placements.append({'index':i,'variant':i%3,'height':canopy.location.z})
oldnames={o.name for o in old}
def digest_objects():
 cache={};out={}
 for o in bpy.data.objects:
  if o.name in oldnames:continue
  if o.type=='MESH':
   key=o.data.as_pointer()
   if key not in cache:cache[key]=hashlib.sha256(repr(([tuple(v.co) for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons],[m.name for m in o.data.materials])).encode()).hexdigest()
   out[o.name]=(cache[key],tuple(o.location),tuple(o.rotation_euler),tuple(o.scale),o.hide_render)
  elif o.type in ('LIGHT','CAMERA'):out[o.name]=(tuple(o.location),tuple(o.rotation_euler))
 return out
protected=digest_objects()
C=bpy.data.collections.new('Oval leaf replacements');bpy.context.scene.collection.children.link(C)
names=[f'oval_{part}_{v}' for v in range(3) for part in ('wood','leaves','far')]
with bpy.data.libraries.load(ROOT+'/art/oval_tree_upgrade/oval_trees.blend',link=False) as (src,dst):dst.objects=names
protos={}
for o in dst.objects:C.objects.link(o);o.location=(0,0,0);o.rotation_euler=(0,0,0);o.scale=(1,1,1);o.hide_render=True;protos[o.name]=o
for p in placements:
 t=L['trees'][p['index']];v=p['variant'];x,z=t['p']
 for part in ('wood','far' if t.get('far') else 'leaves'):
  src=protos[f'oval_{part}_{v}'];o=src.copy();C.objects.link(o);o.name=f'oval_planted_{p["index"]}_{part}';o.location=(x,-z,p['height']);o.rotation_euler.z=t['r'];o.scale=(t['s'],)*3;o.hide_render=False;o.hide_set(False)
for o in old:bpy.data.objects.remove(o,do_unlink=True)
after=digest_objects();assert all(after[k]==v for k,v in protected.items()),'Protected object changed'
for o in protos.values():o.hide_set(True)
json.dump({'placements':[{k:v for k,v in p.items() if k!='height'} for p in placements]},open('src/shared/oval_trees.json','w'),indent=2)
json.dump({'replaced':len(placements),'old_green':sum(S[p['index']]['v']<5 for p in placements),'old_pink':sum(S[p['index']]['v']==5 for p in placements),'protected_objects_unchanged':len(protected),'mesh_identity_verified':True,'positions_scales_rotations_preserved':True},open('art/oval_tree_upgrade/integration_audit.json','w'),indent=2)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
print('REPLACED',len(placements),'PROTECTED',len(protected))
