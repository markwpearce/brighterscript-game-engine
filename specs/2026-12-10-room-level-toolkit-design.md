# Room level toolkit: a file format, loader, queries, movement, build tool and editor

Issues: #973 (queries), #974 (movement), #976 (loader), #977 (build tool). Phase 2: the room
editor (#983).

## Intent

Room levels (`BGE.RoomLevel`, `BGE.DrawableRoomLevel`, specs/2026-11-08-room-levels-design.md)
draw well, but everything a game needs around them lives in `examples/firstPerson`: reading the
level file, loading textures, room names, shot tracing, line of sight, walking and flying
collision, and the level builder (`tools/build-levels.js`). This spec moves all of that into the
engine and adds ways to author levels in existing open source editors, then (Phase 2) our own
web editor.

Room levels should feel at home beside the engine's other map code. The 2D and grid code
already has a shape; rooms follow it:

| Job | 2D / grid / voxel today | Room levels after this spec |
| --- | --- | --- |
| Load a file | `BGE.Tiled.parseMapFile()`, `loader.loadTiledMap()` + `game.getTiledMap()`, `BGE.VoxelMaps.fromFile()` | `BGE.RoomLevels.fromFile()`, `loader.loadRoomLevel()` + `game.getRoomLevel()` |
| What's here | `CharGrid.cellAt()` / `kindAt()` / `cellsOf()` | `findRoom()`, `findRoomNamed()`, `getRoomProperties()`, `getObjects()` |
| Move a body | `SolidWorld.moveAndSlide()`, `track()`, `resolveTracked()` | `RoomLevel.moveAndSlide()`, `track()`, `resolveTracked()` |
| Rays, sight | `game.raycast()` → `RaycastHit`, `NavGrid.hasLineOfSight()` | `RoomLevel.raycast()` → `RoomRaycastHit`, `hasLineOfSight()` |
| Either world | | `BGE.MovementWorld`, met by `SolidWorld` and `RoomLevel` |
| Spawns, exits | `BGE.SpawnPoints`, `BGE.SceneExits` | the same, filled from the level's objects (`RoomsExitArea`) |
| Authoring | Tiled, rows of characters, `tools/voxel-map.py` | `npx bge-rooms build` from JS helpers, Tiled or Doom-format maps; later `bge-rooms edit` |

The room-levels design said BGE "won't load WADs". That still holds for the engine: the Doom
format is only an import source for the build tool, which writes our own format.

## Goals

- One room level file format (`*.rooms.json`) that every tool writes and the engine reads, with
  game data passed through, and round-trips without loss so an editor can own it.
- Loading in one call, sync or behind a loading screen / from a URL.
- Room queries: ray trace, line of sight, rooms within N openings, rooms by name or id, light
  zones.
- Walking and flying bodies with move-and-slide, step-up, gravity and tracking, at no more cost
  than firstPerson's own code.
- `BGE.MovementWorld`: one interface over `SolidWorld` and `RoomLevel`.
- `BGE.RoomsCameraBoom`, matching `BGE.GridWallsCameraBoom`.
- A shipped build tool with JS helpers and importers for Tiled and Doom-format maps.
- A room levels guide.
- firstPerson rebuilt on all of it, with no change in gameplay.

## Non-goals

- The web editor itself (Phase 2, below; its own spec). Phase 1 only has to leave it nothing
  to redo.
- Pathfinding through rooms (follow-up issue: a room-graph search).
- Converting a thirdPerson place to rooms (follow-up issue: the crypt).
- Room walls in `game.raycast()` or colliders. Room levels stay separate from colliders, as
  `SolidWorld` does.
- Engine-side WAD or Tiled-to-rooms loading. The tool converts; the engine reads one format.

## 1. The file format

`*.rooms.json`, read by `BGE.RoomLevels` and written by every tool.

```jsonc
{
  "format": "bge-rooms", "version": 1,
  "unitsPerMetre": 32,
  "textures": { "plate": "textures/plate.webp", "pipes": "textures/pipes.webp" },
  "defaults": { "wallTileHeight": 2.8, "floorTexture": "plate" },
  "properties": { "title": "Reactor", "objective": "Clear the core" },
  "rooms": [
    { "id": 12, "name": "access corridor",
      "outline": [[-0.6, -8], [2.6, -8], [2.6, -0.4], [-0.6, -0.4]],
      "floor": 0, "ceiling": 3, "wallTexture": "pipes",
      "edges": [ { "index": 1, "openingBottom": 1, "openingTop": 2.2 } ],
      "properties": { "space": false } }
  ],
  "objects": [
    { "id": 40, "type": "spawn", "name": "start", "x": 1, "y": 0, "z": 1.3, "heading": 0 },
    { "id": 41, "type": "light", "x": 4, "y": 2.5, "z": -5,
      "properties": { "color": "FFC080", "range": 6, "intensity": 0.9 } },
    { "id": 42, "type": "drone", "x": 5, "y": 1.6, "z": -6, "properties": { "wake": 2 } },
    { "id": 43, "type": "exit", "room": "maintenance lift", "properties": { "scene": "next" } }
  ],
  "editor": {
    "groups": [ { "kind": "area", "name": "pump room", "rooms": [10, 11, 12], "blocks": [] } ],
    "storeys": [ { "name": "deck 1", "floor": 0 } ],
    "grid": 0.1
  }
}
```

- **Header.** `format` must be `"bge-rooms"`; `version` is 1. Readers reject other formats and
  newer versions with a clear error.
- **Units.** Rooms and objects are in metres (file units), scaled by `unitsPerMetre` to world
  units on load, as `roomsFromData` already scales rooms.
- **Textures.** Name to image path, relative to the level file (as Tiled resolves tilesets), so
  a level loads from `pkg:/` or a URL alike.
- **Rooms.** What `BGE.roomsFromData` reads today, so existing level data keeps loading, plus:
  - `id`: a whole number, 0 or more, unique among rooms in the file and never reused. Optional on read (files
    without ids get them assigned in order); the tools always write them.
  - `name`: kept on `BGE.Room` (it already was; firstPerson read names again needlessly).
  - `properties`: the game's own per-room data, any JSON, passed through.
  - Edges keep `index` (an edge belongs to its room's outline).
- **Objects.** Like Tiled objects: `id` (unique among objects), `type`, optional `name`, a
  position (`x`, `y`, `z`, metres), optional `heading` (radians, 0 faces -z, as
  `BGE.SpawnPoint`), optional `room` (a room's name or id, for things that belong to a room) and
  `properties`. The engine understands four types (§2: spawn, light, ambient, exit); every other type is the game's.
- **Properties.** The level's own data, passed through.
- **Editor.** Editor-only state: `groups` (rooms that one tool action made: `area` with its
  blocks, `stairs`, a split concave outline), `storeys`, `grid`, and anything an editor adds.
  The engine ignores it.
- **Lossless.** Every tool reads and writes every field, including ones it doesn't know. The
  tool tests check load → save gives an identical file.

The format gets a reference page for tool and editor authors (a section of
`docs/room-levels.md`).

## 2. Loading and the level's data (#976)

`BGE.RoomLevel` becomes the loaded map: built once, drawn by `DrawableRoomLevel`, queried by
game code.

```brighterscript
level = BGE.RoomLevels.fromFile("pkg:/levels/reactor.rooms.json")
if invalid = level
  ' each problem was printed: "[BGE.RoomLevels] <path>: room 4 (pump room): outline isn't convex"
end if

' or behind a loading screen / from a URL, textures included:
loader.loadRoomLevel("reactor", "https://example.com/levels/reactor.rooms.json")
level = m.game.getRoomLevel("reactor")    ' m.game.unloadRoomLevel("reactor") frees it and its textures

m.addDrawable("level", new BGE.DrawableRoomLevel(m, level.rooms, level.textures, {level: level, isShaded: true}))
```

- `BGE.RoomLevels.fromData(data, options)` is under both, for levels built in code;
  `fromFile(path, options)` reads local files at once and loads their textures.
  Both take an optional `errors` string array that receives every problem (a namespace can't keep state, so there's no `lastErrors`). Both return
  `invalid` on any error, after printing each with the path, as `BGE.Tiled.parseMapFile` does.
- Options (`BGE.RoomLevelLoadOptions`): `wallTextureFit`, and `textures` (already loaded regions by name: fromFile uses them instead of loading those names).
- `loader.loadRoomLevel(name, path)` loads the file and every texture over as many frames as it
  takes, cached like other downloads; a level that won't load fails the task and isn't
  registered. It works from a local HTTP server (Phase 2's viewer needs that).
- `DrawableRoomLevel`'s args take `level`: the drawable shares that `RoomLevel` instead of
  building its own. Rooms and textures alone, as today, still work.
- A loaded level keeps `unitsPerMetre`, `textures` (name to region), `properties`, `objects`
  (positions in world units) and per room its `name`, `id` and `properties`.

Built-in object types:

- `spawn`: `level.getSpawnPoints()` returns a `BGE.SpawnPoints` of them (id = name), so
  `{spawn: "gate"}` scene args work as elsewhere.
- `exit`: `BGE.RoomsExitArea`, an `ExitArea` that holds a position in a room (by `findRoom`),
  for `BGE.SceneExits`. `level.getExitAreas()` returns one per exit object with its
  properties.
- `light`: `level.getLights()` returns `BGE.PointLight`s (properties `color`, `range`,
  `intensity`), and an `ambient` object becomes the ambient light, through the existing
  lighting classes.

## 3. Queries (#973)

New on `RoomLevel` (names follow `CharGrid`, `NavGrid` and `game.raycast`):

| Want | Call |
| --- | --- |
| A room by name or id | `findRoomNamed(name)`, `findRoomById(id)`: index, or -1 |
| A room's details | `getRoomName(r)`, `getRoomId(r)`, `getRoomProperties(r)`, `getRoomCentre(r)` |
| Objects | `getObjects(type = "")`, `getSpawnPoints()`, `getLights()`, `getExitAreas()` |
| Nearest wall, floor or ceiling along a ray | `raycast(origin, direction, maxDistance, options)`: a `BGE.RoomRaycastHit` or `invalid` |
| A clear line | `hasLineOfSight(from, target, options)` |
| Rooms within N openings | `findRoomsNear(room, hops, options)`: a boolean per room |
| Strongest light per room | `BGE.roomLightZones(level, lights, height)` (with the lighting code) |

- `BGE.RoomRaycastHit`: `point`, `distance`, `normal`, `room` (the room the hit is in),
  `surface` (`BGE.RoomSurfaceKind`: wall, floor, ceiling) and `segment` (the wall segment, or
  -1). The direction needn't be normalised, as `game.raycast`.
- The ray walks room to room: in each convex room it finds where the line leaves, and goes on
  only through an opening whose height range holds the line there. It passes up out of a sky
  room. Origin outside every room: a hit at distance 0 (room -1), as firstPerson's `traceShot`.
- `BGE.RoomQueryOptions`: `room` (the starting room, saving a lookup), `minOpening` (shortest
  opening `findRoomsNear` follows), `passRooms` (rooms a ray leaves the level through: no hit;
  firstPerson's space rooms), `blockedRooms` (rooms never entered).
- `getRoomCentre` uses the existing `roomCentreX/Z`; `roomLightZones` uses it.

`BGE.RoomsCameraBoom` extends `BGE.CameraBoom` and overrides `unblockedDistance()` with
`level.raycast()`, as `GridWallsCameraBoom` does with its grid.

## 4. Movement (#974)

Mirrors `SolidWorld`.

```brighterscript
m.body = new BGE.RoomBody({radius: 0.3 * u, height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
m.body.placeAt(level, m.position)         ' false if the position is in no room

result = level.moveAndSlide(m.body, dx, 0, dz, dt)
m.position.x = result.x
m.position.y = result.y
m.position.z = result.z

' or:
level.track(m.player, 0.3 * u, {height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
level.resolveTracked(dt)                  ' or the scene's trackedWorld = level
```

- **`BGE.RoomBody`**: size (`radius`, `height`, `stepUp`), how it moves (`gravity`, `flying`),
  `blockedRooms` (a boolean per room), and state (`room`, feet `y`, fall speed, grounded) plus
  scratch arrays and one reused result, so moving allocates nothing.
- **Walking** (`gravity` > 0): firstPerson's player collision. Tries the whole move, then x
  only, then z only. The centre and four radius points must reach their rooms through openings
  the body fits (sill within `stepUp` of its feet, lintel above its head at the new floor, not
  a blocked room). It's pushed out of walls between step and head height over up to three
  passes and stays put in a corner it can't clear. Steps of up to `stepUp` are instant, bigger
  drops fall under gravity. `dy` is ignored.
- **Flying** (`flying: true`): the drone's. A sphere of `radius`, clear of the floor, the
  ceiling (not in sky rooms) and walls at its height, in an unblocked room. Moves by `dx`, `dy`,
  `dz`, with steps capped at the radius so it can't cross a wall.
- **`BGE.RoomSlideResult`**: `x`, `y`, `z`, `room`, `blocked`, `landed`, `stepHeight` (how far
  it just stepped up or down, for a camera to ease the eye; easing stays out of the body).
- **`level.fits(body, x, y, z)`**: the room the body would fit in there, or -1.
- `track(entity, radius, options)` builds the body (`BGE.RoomTrackOptions`: `height`,
  `stepUp`, `gravity`, `flying`, `blockedRooms`); `trackBody(entity, body)` takes one made
  already. Tracked bodies replay each entity's move since the last resolve, as `SolidWorld`'s
  do, and `untrack`, `untrackAll`, `isTracked`, `getTrackedCount` match.
- Per-frame code: no `??`, no allocation per call, cached array reads; the hot path rules in
  CLAUDE.md apply.

### MovementWorld

```brighterscript
interface MovementWorld
  sub track(entity as BGE.SolidTrackable, radius as float, options as roAssociativeArray)
  function untrack(entity as BGE.SolidTrackable) as boolean
  sub untrackAll()
  function isTracked(entity as BGE.SolidTrackable) as boolean
  function getTrackedCount() as integer
  sub resolveTracked(dt as float)
  function isFree(position as BGE.Math.Vector, radius as float) as boolean
  function hasLineOfSight(from as BGE.Math.Vector, target as BGE.Math.Vector) as boolean
end interface
```

- `SolidWorld` gains `resolveTracked(dt = 0.0)` (ignored), `isFree()` (over `isAreaFree()`)
  and `hasLineOfSight()` (a ray against its rectangles on the tracked plane, with
  `intersectRayAabb2d`).
- `RoomLevel`: `isFree()` is `fits() >= 0` for a walking body of that radius;
  `hasLineOfSight()` is §3's.
- `GameScene.trackedWorld as BGE.MovementWorld`: the game resolves it with `dt` right after
  `onPostUpdate()`. `trackedSolidWorld` keeps working (both resolve if both are set) and is
  documented as replaced, for removal in a later breaking release.
- `moveAndSlide` stays out (a 2D box against a 3D body). If bsc won't take the narrower
  options interfaces where `MovementWorld` says `roAssociativeArray`, the classes take
  `roAssociativeArray` and cast inside.

## 5. The build tool (#977)

`tools/rooms/`: plain Node, no npm dependencies, runs on Windows. Shipped: the package's
`files` gains `tools/rooms/**` and a `bin` entry, `bge-rooms`, so a game that installed the
engine runs it with `npx`.

```sh
npx bge-rooms build levels/reactor.js   -o src/levels/reactor.rooms.json
npx bge-rooms build maps/deck2.tmj      -o src/levels/deck2.rooms.json
npx bge-rooms build maps/e1.wad --map E1M1 -o src/levels/e1m1.rooms.json
npx bge-rooms check src/levels/*.rooms.json
```

The core (format reader and writer, validator, splitter, importers, helpers) is **ES modules**
(`.mjs`) so the Phase 2 editor runs the same files in a browser.

Every source becomes one intermediate shape (named polygons, maybe concave, with heights,
textures, edge options and properties, plus objects), then one back end:

1. **Convex split.** Ear clipping with holes, then merging triangles into as few convex pieces
   as possible (Hertel-Mehlhorn); axis-aligned outlines split into rectangles. A split is
   recorded as an `editor.groups` entry.
2. **Snap and validate**, with `roomsFromData`'s rules (convex, ceiling over floor, known
   textures, touching edges joined) and unique ids. Shared fixture files are checked by both the
   Node tests and a Rooibos spec, so the two validators can't drift.
3. **Write** `*.rooms.json`, passing unknown fields and `editor` through.

Sources:

- **JS helpers**: firstPerson's `room`, `area`, `stairs`, `poly`, `deco`, `sides`, plus
  `object()` and `properties()`. A level file is `module.exports = (lib) => { ... }` (or an ES
  module default export). `area` and `stairs` write their groups.
- **Tiled (`.tmj`)**: each object layer is a storey, its properties the defaults (`floor`,
  `ceiling`, textures). Rectangles (rotation allowed) and polygons are rooms, their custom
  properties room fields (`name` from the object's name). A polyline lying along a room's edge
  sets that edge's options (`openingBottom`, `openingTop`, `solid`, wall texture). Point objects
  are objects, Tiled's Class as `type`. Map properties: `unitsPerMetre`, textures, level
  properties. Concave polygons are split.
- **Doom format (WAD)**: UDMF (`TEXTMAP`) and classic binary maps, so SLADE, Eureka and
  Ultimate Doom Builder all work. Sectors become rooms (split, holes included), two-sided lines
  openings, things objects, sector tag and special room properties. A mapping file
  (`<map>.doom.json`) maps texture and flat names to textures and thing numbers to object types,
  and sets `unitsPerMetre` (default 32). Limits, documented: no rooms over rooms, one wall
  texture per edge (upper, middle and lower all become the edge's texture).

Tests: `node:test` (built in), `npm run test:tools`, called by `npm run check`: the splitter,
each importer with small fixture maps, round trips, the CLI.

## 6. Docs

- New `docs/room-levels.md` (front matter like its siblings): the format and its reference,
  loading, queries, movement, `MovementWorld`, the camera boom, building levels three ways.
- `drawables-and-scene-objects.md`'s room section links to it; `tile-maps.md`'s collision
  section mentions `MovementWorld`.

## 7. firstPerson

- `ShipLevel` keeps only game data: `properties` (title, objective), objects (drones, tour
  stops), `getSpawnPoints()`, `getLights()`, the exit through `RoomsExitArea`. Its JSON and
  texture loading, `roomNamed`, `roomsNear`, `traceShot` and `roomLightZones` go.
- `Player`: a walking `RoomBody` and `moveAndSlide` replace its collision; eye easing stays,
  on `stepHeight`.
- `Drone`: a flying `RoomBody` replaces `fits` / `tryMove`; `hasLineOfSight` replaces its
  sight trace.
- `Gun`, `gunAimSight`, `DroneShot`: `level.raycast()`.
- Levels: `tools/levels/*.js` use the shared helpers; the five levels are rebuilt with
  `bge-rooms build`; `tools/build-levels.js` goes.
- Gameplay must not change: a test checks the rebuilt levels' room geometry matches the
  current files.

## 8. Order of work

Each a PR that leaves `main` working:

1. Format and loader (#976).
2. Queries and `RoomsCameraBoom` (#973).
3. Movement, `MovementWorld`, `SolidWorld` additions, `GameScene.trackedWorld` (#974).
4. Build tool back end, JS helpers, packaging, `test:tools`, the guide (#977).
5. Tiled and Doom-format importers (one PR or two).
6. firstPerson moved over (can split: level data after 1 and 4, movement after 3).

## 9. Testing and performance

- Rooibos specs for the loader (good and bad files, every error), each query (rays through
  openings, windows, sky rooms, rooms over rooms, pass and blocked rooms), walking (slide,
  step up and down, sill, lintel, corner, fall) and flying, tracking, `MovementWorld` on both
  classes, `RoomsExitArea`, the camera boom.
- `npm run test:device` once on the new specs: headless runs have missed device-only crashes.
- Express, before and after, on steps 3 and 6: firstPerson `level=3 tour=1 perf=1`, several
  runs. The engine's movement and queries must cost no more than the example's.
- Ultra play check: every level, stairs, windows, falls, drones in tight rooms, level changes.

## Phase 2: the room editor

Its own spec when started. Fixed now:

- A web app in `tools/room-editor/`, run with `npx bge-rooms edit <file>.rooms.json`: a small
  local Node server (no dependencies) serves it and reads and writes the file.
- A 2D plan view with grid snapping, a storey filter (rooms over rooms) and the shared splitter;
  `room`, `area`, `stairs` and `poly` tools that keep their groups; edge tools (openings,
  windows, `solid`); texture painting; objects; a properties panel; live checking with the
  shared validator, shown on the map; undo and redo; opening `.tmj`, WAD and level `.js` files
  through the importers.
- A 3D preview with orbit and walk-through (vendored three.js or a small WebGL view: decided in
  its spec).
- Play on device: a small `examples/roomViewer` loads the level by URL from the editor's server
  with `loader.loadRoomLevel` and reloads it on save, so the real engine renders and walks it.

Phase 1 leaves it: ES module core, stable ids, lossless round trips, the `editor` block, paths
relative to the level file, and URL loading.

## Follow-up issues

- #983 The room editor (Phase 2).
- #984 thirdPerson: rebuild the crypt as a room level.
- #985 Pathfinding through rooms (a room-graph search).
