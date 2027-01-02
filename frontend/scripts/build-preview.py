"""Run with Blender 4.3 (bpy) to regenerate the shared trade-in GLB."""
from math import pi, sin, cos, exp
from pathlib import Path
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
output = Path(__file__).resolve().parents[1] / 'public/phoneify-hero/preview.glb'

# Coordinates follow the homepage renders, with 200 pixels per scene unit.
def part(name, rings, faces, rear=False):
    vertices = [v for ring in rings for v in ring]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x/200, -depth/200, y/200) for x,y,depth in vertices], [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        x,y,_ = vertices[loop.vertex_index]
        uv.data[loop.index].uv = (.5 + (-x if rear else x)/512, .5 + y/768)
    return obj

def outline(inset, depth):
    points = []
    for corner,(cx,cy) in enumerate([(121,308),(-121,308),(-121,-308),(121,-308)]):
        for i in range(17):
            angle = (corner + i/16)*pi/2
            points.append((cx+(68-inset)*cos(angle), cy+(68-inset)*sin(angle), depth))
        if corner in (1,3):
            points.extend([(cx+(68-inset)*cos(angle), cy*(1-i/64), depth) for i in range(1,128)])
    return points

rings = [outline(i,z) for i,z in [(4,-20),(1,-18),(0,-15),(0,0),(0,15),(1,18),(4,20)]]
n = len(rings[0])
faces = []
for k in range(len(rings)-1):
    for i in range(n):
        a,b = k*n+i,k*n+(i+1)%n
        faces.append((a,b,b+n,a+n))
frame = part('Frame', rings, faces)
for polygon in frame.data.polygons:
    polygon.use_smooth = True
frame.shape_key_add(name='Basis')
for name,amount in [('Minor', 9), ('Major', 23)]:
    key = frame.shape_key_add(name=name)
    for v in key.data:
        x,y,z = v.co
        strength = exp(-((z+.64)/.098)**2) + .65*exp(-((z+1.19)/.066)**2)
        if abs(x) > .9:
            v.co.x -= (1 if x>0 else -1)*amount/200*strength*max(0,1-(y/.1)**2)
part('Display', [rings[-1]], [tuple(range(n))])
part('Rear', [rings[0]], [tuple(reversed(range(n)))], True)

# Raised lens barrels sample the matching regions of the rear image.
for index,(cx,cy) in enumerate([(114,299),(25,252),(115,201)]):
    circles = [[(cx+r*cos(i*pi/32),cy+r*sin(i*pi/32),z) for i in range(64)]
               for r,z in [(45,-20),(45,-32),(42,-35)]]
    sides = [(i, i+64, (i+1)%64+64, (i+1)%64) for i in range(64)]
    sides += [tuple(j+64 for j in f) for f in sides]
    part('Lens'+str(index), circles, sides+[tuple(reversed(range(128,192)))], True)

for index,(x,z,h) in enumerate([(-190,214,28),(-190,149,52),(-190,80,52),(190,113,72)]):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x/200,0,z/200))
    button = bpy.context.object
    button.name = 'Button'+str(index)
    button.dimensions = (6/200,16/200,h/200)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = button.modifiers.new('Rounded edges','BEVEL')
    bevel.width,bevel.segments = .012,3
    bpy.ops.object.modifier_apply(modifier=bevel.name)

bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_morph=True)
