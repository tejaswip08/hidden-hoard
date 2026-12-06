"""Render isolated prototypes from an existing .blend; never overwrites that source.
Blender -b -P tools/blender/preview_craft.py -- source.blend output.png
"""
import bpy,sys,math
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
sc=bpy.context.scene
for o in sc.objects: o.hide_render=True
col=bpy.data.collections.new('Craft review'); sc.collection.children.link(col)
def specimen(name,loc,scale=1,tint=None):
 src=bpy.data.objects.get(name)
 if not src: return
 o=src.copy(); o.data=src.data.copy(); col.objects.link(o)
 o.hide_render=False; o.hide_set(False); o.location=loc; o.scale=(scale,)*3
 if tint:
  m=bpy.data.materials.new('Review foliage'); m.use_nodes=True
  p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Roughness'].default_value=.85
  vc=m.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Col'
  mix=m.node_tree.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;mix.inputs[2].default_value=(*tint,1)
  m.node_tree.links.new(vc.outputs['Color'],mix.inputs[1]);m.node_tree.links.new(mix.outputs[0],p.inputs['Base Color'])
  o.data.materials.clear();o.data.materials.append(m)
 return o
specimen('trunk_0',(-1.25,0,0))
specimen('canopy_0',(-1.25,0,0),tint=(.20,.43,.055))
specimen('rock_0',(2.2,-1.1,-.20),2.1)
specimen('fern',(1.4,.2,0),.65)
bpy.ops.mesh.primitive_plane_add(size=200)
g=bpy.context.object;g.name='Review ground';g.location.z=-.13
m=bpy.data.materials.new('Matte ground');m.diffuse_color=(.115,.14,.11,1);m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.115,.14,.11,1);m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.95;g.data.materials.append(m)
w=bpy.data.worlds.new('Review sky');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.42,.55,.7,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45;sc.world=w
for name,loc,power,size,color in [('Warm key',(-4,-6,10),1500,5,(1,.82,.59)),('Sky fill',(5,-1,7),850,6,(.65,.8,1)),('Rim',(-2,5,8),1800,4,(1,.95,.73))]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color;o=bpy.data.objects.new(name,d);col.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,2))-o.location).to_track_quat('-Z','Y').to_euler()
c=bpy.data.objects.new('Review camera',bpy.data.cameras.new('Review camera'));col.objects.link(c);sc.camera=c;c.location=(9,-15,8);target=Vector((0,0,2.3));c.rotation_euler=(target-c.location).to_track_quat('-Z','Y').to_euler();c.data.type='ORTHO';c.data.ortho_scale=9.2
sc.render.engine='CYCLES';sc.cycles.samples=32;sc.cycles.use_denoising=True
sc.render.resolution_x=1400;sc.render.resolution_y=1000;sc.render.resolution_percentage=100
sc.view_settings.view_transform='AgX';sc.render.image_settings.file_format='PNG';sc.render.filepath=args[1];bpy.ops.render.render(write_still=True)
