"""Visual-only forest beyond the map: rolling hills, river valleys and groves of the SAME tree models.

Nothing playable changes: the ground starts exactly at the existing terrain's outer edge (heights read from
public/models/heights.bin so the seam is level), and the hero stays inside ROAMING_BOUNDS as before.

  Blender -b -P tools/blender/build_outer_forest.py

Writes
  public/models/outer_forest.glb   ground ring, river ribbons, and lighter LOD copies of the existing trees
                                   (decimated from approved_trees.glb / lime_beech.glb / props.glb pines)
  public/models/outer_forest.json  placements: trees per LOD part, rocks, bushes, grass, flowers, ferns

Game space (x, y, z) -> Blender (x, -z, y).
"""
import bpy, bmesh, json, math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
M = lambda p: os.path.join(ROOT, p)
X0, X1, Z0, Z1 = -60.0, 60.0, -52.0, 52.0          # LAYOUT.world (terrain extent)
HF = dict(x0=-60.0, z0=-52.0, step=0.5, nx=241, nz=209)
REACH = 300.0                                        # metres of scenery past the edge
rng = np.random.default_rng(20261206)

H = np.fromfile(M('public/models/heights.bin'), dtype=np.float32).reshape(HF['nz'], HF['nx'])
# the game softens the river banks around the water line (World.smoothShorelines): same blur here, so the
# outer ground meets the visible terrain exactly at the seam
def _blur(A, sig=1.3, R=3):
    w = np.exp(-np.arange(-R, R + 1) ** 2 / (2 * sig * sig))
    def pass1(B, axis):
        out = np.zeros_like(B); wsum = np.zeros_like(B)
        n = B.shape[axis]
        for k in range(-R, R + 1):
            src = np.arange(n) + k; ok = (src >= 0) & (src < n)
            if axis == 1: out[:, ok] += B[:, src[ok]] * w[k + R]; wsum[:, ok] += w[k + R]
            else: out[ok, :] += B[src[ok], :] * w[k + R]; wsum[ok, :] += w[k + R]
        return out / wsum
    return pass1(pass1(A, 1), 0)
_B = _blur(H)
_t = np.clip((np.abs(H - (-0.32)) - 0.35) / 0.4, 0, 1); _k = 1 - _t * _t * (3 - 2 * _t)
H = H + (_B - H) * _k
def hgt(x, z):
    fx = np.clip((x - HF['x0']) / HF['step'], 0, HF['nx'] - 1.001); fz = np.clip((z - HF['z0']) / HF['step'], 0, HF['nz'] - 1.001)
    i, j = np.floor(fx).astype(int), np.floor(fz).astype(int); u, v = fx - i, fz - j
    return (H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v

# ---------------------------------------------------------------- noise (deterministic value noise)
PERM = rng.permutation(1024)
def _h(ix, iz): return (PERM[(PERM[ix & 1023] + iz) & 1023] / 1023.0)
def vnoise(x, z):
    ix, iz = np.floor(x).astype(np.int64), np.floor(z).astype(np.int64); fx, fz = x - ix, z - iz
    ux, uz = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b, c, d = _h(ix, iz), _h(ix + 1, iz), _h(ix, iz + 1), _h(ix + 1, iz + 1)
    return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz
def fbm(x, z, oct=4, f=1.0):
    s, a, n = 0.0, 0.5, 0.0
    for k in range(oct):
        # rotate each octave so no grid lines line up
        c, sn = math.cos(k * 1.1), math.sin(k * 1.1)
        s = s + a * vnoise((x * c - z * sn) * f + 17 * k, (x * sn + z * c) * f - 31 * k); n += a; a *= 0.5; f *= 2.03
    return s / n
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rect_d(x, z): return np.hypot(np.maximum(0, np.maximum(X0 - x, x - X1)), np.maximum(0, np.maximum(Z0 - z, z - Z1)))

# ---------------------------------------------------------------- terrain.glb: edge colours + river water level
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=M('public/models/terrain.glb'))
ter = bpy.data.objects['terrain']; wat = bpy.data.objects['water']
def colors(obj):
    me = obj.data; ca = me.color_attributes
    best = None
    for a in ca:
        arr = np.empty(len(a.data) * 4, dtype=np.float32); a.data.foreach_get('color', arr); arr = arr.reshape(-1, 4)
        if best is None or arr[:, :3].std() > best[1][:, :3].std(): best = (a, arr)
    a, arr = best
    if a.domain == 'CORNER':  # average loops onto vertices
        vc = np.zeros((len(me.vertices), 4)); cnt = np.zeros(len(me.vertices))
        li = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', li)
        np.add.at(vc, li, arr); np.add.at(cnt, li, 1); arr = vc / np.maximum(1, cnt)[:, None]
    return arr
def verts(obj):
    mw = obj.matrix_world; co = np.array([tuple(mw @ v.co) for v in obj.data.vertices]); return co
tco, tcol = verts(ter), colors(ter)
gx, gz = tco[:, 0], -tco[:, 1]
edge = rect_d(np.clip(gx, X0 + 1.2, X1 - 1.2), np.clip(gz, Z0 + 1.2, Z1 - 1.2)) == 0  # placeholder mask, refined below
edge = (np.minimum.reduce([np.abs(gx - X0), np.abs(gx - X1), np.abs(gz - Z0), np.abs(gz - Z1)]) < 2.5)
EK = KDTree(int(edge.sum())); ecol = tcol[edge][:, :3]
for n, (x, z) in enumerate(zip(gx[edge], gz[edge])): EK.insert((x, z, 0), n)
EK.balance()
inner_all = tcol[(np.abs(gx) < 50) & (np.abs(gz) < 42)][:, :3]
GRASS = np.median(inner_all, axis=0)
print('terrain grass (linear)', GRASS)

wco = verts(wat)
wl = float(np.median(wco[:, 2]))
bank_m = (tco[:, 2] > wl - 0.05) & (tco[:, 2] < wl + 0.35)
BANK = np.array([0.50, 0.40, 0.18])   # warm sandy bank, like the map's river edges (linear)
print('bank colour', BANK)
# ---------------------------------------------------------------- rivers leaving the map: extend into valleys
layout = json.load(open(M('src/shared/layout.json')))
def crossing(pts):
    """first point where the polyline (walked inside -> out) leaves the terrain rect"""
    for i in range(1, len(pts)):
        a, b = pts[i - 1], pts[i]
        if rect_d(np.array(b[0]), np.array(b[1])) > 0 and rect_d(np.array(a[0]), np.array(a[1])) == 0:
            lo, hi = 0.0, 1.0
            for _ in range(30):
                m = (lo + hi) / 2; x = a[0] + (b[0] - a[0]) * m; z = a[1] + (b[1] - a[1]) * m
                (hi := m) if rect_d(np.array(x), np.array(z)) > 0 else (lo := m)
            t = lo; return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0], b[1] - a[1]), (a[2] + (b[2] - a[2]) * t))
    return None
VALLEYS = []
for river in layout['rivers']:
    for pts in (river, river[::-1]):
        if rect_d(np.array(pts[-1][0]), np.array(pts[-1][1])) == 0: continue  # this end stays inside
        c = crossing(pts)
        if not c: continue
        x, z, (dx, dz), w = c
        l = math.hypot(dx, dz); dx, dz = dx / l, dz / l
        near = wco[np.hypot(wco[:, 0] - x, -wco[:, 1] - z) < 4]
        wy = float(np.median(near[:, 2])) if len(near) else float(hgt(np.array(x), np.array(z))) + 0.35
        # the real river is wider than its centre-line width where the water fills the banks: measure the
        # existing water surface across the river right at the edge so the new stretch starts flush with it
        ax_, az_ = wco[:, 0] - x, -wco[:, 1] - z
        along, across = ax_ * dx + az_ * dz, -ax_ * dz + az_ * dx
        band = np.abs(along) < 1.2
        w0 = float(np.ptp(across[band & (np.abs(across) < w * 2.5)])) if band.sum() > 3 else w
        cen = float(np.mean(across[band & (np.abs(across) < w * 2.5)])) if band.sum() > 3 else 0.0
        x, z = x - dz * cen, z + dx * cen   # true centre of the water at the edge
        path, s, ang = [], 0.0, math.atan2(dz, dx)
        k = len(VALLEYS)
        x += dx * 0.05; z += dz * 0.05      # start right at the existing water edge (no double-layer band)
        turn = 0.0
        while s < REACH * 0.85:
            path.append((x, z, s))
            # meanders ease in (no kink at the edge) and the heading turns smoothly, never back toward the map
            want = (0.5 * math.sin(s * 0.019 + k * 1.7) + 0.22 * math.sin(s * 0.051 + k)) * sstep(0, 45, np.array(s))
            turn += (float(want) - turn) * 0.08
            a = ang + turn
            x += math.cos(a) * 1.0; z += math.sin(a) * 1.0; s += 1.0
        VALLEYS.append(dict(path=np.array(path), w=w, w0=w0, wy=wy))
print('river valleys', [(round(v['path'][0][0], 1), round(v['path'][0][1], 1), round(v['wy'], 2)) for v in VALLEYS])

def half_w(v, s):
    return (v['w0'] / 2) + (v['w'] / 2 * 1.15 * (1 + s / 260) - v['w0'] / 2) * sstep(0, 35, s)

SEG = None
VI_LAST = None
def valley_info(x, z):
    """distance to the nearest extended river, its water level and half width there (vectorised)"""
    global SEG
    if SEG is None:
        rows = []
        for v in VALLEYS:
            P = v['path']
            for i in range(len(P) - 1):
                rows.append((P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], P[i][2], v['wy'], v['w0'], v['w']))
        SEG = np.array(rows)
    x = np.atleast_1d(np.asarray(x, dtype=float)); z = np.atleast_1d(np.asarray(z, dtype=float))
    ax, az, bx, bz, s0, wy, w0, w = SEG.T
    ex, ez = bx - ax, bz - az; L2 = ex * ex + ez * ez
    out_d = np.empty(x.shape); out_s = np.empty(x.shape); out_i = np.empty(x.shape, dtype=int)
    for c in range(0, len(x), 1500):
        X, Z = x[c:c + 1500, None], z[c:c + 1500, None]
        t = np.clip(((X - ax) * ex + (Z - az) * ez) / L2, 0, 1)
        d = np.hypot(X - (ax + ex * t), Z - (az + ez * t))
        i = d.argmin(1); r = np.arange(len(i))
        out_d[c:c + 1500] = d[r, i]; out_s[c:c + 1500] = s0[i] + t[r, i]; out_i[c:c + 1500] = i
    global VI_LAST
    VI_LAST = out_i
    sv = out_s
    hw = (w0[out_i] / 2) + (w[out_i] / 2 * 1.15 * (1 + sv / 260) - w0[out_i] / 2) * sstep(0, 35, sv)
    return out_d, wy[out_i] - 0.004 * sv, hw

def height(x, z):
    """ground height of the outer world (continuous with the terrain at the edge)"""
    d = rect_d(x, z)
    e = hgt(np.clip(x, X0, X1), np.clip(z, Z0, Z1))
    n1, n2, n3 = fbm(x, z, 4, 1 / 22.0), fbm(x, z, 4, 1 / 61.0), fbm(x, z, 5, 1 / 140.0)
    ridge = 1 - np.abs(2 * fbm(x + 400, z - 250, 4, 1 / 95.0) - 1)
    hills = 0.4 + 2.6 * n1 * sstep(2, 26, d)                     # soft forest floor swells
    hills += 11.0 * sstep(18, 95, d) * (0.35 + 0.9 * n2)          # rolling forest hills
    hills += 46.0 * sstep(95, 240, d) * (0.25 + 0.9 * n3) * (0.55 + 0.6 * ridge)   # far ridges and mountains
    h = e + (hills - e) * sstep(0, 16, d) * 1.0 + (np.maximum(0, hills - e) * 0)
    # river valleys: banks dip to the water, beds sit below it
    vd, vwy, vhw = valley_info(x, z)
    # one continuous profile: a shallow bowl under the water, then a gentle bank rising out of it
    # (no step at the water line, so the shoreline is a smooth curve like the river inside the map)
    # same cross-section as the river inside the map (measured from heights.bin): a flat bed ~0.53 m under
    # the water, a steep wall up through the water line, then a bank rising ~0.22 m per metre
    q = np.clip(vd / np.maximum(vhw, 0.1), 0, 1)
    bed = vwy - 0.53 + 0.45 * sstep(0.5, 1.0, q)
    o = np.maximum(vd - vhw, 0)
    bank = vwy - 0.08 + 0.38 * sstep(0, 2.2, o) + o * (0.2 + 0.002 * d)   # walls spread over ~2 m: smooth shoreline
    carve = np.where(vd < vhw, bed, np.where(vd < vhw + 40, np.minimum(bank, h), h))
    k = sstep(0.5, 5, d)  # leave the existing seam exactly as it is
    h = np.where(vd < vhw + 40, h + (np.minimum(h, carve) - h) * k, h)
    return h

# ---------------------------------------------------------------- ground
# Near the map (within G metres of the edge) the ground is a regular 0.5 m grid, the SAME resolution as the
# existing terrain, so banks and shorelines are as smooth as the river inside the map. Beyond G, rings that
# get coarser with distance carry the hills out to the horizon (seen only far away, through the haze).
G, STEP = 40.0, 0.5
LUSH = GRASS * np.array([0.92, 1.05, 0.88]); MEADOW = GRASS * np.array([1.18, 1.12, 0.72]); FLOOR = GRASS * np.array([0.72, 0.78, 0.62])
def colorize(hx, hz, hy):
    dd = rect_d(hx, hz)
    nA, nB = fbm(hx, hz, 3, 1 / 18.0), fbm(hx, hz, 3, 1 / 55.0)
    col = LUSH[None] * (1 - nA[:, None]) + MEADOW[None] * nA[:, None]
    col = col * (1 - 0.45 * nB[:, None]) + FLOOR[None] * 0.45 * nB[:, None]
    high = sstep(25, 60, hy)[:, None]
    col = col * (1 - high * 0.35) + np.array([0.20, 0.24, 0.20])[None] * high * 0.35
    ec = np.array([ecol[EK.find((x, z, 0))[1]] for x, z in zip(np.clip(hx, X0, X1), np.clip(hz, Z0, Z1))])
    kb = sstep(0, 14, dd)[:, None]
    col = ec * (1 - kb) + col * kb
    vdd, vwy, vhw = valley_info(hx, hz)
    bk = sstep(vwy + 0.55, vwy + 0.12, hy)[:, None] * sstep(vhw + 4.0, vhw + 1.0, vdd)[:, None]   # sandy band at the water line
    return col * (1 - bk) + BANK[None] * bk
def make_mesh(name, hx, hz, hy, faces, col=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(list(zip(hx, -hz, hy)), [], faces)
    me.update()
    if sum(p.normal.z for p in list(me.polygons)[:300]) < 0: me.flip_normals()
    if col is not None:
        vn = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('normal', vn); vn = vn.reshape(-1, 3)
        steep = sstep(0.82, 0.6, vn[:, 2])[:, None]
        col = col * (1 - steep * 0.8) + np.array([0.33, 0.31, 0.27])[None] * steep * 0.8
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set('color', np.hstack([col, np.ones((len(col), 1))]).astype(np.float32).ravel())
        me.color_attributes.active_color = ca
    for p in me.polygons: p.use_smooth = smooth
    return me
gmat = bpy.data.materials.new('outer_ground'); gmat.use_nodes = True
bsdf = gmat.node_tree.nodes['Principled BSDF']; vc = gmat.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
gmat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.96

# --- near grid
gxs = np.arange(X0 - G, X1 + G + 1e-6, STEP); gzs = np.arange(Z0 - G, Z1 + G + 1e-6, STEP)
NX, NZ = len(gxs), len(gzs)
GX, GZ = np.meshgrid(gxs, gzs)                     # [iz, ix]
cx, cz = (GX[:-1, :-1] + GX[1:, 1:]) / 2, (GZ[:-1, :-1] + GZ[1:, 1:]) / 2
qd = rect_d(cx, cz)
use = (qd > 0) & (qd < G)                           # quads outside the existing terrain, within G
iz, ix = np.nonzero(use)
corner = np.stack([iz * NX + ix, iz * NX + ix + 1, (iz + 1) * NX + ix + 1, (iz + 1) * NX + ix], 1)
used, inv = np.unique(corner.ravel(), return_inverse=True)
vx, vz = GX.ravel()[used], GZ.ravel()[used]
vy = height(vx, vz)
faces = inv.reshape(-1, 4).tolist()
near_me = make_mesh('outer_ground', vx, vz, vy, faces, colorize(vx, vz, vy))
print('near grid verts', len(vx))

# --- water: a flat sheet over the valleys, cut by the ground exactly like the river inside the map
# water quads: the valleys outside the map, plus a 1 m strip just inside the edge (under the end of the
# map's own river, which the game trims back by the same strip) so the two surfaces meet without a gap
inner = np.minimum.reduce([cx - X0, X1 - cx, cz - Z0, Z1 - cz])
cand = ((qd > 0) & (qd < G)) | ((qd == 0) & (inner < 1.0))
wiz, wix = np.nonzero(cand)
wcorner = np.stack([wiz * NX + wix, wiz * NX + wix + 1, (wiz + 1) * NX + wix + 1, (wiz + 1) * NX + wix], 1)
wu_all, winv_all = np.unique(wcorner.ravel(), return_inverse=True)
ax_, az_ = GX.ravel()[wu_all], GZ.ravel()[wu_all]
vd_all, wy_all, hw_all = valley_info(ax_, az_)
seg_all = VI_LAST.copy()
wq = (vd_all[winv_all.reshape(-1, 4)] < hw_all[winv_all.reshape(-1, 4)] + 1.6).any(1)
wfaces_local = winv_all.reshape(-1, 4)[wq]
wused, winv = np.unique(wfaces_local.ravel(), return_inverse=True)
wx, wz, wyv = ax_[wused], az_[wused], wy_all[wused]
depth = wyv - height(wx, wz)
seg_i = seg_all
tdir = SEG[seg_i[wused]]
tx, tz = tdir[:, 2] - tdir[:, 0], tdir[:, 3] - tdir[:, 1]; tl = np.hypot(tx, tz) + 1e-9; tx, tz = tx / tl, tz / tl
shore = np.clip(1 - depth / 0.55, 0.05, 1.0)
wcol = np.stack([shore, tx * 0.5 + 0.5, tz * 0.5 + 0.5, np.ones_like(shore)], 1)
water_me = make_mesh('outer_water', wx, wz, wyv, winv.reshape(-1, 4).tolist(), None, smooth=True)
wca = water_me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); wca.data.foreach_set('color', wcol.astype(np.float32).ravel())
water_me.color_attributes.active_color = wca

# --- far rings (start just under the grid's outer edge so there is never a crack)
cols = []  # (edge point, outward normal)
def side(a, b, n, step=2.0):
    Ls = math.dist(a, b); k = max(1, int(round(Ls / step)))
    for i in range(k): t = i / k; cols.append(((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), n))
def fan(p, a0, a1, k=12):
    for i in range(k): a = a0 + (a1 - a0) * (i + 0.5) / k; cols.append((p, (math.cos(a), math.sin(a))))
side((X0, Z0), (X1, Z0), (0, -1)); fan((X1, Z0), -math.pi / 2, 0)
side((X1, Z0), (X1, Z1), (1, 0)); fan((X1, Z1), 0, math.pi / 2)
side((X1, Z1), (X0, Z1), (0, 1)); fan((X0, Z1), math.pi / 2, math.pi)
side((X0, Z1), (X0, Z0), (-1, 0)); fan((X0, Z0), math.pi, 1.5 * math.pi)
ds = [G - 1.5, G, G + 1.5, G + 3.0]
while ds[-1] < REACH: ds.append(ds[-1] * 1.07 + 1.0)
NC, NR = len(cols), len(ds)
P = np.array([[c[0][0] + c[1][0] * d, c[0][1] + c[1][1] * d] for d in ds for c in cols])
rx, rz = P[:, 0], P[:, 1]
rd = np.repeat(np.array(ds), NC)
ry = height(rx, rz) - 0.35 * (1 - sstep(G, G + 1.6, rd))      # tucked under the grid where they overlap
rfaces = [(r * NC + c, r * NC + (c + 1) % NC, (r + 1) * NC + (c + 1) % NC, (r + 1) * NC + c) for r in range(NR - 1) for c in range(NC)]
far_me = make_mesh('outer_far', rx, rz, ry, rfaces, colorize(rx, rz, ry))
for me_ in (near_me, far_me): me_.materials.append(gmat)
ground = bpy.data.objects.new('outer_ground', near_me); bpy.context.scene.collection.objects.link(ground)
far = bpy.data.objects.new('outer_far', far_me); bpy.context.scene.collection.objects.link(far)

# --- far river ribbons beyond the grid (seen only in the distance)
wme = bpy.data.meshes.new('outer_water_far'); bm = bmesh.new(); wcols = []
for v in VALLEYS:
    Pth = v['path']; prev = None
    for i, (x, z, s) in enumerate(Pth):
        if rect_d(np.array(x), np.array(z)) < G - 0.5: continue
        j = min(i + 1, len(Pth) - 1); k0 = max(i - 1, 0)
        tx_, tz_ = Pth[j][0] - Pth[k0][0], Pth[j][1] - Pth[k0][1]; l = math.hypot(tx_, tz_) or 1; tx_, tz_ = tx_ / l, tz_ / l
        hw = float(half_w(v, s)) + 0.45; y = v['wy'] - 0.004 * s
        row = []
        for q in np.linspace(-1, 1, 7):
            row.append(bm.verts.new((x - tz_ * hw * q, -(z + tx_ * hw * q), y)))
            wcols.append((float(0.08 + 0.9 * abs(q) ** 1.6), tx_ * 0.5 + 0.5, tz_ * 0.5 + 0.5, 1))
        if prev:
            for q in range(6): bm.faces.new((prev[q], prev[q + 1], row[q + 1], row[q]))
        prev = row
bm.faces.ensure_lookup_table()
if bm.faces and sum(f.normal.z for f in bm.faces[:50]) < 0:
    for f in bm.faces: f.normal_flip()
bm.to_mesh(wme); bm.free()
wca = wme.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); wca.data.foreach_set('color', np.array(wcols, dtype=np.float32).ravel())
wme.color_attributes.active_color = wca
water = bpy.data.objects.new('outer_water', water_me); bpy.context.scene.collection.objects.link(water)
water_far = bpy.data.objects.new('outer_water_far', wme); bpy.context.scene.collection.objects.link(water_far)

# ---------------------------------------------------------------- LOD copies of the existing tree models
for o in [o for o in bpy.data.objects if o.name in ('terrain', 'water')]: bpy.data.objects.remove(o, do_unlink=True)
def import_named(path):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=M(path))
    return {o.name: o for o in bpy.data.objects if o not in before and o.type == 'MESH'}
approved = import_named('public/models/approved_trees.glb')
beech = import_named('public/models/lime_beech.glb')
props = import_named('public/models/props.glb')
PARTS = json.load(open(M('src/shared/approved_trees.json')))['parts']
SPECIES = {sp: [(f'review_{sp}_{p}', approved[f'review_{sp}_{p}']) for p in parts] for sp, parts in PARTS.items()}
SPECIES['beech'] = [(f'beech_{p}', beech[f'beech_{p}']) for p in ('wood', 'leaves')]   # veins: too fine to see far away
SPECIES['pine'] = [('pine_0', props['pine_0'])]
TARGET = {2: 1500}   # far trees only: near the edge the ORIGINAL meshes are used  # triangles per whole tree: near belt / far
lods = []
for sp, parts in SPECIES.items():
    total = sum(len(o.data.polygons) for _, o in parts)
    for lod, budget in TARGET.items():
        for name, src in parts:
            o = src.copy(); o.data = src.data.copy(); o.name = f'lod{lod}_{name}'; o.data.name = o.name
            bpy.context.scene.collection.objects.link(o)
            o.parent = None; o.matrix_world = src.matrix_world.copy()
            # leaves carry the silhouette and colour: keep most of them, thin the trunks/branches instead
            leafy = any(k in name for k in ('leaves', 'twigs'))
            ratio = min(1.0, (budget * (0.78 if leafy else 0.22)) / max(1, len(o.data.polygons)))
            if ratio < 1.0:
                m = o.modifiers.new('lod', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
                bpy.context.view_layer.objects.active = o
                with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_apply(modifier=m.name)
            if o.data.has_custom_normals:
                with bpy.context.temp_override(object=o, active_object=o): bpy.ops.mesh.customdata_custom_splitnormals_clear()
            for poly in o.data.polygons: poly.use_smooth = False   # faceted, like the low-poly originals
            lods.append(o)
for o in list(approved.values()) + list(beech.values()) + list(props.values()):
    bpy.data.objects.remove(o, do_unlink=True)
for o in [o for o in bpy.data.objects if o.type == 'EMPTY']: bpy.data.objects.remove(o, do_unlink=True)
print('LOD tris', {o.name: len(o.data.polygons) for o in lods})

# ---------------------------------------------------------------- composition: groves, rocks, undergrowth
deps = bpy.context.evaluated_depsgraph_get()
bvh = BVHTree.FromObject(ground, deps)
def ground_y(x, z):
    hit = bvh.ray_cast(Vector((x, -z, 500)), Vector((0, 0, -1)))
    return hit[0].z if hit[0] else float(height(np.array([x]), np.array([z]))[0])
# species groves: a low-frequency field picks the dominant colour, a second one mixes neighbours in
GROVES = ['birch', 'birch_pink', 'beech', 'mystic', 'palm', 'birch_silver', 'birch_lime', 'pine', 'beech', 'birch', 'birch_pink', 'palm']
SCALE = {'birch': 1.25, 'birch_pink': 1.2, 'birch_lime': 1.2, 'birch_silver': 1.2, 'beech': 0.9, 'mystic': 1.15, 'palm': 1.1, 'dead': 1.0, 'pine': 1.35}
trees = {}
FULL = dict(SPECIES); FULL['beech'] = [(f'beech_{p}', None) for p in ('wood', 'leaves', 'veins')]
def add_tree(sp, lod, x, z, s, r):
    y = ground_y(x, z) - 0.08
    if lod == 1:  # original model, original node name (looked up in the game's own GLBs)
        for name, _ in FULL[sp]:
            trees.setdefault(f'full:{name}', []).append([round(x, 2), round(y, 2), round(z, 2), round(s, 3), round(r, 3)])
        return
    for name, _ in SPECIES[sp]:
        trees.setdefault(f'lod{lod}_{name}', []).append([round(x, 2), round(y, 2), round(z, 2), round(s, 3), round(r, 3)])
count = {1: 0, 2: 0}
# jittered grid, spacing grows with distance; density from a cluster field so there are dense groves,
# open glades and meadows rather than an even carpet
y0 = Z0 - REACH; xs = np.arange(X0 - REACH, X1 + REACH, 1.0)
cands = []
for gx0 in np.arange(X0 - REACH * 0.62, X1 + REACH * 0.62, 3.2):
    for gz0 in np.arange(Z0 - REACH * 0.62, Z1 + REACH * 0.62, 3.2):
        cands.append((gx0, gz0))
cands = np.array(cands)
cx = cands[:, 0] + rng.uniform(-1.5, 1.5, len(cands)); cz = cands[:, 1] + rng.uniform(-1.5, 1.5, len(cands))
cd = rect_d(cx, cz)
keep = (cd > 0.6) & (cd < 150)
cx, cz, cd = cx[keep], cz[keep], cd[keep]
dens = fbm(cx, cz, 3, 1 / 26.0)
vd, vwy, vhw = valley_info(cx, cz)
spacing_ok = rng.random(len(cx)) < np.clip(1.08 - cd / 110.0, 0.14, 1.0)   # thin out with distance
dense = dens > (0.40 - 0.10 * sstep(0, 25, cd))   # near the edge: dense, to frame the map
ok = spacing_ok & dense & (vd > vhw + 2.2)
gfield = fbm(cx + 900, cz - 300, 2, 1 / 48.0)
mixf = rng.random(len(cx))
for x, z, d, g, m in zip(cx[ok], cz[ok], cd[ok], gfield[ok], mixf[ok]):
    gi = int(np.clip(g, 0, 0.999) * len(GROVES))
    sp = GROVES[gi] if m < 0.72 else GROVES[(gi + (1 if m < 0.86 else -1)) % len(GROVES)]
    lod = 1 if d < 16 else 2
    if lod == 1 and sp == 'beech': sp = 'palm' if m < 0.5 else 'birch_lime'   # the beech is 66k tris: keep it for the far ring
    s = SCALE[sp] * rng.uniform(0.82, 1.22) * (1 + 0.35 * sstep(40, 160, d))   # bigger far away: reads as forest mass
    add_tree(sp, lod, float(x), float(z), float(s), float(rng.uniform(0, math.tau))); count[lod] += 1
print('trees', count)

def scatter(n, dmin, dmax, field_f, thresh, valley_gap):
    out = []
    tries = 0
    while len(out) < n and tries < n * 40:
        tries += 1
        x = rng.uniform(X0 - dmax, X1 + dmax); z = rng.uniform(Z0 - dmax, Z1 + dmax)
        d = rect_d(np.array(x), np.array(z))
        if d < dmin or d > dmax: continue
        if fbm(np.array(x), np.array(z), 3, field_f) < thresh: continue
        vdd, _, vh = valley_info(np.array([x]), np.array([z]))
        if vdd[0] < vh[0] + valley_gap: continue
        out.append((x, z, float(d)))
    return out
rocks = []
for x, z, d in scatter(260, 3, 140, 1 / 30.0, 0.55, 1.5):
    big = d > 25
    rocks.append([['rock_0', 'rock_1', 'rock_2', 'prop_rock_formation'][int(rng.integers(0, 4 if big else 3))],
                  round(x, 2), round(ground_y(x, z) - 0.25, 2), round(z, 2), round(rng.uniform(1.2, 2.4) * (1 + 1.6 * sstep(20, 120, d)), 2), round(rng.uniform(0, math.tau), 2)])
# riverside boulders frame the valleys
for v in VALLEYS:
    for (x, z, s) in v['path'][8::9]:
        for q in (-1, 1):
            if rng.random() < 0.55:
                hw = float(half_w(v, s))
                px, pz = x + q * (hw + rng.uniform(0.6, 2.2)) * rng.uniform(0.6, 1), z + q * (hw + rng.uniform(0.6, 2.2))
                rocks.append([['rock_0', 'rock_1', 'rock_2'][int(rng.integers(0, 3))], round(float(px), 2), round(ground_y(px, pz) - 0.2, 2), round(float(pz), 2), round(rng.uniform(0.9, 1.8), 2), round(rng.uniform(0, math.tau), 2)])
def under(kind, n, dmax, smin, smax, thresh):
    return [[round(x, 2), round(ground_y(x, z) - 0.03, 2), round(z, 2), round(rng.uniform(smin, smax), 2), round(rng.uniform(0, math.tau), 2)]
            for x, z, d in scatter(n, 0.3, dmax, 1 / 12.0, thresh, 0.6)]
undergrowth = {
    'grass': under('grass', 9000, 32, 0.7, 1.8, 0.22),
    'flower': under('flower', 1100, 26, 1.0, 1.7, 0.45),
    'fern': under('fern', 900, 34, 0.7, 1.3, 0.38),
    'bush_0': under('bush', 700, 60, 0.5, 1.1, 0.42),
}

# ---------------------------------------------------------------- baked canopy shade on the near ground
# (the outer trees cast no real-time shadows; soft shade under each crown keeps them grounded like the
# shadowed forest inside the map). Offset away from the sun (the game's light sits to the north-west).
kd = KDTree(sum(len(v) for k, v in trees.items() if k.endswith(('_wood', 'pine_0'))) or 1)
n = 0
for k, v in trees.items():
    if not k.endswith(('_wood', 'pine_0')): continue
    for x, y, z, sc, r in v:
        kd.insert((x + 1.6 * sc, z - 1.1 * sc, 0), n); n += 1
kd.balance()
scales = []
for k, v in trees.items():
    if k.endswith(('_wood', 'pine_0')): scales += [t[3] for t in v]
me = ground.data
co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
ca = me.color_attributes['Col']; cc = np.empty(len(ca.data) * 4, dtype=np.float32); ca.data.foreach_get('color', cc); cc = cc.reshape(-1, 4)
shade = np.ones(len(co))
for i, (x, yb, _) in enumerate(co):
    z = -yb
    for (_, idx, dist) in kd.find_range((x, z, 0), 4.2):
        rr = 2.3 * scales[idx]
        shade[i] *= 1 - 0.42 * math.exp(-(dist / rr) ** 2 * 2.2)
cc[:, :3] *= np.maximum(shade, 0.5)[:, None]
ca.data.foreach_set('color', cc.ravel())
print('baked canopy shade on', int((shade < 0.97).sum()), 'ground vertices')

# ---------------------------------------------------------------- export
bpy.ops.object.select_all(action='DESELECT')
for o in [ground, far, water, water_far] + lods: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=M('public/models/outer_forest.glb'), export_format='GLB', use_selection=True, export_apply=True,
                          export_yup=True, export_materials='EXPORT', export_normals=True, export_vertex_color='ACTIVE',
                          export_all_vertex_colors=False)
json.dump({'trees': trees, 'rocks': rocks, 'undergrowth': undergrowth}, open(M('public/models/outer_forest.json'), 'w'), separators=(',', ':'))
print('EXPORTED outer_forest', os.path.getsize(M('public/models/outer_forest.glb')) // 1024, 'KB',
      os.path.getsize(M('public/models/outer_forest.json')) // 1024, 'KB json', 'rocks', len(rocks))

# minimap: the continued rivers as [x, z, width] polylines (every 4 m, out to the round map's rim)
json.dump([[[round(float(x), 1), round(float(z), 1), round(float(half_w(v, s)) * 2, 2)] for (x, z, s) in v['path'][::4] if math.hypot(x, z) < 95]
           for v in VALLEYS], open(M('src/shared/outer_rivers.json'), 'w'), separators=(',', ':'))
