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

Launch params: `at=<x>,<z>,<headingDeg>[,<floorY>[,<pitchDeg>]]` (metres) starts the player
there, `tour=1` walks a loop through every deck (ignoring input and walls), `spin=1` turns on the
spot, `fly=1` swaps the player for a free camera with no collision (fast-forward/rewind (R1/L1)
raise and lower the eye, replay (Y) resets it), `where=1` prints the player's room and position
each second, `quality=<0-4>` (default Medium), `debug=1` (FPS panel), `perf=1` (`PERF` console
lines), `fit=stretch`, `splash=0`.

Credits: see `CREDITS.md`.
