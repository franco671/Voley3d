import bpy
import math
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

scene = bpy.context.scene
armature = bpy.data.objects.get('Armature')
body = bpy.data.objects.get('beach_volley_character_base.001')
shirt_source = bpy.data.objects.get('Camiseta_de_vóley_3D')
pants_source = bpy.data.objects.get('Pantalón_3D')

if not all((armature, body, shirt_source, pants_source)):
    raise RuntimeError('No encuentro el armature, el cuerpo o las dos prendas en la escena abierta.')

def mesh_bounds_world(obj):
    points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    return tuple(min(point[i] for point in points) for i in range(3)), tuple(max(point[i] for point in points) for i in range(3))

body_min, body_max = mesh_bounds_world(body)
body_size = Vector(body_max) - Vector(body_min)
body_center = (Vector(body_min) + Vector(body_max)) * 0.5

def duplicate_mesh(source, name):
    existing = bpy.data.objects.get(name)
    if existing:
        bpy.data.objects.remove(existing, do_unlink=True)
    obj = source.copy()
    obj.data = source.data.copy()
    obj.name = name
    obj.data.name = name + ' Mesh'
    scene.collection.objects.link(obj)
    obj.matrix_world = source.matrix_world.copy()
    return obj

def fit_to_world_box(obj, target_center, target_size, rotate_x=0.0):
    world_points = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    source_center = sum(world_points, Vector()) / max(1, len(world_points))
    if rotate_x:
        rotation = Matrix.Rotation(math.radians(rotate_x), 4, 'X')
        world_points = [source_center + rotation @ (point - source_center) for point in world_points]
    source_min = Vector(tuple(min(point[i] for point in world_points) for i in range(3)))
    source_max = Vector(tuple(max(point[i] for point in world_points) for i in range(3)))
    source_size = source_max - source_min
    source_box_center = (source_min + source_max) * 0.5
    factors = Vector(tuple(target_size[i] / max(source_size[i], 1e-5) for i in range(3)))
    inverse = obj.matrix_world.inverted()
    for vertex, point in zip(obj.data.vertices, world_points):
        fitted = Vector(target_center) + (point - source_box_center) * factors
        vertex.co = inverse @ fitted
    obj.data.update()

shirt = duplicate_mesh(shirt_source, 'Volleyball shirt')
pants = duplicate_mesh(pants_source, 'Volleyball pants')

# The shirt file uses a different up axis from the character; rotate it upright
# before fitting its width, depth, and torso length to the body.
fit_to_world_box(
    shirt,
    (body_center.x, body_center.y, body_min[2] + body_size.z * 0.76),
    (body_size.x * 0.78, body_size.y * 1.28, body_size.z * 0.46),
    rotate_x=90.0,
)
fit_to_world_box(
    pants,
    (body_center.x, body_center.y, body_min[2] + body_size.z * 0.34),
    (body_size.x * 0.76, body_size.y * 1.25, body_size.z * 0.44),
)

# Copy surface weights from the character mesh so both garments deform with
# the same bones instead of guessing the nearest bones at runtime.
body_groups = {group.index: group.name for group in body.vertex_groups}
tree = KDTree(len(body.data.vertices))
body_world_vertices = []
for vertex in body.data.vertices:
    point = body.matrix_world @ vertex.co
    body_world_vertices.append(point)
    tree.insert(point, vertex.index)
tree.balance()

def transfer_weights(obj):
    groups = {group.name: obj.vertex_groups.new(name=group.name) for group in body.vertex_groups}
    for vertex in obj.data.vertices:
        point = obj.matrix_world @ vertex.co
        nearest = tree.find_n(point, 4)
        if not nearest:
            continue
        if nearest[0][2] < 1e-7:
            influences = [(nearest[0][1], 1.0)]
        else:
            raw = [(index, 1.0 / max(distance * distance, 1e-7)) for _, index, distance in nearest]
            total = sum(weight for _, weight in raw)
            influences = [(index, weight / total) for index, weight in raw]
        combined = {}
        for body_index, influence in influences:
            for membership in body.data.vertices[body_index].groups:
                bone_name = body_groups.get(membership.group)
                if bone_name:
                    combined[bone_name] = combined.get(bone_name, 0.0) + membership.weight * influence
        for bone_name, weight in combined.items():
            if weight > 1e-5:
                groups[bone_name].add([vertex.index], weight, 'REPLACE')
    modifier = obj.modifiers.new('Rig del personaje', 'ARMATURE')
    modifier.object = armature
    modifier.use_vertex_groups = True

for garment in (shirt, pants):
    transfer_weights(garment)
    world = garment.matrix_world.copy()
    garment.parent = armature
    garment.matrix_parent_inverse = armature.matrix_world.inverted()
    garment.matrix_world = world

# Move the whole character to the origin with the feet on the ground.
offset = Vector((-body_center.x, -body_center.y, -body_min[2]))
armature.matrix_world = Matrix.Translation(offset) @ armature.matrix_world

# Export only the rig, base body, and fitted garments; original imported
# clothing meshes remain untouched in the open Blender scene.
bpy.ops.object.select_all(action='DESELECT')
for obj in (armature, body, shirt, pants):
    obj.select_set(True)
bpy.context.view_layer.objects.active = armature
output_path = r'C:\Users\Usuario\Documents\Codex\2026-12-03\hol\voley-3d\assets\models\volleyball_player_fitted.glb'
result = bpy.ops.export_scene.gltf(
    filepath=output_path,
    export_format='GLB',
    use_selection=True,
    export_animations=False,
    export_yup=True,
)
print('FITTED_PLAYER_EXPORT', result, output_path)
