# Renders the held gun's arms (DJMaesen's FP Arms rig, see CREDITS.md) for each pose in POSES:
# one image per pose, seen from the game's eye, with the gun held out, so drawn over the gun's
# bake it hides what the arms hide and shows what the gun hides. Blender 5:
#
#   Blender -b FPS_Arms.blend --disable-autoexec --python tools/render-arms.py -- [--pose shotgun] [--preview]
#
# --save <file.blend> poses the rig for --pose and saves it with the gun and the eye's camera, to
# adjust by hand in Blender (move the R_IK / L_IK hand controls, the R_Pole / L_Pole elbows, turn
# the finger bones; look through the camera). Run this script on that saved file and it renders
# the file's pose as it is, in place of POSES (the pose's name is kept in the file).
#
# --print-pose, on a saved file, prints its pose as a POSES entry to paste in (so a later render
# from POSES keeps it) and nothing else. If the Gun was moved, it prints its new rest too, for
# GUNS and Weapons.bs. A saved file has an Empty at each muzzle (Muzzle, Muzzle.001, ...,
# parented to the Gun): move them to where the flashes should be and --print-pose prints the
# muzzles too.
#
# --preview renders the gun in too, unclipped, to <pose>_preview.png in the scratch dir. The
# arms are cut down (DECIMATE) and flat shaded with a 256 px texture, like the gun. Each image is
# cropped to its pixels; the crop's box (canvas pixels, 1280x720) goes in src/images/arms.json.
import bpy, bmesh, json, math, os, subprocess, sys, tempfile
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
EXAMPLE = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(EXAMPLE))

# the game's canvas and eye: 90 degrees across (Camera3d's default)
CANVAS = (1280, 720)
# rendered at this fraction of the canvas and drawn stretched back up, softer than the gun
RENDER_SCALE = 0.5
FOV_DEGREES = 90
# rig units per metre (its upper arm is 8.7, forearm 9): a little small, so the gun reads big;
# the poses move the shoulders forward to reach it
K = 34.0
DECIMATE = 0.3
TEXTURE_SIZE = 256

# Each gun as Gun.bs holds it at rest, in the eye's space (metres; +x right, +y up, -z ahead):
# its model, scale, offset and yaw (a model with rotation.y r faces (-sin r, 0, cos r)), and its
# muzzle tips (model units), as Weapons.bs has them.
GUNS = {
    "pistol": {"obj": "src/models/pistol.obj", "texture": "src/models/pistol.webp", "scale": 0.13,
               "rest": (0.18, -0.22, -0.8), "yaw": math.pi, "muzzles": [(0.0, 0.25, 2.0)]},
    "shotgun": {"obj": "src/models/shotgun.obj", "texture": "src/models/shotgun.webp", "scale": 0.093,
                "rest": (0.215, -0.21, -0.85), "yaw": math.pi - 0.06, "muzzles": [(0.54, -0.03, 2.85), (-0.5, -0.03, 2.85)]},
    # rifle.obj is stretched (1.2 wide and tall, 1.4 long), so its pose's wrists are too
    "rifle": {"obj": "src/models/rifle.obj", "texture": "src/models/rifle.webp", "scale": 0.07,
              "rest": (0.18, -0.27, -0.95), "yaw": math.pi - 0.05, "muzzles": [(0.0, 0.33, 8.82)]},
    "machinegun": {"obj": "src/models/machinegun.obj", "texture": "src/models/machinegun.webp", "scale": 0.1,
                   "rest": (0.101, -0.332, -0.845), "yaw": math.pi, "muzzles": [(0.0, 0.07, 3.45)]},
}

# The rig file's own scale (Blender units per rig unit)
RIG_SCALE = 32.0

# A pose: the gun it holds; where the shoulders sit (metres, eye space; the rig's are level with
# the eye) and the arms' size (armScale, against K); and each hand: where its wrist goes, which way its fingers point and its "palm"
# (all in the gun model's own space, so the hands move with the gun), where its elbow points
# (eye space), and how far each finger curls at each joint (degrees; thumb: x, y, z turns; optional
# thumb2/thumb3 turn the outer thumb joints, else they keep the rig's own).
# "palm" is really the side the index and thumb face: this rig's fingers curl across it, so to
# curl them toward direction P give fingers x P for the right hand and P x fingers for the left.
# Optional "bones" moves and turns the upper arms and forearms themselves (each bone's own
# loc and quat (w, x, y, z), as a --save'd file posed by hand has them).
# Each pose's name is its gun's (Weapons.bs looks the arms up by it).
ARM_BONES = ("R_Upperarm", "R_Forearm", "L_Upperarm", "L_Forearm")
POSES = {
    "pistol": {
        "gun": "pistol",
        "shoulders": (0.12, -0.3, -0.15),
        "armScale": 1.3,
        # two-handed: right hand round the grip, index through the trigger slot, thumb up the left side
        "R": {"wrist": (-0.4, -0.66, -1.38), "fingers": (0, -0.05, 1), "palm": (0, 1, 0.05),
              "elbow": (0.6, -1.0, 0.3),
              "curl": {"Index": (40, 45, 10), "Middle": (90, 90, 40), "Ring": (90, 90, 40), "Pinky": (90, 90, 40)},
              "thumb": (0, 0, -35)},
        # left hand under it, fingers round the front over the right's, thumb forward along the frame
        "L": {"wrist": (0.835, -1.057, -1.069), "fingers": (-0.5, 0.1, 1), "palm": (0.04, 1, -0.08),
              "elbow": (-0.4, -1.0, 0.3),
              "curl": {"Index": (80, 80, 30), "Middle": (80, 80, 30), "Ring": (80, 80, 30), "Pinky": (80, 80, 30)},
              "thumb": (0, 0, -45)},
    },
    "rifle": {
        "gun": "rifle",
        # lower, so the left upper arm runs off the bottom edge rather than ending in view
        "shoulders": (-0.1075, -0.6, -0.6),
        "armScale": 1.7,
        # on the grip fin under the rear body, index round its front edge, a fist below it
        "R": {"wrist": (-0.48, -2.46, -4.76), "fingers": (0, 0.5, 1), "palm": (0, 0.894, -0.447),
              "elbow": (1.2425, -1.245, 0.2),
              "curl": {"Index": (60, 55, 20), "Middle": (100, 95, 50), "Ring": (100, 95, 50), "Pinky": (100, 95, 50)},
              "thumb": (0, 0, 60)},
        # palm up under the barrel, fingers over its top, thumb along its left side
        "L": {"wrist": (1.68, -1.02, 4.34), "fingers": (-1, 0.1, 0.3), "palm": (0.287, 0, 0.958),
              "elbow": (-0.5575, -0.945, 0.05),
              "curl": {"Index": (50, 50, 30), "Middle": (50, 50, 30), "Ring": (50, 50, 30), "Pinky": (50, 50, 30)},
              "thumb": (-30, 0, 0)},
    },
    "machinegun": {
        "gun": "machinegun",
        "shoulders": (-0.1075, -0.345, -0.43),
        "armScale": 1.5,
        # posed by hand (--save): round the grip under the rear body
        "R": {"wrist": (-0.541, -1.332, -2.638), "fingers": (-0.151, 0.657, 0.738), "palm": (0.419, 0.719, -0.554),
              "elbow": (1.242, -0.472, -0.76),
              "curl": {"Index": (65, 50, 15), "Middle": (90, 90, 40), "Ring": (90, 90, 40), "Pinky": (90, 90, 40)},
              "thumb": (0, 0, 0)},
        # posed by hand: over the top of the front body, fingers curling down its far side
        "L": {"wrist": (1.468, 1.162, -0.742), "fingers": (-0.831, 0.177, 0.528), "palm": (-0.547, -0.079, -0.834),
              "elbow": (-1.674, -0.829, 0.015),
              "curl": {"Index": (35, 40, 20), "Middle": (40, 45, 20), "Ring": (45, 45, 20), "Pinky": (50, 45, 20)},
              "thumb": (0, 2, -6), "thumb2": (12, 1, -4), "thumb3": (27, 1, -2)},
        "bones": {
            "R_Upperarm": {"loc": (0.0057, -0.124, 0.0515), "quat": (0.8778, 0.4582, -0.0981, 0.0994)},
            "R_Forearm": {"loc": (0.0, 0.0, 0.0), "quat": (0.5912, -0.7918, -0.1244, -0.0897)},
            "L_Upperarm": {"loc": (-0.0052, -0.0647, 0.0646), "quat": (0.6813, -0.2021, -0.5477, 0.4416)},
            "L_Forearm": {"loc": (0.0, 0.0, 0.0), "quat": (0.9872, 0.1512, 0.0198, -0.0466)},
        },
    },
    "shotgun": {
        "gun": "shotgun",
        "shoulders": (-0.107, -0.345, -0.43),
        "armScale": 1.5,
        # pistol grip under the rear: hand upright, palm in, the index finger on the trigger
        "R": {"wrist": (-0.45, -1.9, -3.4), "fingers": (-0.008, 0.43, 0.903), "palm": (0.125, 0.896, -0.426),
              "elbow": (1.38, -0.828, -0.006),
              "curl": {"Index": (56, 74, 30), "Middle": (90, 90, 40), "Ring": (90, 90, 40), "Pinky": (90, 90, 40)},
              "thumb": (50, 66, 92), "thumb2": (8, 0, 0), "thumb3": (40, 0, 0)},
        # cupped under the barrel, palm up, fingers along it curling up its sides
        "L": {"wrist": (0.7, -1.0, 0.4), "fingers": (-0.927, 0.325, 0.185), "palm": (0.206, 0.029, 0.978),
              "elbow": (-1.472, -0.912, 0.041),
              "curl": {"Index": (70, 60, 30), "Middle": (75, 65, 30), "Ring": (80, 65, 30), "Pinky": (85, 65, 30)},
              "thumb": (-30, 0, 0), "thumb2": (0, 0, 0), "thumb3": (15, 0, 0)},
        "bones": {
            "R_Upperarm": {"loc": (-0.0985, -0.1432, 0.0622), "quat": (0.8175, 0.4959, 0.2435, -0.1627)},
            "R_Forearm": {"loc": (0.0, 0.0, 0.0), "quat": (0.5677, -0.803, -0.0638, -0.1697)},
            "L_Upperarm": {"loc": (-0.0135, -0.01, 0.0569), "quat": (0.5826, 0.0332, -0.5421, 0.6047)},
            "L_Forearm": {"loc": (0.0, 0.0, 0.0), "quat": (0.9856, -0.1607, 0.0, 0.0533)},
        },
    },
}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"pose": None, "preview": False, "scratch": tempfile.gettempdir(), "save": None, "print": False}
    i = 0
    while i < len(argv):
        if argv[i] == "--pose":
            out["pose"] = argv[i + 1]
            i += 1
        elif argv[i] == "--preview":
            out["preview"] = True
        elif argv[i] == "--print-pose":
            out["print"] = True
        elif argv[i] == "--save":
            out["save"] = argv[i + 1]
            i += 1
        elif argv[i] == "--scratch":
            out["scratch"] = argv[i + 1]
            i += 1
        i += 1
    return out


def eye_to_blender(p):
    # eye space metres -> the rig's world: its eye looks down -Y with +Z up, screen right is -X
    return Vector((-p[0] * K, p[2] * K, p[1] * K))


def gun_to_eye(gun, v):
    yaw, s, r = gun["yaw"], gun["scale"], gun["rest"]
    x = (v[0] * math.cos(yaw) - v[2] * math.sin(yaw)) * s + r[0]
    z = (v[0] * math.sin(yaw) + v[2] * math.cos(yaw)) * s + r[2]
    return (x, v[1] * s + r[1], z)


def gun_dir_to_blender(gun, d):
    a = Vector(gun_to_eye(gun, (0, 0, 0)))
    b = Vector(gun_to_eye(gun, d))
    return (eye_to_blender(b) - eye_to_blender(a)).normalized()


def blender_to_eye(v):
    return (-v.x / K, v.z / K, v.y / K)


def eye_to_gun(gun, p):
    yaw, s, r = gun["yaw"], gun["scale"], gun["rest"]
    x, z = (p[0] - r[0]) / s, (p[2] - r[2]) / s
    return (x * math.cos(yaw) + z * math.sin(yaw), (p[1] - r[1]) / s, -x * math.sin(yaw) + z * math.cos(yaw))


def print_pose(name):
    # a saved file's pose, back into POSES' terms (pose_hand() and pose_rig() in reverse)
    arm = bpy.data.objects["FP Arms Skeleton"]
    gun = dict(GUNS[POSES[name]["gun"]])
    # the file's gun as it sits now (moved, turned about the vertical or resized in Blender), from
    # its vertices against the model's: GUNS holds only a rest, a yaw and a scale
    obj = bpy.data.objects["Gun"]
    with open(os.path.join(EXAMPLE, gun["obj"])) as f:
        model = [Vector(tuple(map(float, line.split()[1:4]))) for line in f if line.startswith("v ")]
    eye = [Vector(blender_to_eye(obj.matrix_world @ v.co)) for v in obj.data.vertices]
    a = min(range(len(model)), key=lambda i: model[i].z)
    b = max(range(len(model)), key=lambda i: model[i].z)
    span, seen = model[b] - model[a], eye[b] - eye[a]
    scale = seen.length / span.length
    yaw = math.atan2(seen.z, seen.x) - math.atan2(span.z, span.x)
    yaw = math.atan2(math.sin(yaw), math.cos(yaw))
    if abs(seen.y - span.y * scale) > 0.002:
        print("[arms] the Gun is tilted or rolled: only its turn about the vertical counts")
    turned = gun_to_eye({"yaw": yaw, "scale": scale, "rest": (0, 0, 0)}, model[0])
    rest = tuple(round(e - t, 3) for e, t in zip(eye[0], turned))
    turn = yaw - gun["yaw"]
    if max(abs(r - g) for r, g in zip(rest, gun["rest"])) > 0.0005 or abs(math.atan2(math.sin(turn), math.cos(turn))) > 0.001 or abs(scale - gun["scale"]) > 0.0005:
        gun.update({"rest": rest, "yaw": yaw, "scale": round(scale, 4)})
        print("[arms] the Gun was moved: set it in GUNS and Weapons.bs")
        print('[arms]   GUNS:        "scale": %s, "rest": %s, "yaw": math.pi - %s' % (round(scale, 4), rest, round(math.atan2(math.sin(math.pi - yaw), math.cos(math.pi - yaw)), 4)))
        print("[arms]   Weapons.bs:  scale: %s, restX: %s, restY: %s, restZ: %s, yaw: %s" % (round(scale, 4), rest[0], rest[1], rest[2], round(yaw % (2 * math.pi), 4)))
    r3 = lambda t: tuple(round(c, 3) for c in t)
    r4 = lambda t: tuple(round(c, 4) for c in t)
    degrees = lambda e: tuple(round(math.degrees(a)) for a in e)
    origin = Vector(eye_to_gun(gun, blender_to_eye(Vector())))
    to_gun = lambda d: r3((Vector(eye_to_gun(gun, blender_to_eye(d))) - origin).normalized())
    lines = ['    "%s": {' % name, '        "gun": "%s",' % POSES[name]["gun"],
             '        "shoulders": %s,' % (r3(blender_to_eye(arm.location)),),
             '        "armScale": %s,' % round(arm.scale[0] / RIG_SCALE, 3)]
    for side in ("R", "L"):
        ik = arm.matrix_world @ arm.pose.bones[side + "_IK"].matrix
        rotation = ik.to_3x3().normalized()
        pole = (arm.matrix_world @ arm.pose.bones[side + "_Pole"].matrix).translation
        bone = lambda n: arm.pose.bones["%s_%s" % (side, n)]
        curl = ", ".join('"%s": %s' % (f, tuple(round(math.degrees(bone("%s%d" % (f, j)).rotation_euler.x)) for j in (1, 2, 3)))
                         for f in ("Index", "Middle", "Ring", "Pinky"))
        lines += ['        "%s": {"wrist": %s, "fingers": %s, "palm": %s,' % (side, r3(eye_to_gun(gun, blender_to_eye(ik.translation))), to_gun(rotation.col[1]), to_gun(-rotation.col[2])),
                  '              "elbow": %s,' % (r3(blender_to_eye(pole)),),
                  '              "curl": {%s},' % curl,
                  '              "thumb": %s, "thumb2": %s, "thumb3": %s},' % (degrees(bone("Thumb1").rotation_euler), degrees(bone("Thumb2").rotation_euler), degrees(bone("Thumb3").rotation_euler))]
    lines.append('        "bones": {')
    for n in ARM_BONES:
        loc, quat, _ = arm.pose.bones[n].matrix_basis.decompose()
        lines.append('            "%s": {"loc": %s, "quat": %s},' % (n, r4(loc), r4(quat)))
    lines += ['        },', '    },']
    print("\n".join(lines))
    tips = [eye_to_gun(gun, blender_to_eye(o.matrix_world.translation)) for o in sorted(bpy.data.objects, key=lambda o: o.name) if o.name.startswith("Muzzle")]
    if tips:
        print("[arms] muzzles (GUNS and Weapons.bs): [%s]" % ", ".join("[%s]" % ", ".join(str(round(c, 3) + 0.0) for c in tip) for tip in tips))


def load_gun(gun):
    vs, vts, fs = [], [], []
    with open(os.path.join(EXAMPLE, gun["obj"])) as f:
        for line in f:
            p = line.split()
            if not p:
                continue
            if p[0] == "v":
                vs.append(tuple(map(float, p[1:4])))
            elif p[0] == "vt":
                vts.append(tuple(map(float, p[1:3])))
            elif p[0] == "f":
                fs.append([tuple(int(x) if x else 0 for x in c.split("/")) for c in p[1:]])
    me = bpy.data.meshes.new("gun")
    me.from_pydata([eye_to_blender(gun_to_eye(gun, v)) for v in vs], [], [[c[0] - 1 for c in f] for f in fs])
    uv = me.uv_layers.new()
    for f, poly in zip(fs, me.polygons):
        for c, li in zip(f, poly.loop_indices):
            uv.data[li].uv = vts[c[1] - 1]
    mat = bpy.data.materials.new("gun")
    tree = mat.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(EXAMPLE, gun["texture"]))
    tex.interpolation = "Closest"
    tree.links.new(tex.outputs[0], tree.nodes["Principled BSDF"].inputs["Base Color"])
    me.materials.append(mat)
    obj = bpy.data.objects.new("Gun", me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def freeze_pose(arm):
    # the file's pose comes from an action; keep it as plain pose values so ours can change it
    bpy.context.view_layer.update()
    basis = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = basis[pb.name]
    bpy.context.view_layer.update()


def set_world(arm, name, location, rotation=None):
    pb = arm.pose.bones[name]
    world = arm.matrix_world @ pb.matrix
    if rotation is None:
        rotation = world.to_3x3().normalized()
    scale = Matrix.Diagonal(world.to_scale()).to_4x4()
    pb.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(location) @ rotation.to_4x4() @ scale)
    bpy.context.view_layer.update()


def pose_hand(arm, gun, side, hand):
    # hand bones: +Y wrist to fingers; the fingers curl toward +X (right hand) or -X (left), so
    # "palm" (-Z here) is the index and thumb side (see POSES)
    y = gun_dir_to_blender(gun, hand["fingers"])
    z = -gun_dir_to_blender(gun, hand["palm"])
    z = (z - y * z.dot(y)).normalized()
    x = y.cross(z)
    rotation = Matrix((x, y, z)).transposed()
    set_world(arm, side + "_Pole", eye_to_blender(hand["elbow"]))
    set_world(arm, side + "_IK", eye_to_blender(gun_to_eye(gun, hand["wrist"])), rotation)
    for finger, angles in hand["curl"].items():
        for joint, degrees in enumerate(angles, 1):
            pb = arm.pose.bones["%s_%s%d" % (side, finger, joint)]
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (math.radians(degrees), 0, 0)
    thumb = arm.pose.bones[side + "_Thumb1"]
    thumb.rotation_mode = "XYZ"
    thumb.rotation_euler = tuple(math.radians(a) for a in hand["thumb"])
    for joint in (2, 3):
        if "thumb%d" % joint in hand:
            pb = arm.pose.bones["%s_Thumb%d" % (side, joint)]
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = tuple(math.radians(a) for a in hand["thumb%d" % joint])
    bpy.context.view_layer.update()


def low_poly(arm, textures=True):
    for obj in arm.children:
        if obj.type != "MESH" or "decimate" in obj.modifiers:
            continue
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = DECIMATE
        # before the armature, so the cut mesh still bends with it
        obj.modifiers.move(obj.modifiers.find(mod.name), 0)
        for poly in obj.data.polygons:
            poly.use_smooth = False
    if not textures:
        return
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        for node in list(mat.node_tree.nodes):
            if node.type == "TEX_IMAGE" and node.image:
                node.interpolation = "Closest"
            if node.type == "NORMAL_MAP":
                mat.node_tree.nodes.remove(node)
    for image in bpy.data.images:
        if image.size[0] > TEXTURE_SIZE:
            image.scale(TEXTURE_SIZE, TEXTURE_SIZE)


def setup_scene():
    sc = bpy.context.scene
    for name in ["Parallax", "Circle", "Cube", "Sphere"]:
        if name in bpy.data.objects:
            bpy.data.objects[name].hide_render = True
    cam = bpy.data.objects["Camera"]
    cam.constraints.clear()
    # looking down -Y, +Z up
    cam.matrix_world = Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.radians(90), 4, "X")
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.angle = math.radians(FOV_DEGREES)
    cam.data.clip_start = 0.5
    sc.camera = cam
    # even light from above and behind the eye, plus some from all round: the game tints it by
    # the light where the eye is
    key_obj = bpy.data.objects.get("key")
    if key_obj is None:
        key_obj = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
        sc.collection.objects.link(key_obj)
    key_obj.data.energy = 2.5
    key_obj.rotation_euler = (math.radians(35), 0, math.radians(170))
    world = sc.world or bpy.data.worlds.new("world")
    sc.world = world
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = CANVAS
    sc.render.resolution_percentage = int(RENDER_SCALE * 100)
    sc.render.filter_size = 1.5
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"


def crop(path):
    image = bpy.data.images.load(path)
    w, h = image.size
    px = list(image.pixels)
    left, top, right, bottom = w, h, -1, -1
    for row in range(h):
        base = row * w * 4
        for col in range(w):
            if px[base + col * 4 + 3] > 0.004:
                # pixel rows run bottom up
                y = h - 1 - row
                left, right = min(left, col), max(right, col)
                top, bottom = min(top, y), max(bottom, y)
    return left, top, right - left + 1, bottom - top + 1


def add_muzzles(gun_obj, gun):
    # an Empty at each muzzle, on the gun so they move with it
    for i, tip in enumerate(gun["muzzles"]):
        empty = bpy.data.objects.new("Muzzle" if i == 0 else "Muzzle.%03d" % i, None)
        empty.empty_display_type = "SPHERE"
        empty.empty_display_size = 0.015 * K
        bpy.context.scene.collection.objects.link(empty)
        empty.parent = gun_obj
        # after parenting: the gun may have been moved by hand
        empty.matrix_world = Matrix.Translation(eye_to_blender(gun_to_eye(gun, tip)))


def pose_rig(name):
    pose = POSES[name]
    arm = bpy.data.objects["FP Arms Skeleton"]
    arm.location = eye_to_blender(pose["shoulders"])
    arm.scale = (RIG_SCALE * pose.get("armScale", 1),) * 3
    bpy.context.view_layer.update()
    gun = load_gun(GUNS[pose["gun"]])
    # the arm bones' own moves and turns, which the IK starts from (else the rig's rest)
    bones = pose.get("bones", {})
    for bone in ARM_BONES:
        pb = arm.pose.bones[bone]
        if bone in bones:
            pb.matrix_basis = Matrix.Translation(bones[bone]["loc"]) @ Quaternion(bones[bone]["quat"]).to_matrix().to_4x4()
        else:
            pb.matrix_basis = Matrix.Identity(4)
    for side in ("R", "L"):
        pose_hand(arm, GUNS[pose["gun"]], side, pose[side])
    return gun


def render(name, gun, preview, scratch):
    gun_def = GUNS[POSES[name]["gun"]]
    sc = bpy.context.scene
    if preview:
        sc.render.film_transparent = False
        if os.environ.get("ARMS_COLOUR") == "1":
            # which hand is which: left blue, right red
            for obj_name, colour in (("L_Arm", (0.1, 0.2, 0.9, 1)), ("R_Arm", (0.9, 0.15, 0.1, 1))):
                plain = bpy.data.materials.new(obj_name)
                plain.diffuse_color = colour
                plain.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = colour
                bpy.data.objects[obj_name].data.materials[0] = plain
        sc.render.filepath = os.path.join(scratch, name + "_preview.png")
        bpy.ops.render.render(write_still=True)
        # and from the right, level with the gun, to see the grip
        eye = sc.camera
        side = bpy.data.objects.new("side", bpy.data.cameras.new("side"))
        sc.collection.objects.link(side)
        side.data.type = "ORTHO"
        side.data.ortho_scale = 0.8 * K
        centre = eye_to_blender(gun_def["rest"])
        side.location = centre + Vector((-30, 0, 0))
        side.rotation_euler = (math.radians(90), 0, math.radians(-90))
        sc.camera = side
        sc.render.filepath = os.path.join(scratch, name + "_side.png")
        bpy.ops.render.render(write_still=True)
        sc.camera = eye
        print("[arms] preview", sc.render.filepath)
        return None
    gun.is_holdout = True
    full = os.path.join(scratch, name + "_full.png")
    sc.render.filepath = full
    bpy.ops.render.render(write_still=True)
    left, top, width, height = crop(full)
    out = os.path.join(EXAMPLE, "src", "images", "arms_%s.webp" % name)
    js = (
        "const {readRgba, writeWebp} = require(process.argv[1]);"
        "(async () => { const [src, dst, l, t, w, h] = process.argv.slice(2);"
        "const img = await readRgba(src); const out = Buffer.alloc(w * h * 4);"
        "for (let y = 0; y < h; y++) img.data.copy(out, y * w * 4, ((+t + y) * img.width + +l) * 4, ((+t + y) * img.width + +l + +w) * 4);"
        "await writeWebp(out, +w, +h, dst); })();"
    )
    subprocess.run(["node", "-e", js, os.path.join(REPO, "scripts", "webp.js"), full, out,
                    str(left), str(top), str(width), str(height)], check=True, cwd=REPO)
    print("[arms]", name, out, left, top, width, height)
    # the box in canvas pixels; the game stretches the image to fill it
    return {"left": round(left / RENDER_SCALE), "top": round(top / RENDER_SCALE),
            "width": round(width / RENDER_SCALE), "height": round(height / RENDER_SCALE)}


def main():
    opts = args()
    arm = bpy.data.objects["FP Arms Skeleton"]
    sc = bpy.context.scene
    saved = sc.get("arms_pose")
    if opts["save"]:
        name = opts["pose"] or "shotgun"
        freeze_pose(arm)
        gun = pose_rig(name)
        add_muzzles(gun, GUNS[POSES[name]["gun"]])
        # cut down but full textures, to see the shape while keeping the detail to pose by
        low_poly(arm, textures=False)
        setup_scene()
        sc["arms_pose"] = name
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(opts["save"]), copy=True)
        print("[arms] saved", name, "to", opts["save"])
        return
    boxes = {}
    if opts["print"]:
        if not saved:
            print("[arms] --print-pose needs a file saved with --save")
        else:
            print_pose(saved)
        return
    if saved:
        # a file saved with --save, posed by hand: render it as it is
        low_poly(arm)
        setup_scene()
        box = render(saved, bpy.data.objects["Gun"], opts["preview"], opts["scratch"])
        if box:
            boxes[saved] = box
    else:
        freeze_pose(arm)
        low_poly(arm)
        setup_scene()
        for name in [opts["pose"]] if opts["pose"] else list(POSES):
            gun = pose_rig(name)
            box = render(name, gun, opts["preview"], opts["scratch"])
            # the next pose holds its own
            bpy.data.objects.remove(gun)
            if box:
                boxes[name] = box
    if boxes:
        path = os.path.join(EXAMPLE, "src", "images", "arms.json")
        data = {}
        if os.path.exists(path):
            with open(path) as f:
                data = json.load(f)
        data.update(boxes)
        with open(path, "w") as f:
            json.dump(data, f, indent=2, sort_keys=True)
            f.write("\n")


# a driver can exec this file with ARMS_LIBRARY=1 for its functions alone
if os.environ.get("ARMS_LIBRARY") != "1":
    main()
