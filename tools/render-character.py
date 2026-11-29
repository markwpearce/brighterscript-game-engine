# Renders an animated Blender character into an oriented sprite sheet (BGE.DrawableOrientedSprite)
# for a third-person camera: every frame from every direction on a turntable, from a fixed camera
# angle. Run with Blender 5.x:
#
#   Blender -b <character>.blend --python tools/render-character.py -- \
#     --config <game>/tools/characters.py --character knight --out <somewhere>/knight.webp \
#     [--parts <folder>] [--directions 16] [--height 64] [--packed] [--mirror] [--test]
#
# --config is a Python file defining CHARACTERS, a dict of character name -> settings. It can
# call inbetweens(start, end, count), which this script provides.
#   animations: [(animation, source action frames)]; fractional frames are in-betweens. An
#     optional third item names the action to play for it (else the file's current one)
#   size: the camera's view in Blender units, enough for the widest swing
#   parts (optional): objects from other files (object name -> file in --parts)
#   layers (optional): which of the file's layers ("Collection N") to render, if not all of them
#   hide (optional): objects not to render
#   colours (optional): material -> colour (linear RGB), replacing its RGB node and texture colours
#   platform (optional): the turntable object the character stands on (default "RenderPlatform")
#   lamp (optional): the key light (default "Lamp"; a sun is added if the file has none)
#   shadow (optional): the ground object that catches the shadow, if its material isn't "ShadowCatcher"
#   rig (optional): the armature an animation's action is assigned to (default: every animated one)
#   turn (optional): degrees to start the turntable at, so the character faces the camera at direction 0
#   turntable (optional): objects to stand on the turntable that aren't parented to it
#   gear (optional): layer name -> object (a weapon or shield, usually from parts). The main sheet
#     is then the character without any of them, and each gets its own sheet beside it
#     (knight_longsword.webp ...) with the same frames, cell and anchor: the object alone, cut
#     where the body hides it (a Cycles holdout), so it's drawn over the body in the same place
#     in any direction or frame. Each gear frame's `layerOrder` (0 the farthest from the camera)
#     ranks it among all the gear by depth in that frame, so layers over each other draw nearest
#     last (BGE.SpriteLayer). No ground shadow for the gear.
#   gearQuality (optional): (WebP quality, alpha quality) for the gear's sheets, if not the
#     sheets' (65, 50): gear is small on screen
# An object with a material named "ShadowCatcher" catches the ground shadow.
# See examples/thirdPerson/tools/characters.py.
#
# --packed trims every frame to its own pixels and packs them into sheets of at most
# --sheet-size px (knight.webp, knight_1.webp, ...), with knight.json listing each frame's rect and
# offset, for AssetLoader.loadSpriteAtlas() and Game.getSpriteAtlasFrames(). Much less texture
# than the grid.
# --mirror renders only the front-to-back half (9 of 16 directions) for
# DrawableOrientedSprite.mirrorBuckets, which draws the other side flipped.
#
# Cells are row-major, front first then clockwise viewed from above (DrawableOrientedSprite's
# bucket order). Each direction's frames follow on from the last, wrapping at --columns
# (default: one row per direction). Prints the cell size and feet anchor. Rendered frames are
# kept next to the sheet (per character and height, but not colour: clear them after a
# colour change), so a re-run only renders frames it doesn't have.
import argparse
import json
import math
import os
import runpy
import shutil
import subprocess
import sys

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector


def inbetweens(start, end, count):
    """count frames evenly spaced from start to end, both included"""
    return [round(start + (end - start) * i / (count - 1), 3) for i in range(count)]


def load_characters(path):
    """The CHARACTERS dict from a --config file"""
    characters = runpy.run_path(path, init_globals={"inbetweens": inbetweens}).get("CHARACTERS")
    if not isinstance(characters, dict) or not characters:
        sys.exit("%s doesn't define a CHARACTERS dict" % path)
    for name, character in characters.items():
        missing = [key for key in ("animations", "size") if key not in character]
        if missing:
            sys.exit("%s: character %s has no %s" % (path, name, ", ".join(missing)))
    return characters


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--config", required=True, help="Python file defining CHARACTERS")
    p.add_argument("--character", required=True)
    p.add_argument("--parts", help="folder with the parts files, for characters that have them")
    p.add_argument("--out", required=True)
    p.add_argument("--directions", type=int, default=16)
    p.add_argument("--columns", type=int, default=0, help="cells per sheet row (default: a row per direction)")
    p.add_argument("--height", type=int, default=64, help="pixels per --reference-height Blender units")
    p.add_argument("--reference-height", type=float, default=1.8, help="Blender units that --height pixels cover (e.g. the hero's height)")
    p.add_argument("--elevation", type=float, default=12, help="camera degrees above horizontal")
    p.add_argument("--samples", type=int, default=24)
    p.add_argument("--test", action="store_true", help="render the first frame of every direction only")
    p.add_argument("--packed", action="store_true", help="trim and pack frames, writing a .json frame list")
    p.add_argument("--mirror", action="store_true", help="render front to back only (directions / 2 + 1), for DrawableOrientedSprite.mirrorBuckets")
    p.add_argument("--sheet-size", type=int, default=2048, help="largest packed sheet width/height")
    return p.parse_args(argv)


# Each part keeps its own copy of the rig (same animation), as in its source file, so
# bone-parented pieces stay in the hand. The copies ride on this file's turntable.
def add_parts(parts, parts_dir, platform):
    scene_objects = bpy.context.scene.collection.objects
    for name, filename in parts.items():
        with bpy.data.libraries.load(os.path.join(parts_dir, filename), link=False) as (src, dst):
            dst.objects = [name]
        obj = dst.objects[0]
        scene_objects.link(obj)
        rig = obj.parent if obj.parent_type == "BONE" else next(m.object for m in obj.modifiers if m.type == "ARMATURE")
        if rig.name not in scene_objects:
            scene_objects.link(rig)
        if obj.parent is not None and obj.parent != rig:
            obj.parent = platform
        rig.parent = platform


def choose_objects(character):
    layers = character.get("layers")
    if layers:
        for collection in bpy.data.collections:
            if collection.name.startswith("Collection "):
                collection.hide_render = collection.name.split()[-1] not in layers
    for name in character.get("hide", []):
        bpy.data.objects[name].hide_render = True


def recolour(character):
    for name, colour in character.get("colours", {}).items():
        for node in bpy.data.materials[name].node_tree.nodes:
            if node.type == "RGB":
                node.outputs["Color"].default_value = tuple(colour) + (1,)
            elif node.type in ("MIX", "MIX_RGB"):
                # Each texture's colour, mixed in over the base
                for socket in node.inputs:
                    if socket.type == "RGBA" and socket.name in ("B", "Color2") and not socket.is_linked:
                        socket.default_value = tuple(colour) + (1,)


def find_platform(character):
    name = character.get("platform", "RenderPlatform")
    platform = bpy.data.objects.get(name)
    if platform is None:
        sys.exit("No turntable object named %s to stand the character on (set 'platform' in the config)" % name)
    platform.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    for obj_name in character.get("turntable", []):
        obj = bpy.data.objects[obj_name]
        obj.parent = platform
        obj.matrix_parent_inverse = platform.matrix_world.inverted()
    return platform


def set_action(character, name):
    action = bpy.data.actions[name]
    rig = character.get("rig")
    rigs = [bpy.data.objects[rig]] if rig else [o for o in bpy.data.objects if o.type == "ARMATURE" and o.animation_data]
    for obj in rigs:
        obj.animation_data_create().action = action
        if obj.animation_data.action_slot is None and action.slots:
            obj.animation_data.action_slot = action.slots[0]


def setup_scene(args, character):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    # The ground: a separate plane in some files, the turntable itself in others
    for obj in bpy.data.objects:
        if any(slot.material and slot.material.name == "ShadowCatcher" for slot in obj.material_slots):
            obj.is_shadow_catcher = True
    if character.get("shadow"):
        bpy.data.objects[character["shadow"]].is_shadow_catcher = True

    world = sc.world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.55, 0.6, 0.7, 1)
    bg.inputs["Strength"].default_value = 1.2

    lamp = bpy.data.objects.get(character.get("lamp", "Lamp"))
    if lamp is None:
        lamp = bpy.data.objects.new("RenderLamp", bpy.data.lights.new("RenderLamp", "SUN"))
        sc.collection.objects.link(lamp)
    lamp.data.energy = 4.5

    cam = sc.camera
    # Some files fly the camera (and lights) round; ours stay put while the turntable turns
    cam.animation_data_clear()
    cam.parent = None
    lamp.parent = None
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = character["size"]
    target = Vector((0, 0, 0.95))
    el = math.radians(args.elevation)
    cam.location = target + Vector((0, -math.cos(el), math.sin(el))) * 12
    cam.rotation_euler = (math.pi / 2 - el, 0, 0)
    # Light from the camera's upper left, so every direction is lit the same way
    lamp.rotation_euler = (math.radians(50), 0, math.radians(-35))
    pixels = int(round(args.height * cam.data.ortho_scale / args.reference_height))
    sc.render.resolution_x = sc.render.resolution_y = pixels
    return sc, cam


# Shows only `layer`'s gear object (None: the body, without any), holding the body out of it
def choose_layer(character, layer):
    gear = character.get("gear", {})
    objects = set(gear.values())
    for obj in bpy.data.objects:
        if obj.name in objects:
            obj.hide_render = layer is None or gear[layer] != obj.name
        elif obj.type == "MESH" and obj.is_shadow_catcher:
            obj.hide_render = layer is not None
        elif obj.type == "MESH":
            obj.is_holdout = layer is not None


def frames_to_render(args, character):
    # (action or None, frame) for each frame
    frames = [(anim[2] if len(anim) > 2 else None, f) for anim in character["animations"] for f in anim[1]]
    return frames[:1] if args.test else frames


# For each gear layer, its rank by distance from the camera among all the gear (0 the farthest)
# in every cell, in cell order: the centre of each object's bounding box
def gear_orders(sc, cam, args, character, platform):
    gear = character.get("gear", {})
    orders = {layer: [] for layer in gear}
    if not gear:
        return orders
    turn = character.get("turn", 0)
    rendered = args.directions // 2 + 1 if args.mirror else args.directions
    for d in range(rendered):
        platform.rotation_euler = (0, 0, math.radians(turn + d * 360.0 / args.directions))
        for action, f in frames_to_render(args, character):
            if action:
                set_action(character, action)
            sc.frame_set(int(f), subframe=f - int(f))
            to_camera = cam.matrix_world.inverted()
            distance = {}
            for layer, name in gear.items():
                obj = bpy.data.objects[name]
                centre = sum((obj.matrix_world @ Vector(c) for c in obj.bound_box), Vector()) / 8
                distance[layer] = -(to_camera @ centre).z
            for rank, layer in enumerate(sorted(gear, key=lambda k: -distance[k])):
                orders[layer].append(rank)
    platform.rotation_euler = (0, 0, math.radians(turn))
    sc.frame_set(1)
    return orders


def render_frames(sc, cam, args, character, frame_dir, platform):
    frames = frames_to_render(args, character)
    turn = character.get("turn", 0)
    paths = []
    rendered = args.directions // 2 + 1 if args.mirror else args.directions
    for d in range(rendered):
        # The character faces the camera at 0; turning it counter-clockwise puts the camera
        # clockwise round from its front, which is bucket d
        platform.rotation_euler = (0, 0, math.radians(turn + d * 360.0 / args.directions))
        row = []
        for action, f in frames:
            prefix = "d%02d_%s_" % (d, action) if action else "d%02d_" % d
            path = os.path.join(frame_dir, "%sf%07.3f.png" % (prefix, f))
            if not os.path.exists(path):
                if action:
                    set_action(character, action)
                sc.frame_set(int(f), subframe=f - int(f))
                sc.render.filepath = path
                bpy.ops.render.render(write_still=True)
            row.append(path)
        paths.append(row)
    platform.rotation_euler = (0, 0, math.radians(turn))
    sc.frame_set(1)
    feet = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
    return paths, (feet.x * sc.render.resolution_x, (1 - feet.y) * sc.render.resolution_y)


def load_rgba(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    # Blender images are bottom-up
    return np.flipud(px.reshape(h, w, 4))


# Sheets are lossy WebP, alpha too when cwebp is installed: the soft ground shadows make lossless
# alpha half of each sheet, and the BrightScript Simulator won't load a zip over ~7.1 MB. q65
# (alpha 50) looks the same as q80 at the size characters are drawn, and is ~15% smaller.
def save_webp(pixels, path, quality=(65, 50)):
    h, w = pixels.shape[:2]
    img = bpy.data.images.new("sheet", w, h, alpha=True)
    img.pixels.foreach_set(np.flipud(pixels).ravel())
    cwebp = shutil.which("cwebp")
    if cwebp:
        png = path + ".png"
        img.filepath_raw = png
        img.file_format = "PNG"
        img.save()
        subprocess.run([cwebp, "-quiet", "-q", str(quality[0]), "-alpha_q", str(quality[1]), "-alpha_filter", "best", "-m", "6",
                        "-exact", png, "-o", path], check=True)
        os.remove(png)
    else:
        img.filepath_raw = path
        img.file_format = "WEBP"
        img.save(quality=90)
    bpy.data.images.remove(img)


def opaque_box(alpha):
    ys, xs = np.nonzero(alpha > 0.03)
    if len(ys) == 0:
        return 0, 1, 0, 1
    return ys.min(), ys.max() + 1, xs.min(), xs.max() + 1


def load_cells(paths):
    cells = [load_rgba(p) for row in paths for p in row]
    # Drop the faint edge of the ground shadow, which otherwise pads every cell to the full render
    for cell in cells:
        cell[cell[:, :, 3] < 0.1] = 0
    return cells


# Each layer is (out, paths, extras, quality): extras are more fields for each cell's frame
# (packed only). All are cropped to one box, so their frames line up.
def pack_layers(layers, feet, columns, animations, packed, sheet_size):
    cells_by_layer = [load_cells(layer[1]) for layer in layers]
    alpha = np.max(np.stack([c[:, :, 3] for cells in cells_by_layer for c in cells]), axis=0)
    box = opaque_box(alpha)
    for (out, paths, extras, quality), cells in zip(layers, cells_by_layer):
        pack(cells, len(paths), len(paths[0]), box, feet, out, columns, animations, packed, sheet_size, extras, quality)


def pack(cells, directions, per_direction, box, feet, out, columns, animations, packed, sheet_size, extras=None,
         quality=(65, 50)):
    y0, y1, x0, x1 = box
    cw, ch = x1 - x0, y1 - y0
    cells = [cell[y0:y1, x0:x1] for cell in cells]
    fx, fy = feet[0] - x0, feet[1] - y0
    if packed:
        texture = pack_trimmed(cells, cw, ch, out, sheet_size, extras, quality)
        print("PACKED %s cell %dx%d, %d directions x %d frames, anchor (%.3f, %.3f), %.1f MB texture" % (
            out, cw, ch, directions, per_direction, fx / cw, fy / ch, texture / 1048576))
    else:
        cols = columns or per_direction
        rows = (len(cells) + cols - 1) // cols
        sheet = np.zeros((rows * ch, cols * cw, 4), dtype=np.float32)
        for i, cell in enumerate(cells):
            r, c = divmod(i, cols)
            sheet[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] = cell
        save_webp(sheet, out, quality)
        print("SHEET %s %dx%d cell %dx%d, %d directions x %d frames, %d columns, anchor (%.3f, %.3f), %.1f MB texture" % (
            out, cols * cw, rows * ch, cw, ch, directions, per_direction, cols, fx / cw, fy / ch, cols * cw * rows * ch * 4 / 1048576))
    offset = 0
    for name, fs, *_ in animations:
        print("ANIM %s frames %d-%d" % (name, offset, offset + len(fs) - 1))
        offset += len(fs)


# Trims each cell to its opaque pixels and shelf-packs them, tallest first, into as many
# sheet_size sheets as it takes, GAP px apart. Writes the sheets and a .json frame list next to
# `out`, in frame order. Returns the total texture bytes.
# The gap keeps neighbours out of a frame when the engine loads the sheets shrunk: each frame's
# rect grows to whole pixels and the resize blends across it, up to 1 / scale px each.
GAP = 2


def pack_trimmed(cells, cw, ch, out, sheet_size, extras=None, quality=(65, 50)):
    trimmed = []
    for cell in cells:
        ty0, ty1, tx0, tx1 = opaque_box(cell[:, :, 3])
        trimmed.append((cell[ty0:ty1, tx0:tx1], int(tx0), int(ty0)))
    placed = [None] * len(trimmed)
    sheet, x, y, shelf = 0, 0, 0, 0
    sizes = [[0, 0]]
    for i in sorted(range(len(trimmed)), key=lambda k: -trimmed[k][0].shape[0]):
        h, w = trimmed[i][0].shape[:2]
        if x + w > sheet_size:
            x, y, shelf = 0, y + shelf + GAP, 0
        if y + h > sheet_size:
            sheet, x, y, shelf = sheet + 1, 0, 0, 0
            sizes.append([0, 0])
        placed[i] = (sheet, x, y)
        sizes[sheet] = [max(sizes[sheet][0], x + w), max(sizes[sheet][1], y + h)]
        x, shelf = x + w + GAP, max(shelf, h)
    base, _ = os.path.splitext(out)
    sheets = [np.zeros((h, w, 4), dtype=np.float32) for w, h in sizes]
    frames = []
    for i, (pixels, ox, oy) in enumerate(trimmed):
        s, px, py = placed[i]
        h, w = pixels.shape[:2]
        sheets[s][py:py + h, px:px + w] = pixels
        frame = {"sheet": s, "x": px, "y": py, "width": w, "height": h,
                 "offsetX": ox, "offsetY": oy, "sourceWidth": int(cw), "sourceHeight": int(ch)}
        if extras:
            frame.update(extras[i])
        frames.append(frame)
    names = []
    for s, pixels in enumerate(sheets):
        path = out if s == 0 else "%s_%d.webp" % (base, s)
        save_webp(pixels, path, quality)
        names.append(os.path.basename(path))
    with open(base + ".json", "w") as f:
        # sheetSizes lets the engine load the sheets at a reduced size (SpriteAtlasLoadOptions.scale)
        json.dump({"sheets": names, "sheetSizes": [[int(w), int(h)] for w, h in sizes], "frames": frames}, f, separators=(",", ":"))
    return sum(w * h * 4 for w, h in sizes)


def main():
    args = parse_args()
    characters = load_characters(args.config)
    if args.character not in characters:
        sys.exit("No character %s in %s (it has %s)" % (args.character, args.config, ", ".join(sorted(characters))))
    character = characters[args.character]
    platform = find_platform(character)
    if character.get("parts"):
        if not args.parts:
            sys.exit("Character %s needs --parts, the folder with its parts files" % args.character)
        add_parts(character["parts"], args.parts, platform)
    choose_objects(character)
    recolour(character)
    sc, cam = setup_scene(args, character)
    out = os.path.abspath(args.out)
    base, ext = os.path.splitext(out)
    orders = gear_orders(sc, cam, args, character, platform)
    layers = []
    for layer in [None] + list(character.get("gear", {})):
        choose_layer(character, layer)
        name = args.character if layer is None else "%s_%s" % (args.character, layer)
        frame_dir = os.path.join(os.path.dirname(out), "%s_%d_frames" % (name, args.height))
        os.makedirs(frame_dir, exist_ok=True)
        paths, feet = render_frames(sc, cam, args, character, frame_dir, platform)
        if layer is None:
            layers.append((out, paths, None, (65, 50)))
        else:
            extras = [{"layerOrder": rank} for rank in orders[layer]]
            layers.append(("%s_%s%s" % (base, layer, ext), paths, extras, tuple(character.get("gearQuality", (65, 50)))))
    pack_layers(layers, feet, args.columns, character["animations"], args.packed, args.sheet_size)


if __name__ == "__main__":
    main()
