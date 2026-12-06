import bpy,os,math
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/previews/fantasy/species.blend')
sc=bpy.context.scene
for o in sc.objects:o.hide_render=True
colors=[(.60,.105,.26),(.61,.23,.055),(.60,.48,.06),(.055,.27,.23)]
for j,v in enumerate(range(5,9)):
    for prefix in ('canopy','trunk'):
        o=bpy.data.objects[f'{prefix}_{v}'];o.hide_render=False;o.location.x=(j-1.5)*5.2
        if prefix=='canopy':
            m=o.data.materials[0];nt=m.node_tree;p=nt.nodes.get('Principled BSDF');source=p.inputs['Base Color'].links[0].from_socket
            mix=nt.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;mix.inputs[2].default_value=(*colors[j],1);nt.links.new(source,mix.inputs[1]);nt.links.new(mix.outputs[0],p.inputs['Base Color'])
bpy.ops.mesh.primitive_plane_add(size=200);g=bpy.context.object;g.location.z=-.14
m=bpy.data.materials.new('Review slate');m.diffuse_color=(.075,.095,.09,1);m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.075,.095,.09,1);m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.95;g.data.materials.append(m)
w=bpy.data.worlds.new('Soft sky');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.55,.65,.8,1);w.node_tree.nodes['Background'].inputs[1].default_value=.35;sc.world=w
for name,loc,power,size,color in [('Sunlight',(-7,-10,13),2400,8,(1,.88,.71)),('Fill',(8,-1,10),1400,9,(.7,.85,1)),('Rim',(0,7,11),2600,7,(1,.94,.78))]:
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.size=size;d.color=color;o=bpy.data.objects.new(name,d);sc.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,2))-o.location).to_track_quat('-Z','Y').to_euler()
cam=bpy.data.objects.new('Species camera',bpy.data.cameras.new('Species camera'));sc.collection.objects.link(cam);sc.camera=cam;cam.location=(9,-29,13);cam.rotation_euler=(Vector((0,0,2.3))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=23.5
sc.render.engine='CYCLES';sc.cycles.samples=24;sc.cycles.use_denoising=True;sc.render.resolution_x=1800;sc.render.resolution_y=850;sc.render.resolution_percentage=100;sc.view_settings.view_transform='AgX';sc.render.image_settings.file_format='PNG';sc.render.filepath=ROOT+'/art/previews/fantasy/species_review.png';bpy.ops.render.render(write_still=True)
