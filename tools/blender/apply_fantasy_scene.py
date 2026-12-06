"""Edit the existing .blend in place, replacing selected prototypes and instance appearances.
Geometry placement, terrain, water, landmarks, character and gameplay layout are preserved.
Run only after the species review. Back up first.
"""
import bpy,os,json,math
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'));__file__=ROOT+'/tools/blender/build_world.py'
prefix=open(__file__).read().split('# ------------------------------------------------------------------ build + export')[0]
exec(compile(prefix,__file__,'exec'))
exec(open(ROOT+'/tools/blender/forest_fantasy.py').read(),globals())
bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
VC=bpy.data.materials['vc'];bm_to_obj.__defaults__=(VC,)
c_props=bpy.data.collections['Props'];preview=bpy.data.collections['World_Preview']
if bpy.data.objects.get('canopy_5'):
    raise RuntimeError('This one-time scene migration is already applied. Edit the existing prototypes or use assets:environment for a source rebuild.')
old_names={o.data:o.name for o in c_props.objects if o.type=='MESH'}
print('Existing scene:',len(c_props.objects),'prototypes;',len(preview.objects),'instances',flush=True)
style=json.load(open(ROOT+'/src/shared/forest_style.json'));layout=json.load(open(ROOT+'/src/shared/layout.json'))
for v in range(5,9):
    for far in (False,True):make_canopy_faceted(v,c_props,far)
    make_trunk_faceted(v,c_props)
proto={o.name:o for o in c_props.objects}
lookup={(round(t['p'][0],2),round(t['p'][1],2)):i for i,t in enumerate(layout['trees'])}
bush_lookup={(round(t['p'][0],2),round(t['p'][1],2)):i for i,t in enumerate(layout['bushes'])}
tint_mats={}
def tint(o,hexcolor,source):
    if source.name not in tint_mats:
        m=source.copy();m.name='Grove tint — '+source.name;nt=m.node_tree;p=nt.nodes.get('Principled BSDF');socket=p.inputs['Base Color'].links[0].from_socket
        info=nt.nodes.new('ShaderNodeObjectInfo');mix=nt.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
        nt.links.new(socket,mix.inputs[1]);nt.links.new(info.outputs['Color'],mix.inputs[2]);nt.links.new(mix.outputs[0],p.inputs['Base Color']);tint_mats[source.name]=m
    o.color=(*srgb(int(hexcolor.lstrip('#'),16)),1);o.material_slots[0].link='OBJECT';o.material_slots[0].material=tint_mats[source.name]
changes=0
for o in preview.objects:
    name=old_names.get(o.data,'');key=(round(o.location.x,2),round(-o.location.y,2))
    if key in lookup and (name.startswith('canopy') or name.startswith('trunk')):
        i=lookup[key];a=style['trees'][i];v=a['v'];kind='trunk' if name.startswith('trunk') else ('canopy_far' if name.startswith('canopy_far') else 'canopy')
        source=proto[f'{kind}_{v}'];o.data=source.data
        if kind!='trunk':tint(o,a['c'],source.data.materials[0])
        else:o.material_slots[0].link='DATA'
        changes+=1
    elif name=='bush_0' and key in bush_lookup:tint(o,style['bushes'][bush_lookup[key]]['c'],proto['bush_0'].data.materials[0])
finish_fantasy_props(proto)
# Export prototypes at their original local origins, then put the library back offstage.
bpy.ops.object.select_all(action='DESELECT');positions={o:o.location.copy() for o in c_props.objects}
for o in c_props.objects:o.hide_set(False);o.hide_render=False;o.location=(0,0,0);o.select_set(True)
bpy.ops.export_scene.gltf(filepath=ROOT+'/public/models/props.glb',export_format='GLB',use_selection=True,export_apply=True,export_animations=False)
for i,o in enumerate(c_props.objects):o.location=positions[o] if o.name in old_names.values() else Vector((320+i*4,0,0));o.hide_render=True;o.select_set(False)
sun=bpy.data.objects.get('Sun')
if sun:sun.data.energy=2.7;sun.data.color=srgb(0xFFF0D2);sun.data.angle=math.radians(5)
w=bpy.data.worlds.new('Fantasy ambient');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.48,.59,.72,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45;bpy.context.scene.world=w
bpy.context.scene.view_settings.view_transform='AgX'
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
print('Updated appearances:',changes,flush=True)
