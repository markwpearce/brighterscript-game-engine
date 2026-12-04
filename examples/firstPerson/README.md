# First Person

A first-person spaceship shooter built on BGE room levels (issue #477). Work in progress: the
design is in `specs/2026-12-04-first-person-shooter-design.md`.

Assets are rebuilt with `tools/prepare-assets.sh` (needs ImageMagick; set `TEXTURES_DIR` and
`GUNS_DIR` to the downloaded packs). The skybox alone: `tools/make-skybox.sh`.

The ship is `src/levels/ship.json` (metres, 32 world units each): rooms for
`BGE.roomsFromData()`, plus the game's own `player`, `drones`, `lights` and `ambient` keys
(`src/source/Level/ShipLevel.bs`). Rooms marked `"space": true` are untextured sky rooms outside
the hull, so the skybox shows past the launch pad's railing.

You walk the ship as `Player` (`src/source/Entities/Player.bs`): 0.35 m radius, eye at 1.6 m,
steps up to 0.6 m, gravity for bigger drops. It moves room to room only through openings it fits
(sill no higher than a step, head clear), never into a space room, and slides along walls and
round door jambs. Left stick or d-pad up/down walks, right stick or d-pad left/right turns.

The gun (`src/source/Entities/Gun.bs`) is the `gun.obj` model (46 faces) in the engine's view
layer, bottom right. It's drawn once into an image, lit by the ship's lights as they fall on the
eye, and drawn again (about 40 ms on a Roku Ultra) once you've been 0.3 s in a room whose
strongest light is another one (stair steps and doorways share their neighbours'), so it takes
on each area's light; turning on the spot doesn't relight it. It bobs while
walking, kicks with a 60 ms muzzle flash on each shot and dips while reloading. R2 or OK fires
(hold for 5 rounds a second), X or replay reloads (1.2 s; firing empty reloads too), 30 rounds
a magazine. Shots are hitscan from the eye: the nearest `ShotTarget`
(the drones extend it and register with `Gun.addTarget()`) whose sphere the ray crosses before a
wall, floor or ceiling (`ShipLevel.traceShot()`, a walk through the rooms the ray passes). The HUD
(`src/source/Hud.bs`, drawn on the UI canvas inside the title-safe area) shows a crosshair (red
for a moment on a hit), the drones left, health and ammo.

Drones (`src/source/Entities/Drone.bs`, one shared 14-triangle mesh from `DroneModel.bs`, unlit:
lighting them cost more than it gave) hover at the spawns in `ship.json`. While the player is in
another part of the ship they don't move at all. Once the player is within two openings of a
drone's room, it bobs while on screen; within 15 m and in sight, or once shot, it turns alert,
closes to 6-8 m, strafes, and fires a slow glowing bolt (`DroneShot.bs`, 6 m/s, 10 damage) every
1.5-2.5 s. A drone keeps to its room and the rooms joined to it, clear of the walls. Three hits bring one down in a burst of sparks. Down every drone to win; health 0 is death;
either way OK restarts. On the tour (`tour=1`) the player takes no damage.

The ship's point lights set each area's mood: a dim cargo bay, cool halls, a warm engine room
and mess, a red bridge, over a low ambient. Lights reach through floors, so the bridge's red
tints the top of the cargo bay below it.

Back (on the remote or the phone controller) pauses: Resume, Quality (steps through the render
quality levels) and Quit, with the phone controller's address.

Launch params: `at=<x>,<z>,<headingDeg>[,<floorY>[,<pitchDeg>]]` (metres) starts the player
there, `tour=1` walks a loop through every deck (ignoring input and walls), `spin=1` turns on the
spot, `fly=1` swaps the player for a free camera with no collision (fast-forward/rewind (R1/L1)
raise and lower the eye, replay (Y) resets it), `where=1` prints the player's room and position
each second, `gun=0` hides the gun (it still fires), `gunShade=1` lights it with the ship's
lights, `gunLight=0` bakes the gun unlit, `drones=<n>` places only the first n drones (0 for none) and `drone=<i>` only drone i (from 0), `quality=<0-4>` (default Medium), `debug=1` (FPS panel), `perf=1` (`PERF` console
lines, and how long each gun bake took), `fit=stretch`, `splash=0`.

Credits: see `CREDITS.md`.
