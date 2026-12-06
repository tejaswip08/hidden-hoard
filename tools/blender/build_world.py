# Hidden Hoard world builder (art direction: vibrant isometric fantasy forest).
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/build_world.py [-- --preview out.png]
#
# Writes:
#   public/models/terrain.glb   one continuous ground mesh (yellow-green grass, dirt paths, earthy
#                               river cliffs, turquoise river beds) + the river surface
#   public/models/heights.bin   Float32 ground heights for the game (grid in shared/config.ts)
#   public/models/props.glb     prototypes the game instances: fluffy tree canopies (tinted per tree
#                               in the game: red / orange / gold / magenta / purple / green), trunks,
#                               pines, bushes, rocks, stepping stones, ferns, flowers, grass, and the
#                               landmarks (hut, temple, ruin, bridge)
#   public/models/treasures.glb the daily treasure shapes
#   art/hidden_hoard.blend      the whole world laid out for browsing in Blender
#
# Game (x, y-up, z) == Blender (x, -z, y).
import ast
import json
import math
import os
import random
import struct
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
L = json.load(open(os.path.join(ROOT, 'src', 'shared', 'layout.json')))
STYLE = json.load(open(os.path.join(ROOT, 'src', 'shared', 'forest_style.json')))
assert len(STYLE['trees']) == len(L['trees']), 'Regenerate visual assignments after changing the layout'
L['trees'] = [{**t, **STYLE['trees'][i]} for i, t in enumerate(L['trees'])]
L['bushes'] = [{**t, **STYLE['bushes'][i]} for i, t in enumerate(L['bushes'])]
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(7)

# Reuse the proven modelling helpers from build_assets.py (functions only, parsed with ast).
_src = open(os.path.join(ROOT, 'tools', 'blender', 'build_assets.py')).read()
_wanted = {'srgb', 'lerp', 'smooth', 'mat', 'collection', 'bm_to_obj', 'g2b', 'color_layer', 'paint_face', 'jitter', 'shade_faces',
           'add_blob', 'merge', 'add_limb', 'make_fern', 'make_flower', 'make_grass', 'build_treasures', 'kaykit'}
_mod = ast.parse(_src)
_mod.body = [n for n in _mod.body if isinstance(n, ast.FunctionDef) and n.name in _wanted]
_mats = {}
VC = None  # bm_to_obj's default material; set right after the helpers exist
exec(compile(_mod, 'build_assets_helpers', 'exec'), globals())
VC = mat('vc', vc=True, rough=0.85)
bm_to_obj.__defaults__ = (VC,)
KAYKIT = os.path.join(ROOT, 'art', 'kaykit')

W = L['world']
PLAY = L['play']


# ------------------------------------------------------------------ fields
def poly(pts, x, z):
    best = (1e9, 1.0)
    for i in range(len(pts) - 1):
        ax, az, aw = pts[i]
        bx, bz, bw = pts[i + 1]
        dx, dz = bx - ax, bz - az
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / ((dx * dx + dz * dz) or 1)))
        d = math.hypot(x - (ax + dx * t), z - (az + dz * t))
        if d < best[0]:
            best = (d, (aw + (bw - aw) * t) / 2)
    return best


def water_s(x, z):
    """signed distance to the nearest river bank (negative = in the water)"""
    return min(d - w for d, w in (poly(r, x, z) for r in L['rivers']))


def path_s(x, z):
    return min(d - w for d, w in (poly(p, x, z) for p in L['paths']))


def outside(x, z):
    return max(PLAY['x0'] - x, x - PLAY['x1'], PLAY['z0'] - z, z - PLAY['z1'])


# tree density grid: grass darkens under the canopy
_dens = {}
for t in L['trees']:
    k = (int(math.floor(t['p'][0] / 2)), int(math.floor(t['p'][1] / 2)))
    _dens[k] = _dens.get(k, 0) + 1


def canopy_shade(x, z):
    i, j = int(math.floor(x / 2)), int(math.floor(z / 2))
    s = sum(_dens.get((i + a, j + b), 0) * (0.6 if a or b else 1.0) for a in (-1, 0, 1) for b in (-1, 0, 1))
    return min(1.0, s / 4.0)


def height(x, z):
    s = water_s(x, z)
    out = outside(x, z)
    h = 0.12 * noise.noise(Vector((x * 0.12, z * 0.12, 0.3))) + 0.05 * noise.noise(Vector((x * 0.5, z * 0.5, 2.0)))
    hills = smooth(-4, 14, out) * (2.8 + 2.2 * noise.noise(Vector((x * 0.05, z * 0.05, 1.7))))
    hills *= smooth(1.0, 8.0, s)
    h += hills
    if path_s(x, z) < 0.5:
        h *= 0.85
    # raised land with a short earthy cliff down to the river bed
    t = smooth(-0.7, 0.3, s)
    return h * t + (-0.85) * (1 - t)


G1, G2, G3 = srgb(0xC2C735), srgb(0xA9BE2D), srgb(0xD3CD45)
DARK = srgb(0x6E9A2A)
DIRT, DIRT2 = srgb(0xDDB97C), srgb(0xC9A066)
BANK, BANK2 = srgb(0xC99A5C), srgb(0xA9784A)
BED = srgb(0x1E9FB5)


def ground_color(x, z):
    n = noise.noise(Vector((x * 0.09, z * 0.09, 5.0)))
    n2 = noise.noise(Vector((x * 0.6, z * 0.6, 9.0)))
    c = lerp(lerp(G2, G1, 0.5 + 0.5 * n), G3, max(0.0, n2) * 0.5)
    c = lerp(c, DARK, canopy_shade(x, z) * (0.55 + 0.15 * n2))
    ps = path_s(x, z)
    c = lerp(c, lerp(DIRT, DIRT2, 0.5 + 0.5 * n2), 1 - smooth(-0.2, 0.35, ps))
    s = water_s(x, z)
    c = lerp(c, lerp(BANK, BANK2, 0.5 + 0.5 * n2), 1 - smooth(-0.05, 0.35, s))
    c = lerp(c, BED, 1 - smooth(-0.9, -0.5, s))
    return c


# ------------------------------------------------------------------ terrain + water
def grid(sx, sz, cx, cz, step):
    bm = bmesh.new()
    nx, nz = int(sx / step), int(sz / step)
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=nz, size=1.0)
    for v in bm.verts:
        v.co.x = cx + v.co.x * sx / 2
        v.co.y = -(cz + v.co.y * sz / 2)
    return bm


def build_terrain(coll):
    bm = grid(W['x1'] - W['x0'] + 4, W['z1'] - W['z0'] + 4, 0, 0, 0.5)
    for v in bm.verts:
        v.co.z = height(v.co.x, -v.co.y)
    col = color_layer(bm)
    vcol = {v: ground_color(v.co.x, -v.co.y) for v in bm.verts}
    for f in bm.faces:
        for lp in f.loops:
            lp[col] = (*vcol[lp.vert], 1)
    return bm_to_obj(bm, 'terrain', coll)


def build_water(coll):
    bm = grid(W['x1'] - W['x0'] + 8, W['z1'] - W['z0'] + 8, 0, 0, 0.5)
    dead = [f for f in bm.faces if water_s(f.calc_center_median().x, -f.calc_center_median().y) > 0.45]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    for v in bm.verts:
        v.co.z = -0.32
    col = color_layer(bm)
    for f in bm.faces:
        paint_face(f, col, srgb(0x2CCFE0))
    return bm_to_obj(bm, 'water', coll, mat('water', 0x2CCFE0, rough=0.05))


def write_heightfield():
    step = 0.5
    nx = int((W['x1'] - W['x0']) / step) + 1
    nz = int((W['z1'] - W['z0']) / step) + 1
    vals = [height(W['x0'] + i * step, W['z0'] + j * step) for j in range(nz) for i in range(nx)]
    with open(os.path.join(ROOT, 'public', 'models', 'heights.bin'), 'wb') as fh:
        fh.write(struct.pack('<%df' % len(vals), *vals))
    print('heightfield', W['x0'], W['z0'], step, nx, nz)


# ------------------------------------------------------------------ trees
WHITE = srgb(0xFFFFFF)
BARK = srgb(0x7A4A2E)


def fluffy(bm, col, center, R, blobs, blob_r, rnd, sub, squash=0.88, zr=(0, 1)):
    """a foliage ball: a core plus many small lumps, shaded white (the game tints each tree)"""
    add_blob(bm, col, center, R * 0.92, WHITE, subdiv=sub + 1, squash=squash, seed=rnd.randint(0, 999), zr=zr)
    for i in range(blobs):
        u, a = rnd.uniform(-0.45, 1.0), rnd.uniform(0, math.tau)
        rr = math.sqrt(max(0.0, 1 - u * u))
        d = Vector((math.cos(a) * rr, math.sin(a) * rr, u * squash))
        add_blob(bm, col, center + d * R * 0.86, R * rnd.uniform(*blob_r), WHITE, subdiv=sub, squash=0.9, seed=rnd.randint(0, 999), zr=zr)


def make_canopy(v, coll, far=False):
    rnd = random.Random(500 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    sub = 1 if far else 2
    n = 12 if far else 22
    if v == 0:    # tall round ball
        fluffy(bm, col, Vector((0, 0, 2.55)), 1.15, n, (0.3, 0.42), rnd, sub, 0.95, (1.4, 3.7))
    elif v == 1:  # wide, a little flattened
        fluffy(bm, col, Vector((0, 0, 2.35)), 1.35, n + 4, (0.28, 0.4), rnd, sub, 0.78, (1.2, 3.5))
    else:         # two lobes, like a pair of trees grown together
        fluffy(bm, col, Vector((-0.35, 0.1, 2.4)), 1.0, n // 2 + 2, (0.3, 0.42), rnd, sub, 0.9, (1.3, 3.6))
        fluffy(bm, col, Vector((0.55, -0.2, 2.9)), 0.85, n // 2, (0.3, 0.42), rnd, sub, 0.9, (1.3, 3.6))
    # soften the shading so the tint carries: never fully dark; smooth lumps read as fluffy foliage
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            c = lp[col]
            lp[col] = (0.35 + 0.65 * c[0], 0.35 + 0.65 * c[1], 0.35 + 0.65 * c[2], 1)
    return bm_to_obj(bm, f'canopy_far_{v}' if far else f'canopy_{v}', coll)


def make_trunk(v, coll):
    rnd = random.Random(600 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    top = [2.0, 1.8, 2.0][v]
    add_limb(bm, col, Vector((0, 0, -0.1)), Vector((0, 0, top)), 0.24, 0.13, BARK, seed=v)
    for i in range(3):  # root flare
        a = i * math.tau / 3 + 0.5
        add_limb(bm, col, Vector((0, 0, 0.25)), Vector((math.cos(a) * 0.42, math.sin(a) * 0.42, -0.05)), 0.1, 0.04, BARK, segs=5)
    for i in range(2):
        a = rnd.uniform(0, math.tau)
        add_limb(bm, col, Vector((0, 0, top * 0.7)), Vector((math.cos(a) * 0.6, math.sin(a) * 0.6, top + 0.3)), 0.08, 0.04, BARK, segs=5)
    return bm_to_obj(bm, f'trunk_{v}', coll)


def make_pine(v, coll):
    rnd = random.Random(700 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    add_limb(bm, col, Vector((0, 0, -0.1)), Vector((0, 0, 1.2)), 0.18, 0.12, BARK, segs=6)
    tiers = [(0.9, 1.25, 1.5), (1.8, 1.0, 1.35), (2.6, 0.78, 1.2), (3.3, 0.52, 1.05)] if v == 0 else \
            [(0.9, 1.0, 1.6), (1.8, 0.85, 1.5), (2.7, 0.68, 1.35), (3.55, 0.5, 1.2), (4.3, 0.32, 1.0)]
    greens = [srgb(0x2E7D45), srgb(0x3A8F4C), srgb(0x46A055), srgb(0x55B060), srgb(0x62BC68)]
    for i, (z, r, hgt) in enumerate(tiers):
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, segments=9, radius1=r, radius2=0.04, depth=hgt)
        for vert in tmp.verts:
            vert.co.z += z + hgt / 2
            if vert.co.z < z + 0.05:  # ragged skirt
                vert.co.z -= rnd.uniform(0, 0.12)
                vert.co.x *= rnd.uniform(0.95, 1.08)
                vert.co.y *= rnd.uniform(0.95, 1.08)
        c2 = tmp.loops.layers.float_color.new('Col')
        shade_faces(tmp, c2, greens[min(i, 4)], lo=0.62, hi=1.1, zmin=0.6, zmax=4.6, var=0.05, seed=i)
        merge(bm, tmp, col)
    return bm_to_obj(bm, f'pine_{v}', coll)


def make_bush(coll):
    rnd = random.Random(800)
    bm = bmesh.new()
    col = color_layer(bm)
    fluffy(bm, col, Vector((0, 0, 0.42)), 0.5, 10, (0.3, 0.45), rnd, 2, 0.8, (0, 0.95))
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            c = lp[col]
            lp[col] = (0.4 + 0.6 * c[0], 0.4 + 0.6 * c[1], 0.4 + 0.6 * c[2], 1)
    return bm_to_obj(bm, 'bush_0', coll)


def make_stone(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=0.5)
    for v in tmp.verts:
        v.co.z = v.co.z * 0.28
        v.co.x *= 1.15
    jitter(tmp, 0.04, 3)
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, srgb(0xC9C4BA), lo=0.7, hi=1.08, zmin=-0.1, zmax=0.15, var=0.04)
    merge(bm, tmp, col)
    return bm_to_obj(bm, 'stone', coll)


# ------------------------------------------------------------------ landmarks (vertex-coloured, one mesh each)
def part_box(bm, col, center, size, rgb, rot=0.0, lo=0.72, var=0.03, seed=0):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=Vector(size), verts=tmp.verts)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(center))
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, rgb, lo=lo, hi=1.05, zmin=center[2] - size[2] / 2, zmax=center[2] + size[2] / 2, var=var, seed=seed)
    merge(bm, tmp, col)


def part_cone(bm, col, center, r0, r1, h, rgb, segs=12, lo=0.7, rot=0.0):
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=h)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(center) + Vector((0, 0, h / 2)))
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, rgb, lo=lo, hi=1.05, zmin=center[2], zmax=center[2] + h, var=0.03)
    merge(bm, tmp, col)


def part_sphere(bm, col, center, r, rgb, squash=1.0, sub=2, lo=0.7):
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=sub, radius=r)
    for v in tmp.verts:
        v.co.z *= squash
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(center))
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, rgb, lo=lo, hi=1.1, zmin=center[2] - r, zmax=center[2] + r, var=0.02)
    merge(bm, tmp, col)


STONE, STONE2 = srgb(0xB9B3A6), srgb(0x9C978C)
WOOD, WOOD2 = srgb(0xC98A44), srgb(0xA86E34)
ROOF = srgb(0xC0502E)
GOLD = srgb(0xF2B632)
CREAM = srgb(0xEFDDB0)
MOSS = srgb(0x7FA33A)


def make_hut(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.25), (3.4, 3.4, 0.5), STONE2)
    for i in range(7):  # plank walls, alternating tones
        part_box(bm, col, (0, -1.3 + i * 0.433, 1.5), (2.9, 0.43, 2.0), WOOD if i % 2 else WOOD2, seed=i)
    part_box(bm, col, (0, -1.47, 1.15), (0.8, 0.06, 1.3), srgb(0x5A3A22))      # door
    part_box(bm, col, (0.0, -1.5, 1.85), (0.95, 0.04, 0.08), srgb(0x5A3A22))
    for x in (-1.47, 1.47):                                                      # windows with warm light
        part_box(bm, col, (x, 0.2, 1.65), (0.06, 0.6, 0.55), srgb(0xFFD27A), lo=1.0)
    for x, y in ((-1.45, -1.45), (1.45, -1.45), (-1.45, 1.45), (1.45, 1.45)):
        part_box(bm, col, (x, y, 1.5), (0.22, 0.22, 2.1), srgb(0x6B4426))      # corner posts
    part_cone(bm, col, (0, 0, 2.5), 2.6, 0.08, 2.6, ROOF, segs=4, rot=math.pi / 4)  # steep roof
    part_box(bm, col, (0.8, 0.6, 3.6), (0.4, 0.4, 1.0), STONE)                  # chimney
    for i in range(4):                                                           # woodpile
        part_box(bm, col, (1.9, -1.0 + i * 0.05, 0.25 + i * 0.22), (0.4, 1.4, 0.2), WOOD2, rot=0.1 * i)
    return bm_to_obj(bm, 'landmark_hut', coll)


def make_temple(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_cone(bm, col, (0, 0, 0), 3.2, 3.1, 0.35, STONE2, segs=16)
    part_cone(bm, col, (0, 0, 0.35), 2.7, 2.6, 0.35, STONE, segs=16)
    for i in range(3):  # front steps
        part_box(bm, col, (0, -3.1 - i * 0.35 + 0.35, 0.12 + 0.11 * (2 - i)), (1.6, 0.4, 0.24 + 0.22 * (2 - i)), STONE)
    for i in range(8):
        a = i * math.tau / 8
        part_cone(bm, col, (math.cos(a) * 2.1, math.sin(a) * 2.1, 0.7), 0.2, 0.17, 2.4, CREAM, segs=8)
    part_cone(bm, col, (0, 0, 0.7), 1.5, 1.5, 2.2, srgb(0x9B6B3A), segs=12)      # inner room
    part_cone(bm, col, (0, 0, 3.1), 2.45, 2.45, 0.4, CREAM, segs=16)            # ring beam
    part_sphere(bm, col, (0, 0, 4.0), 2.3, GOLD, squash=0.5, sub=3)             # golden dome sits on the ring beam
    part_cone(bm, col, (0, 0, 5.3), 0.25, 0.02, 1.0, GOLD, segs=8)
    part_sphere(bm, col, (0, 0, 5.3), 0.3, GOLD, sub=2)
    # cut the dome's lower half away: drop verts under the ring beam that belong to the dome
    return bm_to_obj(bm, 'landmark_temple', coll)


def make_ruin(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(42)
    for x in (-1.6, 1.6):
        for i in range(4):  # stacked pillar blocks, slightly offset
            part_box(bm, col, (x + rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), 0.4 + i * 0.8), (0.9, 0.9, 0.8),
                     STONE if i % 2 else STONE2, rot=rnd.uniform(-0.08, 0.08), seed=i)
    part_box(bm, col, (-0.4, 0, 3.45), (2.6, 0.9, 0.55), STONE, rot=0.0)        # lintel (left half)
    part_box(bm, col, (1.8, 0.6, 0.3), (1.6, 0.8, 0.55), STONE2, rot=0.6)       # fallen half
    for i in range(6):
        part_box(bm, col, (rnd.uniform(-3, 3), rnd.uniform(-2.5, 2.5), 0.2), (0.6, 0.5, 0.4), STONE2, rot=rnd.uniform(0, 3))
    for x, y, z in ((-1.6, -0.46, 1.5), (1.6, -0.46, 0.6), (-0.6, -0.46, 3.3)):  # moss
        part_box(bm, col, (x, y, z), (0.7, 0.05, 0.5), MOSS)
    part_box(bm, col, (0, 0, 0.05), (5.0, 3.0, 0.1), STONE2)                    # paving
    return bm_to_obj(bm, 'landmark_ruin', coll)


def make_bridge(coll):
    """8 m long along Blender Y (game Z); the game stretches it to each crossing"""
    bm = bmesh.new()
    col = color_layer(bm)
    n = 16
    for i in range(n):
        y = -4 + (i + 0.5) * 8 / n
        arch = 0.35 * math.sin(math.pi * (i + 0.5) / n)
        part_box(bm, col, (0, y, 0.15 + arch), (2.4, 0.44, 0.12), WOOD if i % 2 else WOOD2, seed=i)
    for x in (-1.2, 1.2):
        for i in range(5):
            y = -4 + i * 2
            arch = 0.35 * math.sin(math.pi * (i * 2) / 8)
            part_box(bm, col, (x, y, 0.55 + arch), (0.14, 0.14, 1.0), srgb(0x6B4426))
        for i in range(4):
            y0, y1 = -4 + i * 2, -2 + i * 2
            a0, a1 = 0.35 * math.sin(math.pi * (i * 2) / 8), 0.35 * math.sin(math.pi * (i * 2 + 2) / 8)
            part_box(bm, col, (x, (y0 + y1) / 2, 0.95 + (a0 + a1) / 2), (0.1, 2.05, 0.1), WOOD2)
    return bm_to_obj(bm, 'landmark_bridge', coll)


# faceted trees and the abandoned-forest props live in their own file
exec(open(os.path.join(ROOT, 'tools', 'blender', 'world_props.py')).read(), globals())
# hand-tuned art pass: faceted trees + storytelling props (overrides the functions above, same mesh names)
exec(open(os.path.join(ROOT, 'tools', 'blender', 'forest_art.py')).read(), globals())
# pass 2: clustered-clump trees with baked AO, sculpted rocks, tropical undergrowth, richer ground + water depth
exec(open(os.path.join(ROOT, 'tools', 'blender', 'forest_art2.py')).read(), globals())
exec(open(os.path.join(ROOT, 'tools', 'blender', 'forest_craft.py')).read(), globals())
exec(open(os.path.join(ROOT, 'tools', 'blender', 'forest_fantasy.py')).read(), globals())

# ------------------------------------------------------------------ build + export
def export(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', name), export_format='GLB', use_selection=True,
                              export_apply=True, export_animations=False)
    print('exported', name)


c_terrain = collection('Terrain')
c_props = collection('Props')
c_treasure = collection('Treasures')
c_preview = collection('World_Preview')

terrain = build_terrain(c_terrain)
water = build_water(c_terrain)
write_heightfield()
props = [make_canopy_faceted(v, c_props) for v in range(9)] + [make_canopy_faceted(v, c_props, far=True) for v in range(9)] + \
    [make_trunk_faceted(v, c_props) for v in range(9)] + [make_pine(v, c_props) for v in range(2)] + [make_bush(c_props), make_stone(c_props)] + \
    [kaykit('Rock_3_A', 'rock_0', width=1.15), kaykit('Rock_3_E', 'rock_1', width=1.05), kaykit('Rock_3_C', 'rock_2', width=1.2)] + \
    [make_fern(c_props), make_flower(c_props), make_grass(c_props)] + \
    [make_hut(c_props), make_temple(c_props), make_ruin(c_props), make_bridge(c_props)] + \
    build_world_props(c_props) + [make_floor_detail(c_props, n) for n in ('leaf_litter', 'bank_gravel')]
finish_fantasy_props({o.name:o for o in props})
treasures = build_treasures(c_treasure)
print('prop triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in props})

export([terrain, water], 'terrain.glb')
export(props, 'props.glb')
if '--environment-only' not in ARGV:
    export(treasures, 'treasures.glb')
preview_water(water)

# lay the world out with linked duplicates so the .blend is browsable
byname = {o.name: o for o in props}


def place(src, x, z, r=0.0, s=1.0, tint=None):
    d = src.copy()
    c_preview.objects.link(d)
    d.location = g2b(x, height(x, z), z)
    d.rotation_euler = (0, 0, r)
    d.scale = (s, s, s)
    return d


# preview-only material: vertex colour x per-object tint (the game tints canopies per instance the same way)
_tm = bpy.data.materials.new('preview_tint')
_tm.use_nodes = True
_nt = _tm.node_tree
_bsdf = next(n for n in _nt.nodes if n.type == 'BSDF_PRINCIPLED')
_bsdf.inputs['Roughness'].default_value = 0.9
_vc = _nt.nodes.new('ShaderNodeVertexColor'); _vc.layer_name = 'Col'
_oi = _nt.nodes.new('ShaderNodeObjectInfo')
_mx = _nt.nodes.new('ShaderNodeMix'); _mx.data_type = 'RGBA'; _mx.blend_type = 'MULTIPLY'
_mx.inputs['Factor'].default_value = 1.0
_nt.links.new(_vc.outputs['Color'], _mx.inputs[6]); _nt.links.new(_oi.outputs['Color'], _mx.inputs[7])
_nt.links.new(_mx.outputs[2], _bsdf.inputs['Base Color'])


def tinted(d, hexc):
    h = hexc.lstrip('#')
    d.color = (*srgb(int(h, 16)), 1)
    d.material_slots[0].link = 'OBJECT'
    d.material_slots[0].material = _tm


for t in L['trees']:
    x, z = t['p']
    if t['kind'] == 'pine':
        place(byname[f"pine_{t['v']}"], x, z, t['r'], t['s'])
    else:
        place(byname[f"trunk_{t['v']}"], x, z, t['r'], t['s'])
        tinted(place(byname[f"canopy_far_{t['v']}" if t.get('far') else f"canopy_{t['v']}"], x, z, t['r'], t['s']), t.get('c', '#FFFFFF'))
for b in L['bushes']:
    tinted(place(byname['bush_0'], b['p'][0], b['p'][1], b['r'], b['s']), b.get('c', '#5DAA35'))
for fe in L['ferns']:
    place(byname['fern'], fe['p'][0], fe['p'][1], fe['r'], fe['s'])
for rk in L['rocks']:
    place(byname[f"rock_{rk['v']}"], rk['p'][0], rk['p'][1], rk['r'], rk['s'])
for pr in L['props']:
    src = byname.get('prop_' + pr['m'])
    if not src:
        continue
    d = place(src, pr['p'][0], pr['p'][1], pr['r'], pr['s'])
    if pr['m'] == 'collapsed_bridge':
        d.location.z = -0.05
for lm in L['landmarks']:
    place(byname[f"landmark_{lm['kind']}"], lm['p'][0], lm['p'][1], lm['r'], lm['s'])
for c in L['crossings']:
    if c['kind'] == 'bridge':
        d = place(byname['landmark_bridge'], c['p'][0], c['p'][1], c['angle'])
        d.location.z = 0.02
        d.scale.y = c['length'] / 8
for i, o in enumerate(props):
    o.location.x += 80 + i * 4
    o.hide_render = True
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy = 2.7
sun.data.color = srgb(0xFFF0D2)
sun.data.angle = math.radians(3)
# same direction as the game's sun (world.ts sunOffset -14, 26, 10)
sun.rotation_euler = (-g2b(-14, 26, 10)).to_track_quat('-Z', 'Y').to_euler()
bpy.context.scene.collection.objects.link(sun)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'hidden_hoard.blend'))

if '--preview' in ARGV:
    out = ARGV[ARGV.index('--preview') + 1]
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = 900
    w_ = bpy.data.worlds.new('w')
    w_.use_nodes = True
    bg = next(n for n in w_.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*srgb(0xBFE4EE), 1)
    bg.inputs['Strength'].default_value = 1.1
    sc.world = w_
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    cam.data.type = 'ORTHO'
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800
    try:
        sc.view_settings.view_transform = 'Standard'  # match the game's punchier colour, not Filmic/AgX
    except TypeError:
        pass
    sc.view_settings.look = 'None'
    for o in props:
        o.hide_render = True
    # the game's follow camera (world.ts followPose): yaw 0.62, pitch 0.96, d 34, vertical fov 38
    def game_cam(gx, gz, d=34, pitch=0.96, yaw=0.62):
        look = Vector((gx, height(gx, gz) + 0.9, gz))
        pos = look + Vector((math.sin(yaw) * math.cos(pitch) * d, math.sin(pitch) * d, math.cos(yaw) * math.cos(pitch) * d))
        bl, bp = g2b(*look), g2b(*pos)
        cam.location = bp
        cam.rotation_euler = (bl - bp).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'PERSP'
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(38)
    shots = [('start', L['start'])] + [(v['kind'], v['p']) for v in L['vignettes']]
    shots += [(lm['kind'], lm['p']) for lm in L['landmarks']] + [('bridge', c['p']) for c in L['crossings'] if c['kind'] == 'bridge']
    only = ARGV[ARGV.index('--shots') + 1].split(',') if '--shots' in ARGV else None
    for name, (gx, gz) in shots:
        if only and name not in only:
            continue
        game_cam(gx, gz, d=float(ARGV[ARGV.index('--dist') + 1]) if '--dist' in ARGV else 34)
        sc.render.filepath = out.replace('.png', f'_{name}.png')
        bpy.ops.render.render(write_still=True)
print('WORLD OK')
