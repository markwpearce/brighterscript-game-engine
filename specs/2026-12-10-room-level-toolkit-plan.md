# Room Level Toolkit: Plan Roadmap

Spec: `specs/2026-12-10-room-level-toolkit-design.md`. One plan per PR, in order; each leaves
`main` working. Plan 1 is written in full. Each later plan is written in full (with
`superpowers:writing-plans`) just before its PR, against the code as it is after the previous
PR merges, and saved beside this file as `2026-12-10-room-level-toolkit-plan-<n>-<name>.md`.

| # | Plan | Issue | Status |
| --- | --- | --- | --- |
| 1 | Format and loader | #976 | written: `...-plan-1-loader.md` |
| 2 | Queries and `RoomsCameraBoom` | #973 | written: `...-plan-2-queries.md` |
| 3 | Movement and `MovementWorld` | #974 | written: `...-plan-3-movement.md` |
| 4 | Build tool back end, JS helpers, packaging | #977 | written: `...-plan-4-build-tool.md` |
| 5 | Tiled and Doom-format importers | #977 | outline below |
| 6 | firstPerson moved over | #976, #973, #974, #977 | outline below |

## Plan 2: queries (#973)

- `BGE.RoomRaycastHit` interface, `BGE.RoomSurfaceKind` enum, `BGE.RoomQueryOptions`
  (`room`, `minOpening`, `passRooms`, `blockedRooms`).
- `RoomLevel.raycast(origin, direction, maxDistance, options)`: firstPerson's `traceShot` walk
  (`examples/firstPerson/src/source/Level/ShipLevel.bs`), returning a hit (point, normal,
  surface, room, segment) or invalid. Specs: through openings, windows (height range),
  sky rooms, rooms over rooms, pass and blocked rooms, origin outside every room.
- `hasLineOfSight(from, target, options)`, `findRoomsNear(room, hops, options)`.
- `BGE.roomLightZones(level, lights, height)` with the lighting code.
- `BGE.RoomsCameraBoom` (renderer/cameras), on the pattern of `GridWallsCameraBoom.bs`.
- Guide: "Asking the level" gains rays, sight and nearby rooms; a camera boom section.

## Plan 3: movement (#974)

- `BGE.RoomBody` (+ options interface), `BGE.RoomSlideResult`, `BGE.RoomTrackOptions`.
- `RoomLevel.moveAndSlide(body, dx, dy, dz, dt)`: walking from firstPerson's `Player.bs`
  (`walk`, `tryMove`, `reach`, `findNearRooms`, `pushOutOfWalls`, `fall`), flying from
  `Drone.bs` (`fits`, `tryMove`); `fits(body, x, y, z)`; `body.placeAt(level, position)`.
- Tracking: `track`, `trackBody`, `untrack`, `untrackAll`, `isTracked`, `getTrackedCount`,
  `resolveTracked(dt)`, as `SolidWorld` does.
- `BGE.MovementWorld` interface; `SolidWorld.resolveTracked(dt = 0.0)`, `isFree`,
  `hasLineOfSight`; `RoomLevel.isFree`; `GameScene.trackedWorld`, keeping
  `trackedSolidWorld`.
- No allocation per move; a benchmark spec or perf log comparing with firstPerson's code;
  Express A/B run before the PR.
- Guide: movement and `MovementWorld`; `tile-maps.md` mentions `MovementWorld`.

## Plan 4: build tool (#977)

- `tools/rooms/` ES modules: `format.mjs` (read, write, lossless round trip), `validate.mjs`
  (`roomsFromData`'s rules), `split.mjs` (ear clipping with holes, Hertel-Mehlhorn merge,
  rectangles for axis-aligned outlines), `helpers.mjs` (`room`, `area`, `stairs`, `poly`,
  `deco`, `sides`, `object`, `properties`, from firstPerson's `tools/build-levels.js`),
  `cli.mjs` (`build`, `check`).
- `package.json`: `files` gains `tools/rooms/**`; `bin: {"bge-rooms": "tools/rooms/cli.mjs"}`;
  `test:tools` (`node --test tools/rooms/test/`), called from `check`.
- Shared fixtures `tools/rooms/test/fixtures/*.rooms.json`, also loaded by a Rooibos spec, so
  the JS and BrightScript validators agree.
- Guide: "Building levels" with the JS helpers.

## Plan 5: importers (#977)

- `tools/rooms/import-tiled.mjs`: object layers as storeys, rectangles and polygons as rooms,
  edge polylines, point objects, map properties.
- `tools/rooms/import-doom.mjs`: WAD reader; UDMF `TEXTMAP` and classic lumps; sectors to
  rooms (with holes), two-sided lines to openings, things to objects; `<map>.doom.json`
  mapping.
- Small fixture maps for each; the guide's "Building levels" gains Tiled and Doom sections.

## Plan 6: firstPerson moved over

- `ShipLevel` on `BGE.RoomLevels` / `game.getRoomLevel`, objects and properties; `Player` and
  `Drone` on `RoomBody`; `Gun`, `gunAimSight`, `DroneShot` on `raycast` / `hasLineOfSight`.
- `tools/levels/*.js` on the shared helpers; levels rebuilt with `bge-rooms build` into
  `*.rooms.json`; `tools/build-levels.js` removed.
- A test that the rebuilt levels' room geometry matches the current files.
- Express A/B (`level=3 tour=1 perf=1`) and an Ultra play check; `npm run test:device` once.
- Diff `roomLightZones` before and after: the engine uses outline centres (firstPerson averaged
  segment starts) and counts range-0 lights everywhere (firstPerson: no zone).
- Sight tolerance is `joinTolerance` (0.5) where firstPerson used 1 world unit; check drones
  still see the player at walls.
- `traceShot` / `roomsNear` callers pass `{room: m.room}` (-1 looks up) and
  `{passRooms: space}` / `{blockedRooms: space}`.
- traceShot's corner-clip leak is fixed in the engine: shots and sight at doorway jambs may now
  be blocked where they passed before.
- Movement: `Player` on a walking `RoomBody`. The tight-corner check's slack is `joinTolerance`
  (0.5) where `Player.pushOutOfWalls` used 1 world unit. Eye easing goes on
  `result.stepHeight`.
- `Drone` on a flying `RoomBody`: `blockedRooms` is the inverse of its `moveRooms`
  (`findRoomsNear(room, 1, {minOpening: 2 * radius})`). The engine splits a move into
  radius-long steps and slides along each axis where the drone capped its step and, when
  blocked, only kept its height.
- The Express A/B (firstPerson `level=3 tour=1 perf=1`) for movement moved here from Plan 3:
  until firstPerson uses `RoomBody`, the A/B can't measure it.
- firstPerson's level scripts return game keys (`title`, `player`, `drones`, `lights`, `tour`, …);
  `bge-rooms build` rejects those, so they move to `properties()` and `object()`.
- Plan 4 deferred: `poly` rounds points to millimetres after its convexity check; the design's
  "snap" step (Plan 5's importers need it).
