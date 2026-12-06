import bpy,os
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'));__file__=ROOT+'/tools/blender/build_world.py'
s=open(__file__).read().split('# ------------------------------------------------------------------ build + export')[0];exec(compile(s,__file__,'exec'))
exec(open(ROOT+'/tools/blender/forest_fantasy.py').read(),globals())
c_props=collection('Props')
for v in range(5,9):make_canopy_faceted(v,c_props);make_trunk_faceted(v,c_props)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/previews/fantasy/species.blend')
