# examples/firstPerson: a spaceship shooter slice on room levels (#477)

## Intent

Phase 4 of room levels (`specs/2026-11-08-room-levels-design.md`). A small, playable
first-person shooter that is the real-world test of `BGE.DrawableRoomLevel`: a 2–3 deck
spaceship whose rooms make sense as a ship, low-poly drone enemies, a gun, lights, and
standard two-stick gamepad controls. Gaps it exposes in the engine are fixed in the engine
(the issue says so), not worked round in the example.

Reference look (from Mark): dark, lit sci-fi corridors and rooms, a gun view-model at bottom
right, a crosshair, a minimal HUD (health, ammo).

## Goals

- **A ship that makes sense.** Decks joined by stairs (a tall stairwell room per flight, as
  the spec's Build-style stairwell): a **cargo bay / launch bay** with an open bay door onto an
  outside **launch pad** (a `sky: true` room) under a space skybox; an **engine room**; **halls**
  joining them; **crew quarters** (bunks, a mess); the **bridge** on the top deck. 2–3 decks.
- **Level as plain JSON data**: `pkg:/levels/ship.json`, loaded into `BGE.Room[]` at start.
  The loader is engine code (`BGE.RoomLevel` data from JSON) if it's generic, with clear
  errors for bad data (missing outline, non-convex or counter-clockwise outline, unknown
  texture name).
- **Enemies: very low-poly 3D drones**, ~12–15 triangles each (built in code or as tiny OBJs),
  textured or flat-shaded from the pack's palette. **One, at most two per room.** They hover,
  close in when they see the player (line of sight through the room graph is enough; no
  pathfinding needed beyond room-to-room), and fire slow, visible shots. A few hits kill one.
- **One gun** (from the Drummyfish CC0 pack), simplified if needed, drawn as a view-model at
  bottom right with a small recoil/muzzle flash. Hitscan firing against drones.
- **HUD**: crosshair, health, ammo; a simple win (all drones down / reach the bridge) and death
  → restart.
- **Movement in game code** using the room queries: walk/strafe, wall sliding against the
  room's solid edges, floor snapping (step up onto stairs, fall down), ceiling clamp.
- **Lights**: per-area point lights (warm engine room, cool halls, red alert on the bridge),
  `isShaded` level.
- **Third-person toggle** with `BGE.OrbitCamera`, only if cheap.
- **Two-stick gamepad controls, in the engine** (below).
- **≥30 fps on the Roku Ultra at Medium.** On an HD device, no fps target, but no running out of
  texture memory and no dropped draws.

## Controls (engine work)

A reusable engine scheme, `BGE.FirstPersonControls` (name the builder's call), alongside
`BGE.FreeFlyCameraController`: reads `move` (left stick, `"1"`) and `look` (right stick, `"2"`)
axes from the `ControlMap`, and yields this frame's wanted movement (strafe/forward in the
camera's yaw frame) and applies yaw/pitch to a `Camera3d`, with pitch clamped to the range
`WallsView` supports (~15° up to 35° down). It does **not** move the player or collide: game code
takes the wanted movement and does its own sliding/snapping (room-levels spec non-goal).

- Standard FPS mapping: left stick move/strafe, right stick look, **R2 fire**, L2 aim/alt
  (unused in the slice is fine), A jump (optional), X reload, Start/Back menu. Look has
  sensitivity, a dead zone and a response curve.
- Works with a gamepad on the **browser controller page** (over HTTP, the only way on a real
  Roku) and **directly in the brs-engine simulator** (`multi_controllers=1`, sticks "1"/"2",
  buttons via `buttonNameFromCode`).
- With only a Roku remote: old-school DOOM controls (Mark): up/down walk forward/back,
  left/right turn, OK fire; no pitch. The same as
  `FreeFlyCameraController`'s single-source regime does (`getRawAxis()` decides).
- Known gap to fix: the browser page's standard-gamepad aliases stop at L1/R1
  (`controller-web/index.html` `GAMEPAD_STANDARD_ALIASES`); add `"6": "l2"`, `"7": "r2"` (and
  L3/R3/start if useful) so triggers bind the same name on both paths.
- Colocated Rooibos tests; documented in `docs/controller-input.md`.

## Assets

- **Textures**: Viktor Hahn, "Unnamed texture pack", CC-BY-SA 3.0 (credited in the example's
  `CREDITS.md`). Use ~8–10 diffuse maps only (no `_n/_s/_z/_g`), downscaled to 128–256 px.
  Candidates: `panels02*`/`wall03*` walls, `tile08`/`tile09_treadplate`/`floor01` floors,
  `light05*`/`panel04` ceilings, `grate01` for the engine room, `metal06` trim.
- **Gun**: Drummyfish, "Oldschool AFPS Weapons", CC0 (credited anyway). One weapon; texture
  downscaled (≤256 px); other weapons not shipped.
- **Skybox**: generated (stars + faint nebula), our own, so no licence.
- Package must stay under the 7 MB zip limit (`npm run check:zip-size`).

## Constraints

- Everything in `CLAUDE.md`: real types, imports, no `??` or object `=` in per-frame code,
  no single-line `if`, the `continue for` crash.
- The 30 fps budget is tight: the room demo already averages ~30 fps (stairs worst). Keep
  visible rooms few (doors/corners breaking lines of sight), drones ≤2 per room, the gun model
  tiny. Measure on the Ultra; trade-offs go in `RenderQualitySettings` if they're engine ones.
- Example runtime code must be run (simulator, then the Ultra) before calling it done.
- Title-safe HUD (≥10% in from every edge).

## Approaches

Layout data:

1. Rooms in BrightScript code with `rect()` helpers (as `rendererTest`'s room demo): fastest
   to start, but layout is buried in code, and the spec reserves code-built levels for tests.
2. **Rooms as JSON** in the package, loaded into `BGE.Room[]`: the plain-data format the
   room-levels spec asks for, editable without code, makes this the first real test of that
   data path. Costs a small loader with validation. **Chosen (Mark).**
3. A Tiled map: no natural place for floor/ceiling heights or stacked decks; heights would end
   up in custom properties. Rejected.

Controls: a scheme in the engine rather than in the example (Mark), because two-stick FPS is
a standard any 3D BGE game can reuse.

## Decided

- Spaceship setting with sensible rooms; launch/cargo bay with an open door to space.
- Drones of ~12–15 triangles; ≤2 per room.
- JSON level data.
- Two-stick FPS controls in the engine, working over the browser page and in the simulator.
- Free to downscale textures and simplify models to fit.
- **The fps target is an average** over a walk through the ship (dips on stairs are OK). If
  it's missed, do both: fix engine issues found (each its own issue/PR) *and* make in-game
  savings (simpler models, fewer rooms in view, shorter sightlines, smaller textures).

## Calls made after the builder check (Claude's, correctable)

- **Assets** are in Mark's `~/Downloads/bge shooter/` (textures and the gun OBJs + PNGs);
  they're copied into the example, trimmed and downscaled.
- **Gun view-model: screen-space rendering is engine work (Mark).** A 3D OBJ would be hidden
  ray by ray near walls as a `NO_ROOM` object. The engine gets a screen-space layer: models
  and images placed relative to the camera (a gun, a held item, a player-model hand) drawn
  after the world, with no room, wall hiding, culling or depth sort against the world, but
  still lit/shaded if asked. Its own issue/PR ahead of the example. Whether it renders the
  model live each frame or caches it to a bitmap when its pose is unchanged is the builder's
  call, measured on the Ultra.
- **PRs**: one per issue (standing rule). Engine work lands as its own issues/PRs ahead of the
  example: #897; the two-stick controls + browser-page trigger aliases; the JSON room loader;
  anything else found. The example PR closes #477 on top.
- **JSON scope**: the engine loader reads **rooms only** (the `BGE.Room` fields as they are,
  outlines as `[x, z]` pairs or `{x, z}`). Player start, lights, drone spawns and props live in
  the example's own section of the file, read by example code, so the engine doesn't commit
  to a full level format yet.

## Left to the builder

- Exact ship layout, room count and scale (32 units per metre, as thirdPerson and the room
  demo, unless there's reason otherwise).
- Drone shape, behaviour tuning, shot speed, damage numbers.
- Whether the JSON loader is a `BGE.RoomLevel` static/namespace function or a separate parser.
- Naming of the controls class and its options interface.
- Engine fixes found along the way, likely #897 (a big room past the draw distance loses its
  floor; the launch pad is exactly that case). Each one its own commit, called out in the PR.
