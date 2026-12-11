# Room Level Toolkit, Plan 2: Queries and RoomsCameraBoom (#973) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `BGE.RoomLevel` ray, sight and nearby-room queries, add `BGE.roomLightZones()`, and add a `BGE.RoomsCameraBoom` that keeps a chase camera inside a room level, all moved out of firstPerson's `ShipLevel`.

**Architecture:** Query types (`RoomSurfaceKind`, `RoomRaycastHit`, `RoomQueryOptions`) live in a new `renderer/rooms/RoomQueries.bs`. The room-to-room walk is firstPerson's `ShipLevel.traceShot` (`examples/firstPerson/src/source/Level/ShipLevel.bs:283`), moved into `RoomLevel` as one private `trace()`. It returns a distance and leaves the hit's details in private scalar fields, so `hasLineOfSight()` allocates nothing and only `raycast()` builds a hit AA. `findRoomsNear()` is `ShipLevel.roomsNear` (`:245`). `BGE.roomLightZones()` (`renderer/lighting/RoomLightZones.bs`) is `ShipLevel.roomLightZones` (`:197`) on `getRoomCentre()`. `BGE.RoomsCameraBoom` (`renderer/cameras/RoomsCameraBoom.bs`) overrides `CameraBoom.unblockedDistance()` with `raycast()`, as `GridWallsCameraBoom` does with its grid.

**Tech Stack:** BrighterScript, Rooibos (headless via brs-cli, sharded), bslint.

Spec: `specs/2026-12-10-room-level-toolkit-design.md` §3, §6 (docs for this part), §9. Roadmap: `specs/2026-12-10-room-level-toolkit-plan.md`. firstPerson keeps its own code until Plan 6.

## Global Constraints

- No single-line `if` (bslint `inline-if-style: never`).
- Always `import` files whose symbols you use.
- Real types, not `as object`/`as dynamic`, except where a value may be `invalid` (use `as dynamic`, never unions with `invalid`). Options bags are interfaces with `optional` fields.
- No `??` anywhere in this plan's code (it compiles to an inline function).
- Never `=` between two objects; compare ids or scalars.
- No `continue for` after an inner loop in the same loop body; use an `if` block.
- A namespace function returning a class from the same file can corrupt types: `roomLightZones` takes a `RoomLevel` from another file, which is fine.
- Doc comments (`'` JSDoc) are for consumers; rationale in short inline comments.
- Every spec file with more than one `function _()` needs `@describe` groups (duplicate `_` names otherwise).
- Nest type checks rather than relying on `and`/`or` short-circuiting.
- Direction vectors needn't be normalised (as `game.raycast`); distances are world units along the ray.
- `passRooms` / `blockedRooms` are `boolean[]` with one entry per room (the shape `findRoomsNear()` returns), so a query reads them by index with no lookup.
- `trace()` and `hasLineOfSight()` allocate nothing; per-frame callers pass an options AA they keep.
- Run `npm run check` from the repo root before the final commit.

## Test commands

Every spec in this plan is under `src/source/engine/renderer/*/` and runs in the `renderer-parts` shard:

Run: `TEST_SHARDS=renderer-parts npm run test:ci` (repo root)

A compile error (unknown function or field) fails the shard's build, which counts as the expected failure in a "run to see it fail" step.

## File structure

| File | Change |
| --- | --- |
| `src/source/engine/renderer/rooms/RoomQueries.bs` | new: `BGE.RoomSurfaceKind`, `BGE.RoomRaycastHit`, `BGE.RoomQueryOptions` |
| `src/source/engine/renderer/rooms/RoomLevel.bs` | `raycast()`, `hasLineOfSight()`, `findRoomsNear()`; private `trace()`, `wallSegmentAt()`, `queryRoom()` and trace fields |
| `src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs` | new: rays, sight, nearby rooms |
| `src/source/engine/renderer/lighting/RoomLightZones.bs` | new: `BGE.roomLightZones()` |
| `src/source/engine/renderer/lighting/RoomLightZones.spec.bs` | new |
| `src/source/engine/renderer/cameras/RoomsCameraBoom.bs` | new: `BGE.RoomsCameraBoom` |
| `src/source/engine/renderer/cameras/RoomsCameraBoom.spec.bs` | new |
| `docs/room-levels.md` | "Asking the level" gains rays, sight, nearby rooms, light zones; new "Keeping a camera in the level" |
| `docs/third-person-cameras.md` | a "Room levels" paragraph after "Walls on a grid" |
| `specs/2026-12-10-room-level-toolkit-plan.md` | Plan 2 status |

## The test level

Tasks 1 and 2 share this level (`row()` in the spec). Squares are listed clockwise, x to the right and -z forward, as `RoomLevel.spec.bs` does:

| Room | Index | Plan | Floor | Ceiling | Notes |
| --- | --- | --- | --- | --- | --- |
| A | 0 | x 0..100, z -100..0 | 0 | 100 | |
| B | 1 | x 100..200, z -100..0 | 20 | 120 | edge 1 (east, x = 200) narrowed to a window: `{openingBottom: 50, openingTop: 80}` |
| C | 2 | x 200..300, z -100..0 | 0 | 100 | |

- A to B: opening 20..100, with a step 0..20 on A's side.
- B to C: the window, 50..80.
- Every other edge is wall.

---

### Task 1: Query types and `RoomLevel.raycast()`

**Files:**
- Create: `src/source/engine/renderer/rooms/RoomQueries.bs`
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (import; class doc comment; private fields after `stackCount`; public `raycast()` after `getExitAreas()`; private helpers before `buildHintTops()`)
- Create: `src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs`
- Modify: `docs/room-levels.md` ("Asking the level")

**Interfaces:**
- Consumes: `RoomLevel` fields `segments`, `segmentPortal`, `segmentOpenBottom`, `segmentOpenTop`, `segmentRoom`, `roomFirstSegment`, `roomSegmentCount`, `roomFloor`, `roomCeiling`, `roomSky`, `joinTolerance`, and `findRoom(x, y, z, hint)`.
- Produces:
  - `enum BGE.RoomSurfaceKind { wall = 0, floor = 1, ceiling = 2 }`
  - `interface BGE.RoomRaycastHit { point as BGE.Math.Vector, distance as float, normal as BGE.Math.Vector, room as integer, surface as BGE.RoomSurfaceKind, segment as integer }`
  - `interface BGE.RoomQueryOptions { optional room as integer, optional minOpening as float, optional passRooms as boolean[], optional blockedRooms as boolean[] }`
  - `RoomLevel.raycast(origin as BGE.Math.Vector, direction as BGE.Math.Vector, maxDistance as float, options = {} as BGE.RoomQueryOptions) as BGE.RoomRaycastHit`: a hit, or `invalid`
  - private `RoomLevel.trace(room as integer, ox, oy, oz, dx, dy, dz, maxDistance as float, passRooms as dynamic, blockedRooms as dynamic) as float`, with a unit direction. It sets `m.traceHit` (boolean), `m.traceRoom`, `m.traceSegment` (integer), `m.traceSurface` (`BGE.RoomSurfaceKind`) and `m.traceNormalX/Y/Z` (float). Task 2 calls it.
  - private `RoomLevel.queryRoom(x as float, y as float, z as float, options as BGE.RoomQueryOptions) as integer`: `options.room`, or `findRoom()`. Task 2 calls it.

- [ ] **Step 1: Write the failing tests**

Create `src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "RoomQueries.bs"
import "../../../math/vector.bs"

namespace tests

  ' Rooms are 100 x 100 squares in plan, x to the right and -z forward. row() is A | B | C:
  ' A (floor 0) opens to B (floor 20) above a 20-high step; B looks into C through a window
  ' from 50 to 80.
  @suite("BGE.RoomLevel queries")
  class RoomLevelQueriesTests extends rooibos.BaseTestSuite

    ' A square room from (x, z) to (x + size, z - size), clockwise.
    private function square(x as float, z as float, size as float, floor as float, ceiling as float) as BGE.Room
      return {
        outline: [
          BGE.Math.VectorOps.create(x, 0, z)
          BGE.Math.VectorOps.create(x + size, 0, z)
          BGE.Math.VectorOps.create(x + size, 0, z - size)
          BGE.Math.VectorOps.create(x, 0, z - size)
        ],
        floor: floor,
        ceiling: ceiling
      }
    end function

    private function row() as BGE.RoomLevel
      a = m.square(0, 0, 100, 0, 100)
      b = m.square(100, 0, 100, 20, 120)
      b.edges = [invalid, {openingBottom: 50, openingTop: 80}]
      c = m.square(200, 0, 100, 0, 100)
      return new BGE.RoomLevel([a, b, c])
    end function

    private function v(x as float, y as float, z as float) as BGE.Math.Vector
      return BGE.Math.VectorOps.create(x, y, z)
    end function

    private function assertNear(actual as float, expected as float, message = "" as string)
      m.assertTrue(Abs(actual - expected) < 0.01, `${message} expected ${expected}, got ${actual}`)
    end function

    private function assertVector(actual as BGE.Math.Vector, x as float, y as float, z as float, message = "" as string)
      m.assertNear(actual.x, x, message + " x")
      m.assertNear(actual.y, y, message + " y")
      m.assertNear(actual.z, z, message + " z")
    end function

    @describe("raycast walls")

    @it("goes through an opening and a window to the far wall")
    function _()
      level = m.row()
      hit = level.raycast(m.v(50, 60, -50), m.v(1, 0, 0), 1000)
      m.assertNotInvalid(hit)
      m.assertNear(hit.distance, 250)
      m.assertVector(hit.point, 300, 60, -50, "point")
      m.assertVector(hit.normal, -1, 0, 0, "normal")
      m.assertEqual(hit.room, 2)
      m.assertEqual(hit.surface, BGE.RoomSurfaceKind.wall)
      m.assertEqual(level.segmentRoom[hit.segment], 2)
      m.assertEqual(level.segmentPortal[hit.segment], -1)
    end function

    @it("starts in options.room and walks back the other way")
    function _()
      level = m.row()
      hit = level.raycast(m.v(250, 60, -50), m.v(-1, 0, 0), 1000, {room: 2})
      m.assertNear(hit.distance, 250)
      m.assertVector(hit.normal, 1, 0, 0, "normal")
      m.assertEqual(hit.room, 0)
    end function

    @it("hits the step below an opening")
    function _()
      level = m.row()
      hit = level.raycast(m.v(50, 10, -50), m.v(1, 0, 0), 1000)
      m.assertNear(hit.distance, 50)
      m.assertEqual(hit.room, 0)
      m.assertEqual(hit.surface, BGE.RoomSurfaceKind.wall)
      m.assertEqual(level.segmentPortal[hit.segment], -1)
      segment = level.segments[hit.segment]
      m.assertTrue(segment.bottom <= 10 and segment.top >= 10, "the step segment")
    end function

    @it("hits the wall above a window")
    function _()
      level = m.row()
      hit = level.raycast(m.v(150, 90, -50), m.v(1, 0, 0), 1000)
      m.assertNear(hit.distance, 50)
      m.assertEqual(hit.room, 1)
      m.assertEqual(level.segmentPortal[hit.segment], -1)
      segment = level.segments[hit.segment]
      m.assertTrue(segment.bottom <= 90 and segment.top >= 90, "the wall over the window")
    end function

    @it("gives invalid when nothing is within maxDistance")
    function _()
      m.assertInvalid(m.row().raycast(m.v(50, 60, -50), m.v(1, 0, 0), 100))
    end function

    @it("gives invalid for a zero direction")
    function _()
      m.assertInvalid(m.row().raycast(m.v(50, 60, -50), m.v(0, 0, 0), 100))
    end function

    @it("hits at distance 0 when the origin is outside every room")
    function _()
      hit = m.row().raycast(m.v(500, 60, -50), m.v(2, 0, 0), 1000)
      m.assertNotInvalid(hit)
      m.assertNear(hit.distance, 0)
      m.assertVector(hit.point, 500, 60, -50, "point")
      m.assertVector(hit.normal, -1, 0, 0, "normal")
      m.assertEqual(hit.room, -1)
      m.assertEqual(hit.segment, -1)
    end function

    @describe("raycast floors and ceilings")

    @it("hits the floor, with a direction that isn't unit length")
    function _()
      hit = m.row().raycast(m.v(50, 60, -50), m.v(0, -5, 0), 1000)
      m.assertNear(hit.distance, 60)
      m.assertVector(hit.point, 50, 0, -50, "point")
      m.assertVector(hit.normal, 0, 1, 0, "normal")
      m.assertEqual(hit.surface, BGE.RoomSurfaceKind.floor)
      m.assertEqual(hit.segment, -1)
      m.assertEqual(hit.room, 0)
    end function

    @it("hits the ceiling")
    function _()
      hit = m.row().raycast(m.v(50, 60, -50), m.v(0, 1, 0), 1000)
      m.assertNear(hit.distance, 40)
      m.assertVector(hit.normal, 0, -1, 0, "normal")
      m.assertEqual(hit.surface, BGE.RoomSurfaceKind.ceiling)
    end function

    @it("goes down through an opening to the next room's floor")
    function _()
      ' falls 1 for every 2 across: crosses x 100 at y 35, meets B's floor (20) at x 130
      hit = m.row().raycast(m.v(50, 60, -50), m.v(2, -1, 0), 1000)
      m.assertNear(hit.distance, Sqr(80 * 80 + 40 * 40))
      m.assertVector(hit.point, 130, 20, -50, "point")
      m.assertEqual(hit.room, 1)
      m.assertEqual(hit.surface, BGE.RoomSurfaceKind.floor)
    end function

    @it("passes up out of a sky room, but hits its walls")
    function _()
      yard = m.square(0, 0, 100, 0, 100)
      yard.sky = true
      level = new BGE.RoomLevel([yard])
      m.assertInvalid(level.raycast(m.v(50, 50, -50), m.v(0, 1, 0), 1000))
      hit = level.raycast(m.v(50, 50, -50), m.v(1, 0, 0), 1000)
      m.assertNear(hit.distance, 50)
    end function

    @it("starts in the room at the origin's height when rooms are over rooms")
    function _()
      lower = m.square(0, 0, 100, 0, 100)
      upper = m.square(0, 0, 100, 200, 300)
      level = new BGE.RoomLevel([lower, upper])
      hit = level.raycast(m.v(50, 250, -50), m.v(0, -1, 0), 1000)
      m.assertNear(hit.distance, 50)
      m.assertEqual(hit.room, 1)
      hit = level.raycast(m.v(50, 50, -50), m.v(0, -1, 0), 1000)
      m.assertNear(hit.distance, 50)
      m.assertEqual(hit.room, 0)
    end function

    @describe("raycast options")

    @it("leaves the level through a pass room: no hit")
    function _()
      m.assertInvalid(m.row().raycast(m.v(50, 60, -50), m.v(1, 0, 0), 1000, {passRooms: [false, true, false]}))
    end function

    @it("treats the opening into a blocked room as wall")
    function _()
      level = m.row()
      hit = level.raycast(m.v(50, 60, -50), m.v(1, 0, 0), 1000, {blockedRooms: [false, true, false]})
      m.assertNear(hit.distance, 50)
      m.assertEqual(hit.room, 0)
      m.assertEqual(hit.surface, BGE.RoomSurfaceKind.wall)
      m.assertVector(hit.normal, -1, 0, 0, "normal")
      m.assertEqual(level.segmentPortal[hit.segment], 1)
    end function

  end class

end namespace
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: the build fails: `RoomQueries.bs` doesn't exist, and `raycast` / `BGE.RoomSurfaceKind` are unknown.

- [ ] **Step 3: Create the query types**

Create `src/source/engine/renderer/rooms/RoomQueries.bs`:

```brighterscript
import "../../../math/vector.bs"

namespace BGE

  ' What a BGE.RoomLevel.raycast() hit.
  enum RoomSurfaceKind
    wall = 0
    floor = 1
    ceiling = 2
  end enum

  ' Where a BGE.RoomLevel.raycast() stopped.
  interface RoomRaycastHit
    point as BGE.Math.Vector
    ' World units from the origin, along the ray
    distance as float
    ' Unit length, facing back toward the ray's side of the surface
    normal as BGE.Math.Vector
    ' The room the hit is in, or -1 when the origin was outside every room
    room as integer
    surface as BGE.RoomSurfaceKind
    ' The wall segment hit (an index into RoomLevel.segments): the opening's segment when the
    ' ray stopped at a blocked room; -1 for a floor, a ceiling or an origin outside every room
    segment as integer
  end interface

  ' Options for BGE.RoomLevel's queries (raycast(), hasLineOfSight(), findRoomsNear()).
  interface RoomQueryOptions
    ' The room the query starts in, if known (e.g. last frame's), saving a findRoom()
    optional room as integer
    ' findRoomsNear() only: the shortest opening (world units high) it follows (default 0)
    optional minOpening as float
    ' Rays leave the level through these rooms: a ray entering one has no hit (open space).
    ' One boolean per room, as findRoomsNear() returns
    optional passRooms as boolean[]
    ' Rooms never entered: an opening into one is a wall to rays, and findRoomsNear() doesn't
    ' follow it. One boolean per room
    optional blockedRooms as boolean[]
  end interface

end namespace
```

- [ ] **Step 4: Add `raycast()` and the trace to `RoomLevel`**

In `src/source/engine/renderer/rooms/RoomLevel.bs`, add the import after `import "RoomLevelData.bs"`:

```brighterscript
import "RoomQueries.bs"
```

In the class doc comment, replace the paragraph starting `' Built once (new()); the room queries are for game code:` with:

```brighterscript
  ' Built once (new()); the room queries are for game code: findRoom(), getFloor(), getCeiling(),
  ' findRoomNamed(), findRoomById(), getRoomName(), getRoomId(), getRoomProperties(), getRoomCentre(),
  ' getObjects(), raycast(), hasLineOfSight(), findRoomsNear(). A level loaded from a file
  ' (BGE.RoomLevels) also has its unitsPerMetre, textures, properties and objects.
```

After `private stackCount as integer = 0`, add:

```brighterscript

    ' The last trace()'s hit: scalars, so a trace allocates nothing
    private traceHit as boolean = false
    private traceRoom as integer = -1
    private traceSegment as integer = -1
    private traceSurface as BGE.RoomSurfaceKind = BGE.RoomSurfaceKind.wall
    private traceNormalX as float = 0.0
    private traceNormalY as float = 0.0
    private traceNormalZ as float = 0.0
```

After the `getExitAreas()` function's `end function`, add:

```brighterscript

    ' The nearest wall, floor or ceiling along a ray. The ray walks room to room: in each
    ' convex room it finds where the line leaves, and goes on only through an opening whose
    ' height range holds the line there. It passes up out of a sky room. An origin outside
    ' every room hits at once (distance 0, room -1).
    '
    ' @param {BGE.Math.Vector} origin
    ' @param {BGE.Math.Vector} direction - needn't be normalised
    ' @param {float} maxDistance - world units along the ray
    ' @param {BGE.RoomQueryOptions} [options] - room, passRooms, blockedRooms
    ' @return {BGE.RoomRaycastHit} the hit, or invalid if the ray goes maxDistance (or leaves
    '   the level) without one
    function raycast(origin as BGE.Math.Vector, direction as BGE.Math.Vector, maxDistance as float, options = {} as BGE.RoomQueryOptions) as BGE.RoomRaycastHit
      length = Sqr(direction.x * direction.x + direction.y * direction.y + direction.z * direction.z)
      if length = 0
        return invalid
      end if
      dx = direction.x / length
      dy = direction.y / length
      dz = direction.z / length
      room = m.queryRoom(origin.x, origin.y, origin.z, options)
      distance = m.trace(room, origin.x, origin.y, origin.z, dx, dy, dz, maxDistance, options.passRooms, options.blockedRooms)
      if not m.traceHit
        return invalid
      end if
      return {
        point: BGE.Math.VectorOps.create(origin.x + dx * distance, origin.y + dy * distance, origin.z + dz * distance),
        distance: distance,
        normal: BGE.Math.VectorOps.create(m.traceNormalX, m.traceNormalY, m.traceNormalZ),
        room: m.traceRoom,
        surface: m.traceSurface,
        segment: m.traceSegment
      }
    end function
```

Before `private sub buildHintTops()`, add:

```brighterscript
    ' options.room, or the room holding the point.
    private function queryRoom(x as float, y as float, z as float, options as BGE.RoomQueryOptions) as integer
      room = options.room
      if invalid = room
        return m.findRoom(x, y, z)
      end if
      return room
    end function

    ' raycast()'s walk, with a unit direction: the distance to the first wall, floor or
    ' ceiling, or maxDistance. Leaves the hit in the trace fields (traceHit false for none).
    ' firstPerson's ShipLevel.traceShot, plus the hit's details.
    private function trace(room as integer, ox as float, oy as float, oz as float, dx as float, dy as float, dz as float, maxDistance as float, passRooms as dynamic, blockedRooms as dynamic) as float
      m.traceHit = true
      m.traceRoom = room
      m.traceSegment = -1
      m.traceSurface = BGE.RoomSurfaceKind.wall
      m.traceNormalX = -dx
      m.traceNormalY = -dy
      m.traceNormalZ = -dz
      if room < 0
        return 0.0
      end if
      tolerance = m.joinTolerance
      segments = m.segments
      ' a straight line leaves each convex room once
      for hop = 0 to m.rooms.count()
        if invalid <> passRooms
          if passRooms[room]
            m.traceHit = false
            return maxDistance
          end if
        end if
        m.traceRoom = room
        ' where the line leaves this room: the nearest crossing of a segment it heads out through
        ' (segment normals face into the room)
        first = m.roomFirstSegment[room]
        last = first + m.roomSegmentCount[room] - 1
        exitT = maxDistance
        exitSegment = -1
        for s = first to last
          seg = segments[s]
          if dx * seg.normalX + dz * seg.normalZ < 0
            qx = seg.bx - seg.ax
            qz = seg.bz - seg.az
            denom = dx * qz - dz * qx
            if denom <> 0
              wx = seg.ax - ox
              wz = seg.az - oz
              u = (wx * dz - wz * dx) / denom
              if u >= -0.001 and u <= 1.001
                t = (wx * qz - wz * qx) / denom
                if t < exitT
                  exitT = t
                  exitSegment = s
                end if
              end if
            end if
          end if
        end for
        ' the floor or ceiling before that
        floor = m.roomFloor[room]
        ceiling = m.roomCeiling[room]
        y = oy + dy * exitT
        if dy < 0 and y < floor
          m.traceSurface = BGE.RoomSurfaceKind.floor
          m.traceNormalX = 0.0
          m.traceNormalY = 1.0
          m.traceNormalZ = 0.0
          return (floor - oy) / dy
        end if
        if dy > 0 and y > ceiling
          if m.roomSky[room]
            m.traceHit = false
            return maxDistance
          end if
          m.traceSurface = BGE.RoomSurfaceKind.ceiling
          m.traceNormalX = 0.0
          m.traceNormalY = -1.0
          m.traceNormalZ = 0.0
          return (ceiling - oy) / dy
        end if
        if exitT >= maxDistance
          m.traceHit = false
          return maxDistance
        end if
        ' through an opening on that edge whose height holds the line, else it's a wall
        nextRoom = -1
        opening = -1
        for s = first to last
          target = m.segmentPortal[s]
          if target >= 0 and target <> room
            if y >= m.segmentOpenBottom[s] and y <= m.segmentOpenTop[s]
              seg = segments[s]
              qx = seg.bx - seg.ax
              qz = seg.bz - seg.az
              denom = dx * qz - dz * qx
              if denom <> 0
                wx = seg.ax - ox
                wz = seg.az - oz
                u = (wx * dz - wz * dx) / denom
                t = (wx * qz - wz * qx) / denom
                if u >= -0.001 and u <= 1.001 and abs(t - exitT) < tolerance
                  nextRoom = target
                  opening = s
                end if
              end if
            end if
          end if
        end for
        blocked = false
        if nextRoom >= 0 and invalid <> blockedRooms
          blocked = blockedRooms[nextRoom]
        end if
        if nextRoom < 0 or blocked
          exitSeg = segments[exitSegment]
          m.traceNormalX = exitSeg.normalX
          m.traceNormalY = 0.0
          m.traceNormalZ = exitSeg.normalZ
          if blocked
            m.traceSegment = opening
          else
            m.traceSegment = m.wallSegmentAt(first, last, exitSegment, ox, oz, dx, dz, y, exitT)
          end if
          return exitT
        end if
        room = nextRoom
      end for
      m.traceHit = false
      return maxDistance
    end function

    ' Of room segments first..last, the wall the line crosses at exitT whose height holds y,
    ' else fallback (the segment the line left through).
    private function wallSegmentAt(first as integer, last as integer, fallback as integer, ox as float, oz as float, dx as float, dz as float, y as float, exitT as float) as integer
      tolerance = m.joinTolerance
      for s = first to last
        if m.segmentPortal[s] < 0
          seg = m.segments[s]
          if y >= seg.bottom - tolerance and y <= seg.top + tolerance
            qx = seg.bx - seg.ax
            qz = seg.bz - seg.az
            denom = dx * qz - dz * qx
            if denom <> 0
              wx = seg.ax - ox
              wz = seg.az - oz
              u = (wx * dz - wz * dx) / denom
              t = (wx * qz - wz * qx) / denom
              if u >= -0.001 and u <= 1.001 and abs(t - exitT) < tolerance
                return s
              end if
            end if
          end if
        end if
      end for
      return fallback
    end function

```

- [ ] **Step 5: Run the tests to see them pass**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS, including the 15 new `BGE.RoomLevel queries` tests.

If "passes up out of a sky room, but hits its walls" fails on the horizontal ray, check that the yard's single room has four wall segments (no openings). If "hits the wall above a window" picks the opening, check that `wallSegmentAt()` skips segments with `segmentPortal >= 0`.

- [ ] **Step 6: Add rays to the guide**

In `docs/room-levels.md`, under `## Asking the level`, add these rows to the end of the table (after the `Objects` row):

```markdown
| The nearest wall, floor or ceiling along a ray | `raycast(origin, direction, maxDistance, options)` |
```

After the table and before `Spawns and exits plug into the engine's scene flow`, add:

````markdown
### Rays

`raycast()` walks the ray room to room: through an opening only where the opening's height
holds the line, up and out of a sky room. It gives a `BGE.RoomRaycastHit` or `invalid`:

```brighterscript
hit = level.raycast(eye, aim, 2000, {room: m.room})
if invalid <> hit
  ' hit.point, hit.distance, hit.normal, hit.room
  ' hit.surface: BGE.RoomSurfaceKind.wall, .floor or .ceiling
  ' hit.segment: the wall segment (level.segments), -1 for floors and ceilings
end if
```

The direction needn't be unit length. A ray starting outside every room hits at once
(distance 0). `BGE.RoomQueryOptions` takes:

| Option | Meaning |
| --- | --- |
| `room` | the room the ray starts in, if you know it, saving a lookup |
| `passRooms` | rooms the ray leaves the level through, with no hit (open space) |
| `blockedRooms` | rooms never entered: their openings are walls |

`passRooms` and `blockedRooms` hold one boolean per room, indexed by room. Build them once,
for example from room properties:

```brighterscript
m.space = []
for r = 0 to level.rooms.count() - 1
  m.space.push(level.getRoomProperties(r).space = true)
end for
m.shotOptions = {passRooms: m.space}
```

Queries made every frame should pass an options AA kept from frame to frame, and set its
`room` before each call.
````

- [ ] **Step 7: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomQueries.bs src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs docs/room-levels.md
git commit -m "$(cat <<'EOF'
Room levels: raycast through rooms and openings (#973)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: `hasLineOfSight()` and `findRoomsNear()`

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (after `raycast()`)
- Modify: `src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs` (new `@describe` groups before `end class`)
- Modify: `docs/room-levels.md`

**Interfaces:**
- Consumes (Task 1): private `trace(room, ox, oy, oz, dx, dy, dz, maxDistance, passRooms as dynamic, blockedRooms as dynamic) as float`, which sets `m.traceHit`; private `queryRoom(x, y, z, options) as integer`; `BGE.RoomQueryOptions`.
- Produces:
  - `RoomLevel.hasLineOfSight(from as BGE.Math.Vector, target as BGE.Math.Vector, options = {} as BGE.RoomQueryOptions) as boolean`
  - `RoomLevel.findRoomsNear(room as integer, hops as integer, options = {} as BGE.RoomQueryOptions) as boolean[]`, indexed by room

- [ ] **Step 1: Write the failing tests**

In `src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs`, add before `  end class`:

```brighterscript
    @describe("hasLineOfSight")

    @it("sees through an opening and a window")
    function _()
      m.assertTrue(m.row().hasLineOfSight(m.v(50, 60, -50), m.v(250, 60, -50)))
    end function

    @it("doesn't see past the wall above a window")
    function _()
      m.assertFalse(m.row().hasLineOfSight(m.v(150, 90, -50), m.v(250, 90, -50)))
    end function

    @it("doesn't see through the step below an opening")
    function _()
      ' crosses x 100 at y 17.5, under the opening's bottom (20)
      m.assertFalse(m.row().hasLineOfSight(m.v(50, 10, -50), m.v(150, 25, -50)))
    end function

    @it("sees across a pass room, but not into a blocked one")
    function _()
      level = m.row()
      m.assertTrue(level.hasLineOfSight(m.v(50, 60, -50), m.v(250, 60, -50), {passRooms: [false, true, false]}))
      m.assertFalse(level.hasLineOfSight(m.v(50, 60, -50), m.v(250, 60, -50), {blockedRooms: [false, true, false]}))
    end function

    @it("sees nothing from outside every room, but a point sees itself")
    function _()
      level = m.row()
      m.assertFalse(level.hasLineOfSight(m.v(500, 60, -50), m.v(50, 60, -50)))
      m.assertTrue(level.hasLineOfSight(m.v(50, 60, -50), m.v(50, 60, -50)))
    end function

    @it("sees a target just in front of a wall")
    function _()
      m.assertTrue(m.row().hasLineOfSight(m.v(50, 60, -50), m.v(99.8, 60, -50)))
    end function

    @describe("findRoomsNear")

    @it("finds rooms within a number of openings")
    function _()
      level = m.row()
      m.assertEqual(level.findRoomsNear(0, 0), [true, false, false])
      m.assertEqual(level.findRoomsNear(0, 1), [true, true, false])
      m.assertEqual(level.findRoomsNear(0, 2), [true, true, true])
    end function

    @it("skips openings lower than minOpening, and blocked rooms")
    function _()
      level = m.row()
      ' the window is 30 high, the opening to B 80
      m.assertEqual(level.findRoomsNear(0, 2, {minOpening: 40}), [true, true, false])
      m.assertEqual(level.findRoomsNear(0, 2, {blockedRooms: [false, true, false]}), [true, false, false])
    end function

    @it("finds nothing from room -1")
    function _()
      m.assertEqual(m.row().findRoomsNear(-1, 2), [false, false, false])
    end function
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: the build fails: `hasLineOfSight` and `findRoomsNear` are unknown.

- [ ] **Step 3: Implement**

In `src/source/engine/renderer/rooms/RoomLevel.bs`, after the `raycast()` function's `end function`, add:

```brighterscript

    ' Whether nothing solid lies between two points (raycast()'s walk, without building a hit,
    ' so it allocates nothing). From outside every room, nothing is in sight.
    '
    ' @param {BGE.Math.Vector} from
    ' @param {BGE.Math.Vector} target
    ' @param {BGE.RoomQueryOptions} [options] - room (from's), passRooms, blockedRooms
    ' @return {boolean}
    function hasLineOfSight(from as BGE.Math.Vector, target as BGE.Math.Vector, options = {} as BGE.RoomQueryOptions) as boolean
      dx = target.x - from.x
      dy = target.y - from.y
      dz = target.z - from.z
      distance = Sqr(dx * dx + dy * dy + dz * dz)
      if distance < 0.001
        return true
      end if
      room = m.queryRoom(from.x, from.y, from.z, options)
      travelled = m.trace(room, from.x, from.y, from.z, dx / distance, dy / distance, dz / distance, distance, options.passRooms, options.blockedRooms)
      if not m.traceHit
        return true
      end if
      ' a target touching a wall still counts as seen
      return travelled >= distance - m.joinTolerance
    end function

    ' Per room, whether it's `room` or reached from it through at most `hops` openings.
    '
    ' @param {integer} room - room index (-1 finds nothing)
    ' @param {integer} hops
    ' @param {BGE.RoomQueryOptions} [options] - minOpening (openings lower than it aren't
    '   followed), blockedRooms (never reached)
    ' @return {boolean[]} indexed by room
    function findRoomsNear(room as integer, hops as integer, options = {} as BGE.RoomQueryOptions) as boolean[]
      near = [] as boolean[]
      for r = 0 to m.rooms.count() - 1
        near.push(false)
      end for
      if room < 0
        return near
      end if
      minOpening = options.minOpening
      if invalid = minOpening
        minOpening = 0.0
      end if
      blockedRooms = options.blockedRooms
      near[room] = true
      frontier = [room] as integer[]
      for hop = 1 to hops
        nextFrontier = [] as integer[]
        for each r in frontier
          first = m.roomFirstSegment[r]
          for s = first to first + m.roomSegmentCount[r] - 1
            target = m.segmentPortal[s]
            if target >= 0
              if not near[target] and m.segmentOpenTop[s] - m.segmentOpenBottom[s] >= minOpening
                blocked = false
                if invalid <> blockedRooms
                  blocked = blockedRooms[target]
                end if
                if not blocked
                  near[target] = true
                  nextFrontier.push(target)
                end if
              end if
            end if
          end for
        end for
        frontier = nextFrontier
      end for
      return near
    end function
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS, including the 9 new tests.

- [ ] **Step 5: Add sight and nearby rooms to the guide**

In `docs/room-levels.md`'s `## Asking the level` table, after the `raycast` row, add:

```markdown
| Whether one point can see another | `hasLineOfSight(from, target, options)` |
| Rooms within N openings | `findRoomsNear(room, hops, options)`: a boolean per room |
```

At the end of the `### Rays` section (after "Queries made every frame should pass an options AA..."), add:

````markdown
### Sight and nearby rooms

`hasLineOfSight()` is the same walk without building a hit, so it's cheap enough for every
enemy, a few times a second. A target right against a wall still counts as seen.

`findRoomsNear(room, hops, options)` gives a boolean per room: the room itself, and the rooms
reached through at most `hops` openings. Set `minOpening` to skip openings too low to pass
(a hatch a drone can't fly through), and `blockedRooms` to stop at rooms. Its result works as
another query's `passRooms` or `blockedRooms`:

```brighterscript
m.wakeRooms = level.findRoomsNear(m.room, 2, {blockedRooms: m.space})
m.moveRooms = level.findRoomsNear(m.room, 1, {minOpening: 2 * m.radius, blockedRooms: m.space})
```
````

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelQueries.spec.bs docs/room-levels.md
git commit -m "$(cat <<'EOF'
Room levels: line of sight and rooms within N openings (#973)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: `BGE.roomLightZones()`

**Files:**
- Create: `src/source/engine/renderer/lighting/RoomLightZones.bs`
- Create: `src/source/engine/renderer/lighting/RoomLightZones.spec.bs`
- Modify: `docs/room-levels.md`

**Interfaces:**
- Consumes: `RoomLevel.rooms`, `RoomLevel.getRoomCentre(r) as BGE.Math.Vector` (centre of the outline, y = the floor); `BGE.Light` (`type`, `enabled`, `intensity`), `BGE.PointLight` (`position`, `range`), `BGE.LightType.point`.
- Produces: `BGE.roomLightZones(level as BGE.RoomLevel, lights as BGE.Light[], height as float) as integer[]`: per room, an index into `lights`, or -1.

firstPerson's version averages segment start points rather than the outline's points, and doesn't check `enabled`. Plan 6 checks that its baked gun shading still matches.

- [ ] **Step 1: Write the failing test**

Create `src/source/engine/renderer/lighting/RoomLightZones.spec.bs`:

```brighterscript
import "RoomLightZones.bs"
import "Light.bs"
import "../rooms/RoomLevel.bs"
import "../../../math/vector.bs"

namespace tests

  @suite("BGE.roomLightZones")
  class RoomLightZonesTests extends rooibos.BaseTestSuite

    ' A square room from (x, z) to (x + size, z - size), clockwise.
    private function square(x as float, z as float, size as float, floor as float) as BGE.Room
      return {
        outline: [
          BGE.Math.VectorOps.create(x, 0, z)
          BGE.Math.VectorOps.create(x + size, 0, z)
          BGE.Math.VectorOps.create(x + size, 0, z - size)
          BGE.Math.VectorOps.create(x, 0, z - size)
        ],
        floor: floor,
        ceiling: floor + 100
      }
    end function

    @describe("roomLightZones")

    @it("picks the strongest enabled point light at each room's middle, or -1")
    function _()
      ' centres at floor + 10: A (50, 10, -50), B (150, 30, -50), C (250, 10, -50)
      level = new BGE.RoomLevel([m.square(0, 0, 100, 0), m.square(100, 0, 100, 20), m.square(200, 0, 100, 0)])
      off = new BGE.PointLight(BGE.Math.VectorOps.create(150, 30, -50), 100, BGE.ColorsRGB.White, 5)
      off.enabled = false
      lights = [
        new BGE.DirectionalLight(BGE.Math.VectorOps.create(0, -1, 0))
        ' 40 from A's middle: 0.6 there
        new BGE.PointLight(BGE.Math.VectorOps.create(50, 10, -90), 100)
        ' at A's middle: 1.0
        new BGE.PointLight(BGE.Math.VectorOps.create(50, 10, -50), 100)
        ' at B's middle; just out of reach of A's and C's (about 102 away)
        new BGE.PointLight(BGE.Math.VectorOps.create(150, 30, -50), 100)
        off
      ] as BGE.Light[]
      m.assertEqual(BGE.roomLightZones(level, lights, 10), [2, 3, -1])
    end function

    @it("gives -1 for every room with no lights")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 100, 0), m.square(100, 0, 100, 20)])
      m.assertEqual(BGE.roomLightZones(level, [] as BGE.Light[], 10), [-1, -1])
    end function

  end class

end namespace
```

- [ ] **Step 2: Run the test to see it fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: the build fails: `RoomLightZones.bs` doesn't exist.

- [ ] **Step 3: Implement**

Create `src/source/engine/renderer/lighting/RoomLightZones.bs`:

```brighterscript
import "Light.bs"
import "../rooms/RoomLevel.bs"
import "../../../math/vector.bs"

namespace BGE

  ' Per room, the point light that's strongest at the room's middle at `height` over its floor
  ' (an index into `lights`), or -1 if none reaches there. Rooms sharing one are lit alike, so a
  ' stair step or doorway takes its neighbours' light: use it to pick a baked shading per room.
  ' Disabled lights and lights of other types are skipped; strength is intensity, fading to
  ' nothing at the light's range.
  '
  ' @param {BGE.RoomLevel} level
  ' @param {BGE.Light[]} lights
  ' @param {float} height - world units over each room's floor
  ' @return {integer[]} indexed by room
  function roomLightZones(level as BGE.RoomLevel, lights as BGE.Light[], height as float) as integer[]
    zones = [] as integer[]
    for r = 0 to level.rooms.count() - 1
      centre = level.getRoomCentre(r)
      cy = centre.y + height
      best = -1
      bestStrength = 0.0
      for i = 0 to lights.count() - 1
        light = lights[i]
        if light.enabled and light.type = BGE.LightType.point
          point = light as BGE.PointLight
          dx = point.position.x - centre.x
          dy = point.position.y - cy
          dz = point.position.z - centre.z
          distance = Sqr(dx * dx + dy * dy + dz * dz)
          if distance < point.range
            strength = point.intensity * (1 - distance / point.range)
            if strength > bestStrength
              bestStrength = strength
              best = i
            end if
          end if
        end if
      end for
      zones.push(best)
    end for
    return zones
  end function

end namespace
```

- [ ] **Step 4: Run the test to see it pass**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS, including the 2 new tests.

- [ ] **Step 5: Add light zones to the guide**

In `docs/room-levels.md`'s `## Asking the level` table, after the `findRoomsNear` row, add:

```markdown
| The strongest light in each room | `BGE.roomLightZones(level, lights, height)`: a light index per room, or -1 |
```

At the end of `### Sight and nearby rooms` (after its code block), add:

```markdown
### Light zones

`BGE.roomLightZones(level, lights, height)` gives, per room, the point light strongest at the
room's middle, `height` over its floor (an index into `lights`), or -1. Rooms sharing a light
are lit alike, so a game can bake one shading per light and pick it by room, as firstPerson
does for its gun.
```

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/renderer/lighting/RoomLightZones.bs src/source/engine/renderer/lighting/RoomLightZones.spec.bs docs/room-levels.md
git commit -m "$(cat <<'EOF'
Room levels: light zones per room (#973)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: `BGE.RoomsCameraBoom`, docs and the full check

**Files:**
- Create: `src/source/engine/renderer/cameras/RoomsCameraBoom.bs`
- Create: `src/source/engine/renderer/cameras/RoomsCameraBoom.spec.bs`
- Modify: `docs/room-levels.md`, `docs/third-person-cameras.md`
- Modify: `specs/2026-12-10-room-level-toolkit-plan.md` (Plan 2's status row)

**Interfaces:**
- Consumes: `BGE.CameraBoom` (`renderer/cameras/CameraBoom.bs`): `sub new(game, args)` (it `append`s args, but a subclass's declared fields are reset after `super()`, so set them after it, as `GridWallsCameraBoom` does); `probeRadius`, `minDistance`; `protected function unblockedDistance(lookAt, direction, wanted) as float`, with direction unit length. Task 1: `RoomLevel.raycast(origin, direction, maxDistance, options) as BGE.RoomRaycastHit`; `RoomLevel.findRoom(x, y, z, hint)`; `BGE.RoomQueryOptions`.
- Produces: `BGE.RoomsCameraBoom(game as BGE.Game, level as BGE.RoomLevel, args = {} as roAssociativeArray)`, with `args.queryOptions` (`passRooms`, `blockedRooms`) besides CameraBoom's fields.

- [ ] **Step 1: Write the failing tests**

Create `src/source/engine/renderer/cameras/RoomsCameraBoom.spec.bs`:

```brighterscript
import "RoomsCameraBoom.bs"
import "../rooms/RoomLevel.bs"
import "../../Game.bs"
import "../../../math/vector.bs"

namespace tests

  ' Room A (x 0..100, floor 0, ceiling 100) opens to room B (x 100..200, floor 20, ceiling 120)
  ' above a 20-high step; both z -100..0.
  @suite("BGE.RoomsCameraBoom")
  class RoomsCameraBoomTests extends rooibos.BaseTestSuite

    game as BGE.Game
    level as BGE.RoomLevel

    protected override function beforeEach()
      m.game = new BGE.Game(320, 240)
      m.level = new BGE.RoomLevel([m.square(0, 0), m.square(100, 20)])
    end function

    ' A 100 square room from (x, 0) to (x + 100, -100), clockwise.
    private function square(x as float, floor as float) as BGE.Room
      return {
        outline: [
          BGE.Math.VectorOps.create(x, 0, 0)
          BGE.Math.VectorOps.create(x + 100, 0, 0)
          BGE.Math.VectorOps.create(x + 100, 0, -100)
          BGE.Math.VectorOps.create(x, 0, -100)
        ],
        floor: floor,
        ceiling: floor + 100
      }
    end function

    private function makeBoom(args = {} as roAssociativeArray) as BGE.RoomsCameraBoom
      args.probeRadius = 5.0
      args.minDistance = 10.0
      return new BGE.RoomsCameraBoom(m.game, m.level, args)
    end function

    private function v(x as float, y as float, z as float) as BGE.Math.Vector
      return BGE.Math.VectorOps.create(x, y, z)
    end function

    private function assertNear(actual as float, expected as float, message = "" as string)
      m.assertTrue(Abs(actual - expected) < 0.01, `${message} expected ${expected}, got ${actual}`)
    end function

    @describe("update")

    @it("keeps the wanted position inside the room")
    function _()
      boom = m.makeBoom()
      position = boom.update(m.v(50, 60, -50), m.v(50, 60, -90), 0.016)
      m.assertNear(position.z, -90)
      m.assertFalse(boom.isBlocked())
    end function

    @it("stops probeRadius short of a wall")
    function _()
      boom = m.makeBoom()
      position = boom.update(m.v(50, 60, -50), m.v(50, 60, 150), 0.016)
      m.assertNear(position.z, -5)
      m.assertTrue(boom.isBlocked())
    end function

    @it("sees through an opening into the next room")
    function _()
      boom = m.makeBoom()
      position = boom.update(m.v(50, 60, -50), m.v(180, 60, -50), 0.016)
      m.assertNear(position.x, 180)
      m.assertFalse(boom.isBlocked())
    end function

    @it("is blocked by the step below an opening")
    function _()
      boom = m.makeBoom()
      position = boom.update(m.v(50, 15, -50), m.v(180, 15, -50), 0.016)
      m.assertNear(position.x, 95)
      m.assertTrue(boom.isBlocked())
    end function

    @it("never comes closer than minDistance")
    function _()
      boom = m.makeBoom()
      position = boom.update(m.v(98, 15, -50), m.v(200, 15, -50), 0.016)
      m.assertNear(position.x, 108)
    end function

    @it("ignores a probe ray starting outside every room")
    function _()
      ' the probe's +z side starts at z 3, outside room A
      boom = m.makeBoom()
      position = boom.update(m.v(50, 60, -2), m.v(180, 60, -2), 0.016)
      m.assertNear(position.x, 180)
    end function

    @it("takes blockedRooms from queryOptions")
    function _()
      boom = m.makeBoom({queryOptions: {blockedRooms: [false, true]}})
      position = boom.update(m.v(50, 60, -50), m.v(180, 60, -50), 0.016)
      m.assertNear(position.x, 95)
      m.assertTrue(boom.isBlocked())
    end function

  end class

end namespace
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: the build fails: `RoomsCameraBoom.bs` doesn't exist.

- [ ] **Step 3: Implement**

Create `src/source/engine/renderer/cameras/RoomsCameraBoom.bs`:

```brighterscript
import "../../../math/math.bs"
import "../../../math/vector.bs"
import "../rooms/RoomLevel.bs"
import "../rooms/RoomQueries.bs"
import "CameraBoom.bs"

namespace BGE

  ' A camera boom for room levels (BGE.RoomLevel): it pulls in where the level's walls, floors
  ' and ceilings would come between the camera and what it looks at, by raycasting the level
  ' rather than colliders, so the rooms need no colliders.
  '
  '   boom = new BGE.RoomsCameraBoom(m.game, level, {probeRadius: 10, minDistance: 25})
  '
  ' Rays go down the middle and from four points round the probe circle (those outside every
  ' room are skipped), each stopping probeRadius short of its hit.
  class RoomsCameraBoom extends BGE.CameraBoom

    protected level as BGE.RoomLevel
    ' passRooms and blockedRooms for the rays (room is set per ray)
    protected rayOptions as BGE.RoomQueryOptions = {}
    ' The room the look-at point was in last frame, as findRoom()'s hint
    private lookAtRoom as integer = -1

    ' @param {BGE.Game} game
    ' @param {BGE.RoomLevel} level - the rooms that block the camera
    ' @param {roAssociativeArray} args - CameraBoom's fields, and queryOptions
    '   (BGE.RoomQueryOptions: passRooms, blockedRooms)
    sub new(game as BGE.Game, level as BGE.RoomLevel, args = {} as roAssociativeArray)
      super(game, args)
      m.level = level
      ' set after super(), which can't see this class's fields; copied so the rays' room
      ' doesn't change the caller's options
      m.rayOptions = {}
      queryOptions = args.queryOptions
      if invalid <> queryOptions
        if invalid <> queryOptions.passRooms
          m.rayOptions.passRooms = queryOptions.passRooms
        end if
        if invalid <> queryOptions.blockedRooms
          m.rayOptions.blockedRooms = queryOptions.blockedRooms
        end if
      end if
      m.lookAtRoom = -1
    end sub

    ' The farthest the camera can be along `direction` before a probe ray hits the level.
    protected override function unblockedDistance(lookAt as BGE.Math.Vector, direction as BGE.Math.Vector, wanted as float) as float
      level = m.level
      room = level.findRoom(lookAt.x, lookAt.y, lookAt.z, m.lookAtRoom)
      m.lookAtRoom = room
      allowed = m.probeDistance(lookAt, room, direction, wanted)
      helper = BGE.Math.VectorOps.create(0, 1, 0)
      if Abs(direction.y) > 0.9
        helper = BGE.Math.VectorOps.create(1, 0, 0)
      end if
      across = BGE.Math.VectorOps.getNormalizedCopy(BGE.Math.VectorOps.crossProduct(direction, helper))
      up = BGE.Math.VectorOps.crossProduct(direction, across)
      r = m.probeRadius
      offsets = [BGE.Math.VectorOps.scale(across, r), BGE.Math.VectorOps.scale(across, -r), BGE.Math.VectorOps.scale(up, r), BGE.Math.VectorOps.scale(up, -r)]
      for each offset in offsets
        origin = BGE.Math.VectorOps.add(lookAt, offset)
        originRoom = level.findRoom(origin.x, origin.y, origin.z, room)
        if originRoom >= 0
          allowed = BGE.Math.Min(allowed, m.probeDistance(origin, originRoom, direction, wanted))
        end if
      end for
      return BGE.Math.Clamp(allowed, BGE.Math.Min(m.minDistance, wanted), wanted)
    end function

    ' How far along `direction` from origin the camera may go: probeRadius short of the
    ' ray's hit, or `wanted` with none.
    private function probeDistance(origin as BGE.Math.Vector, room as integer, direction as BGE.Math.Vector, wanted as float) as float
      options = m.rayOptions
      options.room = room
      hit = m.level.raycast(origin, direction, wanted + m.probeRadius, options)
      if invalid = hit
        return wanted
      end if
      return hit.distance - m.probeRadius
    end function

  end class

end namespace
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS, including the 7 new tests.

These are the numbers the tests expect, for checking a failure:
- **Wall:** the centre ray hits z = 0 at 50, so 45 along, and the camera ends at z = -5.
- **Step:** the y = 15 ray hits the step at x = 100. The probe at y = 20 passes, because the opening's bottom is 20. The camera ends at x = 95.
- **minDistance:** the hit is 2 away, 2 - 5 = -3, which clamps up to 10, so x = 108.
- **Outside probe:** that probe starts at z = 3. Without the skip it would hit at distance 0 and pull the camera in to minDistance.

- [ ] **Step 5: Docs**

In `docs/room-levels.md`, after the `### Light zones` section and before `Spawns and exits plug into the engine's scene flow`, add:

````markdown
### Keeping a camera in the level

`BGE.RoomsCameraBoom` keeps an orbit or chase camera from passing through the level's walls,
floors and ceilings. It raycasts the level, so rooms need no colliders:

```brighterscript
m.orbit = new BGE.OrbitCamera(camera, m.player, {
  boom: new BGE.RoomsCameraBoom(m.game, level, {
    probeRadius: 10,
    minDistance: 25,
    queryOptions: {blockedRooms: m.closedRooms}
  })
})
```

It takes `BGE.CameraBoom`'s fields, and `queryOptions` (`passRooms`, `blockedRooms`). See
[Third-Person Cameras](/third-person-cameras).
````

In `docs/third-person-cameras.md`, after the `### Walls on a grid` section (after "It takes the same fields as `BGE.CameraBoom`. Override `isBlockedAt(x, z)` to block on something besides the map's solid cells.") and before `## Chase cameras for vehicles`, add:

````markdown
### Room levels

For a `BGE.RoomLevel`, use a `BGE.RoomsCameraBoom`. It casts its probe rays
through the level's rooms with `level.raycast()`, so a camera follows the
player through doorways but not through walls, floors or ceilings.

```brighterscript
boom = new BGE.RoomsCameraBoom(m.game, level, {probeRadius: 10, minDistance: 25})
```

It takes the same fields as `BGE.CameraBoom`, and `queryOptions` for the rays'
`passRooms` and `blockedRooms`. See [Room Levels](/room-levels).
````

In `specs/2026-12-10-room-level-toolkit-plan.md`, change the Plan 2 row's status from `outline below` to `written: ...-plan-2-queries.md`.

- [ ] **Step 6: Run the full check**

Run: `npm run check` (repo root)
Expected: lint and validate are clean and all 8 shards pass. `[error]` lines from the loader's bad-file tests are expected output.

- [ ] **Step 7: Commit**

```bash
git add src/source/engine/renderer/cameras/RoomsCameraBoom.bs src/source/engine/renderer/cameras/RoomsCameraBoom.spec.bs docs/room-levels.md docs/third-person-cameras.md specs/2026-12-10-room-level-toolkit-plan.md
git commit -m "$(cat <<'EOF'
Room levels: a camera boom that stays inside the rooms (#973)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```
