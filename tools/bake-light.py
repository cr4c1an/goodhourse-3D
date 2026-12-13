"""Blender 4.5 · 静态建筑光照图。只依赖 GLB、语义表及 Blender 自带的 numpy。"""
import argparse
import base64
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

parser = argparse.ArgumentParser()
parser.add_argument('--models', type=Path, default=Path('models'))
parser.add_argument('--output', type=Path, default=Path('export/lightmap.js'))
parser.add_argument('--size', type=int, default=2048)
parser.add_argument('--samples', type=int, default=64)
parser.add_argument('--gpu', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
size = args.size
args.output.parent.mkdir(parents=True, exist_ok=True)
raw = (args.models / 'house_optimized.glb').read_bytes()
length = struct.unpack_from('<I', raw, 12)[0]
gltf = json.loads(raw[20:20 + length])
meta = json.loads((args.models / 'house_meta.json').read_text(encoding='utf8'))
nodes = gltf['nodes']


def accessor(i):
    a = gltf['accessors'][i]
    view = gltf['bufferViews'][a['bufferView']]
    dim = {'SCALAR': 1, 'VEC3': 3}[a['type']]
    dtype = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]
    start = 28 + length + view.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], dim), dtype, raw, start,
                      strides=(view.get('byteStride', np.dtype(dtype).itemsize * dim), np.dtype(dtype).itemsize))


# 沿原始节点树计算世界坐标，顶点顺序与 GLTFLoader 一致，避免二次导出时错绑。
world = {}


def walk(i, parent):
    node = nodes[i]
    x, y, z, w = node.get('rotation', (0, 0, 0, 1))
    local = Matrix.LocRotScale(Vector(node.get('translation', (0, 0, 0))),
                               Quaternion((w, x, y, z)), Vector(node.get('scale', (1, 1, 1))))
    if 'matrix' in node:
        local = Matrix(np.array(node['matrix']).reshape(4, 4).T)
    world[i] = parent @ local
    for j in node.get('children', []):
        walk(j, world[i])


for root in gltf['scenes'][gltf.get('scene', 0)]['nodes']:
    walk(root, Matrix.Identity(4))

lamps = [next(i for i, n in enumerate(nodes) if n['name'][:6] == l['node'][:6]) for l in meta['lamps']]
lamp_pos = np.array([world[i].translation[:] for i in lamps])
lamp_pos[:, 1] -= 0.19
verts, faces, charts, records = [], [], [], []
mats = {'stone', 'stucco', 'stuccoWarm', 'wallIn', 'white', 'slab', 'floorWood',
        'floorBath', 'floorTile', 'concrete', 'roof', 'roofDeck', 'woodPlain', 'woodDark'}


def collect(i):
    node = nodes[i]
    if node['name'].startswith(('HVW', 'HVD', 'HVC', 'HVL', 'HVP')):
        return
    for child in node.get('children', []):
        collect(child)
    if 'mesh' not in node:
        return
    p = gltf['meshes'][node['mesh']]['primitives'][0]
    if 'material' not in p or gltf['materials'][p['material']]['name'].removesuffix('_WEB') not in mats:
        return
    attrs = p['attributes']
    xyz = accessor(attrs['POSITION'])
    if len(xyz) not in (24, 36):  # 建筑板件和台阶，面间已断开法线
        return
    mat = np.array(world[i])
    points = xyz @ mat[:3, :3].T + mat[:3, 3]
    normal = accessor(attrs['NORMAL']) @ np.linalg.inv(mat[:3, :3])
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    offset = len(verts)
    verts.extend(points)
    idx = accessor(p['indices']).astype(int).reshape(-1, 3)
    if np.linalg.det(mat[:3, :3]) < 0:
        idx = idx[:, ::-1]
    faces.extend((idx + offset).tolist())
    records.append((node['name'], offset, len(xyz)))
    # 每个平面独立展开，共面三角形共享岛，位置与原 UV 无关。
    _, group = np.unique(normal.round(4), axis=0, return_inverse=True)
    for k in range(group.max() + 1):
        take = np.flatnonzero(group == k)
        n = normal[take[0]]
        drop = np.abs(n).argmax()
        uv = np.delete(points[take], drop, axis=1)
        uv -= uv.min(axis=0)
        extent = uv.max(axis=0)
        if extent[1] > extent[0]:
            uv, extent = uv[:, ::-1], extent[::-1]
        charts.append((extent, take + offset, uv / np.maximum(extent, 1e-7)))


for i, node in enumerate(nodes):
    if node['name'] in ('F1', 'F2', 'FACADE', 'ROOF', 'STAIR'):
        collect(i)

charts.sort(key=lambda c: (-c[0][1], -c[0][0]))
uv2 = np.zeros((len(verts), 2))
pad = 4 if size >= 2048 else 2


def pack(scale):
    x = y = row = 0
    for extent, take, uv in charts:
        w, h = np.maximum(np.ceil(extent * scale).astype(int), 3)
        if x + w + 2 * pad > size:
            x, y, row = 0, y + row, 0
        if y + h + 2 * pad > size or w + 2 * pad > size:
            return False
        uv2[take] = (uv * (w - 1, h - 1) + (x + pad + .5, y + pad + .5)) / size
        x += w + 2 * pad
        row = max(row, h + 2 * pad)
    return True


density = 48 * size / 2048
while not pack(density):
    density *= .95
    if density < 1:
        raise ValueError('光照图分辨率不足')
print('Lightmap', len(records), 'nodes', len(charts), 'charts', round(density, 1), 'px/m', flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = args.samples
scene.cycles.max_bounces = 3
scene.cycles.diffuse_bounces = 3
if args.gpu:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'CUDA'
    prefs.refresh_devices()
    selected = [device for device in prefs.devices if device.type == 'CUDA']
    if not selected:
        raise RuntimeError('没有可见 CUDA 设备')
    for device in prefs.devices:
        device.use = device == selected[0]
    print('Cycles', selected[0].name, flush=True)
    scene.cycles.device = 'GPU'

mesh = bpy.data.meshes.new('StaticShell')
mesh.from_pydata(verts, [], faces)
mesh.update()
layer = mesh.uv_layers.new(name='UV2')
layer.data.foreach_set('uv', uv2[np.asarray(faces)].astype('f').ravel())
obj = bpy.data.objects.new('StaticShell', mesh)
scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
world = bpy.data.worlds.new('Sky')
scene.world = world
world.use_nodes = True
sky = world.node_tree.nodes.get('Background')
sky.inputs['Color'].default_value = (1, 1, 1, 1)
sky.inputs['Strength'].default_value = 0.65

mat = bpy.data.materials.new('Neutral')
mat.use_nodes = True
tree = mat.node_tree
diffuse = tree.nodes.new('ShaderNodeBsdfDiffuse')
diffuse.inputs[0].default_value = (.68, .68, .68, 1)
tree.links.new(diffuse.outputs[0], tree.nodes.get('Material Output').inputs[0])
obj.data.materials.append(mat)
target = tree.nodes.new('ShaderNodeTexImage')
tree.nodes.active = target
img = bpy.data.images.new('Bake', width=size, height=size, float_buffer=True)
img.colorspace_settings.name = 'Non-Color'
target.image = img
scene.render.bake.margin = pad - 1
scene.render.bake.margin_type = 'EXTEND'
scene.render.bake.use_clear = True
rgba = np.empty((size, size, 4), dtype='f')
packed = np.ones_like(rgba)


def bake(channel, mode, gain):
    bpy.ops.object.bake(type=mode, pass_filter={'DIRECT', 'INDIRECT'} if mode == 'DIFFUSE' else set())
    img.pixels.foreach_get(rgba.ravel())
    v = np.maximum(0, rgba[:, :, 0])
    print('Channel', channel, np.percentile(v, [50, 75, 90, 99]), 'peak', v.max(), flush=True)
    if v.max() < .01:
        raise RuntimeError('空白烘焙通道')
    # 在岛边外扩范围内做 3 × 3 滤波，抑制漫反射和 AO 的颗粒。
    for axis in (0, 1):
        v = .25 * (np.roll(v, 1, axis) + 2 * v + np.roll(v, -1, axis))
    packed[:, :, channel] = np.sqrt(np.clip(v * gain, 0, 1))


bake(0, 'AO', 1)
bake(1, 'DIFFUSE', .5)
sky.inputs['Strength'].default_value = 0
for loc, lamp in zip(lamp_pos, meta['lamps']):
    light = bpy.data.lights.new(lamp['room'], type='POINT')
    light.energy = lamp['base'] * 5
    light.shadow_soft_size = .25
    source = bpy.data.objects.new(lamp['room'], light)
    scene.collection.objects.link(source)
    source.location = loc
bake(2, 'DIFFUSE', .25)

dest = args.output.with_suffix('.png').resolve()
out = bpy.data.images.new('Lightmap', width=size, height=size, alpha=False)
out.colorspace_settings.name = 'Non-Color'
out.pixels.foreach_set(packed.ravel())
out.file_format = 'PNG'
out.filepath_raw = str(dest)
out.save()

# 两个 16 位 UV + 最近灯的下标。顶点着色器按室内灯光状态混合亮度。
weights = np.array([1, 1.25, 1])
nearest = np.linalg.norm((np.array(verts)[:, None, :] - lamp_pos) * weights, axis=2).argmin(axis=1)
data = np.column_stack((np.rint(uv2 * 65535), nearest)).astype('<u2')
encode = lambda b: base64.b64encode(b).decode('ascii')
result = dict(size=size, samples=args.samples, bytes=len(raw), lamps=[l['room'] for l in meta['lamps']],
              uv={name: encode(data[start:start + n].tobytes()) for name, start, n in records},
              image='data:image/png;base64,' + encode(dest.read_bytes()))
args.output.write_text('window.HVLightmap = ' + json.dumps(result, separators=(',', ':')) + ';\n', encoding='utf8')
print('Saved', args.output, args.output.stat().st_size)
