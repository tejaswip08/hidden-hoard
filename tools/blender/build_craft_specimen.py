"""Build isolated review assets without changing the playable world."""
import os,bpy
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
p=ROOT+'/tools/blender/build_world.py'
s=open(p).read().split('# ------------------------------------------------------------------ build + export')[0]
__file__=p
exec(compile(s,p,'exec'))
c_props=collection('Props')
make_canopy_faceted(0,c_props);make_trunk_faceted(0,c_props);make_rock_variant('rock_0');make_fern(c_props)
bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/art/previews/craft/specimens.blend')
