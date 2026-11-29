# Puts the Kite Shield (art/kite_shield/, see CREDITS.md) on the knight's rig, in the heavy
# shield's place, for render-character.py's gear. Run with Blender 5 after knight-moves.py, on
# the converted files (see README):
#
#   Blender -b --python tools/kite-shield.py -- <converted> art/kite_shield
#
# Opens <converted>/shield.blend, swaps HeavyShield for a KiteShield on the same bone, centred
# where it was, its back just clear of the forearm and a little taller, and saves it as
# <converted>/kite_shield.blend (its texture packed in).
import os
import sys

import bpy
from mathutils import Matrix, Vector

# Taller than the heater shield it replaces, as a kite is
HEIGHT = 1.08
# Its texture's brightness, against the steel shields beside it
BRIGHTNESS = 1.8
# Local y of the kite's back: the forearm runs at about +0.02 to +0.08
BACK_Y = -0.01


def bounds(points):
    return [min(p[i] for p in points) for i in range(3)], [max(p[i] for p in points) for i in range(3)]


# Whether the mesh is narrower at its bottom (-z) than at its top: a kite's point, a heater's base
def narrow_at_bottom(points):
    lo, hi = bounds(points)
    band = (hi[2] - lo[2]) * 0.15
    width = lambda keep: max(p.x for p in points if keep(p.z)) - min(p.x for p in points if keep(p.z))
    return width(lambda z: z < lo[2] + band) < width(lambda z: z > hi[2] - band)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    folder, art = args[0], args[1]
    bpy.ops.wm.open_mainfile(filepath=os.path.join(folder, "shield.blend"))
    heavy = bpy.data.objects["HeavyShield"]
    heavy_points = [v.co.copy() for v in heavy.data.vertices]
    heavy_lo, heavy_hi = bounds(heavy_points)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(art, "kite_shield.fbx"))
    kite = next(o for o in set(bpy.data.objects) - before if o.type == "MESH")
    for extra in set(bpy.data.objects) - before - {kite}:
        bpy.data.objects.remove(extra)
    # Into the import's world axes, as the heavy shield's local ones: x across, its face toward -y, z up
    kite.data.transform(kite.matrix_world)
    points = [v.co for v in kite.data.vertices]
    if narrow_at_bottom(points) != narrow_at_bottom(heavy_points):
        kite.data.transform(Matrix.Diagonal((1, 1, -1, 1)))
        # flipping z alone mirrors it, so turn its faces back out
        kite.data.flip_normals()
    lo, hi = bounds([v.co for v in kite.data.vertices])
    scale = (heavy_hi[2] - heavy_lo[2]) * HEIGHT / (hi[2] - lo[2])
    centre = Vector(((lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2))
    target = Vector(((heavy_lo[0] + heavy_hi[0]) / 2, BACK_Y, (heavy_lo[2] + heavy_hi[2]) / 2))
    kite.data.transform(Matrix.Translation(target) @ Matrix.Scale(scale, 4) @ Matrix.Translation(-centre))

    kite.name = "KiteShield"
    kite.parent = heavy.parent
    kite.parent_type = "BONE"
    kite.parent_bone = heavy.parent_bone
    kite.matrix_parent_inverse = heavy.matrix_parent_inverse.copy()
    kite.matrix_basis = heavy.matrix_basis.copy()
    for collection in heavy.users_collection:
        if kite.name not in collection.objects:
            collection.objects.link(kite)
    bpy.data.objects.remove(heavy)

    # Its colour texture: the FBX's path to it doesn't resolve, so the import leaves it out
    image = bpy.data.images.load(os.path.abspath(os.path.join(art, "kite_shield.png")))
    for material in kite.data.materials:
        tree = material.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        texture = next((n for n in tree.nodes if n.type == "TEX_IMAGE"), None) or tree.nodes.new("ShaderNodeTexImage")
        texture.image = image
        # brightened: dark oak goes near black under the render's light, let alone the town's night
        brighten = tree.nodes.new("ShaderNodeHueSaturation")
        brighten.inputs["Value"].default_value = BRIGHTNESS
        tree.links.new(texture.outputs["Color"], brighten.inputs["Color"])
        tree.links.new(brighten.outputs["Color"], bsdf.inputs["Base Color"])
        # the import leaves it fully transparent
        bsdf.inputs["Alpha"].default_value = 1.0
    bpy.ops.file.pack_all()
    out = os.path.join(folder, "kite_shield.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print("KITE %s, scaled %.3f" % (out, scale))


main()
