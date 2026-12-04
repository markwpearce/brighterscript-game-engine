# firstPerson spaceship shooter: implementation plan (#477)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable first-person spaceship shooter slice, `examples/firstPerson`, on
`BGE.DrawableRoomLevel`, plus the four engine pieces it needs.

**Architecture:** Five PRs, one per issue. Parts A–D are engine work, independent of each
other, each on its own branch off `main`. Part E (the example) branches off `main` once A–D have
merged. Movement and collision stay in game code (room-levels non-goal). The level is JSON; the
engine reads only its rooms.

**Tech Stack:** BrighterScript (bsc 1.0 alpha), Rooibos tests (`*.spec.bs`), ROPM, brs-engine
simulator, Roku Ultra (.102) and Express (.118).

**Spec:** `specs/2026-12-04-first-person-shooter-design.md` (also
`specs/2026-11-08-room-levels-design.md`).

## Global Constraints

- Everything in `CLAUDE.md`: real types, explicit `import`s, no single-line `if`, no `??` or
  object `=` in per-frame code, no `continue for` after an inner loop.
- `npm run check` after every engine change; `npm run check:all` before the example PR.
- 32 world units per metre.
- ≥30 fps **average** on the Ultra at Medium over a walk through the ship (dips on stairs OK).
  If missed: fix engine issues (own issue/PR) *and* make in-game savings.
- HD device: no texture-memory exhaustion, no dropped draws (~13,000 draws/frame limit).
- Zip < 7 MB (`npm run check:zip-size`); every new asset credited (`npm run check:credits`).
- Title-safe UI: ≥10% in from every canvas edge.
- One branch + PR per issue; never commit or push to `main`. Commit trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Docs updated with the code (`docs/*.md` guides, `.claude/rules/*.md` where they describe the
  subsystem).
- Example runtime code is verified by running it (simulator, then the Ultra), never by
  `check` alone.

## Review Focus

1. **A gamepad with no right stick input yet** (simulator before `multi_controllers` data
   arrives, a browser page with no gamepad): controls must fall back to DOOM-style remote
   (up/down walk, left/right turn), not freeze. Test in Task B1.
2. **A JSON outline listed counter-clockwise or with a repeated closing point**: loads (the
   level already reverses counter-clockwise outlines); a duplicate last point is dropped, not
   treated as a zero-length edge. Test in Task C1.
3. **The eye exactly on a shared edge or in a doorway** (`findRoom` returns -1): movement keeps
   the last room and never snaps the floor to 0. Handled in Task E3's movement (verified on
   device in E3's checklist).
4. **A view-layer model when the main camera has a level wall right in front of it**: the gun
   still draws, whole. Test in Task D1.
5. **The launch pad bigger than the draw distance at Low quality**: its floor still draws
   (#897). Test in Task A1.

---

## Part A: #897, big rooms past the draw distance lose their floor

Branch `fix/897-room-past-draw-distance`. Read the issue body (repro numbers are there).

### Task A1: clip room parts at the draw distance instead of dropping them

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomsView.bs` (`cullRoom()`, the
  `af >= drawDistance and bf >= drawDistance` test, ~line 487)
- Test: `src/source/engine/renderer/RendererRoomLevel.spec.bs`

**Interfaces:** none new.

- [ ] **Step 1: Write the failing tests** in `RendererRoomLevel.spec.bs`, using its existing
  setup (1280x720, 90° FOV, `maxDrawDistance` 2000, default quality → draw distance 900):
  - `@it("draws the floor of a room larger than the draw distance")`: eye (0, 50, 0), one room
    `room(-1000, 100, 2000, 1000, 0, 400)`; assert the pixel at (640, 600) is not the clear
    colour and the pixel at (640, 120) is not the clear colour.
  - `@it("draws the middle of a room whose far wall is past the draw distance")`: eye
    (400, 50, -50), `room(0, 0, 800, 1000, 0, 200)`; assert (640, 600) and (640, 360 + 40)
    are not the clear colour.
- [ ] **Step 2: Run** `npm run check` (tag the two `@only` while iterating). Expected: both
  FAIL (pixels are the clear colour).
- [ ] **Step 3: Implement.** In `cullRoom()`, a part with one end inside `drawDistance` is kept
  and its far end clipped to `drawDistance` (same interpolation as the near cut, `cutFar`);
  a part wholly past it still drops, but each ray the room leaves open still records its floor
  and ceiling slices out to `drawDistance`. Keep the per-part statement count flat (hot loop,
  see `.claude/rules/renderer.md`).
- [ ] **Step 4: Run** `npm run check`. Expected: PASS, no other room/walls spec changes.
- [ ] **Step 5: Measure** `rendererTest` `room-level` tour on the simulator before/after
  (`ROOMS` lines); no regression > 2%.
- [ ] **Step 6: Commit, open PR** "Room levels: rooms past the draw distance keep their floor",
  `Fixes #897`.

---

## Part B: two-stick FPS controls (new issue)

File the issue first: "Controls: a standard two-stick first-person scheme" (left stick move,
right stick look, triggers, remote DOOM fallback; browser page L2/R2 aliases). Branch
`feature/<n>-first-person-controls`.

### Task B1: `BGE.FirstPersonControls`

**Files:**
- Create: `src/source/engine/controllers/FirstPersonControls.bs`
- Test: `src/source/engine/controllers/FirstPersonControls.spec.bs`
- Modify: `src/source/controller-web/index.html` (`GAMEPAD_STANDARD_ALIASES`)
- Modify: `docs/controller-input.md` (new section "First-person controls")

**Interfaces:**
- Consumes: `BGE.Controller.ControlMap` (`bindAction`, `bindAxis`, `getAxis`, `getRawAxis`,
  `isActionHeld`), `BGE.Camera3d` (`position`, `setTarget`).
- Produces:
  ```
  interface FirstPersonControlsOptions
    optional moveAxis as string        ' default "move" (stick "1")
    optional lookAxis as string        ' default "look" (stick "2")
    optional walkSpeed as float        ' units/s, default 160 (5 m/s)
    optional strafeSpeed as float      ' default 140
    optional turnSpeed as float        ' rad/s at full stick or held d-pad, default 2.6
    optional pitchSpeed as float       ' rad/s at full stick, default 1.6
    optional deadZone as float         ' default 0.15
    optional lookExponent as float     ' response curve, default 1.6
    optional minPitch as float         ' radians, default -0.61 (35° down)
    optional maxPitch as float         ' default 0.26 (15° up)
    optional invertLook as boolean
  end interface
  class FirstPersonControls
    yaw as float        ' radians; 0 faces -z, positive turns toward -x (as RoomLevelTest)
    pitch as float      ' radians; positive looks up
    sub new(controls as BGE.Controller.ControlMap, options = {} as BGE.FirstPersonControlsOptions)
    sub bindDefaults()  ' binds move/look axes and actions "fire", "alt", "reload", "menu"
    sub update(dt as float)                 ' reads axes; updates yaw/pitch and wanted move
    function getWantedMove() as BGE.Math.Vector   ' world-space x/z delta this frame, y = 0
    function isDualStick() as boolean       ' true while the look stick has raw data
    sub applyToCamera(camera as BGE.Camera3d, eye as BGE.Math.Vector)
  end class
  ```
  `bindDefaults()` actions: `fire` remote `["OK", "r2"]` / controller `"r2"`; `alt` `"l2"`/
  `"l2"`; `reload` remote `["x", "replay"]` / controller `"x"`; `menu` remote `"options"` /
  controller `"back"`. Remote Back is left for the game (`isRemoteBack()`).

- [ ] **Step 1: Write the failing tests** (fake `ControlMap` axes via its existing test
  helpers in `ControlMap.spec.bs`):
  - dual stick: move (0, -1) for 1 s with yaw 0 → `getWantedMove()` ≈ (0, 0, -160);
    move (1, 0) → (+140, 0, 0); after yaw = π/2, move (0, -1) → (-160, 0, 0).
  - look (1, 0) full for 0.5 s → yaw changed by -1.3 (turns right); look inside dead zone
    0.1 → yaw unchanged.
  - pitch clamps: look (0, -1) for 5 s → pitch = 0.26; (0, 1) for 5 s → pitch = -0.61;
    `invertLook` flips sign.
  - **remote fallback (Review Focus 1):** no raw look data, move axis (0, -1) (d-pad up) →
    wanted move forward; move axis (1, 0) (d-pad right) → yaw decreases by `turnSpeed*dt`,
    wanted move zero, pitch stays 0.
  - `applyToCamera`: yaw 0, pitch 0, eye (0, 50, 0) → camera target (0, 50, -1).
- [ ] **Step 2: Run** `npm run check` (tests `@only`). Expected: FAIL (class missing).
- [ ] **Step 3: Implement** in `FirstPersonControls.bs`. Dead zone is radial, rescaled so
  output starts at 0 at the zone edge; curve is `sign * mag^lookExponent`. Regime decision
  per frame from `getRawAxis(lookAxis)` as `FreeFlyCameraController` does. No `??`.
- [ ] **Step 4: Browser page aliases.** Add `"6": "l2", "7": "r2", "10": "l3", "11": "r3"` to
  `GAMEPAD_STANDARD_ALIASES`; update the comment above it.
- [ ] **Step 5: Run** `npm run check`. Expected: PASS.
- [ ] **Step 6: Docs.** `docs/controller-input.md`: a "First-person controls" section leading
  with a code example (`new BGE.FirstPersonControls(game.controls)`, `bindDefaults()`, per-frame
  `update` → `getWantedMove` → game collision → `applyToCamera`), the button table (both
  paths), and the remote fallback. Mention L2/R2/L3/R3 in "Mapping input".
- [ ] **Step 7: Manual check** on the simulator with a gamepad (`multi_controllers=1`) in
  `rendererTest` `room-level` manual mode, or defer to E3 if no host is handy; say which.
- [ ] **Step 8: Commit, PR**, `Closes #<n>`.

---

## Part C: room level data from JSON (new issue)

Issue: "Room levels: load rooms from plain JSON data". Branch `feature/<n>-room-level-json`.

### Task C1: `BGE.roomsFromData()`

**Files:**
- Create: `src/source/engine/renderer/rooms/RoomLevelData.bs` (separate file: bsc
  self-reference bug)
- Test: `src/source/engine/renderer/rooms/RoomLevelData.spec.bs`
- Modify: `docs/drawables-and-scene-objects.md` (Room levels section: "Rooms from JSON")

**Interfaces:**
- Produces:
  ```
  ' data: ParseJson() result. Returns [] and fills errors on bad data.
  function roomsFromData(data as roAssociativeArray, errors as string[], textureNames = invalid as dynamic) as BGE.Room[]
  ```
  Format (exact):
  ```json
  {
    "unitsPerMetre": 32,
    "defaults": { "wallTexture": "panels", "floorTexture": "tiles", "ceilingTexture": "lights",
                  "wallTileWidth": 2, "wallTileHeight": 2.5, "floorTileSize": 2, "ceilingTileSize": 2 },
    "rooms": [
      { "name": "hall1", "outline": [[0,0],[6,0],[6,-4],[0,-4]], "floor": 0, "ceiling": 3,
        "sky": false, "edges": [ { "index": 1, "solid": true },
                                 { "index": 2, "openingBottom": 1, "openingTop": 2.2 } ] }
    ]
  }
  ```
  Positions, heights and tile sizes are in metres and multiplied by `unitsPerMetre` (default
  1). `defaults` fill fields a room leaves out. `edges` become the `Room.edges` array by index.
  Other top-level keys are ignored (the game's own data: spawns, lights).

- [ ] **Step 1: Write the failing tests:**
  - a two-room file → 2 rooms; outline points scaled (6 m → 192); floor/ceiling scaled;
    defaults applied; a room's own `wallTexture` overrides the default; `edges[1].solid`
    true, `edges[2].openingTop` = 70.4.
  - `outline` as `{x, z}` objects loads the same as pairs.
  - **(Review Focus 2)** counter-clockwise outline loads with no error;
    `[[0,0],[6,0],[6,-4],[0,-4],[0,0]]` → 4 points.
  - errors (each → `[]` and one message naming the room by name or index): fewer than 3
    points; non-convex outline; `ceiling <= floor`; missing `rooms`; texture name not in
    `textureNames` when given.
  - the result feeds `new BGE.RoomLevel(rooms)` and `findRoom` finds a point in each room.
- [ ] **Step 2: Run** `npm run check` (`@only`). Expected: FAIL.
- [ ] **Step 3: Implement** `roomsFromData` (convexity: all cross products of consecutive
  edges share a sign, collinear allowed).
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Docs** section with the format above and a load example
  (`ReadAsciiFile` → `ParseJson` → `roomsFromData` → `DrawableRoomLevel`).
- [ ] **Step 6: Commit, PR**, `Closes #<n>`.

---

## Part D: screen-space view layer (new issue)

Issue: "Renderer: a screen-space layer for view models (a held gun, a hand)". Branch
`feature/<n>-view-layer`.

### Task D1: `BGE.ViewLayer`

**Files:**
- Create: `src/source/engine/renderer/ViewLayer.bs`
- Modify: `src/source/engine/Game.bs` (create lazily, render after the game renderer and
  before the UI renderer each frame; find the frame's render calls)
- Test: `src/source/engine/renderer/ViewLayer.spec.bs`
- Modify: `docs/drawables-and-scene-objects.md` ("View layer" section), `.claude/rules/renderer.md`
  (one bullet)

**Interfaces:**
- Produces:
  ```
  class ViewLayer
    renderer as BGE.Renderer       ' its own renderer on the game canvas, own Camera3d at the origin
    sub new(game as BGE.Game)
    sub add(drawable as BGE.Drawable)      ' positioned in camera space: +x right, +y up, -z ahead
    sub remove(drawable as BGE.Drawable)
    sub syncFrom(camera as BGE.Camera3d)   ' copies FOV/projection each frame (no position)
    lightsFollowWorld as boolean = true    ' light view models with the world's lights, moved into camera space
  end class
  ' on Game:
  function getViewLayer() as BGE.ViewLayer
  ```
  The layer's renderer has no walls, rooms, fog or draw-distance fade; objects are never
  hidden by the world. Whether models render live or cache to a bitmap while their pose holds
  is decided by measurement (the renderer's draw replay may already cover it; check before
  adding anything).

- [ ] **Step 1: Write the failing tests:**
  - **(Review Focus 4)** a game with a room level whose wall is 10 units in front of the main
    camera, and a red box model in the view layer at (20, -20, -60): the box's projected centre
    pixel is red.
  - moving/turning the main camera does not move the view-layer box on screen (same pixel
    before and after).
  - FOV change on the main camera changes the box's on-screen size after `syncFrom`.
  - with `lightsFollowWorld` and one point light, an `isShaded` box is lit (pixel brighter
    than with no lights).
- [ ] **Step 2: Run** `npm run check` (`@only`). Expected: FAIL.
- [ ] **Step 3: Implement** `ViewLayer` and the `Game` hook. Zero cost when never created.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Measure** on the simulator: a 100-face textured model in the layer, ms per
  frame still vs. moving camera (stage timings). Note the numbers in the PR.
- [ ] **Step 6: Docs, commit, PR**, `Closes #<n>`.

---

## Part E: `examples/firstPerson` (#477)

Branch `feature/477-first-person` (already holds the spec and this plan; rebase on `main`
after A–D merge). Scaffold with `npm run create-example -- firstPerson "First Person"`. It's a
game: keep the engine splash (`game.applyLaunchSplash`). Add to `.vscode/settings.json`
projects only if under 10 entries.

Ship layout (metres; builder may adjust, keep the sense):

- **Deck 1 (floor 0, ceiling 3):** airlock/launch bay entrance → **cargo bay** (12×10, ceiling
  7, two decks tall) with the bay door (6 m wide opening, floor 0 to 5) onto the **launch pad**
  (`sky: true`, 20×14, wall height 1 = a railing edge, floor 0); **engine room** (10×8,
  ceiling 6, grate textures) off a **lower hall**.
- **Stairwell 1** (stepped rooms, 0 → 3.5) from the lower hall.
- **Deck 2 (floor 3.5, ceiling 6.5):** **upper hall**, **crew quarters** (bunk room + mess, a
  door each), **med bay**.
- **Stairwell 2** (3.5 → 7).
- **Deck 3 (floor 7, ceiling 10):** short hall → **bridge** (10×8, a wide window opening
  `openingBottom` 8 / `openingTop` 9.5 onto a narrow `sky` room outside the hull).
- Doorways are 1.6 m wide openings in 2.5 m lintels; halls turn corners so few rooms are in
  view at once.
- 1–2 drones per room, 10–14 in all.

### Task E1: scaffold, assets, credits

**Files:** `examples/firstPerson/**` (scaffold), `examples/firstPerson/src/textures/*.webp`,
`src/models/gun.obj` + `gun.webp`, `src/images/skybox_space.jpg`, `CREDITS.md`, `README.md`,
`tools/prepare-assets.sh` (the asset script, so it can be rerun).

- [ ] Copy ~8–10 diffuse textures from `~/Downloads/bge shooter/textures/sci-fi_texture1`
  (candidates: `panels02b`, `wall03a`, `wall06-a`, `tile08-a`, `tile09_treadplate`,
  `floor01`, `light05-a`, `panel04-a`, `grate01-a`, `metal06_blue`), resized to 128 px
  (floors/ceilings) or 256 px (walls) with `magick`, written WebP via `scripts/webp.js`.
- [ ] Pick one gun (`weapon4` or `weapon6`), texture to 256 px WebP. If any face count is a
  frame-time problem in E4, simplify in Blender or by hand.
- [ ] Generate the skybox (stars + faint nebula) with `magick`, 2048×512 JPG q85.
- [ ] `CREDITS.md`: textures: Viktor Hahn, "Unnamed texture pack", CC-BY-SA 3.0,
  opengameart.org/content/unnamed-texture-pack, list files; gun: drummyfish, "Oldschool AFPS
  Weapons", CC0, opengameart.org/content/oldschool-afps-weapons; skybox, drones: made for
  this repo.
- [ ] Run `npm run check:credits` and `npm run check:zip-size`. Expected: pass, zip < 6.5 MB.
- [ ] Commit.

### Task E2: the ship level

**Files:** `src/levels/ship.json`, `src/source/Level/ShipLevel.bs` (loads JSON → rooms via
`BGE.roomsFromData`, textures, skybox, lights; exposes `level as BGE.DrawableRoomLevel`,
`playerStart`, `droneSpawns`, `lights`). The game's keys in `ship.json`:
`"player": {"x","z","heading"}`, `"drones": [{"x","y","z","room"?}]`,
`"lights": [{"x","y","z","radius","color","intensity"}]`, `"ambient": {"color","intensity"}`.

- [ ] Write `ship.json` per the layout above, then load with errors printed and fatal
  (`print` each, then `stop` in debug builds).
- [ ] Temporary free camera (the `FirstPersonControls` with no collision) to fly the ship.
- [ ] Run on the simulator: every room reachable by sight, stairs join both decks, bay door
  shows the skybox and pad, bridge window shows space. Screenshot each area.
- [ ] Commit.

### Task E3: player movement

**Files:** `src/source/Entities/Player.bs`.

- [ ] Player entity: radius 0.35 m, eye 1.6 m, step-up 0.6 m, gravity 20 m/s².
  Each frame: `controls.update(dt)`; wanted move from `getWantedMove()`; slide against walls:
  try the move, and if `findRoom()` of the new point (with the old room as hint) is -1 or a
  room whose floor is more than step-up above, or whose ceiling is under the head, try x only,
  then z only, else stay. Snap the floor (ease up as RoomLevelTest's `placeCamera`; fall with
  gravity). **(Review Focus 3)** a -1 room keeps the last room and its floor.
- [ ] Radius check: test the four points at ±radius on x and z, not just the centre, so the
  eye never ends up inside a wall.
- [ ] Verify on the simulator: walk every hall, climb both stairwells both ways, stand in each
  doorway, push into corners at an angle (slides, no stick, no clipping).
- [ ] Commit.

### Task E4: gun, firing, HUD

**Files:** `src/source/Entities/Gun.bs`, `src/source/Hud.bs`.

- [ ] Gun model in `game.getViewLayer()` at bottom right (title-safe), small bob while
  walking, recoil kick and a muzzle-flash quad for 60 ms on fire; fire rate 5/s; 30 rounds,
  reload 1.2 s.
- [ ] Hitscan: from the eye along the view direction, nearest drone whose bounding sphere the
  ray crosses, and only if no wall is nearer (`level.findRoom` stepping along the ray in 0.5 m
  steps until leaving the rooms, or the room walk's own raycast if the engine has one; check
  `docs/colliders-3d.md` first).
- [ ] HUD: crosshair, health (100), ammo, drones left; title-safe; draw with the game's UI
  renderer.
- [ ] Verify on the simulator and with the browser controller page; commit.

### Task E5: drones

**Files:** `src/source/Entities/Drone.bs`, `src/source/Entities/DroneShot.bs`,
`src/source/Entities/DroneModel.bs` (builds the mesh once, shared).

- [ ] Mesh: 12–15 triangles (e.g. a flattened octahedron body (8) + two fins (4) + an eye (2)),
  flat colours from the pack's palette, `isShaded`. One `Model3d` shared by all drones.
- [ ] States: idle hover (bob ±0.15 m), alert when the player is in the same room or a
  neighbour room and within 15 m, then close to 6–8 m, strafe, fire a slow glowing shot
  (6 m/s, 10 damage) every 1.5–2.5 s. Moves only within its room and neighbours (clamp with
  `findRoom`). 3 hits to kill; a short particle burst on death.
- [ ] `Drawable.room` from position (default); shots `NO_ROOM`.
- [ ] Win when all drones are down (message + restart); death → restart prompt.
- [ ] Verify on the simulator; commit.

### Task E6: lights, third-person toggle, polish

- [ ] Point lights per area (warm engine room, cool halls, red bridge, dim cargo bay), ambient
  low; `isShaded` level.
- [ ] Third-person toggle (`alt`/`l3` or remote `*`): `BGE.OrbitCamera` round a simple player
  model, only if it stays within budget and needs no engine change; otherwise drop it and
  say so in the PR.
- [ ] Pause menu (Back): resume, quality level, controller URL (`getControllerConnectionInfo()`),
  quit.

### Task E7: performance and HD

- [ ] Add a `perf=1` launch param printing average fps and stage ms every 2 s (as
  `RoomLevelTest`), and a scripted walk `tour=1` through every deck.
- [ ] Ultra (.102), Medium, `tour=1`: average ≥ 30 fps. If not, profile stages; fix engine
  causes as their own issues/PRs and make in-game savings (fewer rooms in view, smaller
  textures, simpler gun) until it passes.
- [ ] Express (.118, HD): full tour with `rokubot textures` before/after; no exhaustion, no
  dropped draws (no blank frames).
- [ ] Record the numbers in the PR and in the room-levels spec's "Phase 4" section.

### Task E8: finish

- [ ] `npm run check:all`, `check:credits`, `check:zip-size` pass.
- [ ] Docs: `README.md` for the example (controls table, both paths), CLAUDE.md example list
  if one exists, `.claude/rules/examples.md` games list (add `firstPerson`).
- [ ] PR "examples/firstPerson: spaceship shooter on room levels", `Closes #477`, with
  screenshots and perf numbers.
