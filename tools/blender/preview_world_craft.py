"""CPU previews of the saved world. Does not rebuild/export or change the source .blend."""
import bpy,os,math,sys,json
from mathutils import Vector
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
bpy.ops.wm.open_mainfile(filepath=ROOT+'/art/hidden_hoard.blend')
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=20;sc.cycles.use_denoising=True
sc.render.resolution_x=1280;sc.render.resolution_y=800;sc.render.resolution_percentage=100
sc.view_settings.view_transform='AgX';sc.render.image_settings.file_format='PNG'
w=bpy.data.worlds.new('Craft daylight');w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.52,.65,.8,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45;sc.world=w
cam=bpy.data.objects.new('Craft scene camera',bpy.data.cameras.new('Craft scene camera'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='PERSP';cam.data.lens=45
L=json.load(open(ROOT+'/src/shared/layout.json'))
shots=[('start',L['start'],30)]+[(v['kind'],v['p'],18 if v['kind']!='cave' else 22) for v in L['vignettes'] if v['kind'] in ('cottage','cave','camp')]
selected=sys.argv[sys.argv.index('--shots')+1].split(',') if '--shots' in sys.argv else None
for name,(x,z),distance in shots:
    if selected and name not in selected:continue
    target=Vector((x,-z,.8));cam.location=target+Vector((.34,-.55,.65)).normalized()*distance
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=ROOT+'/art/previews/craft/world_'+name+'.png';bpy.ops.render.render(write_still=True)
