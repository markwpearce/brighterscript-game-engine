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
# --preview renders the gun in too, unclipped, to <pose>_preview.png in the scratch dir. The
# arms are cut down (DECIMATE) and flat shaded with a 256 px texture, like the gun. Each image is
# cropped to its pixels; the crop's box (canvas pixels, 1280x720) goes in src/images/arms.json.
import bpy, bmesh, json, math, os, subprocess, sys, tempfile
from mathutils import Matrix, Vector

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
# its model, scale, offset and yaw (a model with rotation.y r faces (-sin r, 0, cos r)).
GUNS = {
    "pistol": {"obj": "src/models/pistol.obj", "texture": "src/models/pistol.webp", "scale": 0.115,
               "rest": (0.22, -0.16, -0.85), "yaw": math.pi - 0.2},
    "shotgun": {"obj": "src/models/shotgun.obj", "texture": "src/models/shotgun.webp", "scale": 0.093,
                "rest": (0.215, -0.21, -0.85), "yaw": math.pi - 0.06},
    # turned in toward the crosshair so their sides show: straight on, each reads as a box
    "rifle": {"obj": "src/models/rifle.obj", "texture": "src/models/rifle.webp", "scale": 0.07,
              "rest": (0.3, -0.25, -1.05), "yaw": math.pi - 0.4},
    "machinegun": {"obj": "src/models/machinegun.obj", "texture": "src/models/machinegun.webp", "scale": 0.12,
                   "rest": (0.25, -0.24, -1.05), "yaw": math.pi - 0.3},
}

# The rig file's own scale (Blender units per rig unit)
RIG_SCALE = 32.0

# A pose: the gun it holds; where the shoulders sit (metres, eye space; the rig's are level with
# the eye) and the arms' size (armScale, against K); and each hand: where its wrist goes, which way its fingers point and its "palm"
# (all in the gun model's own space, so the hands move with the gun), where its elbow points
# (eye space), and how far each finger curls at each joint (degrees; thumb: x, y, z turns).
# "palm" is really the side the index and thumb face: this rig's fingers curl across it, so to
# curl them toward direction P give fingers x P for the right hand and P x fingers for the left.
# Each pose's name is its gun's (Weapons.bs looks the arms up by it).
POSES = {
    "pistol": {
        "gun": "pistol",
        "shoulders": (0.02, -0.3, -0.15),
        "armScale": 1.3,
        # two-handed: right hand round the grip, index through the trigger slot, thumb up the left side
        "R": {"wrist": (-0.4, -0.66, -1.38), "fingers": (0, -0.05, 1), "palm": (0, 1, 0.05),
              "elbow": (0.5, -1.0, 0.3),
              "curl": {"Index": (40, 45, 10), "Middle": (90, 90, 40), "Ring": (90, 90, 40), "Pinky": (90, 90, 40)},
              "thumb": (0, 0, -35)},
        # left hand under it, fingers round the front over the right's, thumb forward along the frame
        "L": {"wrist": (0.835, -1.057, -1.069), "fingers": (-0.5, 0.1, 1), "palm": (0.04, 1, -0.08),
              "elbow": (-0.5, -1.0, 0.3),
              "curl": {"Index": (80, 80, 30), "Middle": (80, 80, 30), "Ring": (80, 80, 30), "Pinky": (80, 80, 30)},
              "thumb": (0, 0, -45)},
    },
    "rifle": {
        "gun": "rifle",
        # lower, so the left upper arm runs off the bottom edge rather than ending in view
        "shoulders": (-0.1075, -0.6, -0.6),
        "armScale": 1.7,
        # on the grip fin under the rear body, index round its front edge, a fist below it
        "R": {"wrist": (-0.4, -2.05, -3.4), "fingers": (0, 0.5, 1), "palm": (0, 0.894, -0.447),
              "elbow": (1.2425, -1.245, 0.2),
              "curl": {"Index": (60, 55, 20), "Middle": (100, 95, 50), "Ring": (100, 95, 50), "Pinky": (100, 95, 50)},
              "thumb": (0, 0, 60)},
        # palm up under the barrel, fingers over its top, thumb along its left side
        "L": {"wrist": (1.4, -0.85, 3.1), "fingers": (-1, 0.1, 0.3), "palm": (0.287, 0, 0.958),
              "elbow": (-0.5575, -0.945, 0.05),
              "curl": {"Index": (50, 50, 30), "Middle": (50, 50, 30), "Ring": (50, 50, 30), "Pinky": (50, 50, 30)},
              "thumb": (-30, 0, 0)},
    },
    "machinegun": {
        "gun": "machinegun",
        "shoulders": (-0.1075, -0.345, -0.55),
        "armScale": 1.5,
        # fist round the small fin under the rear, index side up, thumb over the curled fingers
        "R": {"wrist": (-0.56, -1.22, -2.14), "fingers": (0.1, 0.15, 1), "palm": (0, 1, -0.15),
              "elbow": (1.2425, -1.245, 0.2),
              "curl": {"Index": (55, 45, 15), "Middle": (90, 90, 40), "Ring": (90, 90, 40), "Pinky": (90, 90, 40)},
              "thumb": (40, -20, 0)},
        # flat on the outer side of the left prong housing, fingers curled over its top edge
        "L": {"wrist": (1.95, -0.85, 0.0), "fingers": (-0.1, 1, 0.35), "palm": (0, 0.35, -1),
              "elbow": (-1.0, -1.2, 0.0),
              "curl": {"Index": (60, 50, 20), "Middle": (60, 50, 20), "Ring": (60, 50, 20), "Pinky": (60, 50, 20)},
              "thumb": (-20, -20, 0)},
    },
    "shotgun": {
        "gun": "shotgun",
        "shoulders": (-0.1075, -0.345, -0.43),
        "armScale": 1.5,
        # pistol grip under the rear: hand upright, palm in, the index finger looser on the trigger
        "R": {"wrist": (-0.45, -1.9, -3.4), "fingers": (0, 1, 0.35), "palm": (1, 0, 0),
              "elbow": (1.2425, -1.245, 0.2),
              "curl": {"Index": (65, 50, 15), "Middle": (90, 90, 40), "Ring": (90, 90, 40), "Pinky": (90, 90, 40)},
              "thumb": (0, 0, 0)},
        # cupped under the barrel, palm up, fingers along it curling up its sides
        "L": {"wrist": (0.15, -0.95, 0.3), "fingers": (-0.25, 0.15, 1), "palm": (0, 1, 0),
              "elbow": (-0.5575, -0.945, 0.05),
              "curl": {"Index": (60, 55, 25), "Middle": (65, 60, 25), "Ring": (70, 60, 25), "Pinky": (75, 60, 25)},
              "thumb": (0, 0, 30)},
    },
}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"pose": None, "preview": False, "scratch": tempfile.gettempdir(), "save": None}
    i = 0
    while i < len(argv):
        if argv[i] == "--pose":
            out["pose"] = argv[i + 1]
            i += 1
        elif argv[i] == "--preview":
            out["preview"] = True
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


def pose_rig(name):
    pose = POSES[name]
    arm = bpy.data.objects["FP Arms Skeleton"]
    arm.location = eye_to_blender(pose["shoulders"])
    arm.scale = (RIG_SCALE * pose.get("armScale", 1),) * 3
    bpy.context.view_layer.update()
    gun = load_gun(GUNS[pose["gun"]])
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
        # cut down but full textures, to see the shape while keeping the detail to pose by
        low_poly(arm, textures=False)
        setup_scene()
        sc["arms_pose"] = name
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(opts["save"]), copy=True)
        print("[arms] saved", name, "to", opts["save"])
        return
    boxes = {}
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
