# Renders the pickups' billboards: a health case, an open ammo can of brass rounds, a keycard
# in each key colour and a crew log's datapad, modelled here, lit and rendered with Cycles from a little above, then
# trimmed and set on the bottom edge of a 128 px square (Pickup.bs anchors them there). Also the
# shots' glows (a drone's plasma bolt, the guns' tracer, the rifle's ion tracer): 64 px, centred. Blender 5:
#
#   Blender -b --factory-startup --python tools/render-pickups.py -- [--only health] [--size 128]
#
# Writes src/images/pickup_<name>.png and shot_<name>.png. Needs ImageMagick (`magick`).
import bpy, math, os, subprocess, sys, tempfile
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "src", "images")
RENDER = 384

KEY_COLORS = {"red": (0.9, 0.08, 0.06), "blue": (0.06, 0.3, 0.95), "yellow": (0.95, 0.7, 0.05)}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"only": None, "size": 128}
    for i, a in enumerate(argv):
        if a == "--only":
            out["only"] = argv[i + 1]
        elif a == "--size":
            out["size"] = int(argv[i + 1])
    return out


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def mat(name, color, rough=0.5, metal=0.0, emit=0.0, coat=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if coat > 0:
        p.inputs["Coat Weight"].default_value = coat
    if emit > 0:
        p.inputs["Emission Color"].default_value = (*color, 1)
        p.inputs["Emission Strength"].default_value = emit
    return m


def box(size, loc, material, bevel=0.0, segments=3, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = segments
        b.limit_method = "ANGLE"
        o.modifiers.new("wn", "WEIGHTED_NORMAL")
        bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    return o


def cylinder(radius, depth, loc, material, rot=(0, 0, 0), verts=24, cone_tip=None):
    if cone_tip is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=cone_tip, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    return o


def health():
    white = mat("case", (0.72, 0.74, 0.76), rough=0.35, coat=0.3)
    seam = mat("seam", (0.12, 0.13, 0.15), rough=0.6)
    green = mat("cross", (0.05, 0.62, 0.22), rough=0.4)
    steel = mat("latch", (0.7, 0.72, 0.75), rough=0.25, metal=1)
    w, d, h = 0.44, 0.3, 0.17
    box((w, d, h * 0.62), (0, 0, h * 0.31), white, bevel=0.025)
    box((w, d, h * 0.38), (0, 0, h * 0.62 + h * 0.19 + 0.004), white, bevel=0.025)
    box((w + 0.004, d + 0.004, 0.01), (0, 0, h * 0.62), seam)
    # crosses on the lid and the front
    top = h + 0.004
    box((0.17, 0.05, 0.006), (0, 0, top), green)
    for y in (-0.05, 0.05):
        box((0.05, 0.06, 0.006), (0, y, top), green)
    front = -d / 2 - 0.003
    box((0.11, 0.006, 0.034), (0, front, h * 0.33), green)
    for z in (-0.031, 0.031):
        box((0.034, 0.006, 0.028), (0, front, h * 0.33 + z), green)
    # latches and a carry handle
    for x in (-0.15, 0.15):
        box((0.04, 0.014, 0.05), (x, front, h * 0.62), steel, bevel=0.004)
    for x in (-0.07, 0.07):
        box((0.018, 0.03, 0.03), (x, 0, top + 0.012), seam, bevel=0.005)
    box((0.16, 0.03, 0.018), (0, 0, top + 0.03), seam, bevel=0.008)


def ammo():
    olive = mat("can", (0.2, 0.23, 0.1), rough=0.55, metal=0.3)
    dark = mat("canDark", (0.09, 0.1, 0.05), rough=0.6, metal=0.3)
    band = mat("band", (0.85, 0.68, 0.08), rough=0.5)
    brass = mat("brass", (0.95, 0.66, 0.25), rough=0.22, metal=1)
    copper = mat("tip", (0.8, 0.38, 0.18), rough=0.25, metal=1)
    w, d, h = 0.42, 0.22, 0.24
    wall = 0.012
    # an open can: floor and four walls, a yellow band round it
    box((w, d, wall), (0, 0, wall / 2), olive, bevel=0.006)
    box((w, wall, h), (0, -d / 2 + wall / 2, h / 2), olive, bevel=0.006)
    box((w, wall, h), (0, d / 2 - wall / 2, h / 2), olive, bevel=0.006)
    box((wall, d, h), (-w / 2 + wall / 2, 0, h / 2), olive, bevel=0.006)
    box((wall, d, h), (w / 2 - wall / 2, 0, h / 2), olive, bevel=0.006)
    box((w + 0.006, d + 0.006, 0.03), (0, 0, h * 0.62), band)
    # rib round the rim and the lid hinged open at the back
    box((w + 0.01, d + 0.01, 0.016), (0, 0, h - 0.008), dark, bevel=0.004)
    lid = box((w + 0.01, 0.016, d + 0.01), (0, d / 2 + 0.03, h + d / 2 - 0.01), olive, bevel=0.006, rot=(math.radians(-12), 0, 0))
    box((0.12, 0.02, 0.02), (0, d / 2 + 0.04, h + d - 0.02), dark, bevel=0.006)
    # rows of rounds standing in it, their tips above the rim
    case_r = 0.014
    for row in range(3):
        for i in range(9):
            x = -w / 2 + 0.04 + i * (w - 0.08) / 8
            y = -d / 2 + 0.05 + row * (d - 0.1) / 2
            base = 0.03 + row * 0.012
            cylinder(case_r, 0.2, (x, y, base + 0.1), brass, verts=16)
            cylinder(case_r * 0.75, 0.05, (x, y, base + 0.225), copper, verts=16, cone_tip=0.002)


def key(rgb):
    plastic = mat("card" + str(rgb), rgb, rough=0.3, coat=0.6)
    white = mat("cardWhite", (0.92, 0.92, 0.94), rough=0.35)
    gold = mat("chip", (1.0, 0.75, 0.3), rough=0.25, metal=1)
    stripe = mat("magStripe", (0.03, 0.03, 0.04), rough=0.4)
    # a card stood up on its long edge, leaning back a little, and twice a real one's size
    w, h, t = 0.34, 0.215, 0.014
    card = box((w, t, h), (0, 0, h / 2), plastic, bevel=0.012, segments=4)
    parts = [card]
    parts.append(box((w * 0.98, 0.002, 0.04), (0, -t / 2 - 0.001, h * 0.78), white))
    parts.append(box((0.06, 0.002, 0.045), (-w * 0.3, -t / 2 - 0.001, h * 0.42), gold, bevel=0.004))
    parts.append(box((0.12, 0.002, 0.012), (w * 0.15, -t / 2 - 0.001, h * 0.45), white))
    parts.append(box((0.08, 0.002, 0.012), (w * 0.12, -t / 2 - 0.001, h * 0.3), white))
    parts.append(box((w * 0.98, 0.002, 0.035), (0, t / 2 + 0.001, h * 0.7), stripe))
    # lean it back (top away from the camera) about its bottom edge
    pivot = bpy.data.objects.new("lean", None)
    bpy.context.scene.collection.objects.link(pivot)
    for o in parts:
        o.parent = pivot
    pivot.rotation_euler = (math.radians(-22), 0, math.radians(30))


def log():
    # a crew datapad stood on its short edge, its green screen lit with lines of text
    case = mat("padCase", (0.16, 0.18, 0.2), rough=0.45, metal=0.3)
    rim = mat("padRim", (0.95, 0.62, 0.1), rough=0.35, coat=0.4)
    screen = mat("padScreen", (0.05, 0.3, 0.12), rough=0.2, emit=2.5)
    text = mat("padText", (0.55, 1.0, 0.6), rough=0.2, emit=6.0)
    w, h, t = 0.26, 0.34, 0.03
    parts = [box((w, t, h), (0, 0, h / 2), case, bevel=0.015, segments=4)]
    parts.append(box((w * 1.02, t * 0.6, 0.02), (0, 0, h * 0.97), rim, bevel=0.006))
    parts.append(box((w * 0.8, 0.003, h * 0.68), (0, -t / 2 - 0.002, h * 0.56), screen))
    for i, width in enumerate((0.7, 0.55, 0.65, 0.4, 0.6)):
        parts.append(box((w * 0.8 * width * 0.9, 0.002, 0.012), (-w * 0.8 * (1 - width) * 0.45, -t / 2 - 0.004, h * (0.82 - i * 0.1)), text))
    parts.append(box((0.04, 0.003, 0.02), (0, -t / 2 - 0.002, h * 0.1), rim, bevel=0.004))
    pivot = bpy.data.objects.new("lean", None)
    bpy.context.scene.collection.objects.link(pivot)
    for o in parts:
        o.parent = pivot
    pivot.rotation_euler = (math.radians(-18), 0, math.radians(25))


def glow(core_rgb, halo_rgb, seed):
    """A white-hot core in a wispy halo: two emissive spheres, the outer one fading out to its
    rim and broken up by noise."""
    # (radius, colour, strength, falloff power, how much noise breaks it up)
    layers = ((0.045, core_rgb, 8.0, 0.8, 0.0), (0.09, core_rgb, 3.0, 1.6, 0.0),
              (0.15, halo_rgb, 3.0, 2.0, 0.35), (0.24, halo_rgb, 1.4, 3.0, 0.6))
    for radius, rgb, strength, power, wisp in layers:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=radius)
        halo = bpy.context.object
        bpy.ops.object.shade_smooth()
        m = bpy.data.materials.new("halo")
        m.use_nodes = True
        t = m.node_tree
        nodes = t.nodes
        nodes.clear()
        out = nodes.new("ShaderNodeOutputMaterial")
        mix = nodes.new("ShaderNodeMixShader")
        clear = nodes.new("ShaderNodeBsdfTransparent")
        em = nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*rgb, 1)
        em.inputs["Strength"].default_value = strength
        # facing the camera = 1, rim = 0, raised to a power so it falls off softly
        lw = nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.5
        inv = nodes.new("ShaderNodeMath")
        inv.operation = "SUBTRACT"
        inv.inputs[0].default_value = 1
        t.links.new(lw.outputs["Facing"], inv.inputs[1])
        pw = nodes.new("ShaderNodeMath")
        pw.operation = "POWER"
        pw.inputs[1].default_value = power
        t.links.new(inv.outputs[0], pw.inputs[0])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 9
        noise.inputs["Detail"].default_value = 6
        noise.noise_dimensions = "4D"
        noise.inputs["W"].default_value = seed
        ramp = nodes.new("ShaderNodeMapRange")
        ramp.inputs["From Min"].default_value = 0.35
        ramp.inputs["From Max"].default_value = 0.75
        ramp.inputs["To Min"].default_value = 1 - wisp
        t.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
        mul = nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        t.links.new(pw.outputs[0], mul.inputs[0])
        t.links.new(ramp.outputs[0], mul.inputs[1])
        t.links.new(mul.outputs[0], mix.inputs["Fac"])
        t.links.new(clear.outputs[0], mix.inputs[1])
        t.links.new(em.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], out.inputs[0])
        halo.data.materials.append(m)


def stage_glow():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.cycles.use_denoising = False
    scene.cycles.transparent_max_bounces = 32
    scene.render.film_transparent = True
    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.5
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = (0, -3, 0)
    cam.rotation_euler = (math.pi / 2, 0, 0)


def stage():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = RENDER
    scene.render.resolution_y = RENDER
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Punchy"
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.25, 0.27, 0.3, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.3

    def light(name, loc, energy, size, color=(1, 1, 1)):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.size = size
        data.color = color
        o = bpy.data.objects.new(name, data)
        scene.collection.objects.link(o)
        o.location = loc
        direction = -Vector(loc)
        o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    light("key", (-1.2, -1.6, 2.0), 110, 1.2)
    light("fill", (1.8, -1.0, 0.8), 25, 1.5, (0.8, 0.88, 1.0))
    light("rim", (0.6, 1.8, 1.4), 90, 0.8, (0.85, 0.95, 1.0))

    # from in front, a little above (the player looks down at a pickup on the floor), orthographic
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    yaw = math.radians(-28)
    pitch = math.radians(24)
    dist = 4
    cam.location = (math.sin(yaw) * math.cos(pitch) * dist * -1, -math.cos(yaw) * math.cos(pitch) * dist, 0.12 + math.sin(pitch) * dist)
    cam.rotation_euler = (Vector((0, 0, 0.12)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam_data.ortho_scale = 0.62


def render(name, build, size, is_glow=False):
    clear()
    for m in list(bpy.data.lights):
        bpy.data.lights.remove(m)
    for c in list(bpy.data.cameras):
        bpy.data.cameras.remove(c)
    build()
    if is_glow:
        stage_glow()
    else:
        stage()
    raw = os.path.join(tempfile.gettempdir(), name + "_raw.png")
    bpy.context.scene.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    out = os.path.join(OUT, name + ".png")
    if is_glow:
        cmd = ["magick", raw, "-resize", f"{size}x{size}", "-strip", out]
    else:
        cmd = ["magick", raw, "-trim", "+repage", "-resize", f"{size}x{size}", "-background", "none",
               "-gravity", "south", "-extent", f"{size}x{size}", "-strip", out]
    subprocess.run(cmd, check=True)
    print("wrote", out)


def main():
    a = args()
    jobs = {"pickup_health": health, "pickup_ammo": ammo, "pickup_log": log}
    for color, rgb in KEY_COLORS.items():
        jobs["pickup_key_" + color] = (lambda rgb=rgb: key(rgb))
    glows = {
        "shot_plasma": lambda: glow((1.0, 0.85, 0.95), (0.95, 0.12, 0.6), 1.7),
        "shot_tracer": lambda: glow((1.0, 0.95, 0.8), (1.0, 0.42, 0.04), 4.2),
        "shot_ion": lambda: glow((0.85, 0.95, 1.0), (0.1, 0.45, 1.0), 6.1),
    }
    for name, build in jobs.items():
        if a["only"] is None or name.startswith(a["only"]):
            render(name, build, a["size"])
    for name, build in glows.items():
        if a["only"] is None or name.startswith(a["only"]):
            render(name, build, a["size"] // 2, True)


main()
