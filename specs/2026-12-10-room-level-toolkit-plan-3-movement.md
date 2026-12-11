# Room Level Toolkit Plan 3: Movement and MovementWorld (#974)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bodies that walk and fly through a `BGE.RoomLevel` (firstPerson's player and drone
collision, moved into the engine), entity tracking like `SolidWorld`'s, and a
`BGE.MovementWorld` interface that `SolidWorld` and `RoomLevel` both fit so a scene can resolve
either with `trackedWorld`.

**Architecture:** `BGE.RoomBody` (new file) holds a body's size, state, scratch arrays and one
reused result, and does the movement maths against a level it's handed; `RoomLevel` gains thin
`moveAndSlide` / `fits` / `isFree` wrappers and the tracking list. `RoomBody.bs` and
`RoomLevel.bs` import each other (as `Game.bs` and `GameEntity.bs` do), which keeps
`RoomLevel.bs` from growing past ~1300 lines. `MovementWorld` is a plain interface in
`colliders/`; bsc v1 checks structural compatibility, so its optional parameters are declared
optional in the interface (checked: a required interface parameter won't take a class method
whose parameter is optional).

**Tech Stack:** BrighterScript (bsc v1 alpha), Rooibos headless specs, brs-cli.

Spec: `specs/2026-12-10-room-level-toolkit-design.md` §4. Roadmap:
`specs/2026-12-10-room-level-toolkit-plan.md`. Stacked on Plan 2 (`feature/room-level-queries`,
PR #990).

## Global Constraints

- CLAUDE.md conventions: no single-line `if`; no `??`; real types (no `as object` / `as dynamic`
  unless a union with `invalid` is needed); `=` never between two objects; `import` every file
  whose symbols you use; no `continue for` after an inner loop; doc comments are for consumers,
  rationale goes in short inline comments.
- Per-frame code (`moveIn`, `walk`, `tryMove`, `reach`, `findNearRooms`, `pushOutOfWalls`,
  `fall`, `fly`, `fitsIn`, `resolveTracked`): no allocation per call, no `??`, level arrays read
  into locals before loops.
- Spec files need `@describe` groups. Room specs live in `src/source/engine/renderer/rooms/`
  (the `renderer-parts` shard: `TEST_SHARDS=renderer-parts npm run test:ci`); collider specs in
  `src/source/engine/colliders/` (the `engine` shard: `TEST_SHARDS=engine npm run test:ci`).
- `npm run lint` and the shard's tests pass before each commit; `npm run check` passes before the
  last task's commit.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Movement semantics are firstPerson's (`examples/firstPerson/src/source/Entities/Player.bs`
  and `Drone.bs`) except where this plan says otherwise.

## Shared test levels

Rooms are 100 x 100 squares in plan, z from 0 to -100, outlines clockwise
`(x, z) (x+100, z) (x+100, z-100) (x, z-100)`, so edge 1 is the right side (x + 100).

- `steps()`: a row along +x.
  - A (0): x 0..100, floor 0, ceiling 100.
  - B (1): x 100..200, floor 10, ceiling 100. A to B is a 10 step.
  - C (2): x 200..300, floor 40, ceiling 140. B to C is a 30 riser.
  - D (3): x 300..400, floor 0, ceiling 120. C to D is a 40 drop.
- `doors(edge)`: A (0) x 0..100 and B (1) x 100..200, both floor 0, ceiling 100; A's edge 1 is
  `edge`.
- `gap()`: A (0) x 0..100, z 0..-100, and B (1) a 10-wide strip x 100..200, z -45..-55, both
  floor 0, ceiling 100.
- The walker is `{radius: 10, height: 60, stepUp: 15, gravity: 100}`; the flyer is
  `{radius: 10, flying: true}`.

---

### Task 1: Walking bodies

**Files:**
- Create: `src/source/engine/renderer/rooms/RoomMovement.bs`
- Create: `src/source/engine/renderer/rooms/RoomBody.bs`
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (import, `moveAndSlide`)
- Test: `src/source/engine/renderer/rooms/RoomBodyWalking.spec.bs`

**Interfaces:**
- Consumes: `RoomLevel.findRoom(x, y, z, hint)`, `containsPoint(r, x, z)`, `joinTolerance`, and
  the public arrays `segments`, `segmentPortal`, `segmentOpenBottom`, `segmentOpenTop`,
  `roomFirstSegment`, `roomSegmentCount`, `roomFloor`, `roomCeiling`, `roomSky`.
- Produces:
  - `BGE.RoomBodyOptions`, `BGE.RoomSlideResult`, `BGE.RoomTrackOptions` (RoomMovement.bs).
  - `class BGE.RoomBody`:
    - Fields: `radius`, `height`, `stepUp`, `gravity`, `flying`, `blockedRooms as boolean[]`,
      `room`, `x`, `y`, `z`, `fallSpeed`, `grounded`, `lastResult as BGE.RoomSlideResult`.
    - `new(options as BGE.RoomBodyOptions)`.
    - `placeAt(level as BGE.RoomLevel, position as BGE.Math.Vector) as boolean`.
    - `moveIn(level, dx, dy, dz, dt) as BGE.RoomSlideResult`.
  - `RoomLevel.moveAndSlide(body as BGE.RoomBody, dx as float, dy as float, dz as float, dt = 0.0 as float) as BGE.RoomSlideResult`.

- [ ] **Step 1: Write the interfaces file**

`src/source/engine/renderer/rooms/RoomMovement.bs`:

```brighterscript
namespace BGE

  ' Options for `new BGE.RoomBody()`. Sizes are world units.
  interface RoomBodyOptions extends roAssociativeArray
    ' How far walls stay from the centre: a walker's circle, a flyer's sphere
    radius as float
    ' A walker's head over its feet: the clearance an opening needs. Default radius * 4
    optional height as float
    ' The highest step or sill a walker climbs without stopping or falling. Default 0
    optional stepUp as float
    ' A walker's fall acceleration, units per second per second. 0 (the default) makes every
    ' drop a step
    optional gravity as float
    ' True for a flyer: a sphere that moves in x, y and z and never falls
    optional flying as boolean
    ' Per room index: true where the body may not go
    optional blockedRooms as boolean[]
  end interface

  ' What `BGE.RoomLevel.moveAndSlide()` returns. Each body has one and reuses it: read it before
  ' the body moves again.
  interface RoomSlideResult
    x as float
    ' A walker's feet, a flyer's centre
    y as float
    z as float
    ' The room it's in now (-1 for a body not placed in any room)
    room as integer
    ' True if it couldn't make the whole move: it slid, or stayed put
    blocked as boolean
    ' True on the move a fall ended
    landed as boolean
    ' How far a walker just stepped up (+) or down (-) without falling, for a camera to ease
    ' the eye after it; 0 otherwise
    stepHeight as float
  end interface

  ' Options for `BGE.RoomLevel.track()`: a `BGE.RoomBodyOptions` without the radius.
  interface RoomTrackOptions extends roAssociativeArray
    optional height as float
    optional stepUp as float
    optional gravity as float
    optional flying as boolean
    optional blockedRooms as boolean[]
  end interface

end namespace
```

- [ ] **Step 2: Write the failing walking spec**

`src/source/engine/renderer/rooms/RoomBodyWalking.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "RoomBody.bs"
import "../../../math/vector.bs"

namespace tests

  ' See "Shared test levels" in specs/2026-12-10-room-level-toolkit-plan-3-movement.md.
  @suite("BGE.RoomBody walking")
  class RoomBodyWalkingTests extends rooibos.BaseTestSuite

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

    private function steps() as BGE.RoomLevel
      return new BGE.RoomLevel([
        m.square(0, 0, 100, 0, 100)
        m.square(100, 0, 100, 10, 100)
        m.square(200, 0, 100, 40, 140)
        m.square(300, 0, 100, 0, 120)
      ])
    end function

    private function doors(edge as BGE.RoomEdge) as BGE.RoomLevel
      a = m.square(0, 0, 100, 0, 100)
      a.edges = [invalid, edge]
      return new BGE.RoomLevel([a, m.square(100, 0, 100, 0, 100)])
    end function

    private function gap() as BGE.RoomLevel
      strip = {
        outline: [
          BGE.Math.VectorOps.create(100, 0, -45)
          BGE.Math.VectorOps.create(200, 0, -45)
          BGE.Math.VectorOps.create(200, 0, -55)
          BGE.Math.VectorOps.create(100, 0, -55)
        ],
        floor: 0,
        ceiling: 100
      } as BGE.Room
      return new BGE.RoomLevel([m.square(0, 0, 100, 0, 100), strip])
    end function

    private function walker() as BGE.RoomBody
      return new BGE.RoomBody({radius: 10, height: 60, stepUp: 15, gravity: 100})
    end function

    private function at(x as float, y as float, z as float) as BGE.Math.Vector
      return BGE.Math.VectorOps.create(x, y, z)
    end function

    private sub assertClose(expected as float, actual as float, label as string)
      m.assertTrue(Abs(expected - actual) < 0.01, label + ": expected " + expected.toStr() + " but got " + actual.toStr())
    end sub

    @describe("new and placeAt")

    @it("defaults a body to a walker four radii tall with no step and no gravity")
    function _()
      body = new BGE.RoomBody({radius: 10})
      m.assertEqual(body.radius, 10.0)
      m.assertEqual(body.height, 40.0)
      m.assertEqual(body.stepUp, 0.0)
      m.assertEqual(body.gravity, 0.0)
      m.assertFalse(body.flying)
      m.assertEqual(body.room, -1)
    end function

    @it("reads its size and blocked rooms from the options")
    function _()
      body = new BGE.RoomBody({radius: 10, height: 60, stepUp: 15, gravity: 100, flying: true, blockedRooms: [false, true]})
      m.assertEqual(body.height, 60.0)
      m.assertEqual(body.stepUp, 15.0)
      m.assertEqual(body.gravity, 100.0)
      m.assertTrue(body.flying)
      m.assertTrue(body.blockedRooms[1])
    end function

    @it("stands a walker on the floor of its room when within stepUp of it")
    function _()
      body = m.walker()
      m.assertTrue(body.placeAt(m.steps(), m.at(50, 3, -50)))
      m.assertEqual(body.room, 0)
      m.assertClose(0, body.y, "y")
      m.assertTrue(body.grounded)
    end function

    @it("leaves a walker high above its floor to fall")
    function _()
      body = m.walker()
      m.assertTrue(body.placeAt(m.steps(), m.at(50, 50, -50)))
      m.assertClose(50, body.y, "y")
      m.assertFalse(body.grounded)
    end function

    @it("is false, with room -1, outside every room")
    function _()
      body = m.walker()
      m.assertFalse(body.placeAt(m.steps(), m.at(-50, 0, -50)))
      m.assertEqual(body.room, -1)
    end function

    @it("is false in a blocked room")
    function _()
      body = new BGE.RoomBody({radius: 10, blockedRooms: [true]})
      m.assertFalse(body.placeAt(m.steps(), m.at(50, 0, -50)))
      m.assertEqual(body.room, -1)
    end function

    @describe("walking")

    @it("moves by dx and dz")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(50, 0, -50))
      result = level.moveAndSlide(body, 5, 0, -3, 0.1)
      m.assertClose(55, result.x, "x")
      m.assertClose(-53, result.z, "z")
      m.assertClose(55, body.x, "body x")
      m.assertEqual(result.room, 0)
      m.assertFalse(result.blocked)
    end function

    @it("ignores dy")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(50, 0, -50))
      result = level.moveAndSlide(body, 0, 30, 0, 0.1)
      m.assertClose(0, result.y, "y")
    end function

    @it("is pushed out of a wall it walks into, sliding along it")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(50, 0, -15))
      result = level.moveAndSlide(body, 5, 0, 10, 0.1)
      m.assertClose(55, result.x, "x")
      m.assertClose(-10, result.z, "z")
      m.assertFalse(result.blocked)
    end function

    @it("moves along x only when the whole move would leave the room")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(50, 0, -15))
      result = level.moveAndSlide(body, 5, 0, 20, 0.1)
      m.assertClose(55, result.x, "x")
      m.assertClose(-15, result.z, "z")
      m.assertTrue(result.blocked)
    end function

    @it("stays put when no part of the move fits")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(50, 0, -15))
      result = level.moveAndSlide(body, 0, 0, 20, 0.1)
      m.assertClose(50, result.x, "x")
      m.assertClose(-15, result.z, "z")
      m.assertTrue(result.blocked)
    end function

    @it("doesn't move a body that isn't in a room")
    function _()
      level = m.steps()
      body = m.walker()
      result = level.moveAndSlide(body, 5, 0, 0, 0.1)
      m.assertEqual(result.room, -1)
      m.assertClose(0, result.x, "x")
      m.assertTrue(result.blocked)
    end function

    @it("doesn't get through a gap narrower than itself")
    function _()
      level = m.gap()
      body = m.walker()
      body.placeAt(level, m.at(80, 0, -50))
      for i = 1 to 10
        level.moveAndSlide(body, 5, 0, 0, 0.1)
      end for
      m.assertEqual(body.room, 0)
      m.assertTrue(body.x < 95, "x " + body.x.toStr())
    end function

    @describe("steps and falls")

    @it("steps up onto a step no higher than stepUp")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(95, 0, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      m.assertEqual(result.room, 1)
      m.assertClose(105, result.x, "x")
      m.assertClose(10, result.y, "y")
      m.assertClose(10, result.stepHeight, "stepHeight")
      m.assertFalse(result.landed)
    end function

    @it("steps down a step no higher than stepUp")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(105, 10, -50))
      result = level.moveAndSlide(body, -10, 0, 0, 0.1)
      m.assertEqual(result.room, 0)
      m.assertClose(0, result.y, "y")
      m.assertClose(-10, result.stepHeight, "stepHeight")
    end function

    @it("won't climb a riser higher than stepUp")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(185, 10, -50))
      result = level.moveAndSlide(body, 20, 0, 0, 0.1)
      m.assertEqual(result.room, 1)
      m.assertClose(185, result.x, "x")
      m.assertTrue(result.blocked)
    end function

    @it("walks off a ledge and falls under gravity")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(295, 40, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      m.assertEqual(result.room, 3)
      ' fall speed 100 * 0.1 = 10, for 0.1 s
      m.assertClose(39, result.y, "y")
      m.assertFalse(body.grounded)
      m.assertClose(0, result.stepHeight, "stepHeight")
      m.assertFalse(result.landed)
    end function

    @it("lands at the bottom of a fall, once")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(295, 40, -50))
      level.moveAndSlide(body, 10, 0, 0, 0.1)
      landings = 0
      for i = 1 to 20
        result = level.moveAndSlide(body, 0, 0, 0, 0.1)
        if result.landed
          landings++
        end if
      end for
      m.assertEqual(landings, 1)
      m.assertClose(0, body.y, "y")
      m.assertTrue(body.grounded)
      m.assertClose(0, body.fallSpeed, "fallSpeed")
    end function

    @it("with no gravity, takes any drop as a step")
    function _()
      level = m.steps()
      body = new BGE.RoomBody({radius: 10, height: 60, stepUp: 15})
      body.placeAt(level, m.at(295, 40, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      m.assertClose(0, result.y, "y")
      m.assertTrue(body.grounded)
      m.assertClose(-40, result.stepHeight, "stepHeight")
    end function

    @describe("openings")

    @it("stops at a sill higher than stepUp")
    function _()
      level = m.doors({openingBottom: 20})
      body = m.walker()
      body.placeAt(level, m.at(85, 0, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      ' pushed off the wall below the sill
      m.assertClose(90, result.x, "x")
      m.assertEqual(result.room, 0)
    end function

    @it("steps through a sill no higher than stepUp")
    function _()
      level = m.doors({openingBottom: 10})
      body = m.walker()
      body.placeAt(level, m.at(95, 0, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      m.assertEqual(result.room, 1)
      m.assertClose(0, result.y, "y")
    end function

    @it("stops under a lintel lower than its head")
    function _()
      level = m.doors({openingTop: 50})
      body = m.walker()
      body.placeAt(level, m.at(85, 0, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      m.assertClose(90, result.x, "x")
      m.assertEqual(result.room, 0)
    end function

    @it("stays out of a blocked room")
    function _()
      level = m.doors({})
      body = new BGE.RoomBody({radius: 10, height: 60, stepUp: 15, blockedRooms: [false, true]})
      body.placeAt(level, m.at(85, 0, -50))
      result = level.moveAndSlide(body, 10, 0, 0, 0.1)
      m.assertClose(85, result.x, "x")
      m.assertEqual(result.room, 0)
      m.assertTrue(result.blocked)
    end function

  end class

end namespace
```

- [ ] **Step 3: Run it to see it fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: the build fails: `BGE.RoomBody` can't be found.

- [ ] **Step 4: Write `RoomBody.bs`**

`src/source/engine/renderer/rooms/RoomBody.bs`:

```brighterscript
import "../../../math/vector.bs"
import "RoomMovement.bs"
import "RoomLevel.bs"

namespace BGE

  ' A body that moves through a `BGE.RoomLevel`'s rooms, going room to room only through
  ' openings it fits. A walker is a circle with feet: it climbs steps and sills up to `stepUp`,
  ' needs `height` of clearance under a lintel, slides along walls, and falls off bigger drops
  ' under `gravity`. A flyer (`flying: true`) is a sphere kept clear of floors, ceilings and
  ' walls.
  '
  ' Place it with `placeAt()`, then move it with `level.moveAndSlide()`, or have the level
  ' track an entity (`level.track()`). Moving allocates nothing: each body keeps its own scratch
  ' space and one result it reuses.
  '
  ' @example
  ' u = level.unitsPerMetre
  ' m.body = new BGE.RoomBody({radius: 0.3 * u, height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
  ' m.body.placeAt(level, m.position)
  ' ' each frame:
  ' result = level.moveAndSlide(m.body, dx, 0, dz, dt)
  ' m.position.x = result.x
  ' m.position.y = result.y
  ' m.position.z = result.z
  class RoomBody

    radius = 0.0
    ' A walker's head over its feet
    height = 0.0
    ' The highest step or sill a walker climbs
    stepUp = 0.0
    ' A walker's fall acceleration (0: every drop is a step)
    gravity = 0.0
    flying = false
    ' Per room index: true where the body may not go
    blockedRooms = [] as boolean[]

    ' The room it's in (-1 until placed)
    room = -1
    x = 0.0
    ' A walker's feet, a flyer's centre
    y = 0.0
    z = 0.0
    ' A walker's fall speed, units a second downwards
    fallSpeed = 0.0
    ' False while a walker falls
    grounded = true
    ' What the last move returned (reused by the next one)
    lastResult as BGE.RoomSlideResult

    ' the walking move being settled, and the rooms its circle touches
    private moveX = 0.0
    private moveZ = 0.0
    private nearRooms = [-1, -1, -1, -1, -1] as integer[]
    private nearCount = 0

    ' @param {BGE.RoomBodyOptions} options `radius`, and optionally `height` (default radius * 4),
    '   `stepUp` (0), `gravity` (0), `flying` (false), `blockedRooms`
    sub new(options as BGE.RoomBodyOptions)
      m.radius = options.radius
      m.height = m.radius * 4
      if options.DoesExist("height")
        m.height = options.height
      end if
      if options.DoesExist("stepUp")
        m.stepUp = options.stepUp
      end if
      if options.DoesExist("gravity")
        m.gravity = options.gravity
      end if
      if options.DoesExist("flying")
        m.flying = options.flying
      end if
      if options.DoesExist("blockedRooms") and invalid <> options.blockedRooms
        m.blockedRooms = options.blockedRooms
      end if
      m.lastResult = {x: 0.0, y: 0.0, z: 0.0, room: -1, blocked: false, landed: false, stepHeight: 0.0} as BGE.RoomSlideResult
    end sub

    ' Puts the body at `position` (a walker's feet, a flyer's centre) and finds its room: to
    ' start, and after a teleport. A walker within stepUp of its floor stands on it; higher up it
    ' falls. A flyer keeps its height.
    '
    ' @param {BGE.RoomLevel} level
    ' @param {BGE.Math.Vector} position
    ' @return {boolean} false if the position is in no room, or only a blocked one: the body's
    '   room is then -1 and it doesn't move
    function placeAt(level as BGE.RoomLevel, position as BGE.Math.Vector) as boolean
      m.x = position.x
      m.y = position.y
      m.z = position.z
      m.fallSpeed = 0
      m.grounded = true
      lookY = m.y
      if not m.flying
        lookY = m.y + m.stepUp
      end if
      found = level.findRoom(m.x, lookY, m.z)
      if found >= 0 and m.isBlocked(found)
        found = -1
      end if
      m.room = found
      if found < 0
        return false
      end if
      if not m.flying
        floor = level.roomFloor[found]
        if m.y - floor <= m.stepUp
          m.y = floor
        else
          m.grounded = false
        end if
      end if
      return true
    end function

    ' Moves the body: what `BGE.RoomLevel.moveAndSlide()` calls (use that).
    '
    ' @param {BGE.RoomLevel} level
    ' @param {float} dx
    ' @param {float} dy ignored for a walker
    ' @param {float} dz
    ' @param {float} dt seconds, for a walker's fall
    ' @return {BGE.RoomSlideResult} this body's lastResult
    function moveIn(level as BGE.RoomLevel, dx as float, dy as float, dz as float, dt as float) as BGE.RoomSlideResult
      result = m.lastResult
      result.blocked = false
      result.landed = false
      result.stepHeight = 0
      if m.room < 0
        result.blocked = dx <> 0 or dz <> 0 or (m.flying and dy <> 0)
      else if m.flying
        m.fly(level, dx, dy, dz)
      else
        m.walk(level, dx, dz)
        m.fall(level, dt)
      end if
      result.x = m.x
      result.y = m.y
      result.z = m.z
      result.room = m.room
      return result
    end function

    private function isBlocked(room as integer) as boolean
      return room < m.blockedRooms.count() and m.blockedRooms[room]
    end function

    ' Flying: added in Task 2.
    private sub fly(level as BGE.RoomLevel, dx as float, dy as float, dz as float)
    end sub

    ' Moves by dx, dz if it can, else along x only, then z only.
    private sub walk(level as BGE.RoomLevel, dx as float, dz as float)
      if dx = 0 and dz = 0
        return
      end if
      x = m.x
      z = m.z
      if m.tryMove(level, x, z, x + dx, z + dz)
        return
      end if
      m.lastResult.blocked = true
      if dx <> 0
        if m.tryMove(level, x, z, x + dx, z)
          return
        end if
      end if
      if dz <> 0
        m.tryMove(level, x, z, x, z + dz)
      end if
    end sub

    ' Moves to nx, nz, pushed out of walls, if the centre gets there from x, z and each radius
    ' point from the new centre; true if it moved.
    private function tryMove(level as BGE.RoomLevel, x as float, z as float, nx as float, nz as float) as boolean
      m.moveX = nx
      m.moveZ = nz
      centre = -1
      reached = 0
      settled = false
      for pass = 0 to 2
        centre = m.reach(level, m.room, x, z, m.moveX, m.moveZ)
        if centre < 0
          return false
        end if
        reached = m.findNearRooms(level, centre)
        if not m.pushOutOfWalls(level, m.y, true)
          ' nothing pushed: centre and near rooms are already those of the final spot
          settled = true
          exit for
        end if
      end for
      if not settled
        centre = m.reach(level, m.room, x, z, m.moveX, m.moveZ)
        if centre < 0
          return false
        end if
        reached = m.findNearRooms(level, centre)
        ' still in a wall after the passes (a tight corner): stay
        if m.pushOutOfWalls(level, m.y, false)
          return false
        end if
      end if
      if reached < 4
        return false
      end if
      m.room = centre
      m.x = m.moveX
      m.z = m.moveZ
      return true
    end function

    ' Lists the centre's room and the rooms the four radius points reach (nearRooms); returns
    ' how many of those points got through.
    private function findNearRooms(level as BGE.RoomLevel, centre as integer) as integer
      near = m.nearRooms
      near[0] = centre
      count = 1
      reached = 0
      r = m.radius
      x = m.moveX
      z = m.moveZ
      for i = 0 to 3
        px = x
        pz = z
        if i = 0
          px = x + r
        else if i = 1
          px = x - r
        else if i = 2
          pz = z + r
        else
          pz = z - r
        end if
        found = m.reach(level, centre, x, z, px, pz)
        if found >= 0
          reached++
          known = false
          for k = 0 to count - 1
            if near[k] = found
              known = true
            end if
          end for
          if not known
            near[count] = found
            count++
          end if
        end if
      end for
      m.nearCount = count
      return reached
    end function

    ' Pushes moveX, moveZ out of the near rooms' walls that reach between feet + stepUp and
    ' feet + height (or, with push false, only checks); true if any wall was inside the radius
    ' (by more than joinTolerance when only checking).
    private function pushOutOfWalls(level as BGE.RoomLevel, feet as float, push as boolean) as boolean
      segments = level.segments
      portals = level.segmentPortal
      firsts = level.roomFirstSegment
      counts = level.roomSegmentCount
      near = m.nearRooms
      r = m.radius
      low = feet + m.stepUp
      high = feet + m.height
      limit = r * r
      if not push
        slack = r - level.joinTolerance
        if slack < 0
          slack = 0
        end if
        limit = slack * slack
      end if
      hit = false
      for k = 0 to m.nearCount - 1
        room = near[k]
        first = firsts[room]
        for s = first to first + counts[room] - 1
          if portals[s] < 0
            seg = segments[s]
            if seg.top > low and seg.bottom < high and seg.length > 0
              qx = seg.bx - seg.ax
              qz = seg.bz - seg.az
              t = ((m.moveX - seg.ax) * qx + (m.moveZ - seg.az) * qz) / (qx * qx + qz * qz)
              if t < 0
                t = 0
              else if t > 1
                t = 1
              end if
              dx = m.moveX - (seg.ax + qx * t)
              dz = m.moveZ - (seg.az + qz * t)
              d2 = dx * dx + dz * dz
              if d2 < limit
                hit = true
                if push
                  dist = Sqr(d2)
                  if dist > 0.01
                    m.moveX += dx / dist * (r - dist)
                    m.moveZ += dz / dist * (r - dist)
                  else
                    m.moveX += seg.normalX * r
                    m.moveZ += seg.normalZ * r
                  end if
                end if
              end if
            end if
          end if
        end for
      end for
      return hit
    end function

    ' The room the line from (ox, oz) in room `from` to (px, pz) ends in, going through
    ' openings the walker fits (at most three), or -1 if a wall, a sill too high, a lintel too
    ' low or a blocked room stops it.
    private function reach(level as BGE.RoomLevel, from as integer, ox as float, oz as float, px as float, pz as float) as integer
      segments = level.segments
      portals = level.segmentPortal
      openBottom = level.segmentOpenBottom
      openTop = level.segmentOpenTop
      firsts = level.roomFirstSegment
      counts = level.roomSegmentCount
      floors = level.roomFloor
      blocked = m.blockedRooms
      blockedCount = blocked.count()
      feet = m.y
      sill = feet + m.stepUp
      head = m.height
      room = from
      rx = px - ox
      rz = pz - oz
      ' where along o->p the last crossing was, and the room it left
      lastT = -0.001
      previous = -1
      for hop = 0 to 3
        if level.containsPoint(room, px, pz)
          return room
        end if
        nextRoom = -1
        nextT = 2.0
        first = firsts[room]
        for s = first to first + counts[room] - 1
          target = portals[s]
          if target >= 0 and target <> room and target <> previous and openBottom[s] <= sill
            allowed = true
            if target < blockedCount
              allowed = not blocked[target]
            end if
            if allowed
              standY = feet
              if floors[target] > standY
                standY = floors[target]
              end if
              if openTop[s] >= standY + head
                seg = segments[s]
                ' o + t r = a + u q: crosses if t and u are both in 0..1; the first crossing
                ' after the last one is the way on
                qx = seg.bx - seg.ax
                qz = seg.bz - seg.az
                wx = seg.ax - ox
                wz = seg.az - oz
                denom = rx * qz - rz * qx
                if denom <> 0
                  t = (wx * qz - wz * qx) / denom
                  u = (wx * rz - wz * rx) / denom
                  if t >= lastT and t < nextT and t <= 1.001 and u >= -0.001 and u <= 1.001
                    nextRoom = target
                    nextT = t
                  end if
                end if
              end if
            end if
          end if
        end for
        if nextRoom < 0
          return -1
        end if
        previous = room
        room = nextRoom
        lastT = nextT
      end for
      return -1
    end function

    ' Settles the feet on the room's floor: steps up and down (to stepUp) at once, bigger drops
    ' fall with gravity (with none, every drop is a step).
    private sub fall(level as BGE.RoomLevel, dt as float)
      floor = level.roomFloor[m.room]
      before = m.y
      wasGrounded = m.grounded
      fell = false
      if m.y < floor
        m.y = floor
        m.fallSpeed = 0
        m.grounded = true
      else if m.y > floor
        if m.gravity <= 0 or (m.grounded and m.y - floor <= m.stepUp)
          m.y = floor
          m.fallSpeed = 0
          m.grounded = true
        else
          fell = true
          m.grounded = false
          m.fallSpeed += m.gravity * dt
          m.y -= m.fallSpeed * dt
          if m.y <= floor
            m.y = floor
            m.fallSpeed = 0
            m.grounded = true
          end if
        end if
      end if
      if fell or not wasGrounded
        m.lastResult.landed = m.grounded
      else
        m.lastResult.stepHeight = m.y - before
      end if
    end sub

  end class

end namespace
```

- [ ] **Step 5: Add `moveAndSlide` to `RoomLevel`**

In `src/source/engine/renderer/rooms/RoomLevel.bs`, add `import "RoomBody.bs"` after
`import "RoomQueries.bs"`, and add this method after `findRoomsNear()`:

```brighterscript
    ' Moves a body through the rooms by (dx, dy, dz), going room to room only through openings
    ' it fits. A walker (see `BGE.RoomBody`) tries the whole move, then x only, then z only,
    ' slides along walls, climbs steps up to its stepUp and falls off bigger drops; it ignores
    ' dy. A flyer moves in steps no longer than its radius and slides along what stops it.
    '
    ' @param {BGE.RoomBody} body placed with `body.placeAt()`
    ' @param {float} dx
    ' @param {float} dy
    ' @param {float} dz
    ' @param {float} [dt=0] seconds, for a walker's fall
    ' @return {BGE.RoomSlideResult} the body's one result, reused by its next move
    function moveAndSlide(body as BGE.RoomBody, dx as float, dy as float, dz as float, dt = 0.0 as float) as BGE.RoomSlideResult
      return body.moveIn(m, dx, dy, dz, dt)
    end function
```

- [ ] **Step 6: Run the tests and lint**

Run: `TEST_SHARDS=renderer-parts npm run test:ci && npm run lint`
Expected: every test passes, including the 23 new ones; lint clean.

- [ ] **Step 7: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomMovement.bs src/source/engine/renderer/rooms/RoomBody.bs src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomBodyWalking.spec.bs
git commit -m "Room levels: walking bodies and moveAndSlide (#974)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Flying, `fits` and `isFree`

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomBody.bs` (`fly`, `flyTo`, `fitsIn`, `fitsFlying`, `fitsWalking`)
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (`fits`, `isFree`)
- Test: `src/source/engine/renderer/rooms/RoomBodyFlying.spec.bs`

**Interfaces:**
- Consumes: Task 1's `BGE.RoomBody` (its private `nearRooms`, `nearCount`, `moveX`, `moveZ`,
  `isBlocked()`, `pushOutOfWalls(level, feet, push)`).
- Produces:
  - `RoomBody.fitsIn(level as BGE.RoomLevel, x as float, y as float, z as float) as integer`.
  - `RoomLevel.fits(body as BGE.RoomBody, x as float, y as float, z as float) as integer`.
  - `RoomLevel.isFree(position as BGE.Math.Vector, radius as float) as boolean`.

- [ ] **Step 1: Write the failing spec**

`src/source/engine/renderer/rooms/RoomBodyFlying.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "RoomBody.bs"
import "../../../math/vector.bs"

namespace tests

  ' See "Shared test levels" in specs/2026-12-10-room-level-toolkit-plan-3-movement.md.
  @suite("BGE.RoomBody flying and fits")
  class RoomBodyFlyingTests extends rooibos.BaseTestSuite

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

    private function steps() as BGE.RoomLevel
      return new BGE.RoomLevel([
        m.square(0, 0, 100, 0, 100)
        m.square(100, 0, 100, 10, 100)
        m.square(200, 0, 100, 40, 140)
        m.square(300, 0, 100, 0, 120)
      ])
    end function

    private function walker() as BGE.RoomBody
      return new BGE.RoomBody({radius: 10, height: 60, stepUp: 15, gravity: 100})
    end function

    private function flyer() as BGE.RoomBody
      return new BGE.RoomBody({radius: 10, flying: true})
    end function

    private function at(x as float, y as float, z as float) as BGE.Math.Vector
      return BGE.Math.VectorOps.create(x, y, z)
    end function

    private sub assertClose(expected as float, actual as float, label as string)
      m.assertTrue(Abs(expected - actual) < 0.01, label + ": expected " + expected.toStr() + " but got " + actual.toStr())
    end sub

    @describe("flying")

    @it("keeps a flyer's height when placed")
    function _()
      body = m.flyer()
      m.assertTrue(body.placeAt(m.steps(), m.at(50, 50, -50)))
      m.assertEqual(body.room, 0)
      m.assertClose(50, body.y, "y")
    end function

    @it("moves in x, y and z")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(50, 50, -50))
      result = level.moveAndSlide(body, 5, 5, -5)
      m.assertClose(55, result.x, "x")
      m.assertClose(55, result.y, "y")
      m.assertClose(-55, result.z, "z")
      m.assertFalse(result.blocked)
      m.assertClose(0, result.stepHeight, "stepHeight")
      m.assertFalse(result.landed)
    end function

    @it("stops its radius above the floor")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(50, 15, -50))
      result = level.moveAndSlide(body, 0, -10, 0)
      m.assertClose(10, result.y, "y")
      m.assertTrue(result.blocked)
    end function

    @it("stops its radius below the ceiling")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(50, 85, -50))
      result = level.moveAndSlide(body, 0, 10, 0)
      m.assertClose(90, result.y, "y")
      m.assertTrue(result.blocked)
    end function

    @it("rises past the ceiling height of a sky room")
    function _()
      sky = m.square(0, 0, 100, 0, 100)
      sky.sky = true
      level = new BGE.RoomLevel([sky])
      body = m.flyer()
      body.placeAt(level, m.at(50, 95, -50))
      result = level.moveAndSlide(body, 0, 10, 0)
      m.assertClose(105, result.y, "y")
      m.assertFalse(result.blocked)
    end function

    @it("stops its radius from a wall")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(15, 50, -50))
      result = level.moveAndSlide(body, -10, 0, 0)
      m.assertClose(10, result.x, "x")
      m.assertTrue(result.blocked)
    end function

    @it("slides along a wall on the axes that still fit")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(15, 50, -50))
      result = level.moveAndSlide(body, -10, 0, -6)
      m.assertClose(10, result.x, "x")
      m.assertClose(-56, result.z, "z")
      m.assertTrue(result.blocked)
    end function

    @it("flies through an opening into the next room")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(95, 50, -50))
      result = level.moveAndSlide(body, 10, 0, 0)
      m.assertEqual(result.room, 1)
      m.assertClose(105, result.x, "x")
    end function

    @it("splits a long move into steps no longer than its radius, so it can't pass a wall")
    function _()
      level = m.steps()
      body = m.flyer()
      body.placeAt(level, m.at(50, 50, -50))
      result = level.moveAndSlide(body, 0, 0, 200)
      ' 21 steps of 200 / 21: the fourth ends at z -11.9; the fifth would reach -2.4
      m.assertClose(-50 + 4 * 200 / 21, result.z, "z")
      m.assertEqual(result.room, 0)
      m.assertTrue(result.blocked)
    end function

    @it("stays out of a blocked room")
    function _()
      level = m.steps()
      body = new BGE.RoomBody({radius: 10, flying: true, blockedRooms: [false, true]})
      body.placeAt(level, m.at(95, 50, -50))
      result = level.moveAndSlide(body, 10, 0, 0)
      m.assertEqual(result.room, 0)
      m.assertTrue(result.x <= 100.5, "x " + result.x.toStr())
      m.assertTrue(result.blocked)
    end function

    @describe("fits")

    @it("gives a walker's room where it fits")
    function _()
      m.assertEqual(m.steps().fits(m.walker(), 50, 0, -50), 0)
    end function

    @it("is -1 for a walker whose circle leaves the rooms")
    function _()
      m.assertEqual(m.steps().fits(m.walker(), 5, 0, -50), -1)
    end function

    @it("is -1 outside every room")
    function _()
      m.assertEqual(m.steps().fits(m.walker(), -50, 0, -50), -1)
    end function

    @it("is -1 for a walker too close to a riser above its step")
    function _()
      ' B's floor is 10; the 30 riser up to C is at x 200
      m.assertEqual(m.steps().fits(m.walker(), 195, 10, -50), -1)
    end function

    @it("is -1 for a walker taller than the room")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 100, 0, 50)])
      m.assertEqual(level.fits(m.walker(), 50, 0, -50), -1)
    end function

    @it("is -1 in a blocked room")
    function _()
      body = new BGE.RoomBody({radius: 10, height: 60, stepUp: 15, blockedRooms: [true]})
      m.assertEqual(m.steps().fits(body, 50, 0, -50), -1)
    end function

    @it("gives a flyer's room where it fits, -1 too near the floor")
    function _()
      level = m.steps()
      m.assertEqual(level.fits(m.flyer(), 50, 50, -50), 0)
      m.assertEqual(level.fits(m.flyer(), 50, 5, -50), -1)
    end function

    @it("doesn't move the body")
    function _()
      level = m.steps()
      body = m.walker()
      body.placeAt(level, m.at(50, 0, -50))
      m.assertEqual(level.fits(body, 150, 10, -50), 1)
      m.assertClose(50, body.x, "x")
      m.assertEqual(body.room, 0)
    end function

    @describe("isFree")

    @it("is true where a walking body of that radius fits, false where it doesn't")
    function _()
      level = m.steps()
      m.assertTrue(level.isFree(m.at(50, 0, -50), 10))
      m.assertFalse(level.isFree(m.at(195, 10, -50), 10))
      m.assertFalse(level.isFree(m.at(-50, 0, -50), 10))
    end function

  end class

end namespace
```

Why the numbers hold:
- Floor: 10 = radius 10 = 2 steps of 5. Reaching y 10 fits (y - r = floor is allowed); y 5
  doesn't, and sliding on y alone is the same.
- Sky room: a sky room's height hint is unbounded, so `findRoom` keeps it as the hint.
- Long move: Int(200 / 10) + 1 gives 21 steps of 9.52. Four fit, ending at z -11.9 (11.9 from
  the wall at z 0). The fifth, and every step after it, doesn't fit, alone or with z only.
- Wall slide: two steps of (-5, -3). The first goes to x 10, z -53. On the second, x 5 doesn't
  fit, so it slides z alone to -56.
- Riser: B's segment on the x 200 edge has a wall from 10 to 40, which is above B's feet + stepUp
  (25). It is 5 from (195, -50), inside radius - joinTolerance.

- [ ] **Step 2: Run it to see it fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: build fails: `fits` / `isFree` aren't members of `RoomLevel`.

- [ ] **Step 3: Write flying and fits in `RoomBody.bs`**

Replace Task 1's empty `fly` sub with:

```brighterscript
    ' Moves a flyer in steps no longer than its radius (so it can't cross a wall); a step that
    ' doesn't fit is tried along x, z and y alone.
    private sub fly(level as BGE.RoomLevel, dx as float, dy as float, dz as float)
      length = Sqr(dx * dx + dy * dy + dz * dz)
      if length = 0
        return
      end if
      steps = 1
      if m.radius > 0
        steps = Int(length / m.radius) + 1
      end if
      sx = dx / steps
      sy = dy / steps
      sz = dz / steps
      for i = 1 to steps
        if not m.flyTo(level, m.x + sx, m.y + sy, m.z + sz)
          m.lastResult.blocked = true
          if sx <> 0
            m.flyTo(level, m.x + sx, m.y, m.z)
          end if
          if sz <> 0
            m.flyTo(level, m.x, m.y, m.z + sz)
          end if
          if sy <> 0
            m.flyTo(level, m.x, m.y + sy, m.z)
          end if
        end if
      end for
    end sub

    ' Moves the flyer to (x, y, z) if it fits there; true if it moved.
    private function flyTo(level as BGE.RoomLevel, x as float, y as float, z as float) as boolean
      found = m.fitsFlying(level, x, y, z)
      if found < 0
        return false
      end if
      m.x = x
      m.y = y
      m.z = z
      m.room = found
      return true
    end function
```

Add these public and private methods after `moveIn()`:

```brighterscript
    ' The room the body would fit in at (x, y, z) (a walker's feet, a flyer's centre), or -1:
    ' what `BGE.RoomLevel.fits()` calls (use that). Doesn't move the body.
    '
    ' @param {BGE.RoomLevel} level
    ' @param {float} x
    ' @param {float} y
    ' @param {float} z
    ' @return {integer} room index or -1
    function fitsIn(level as BGE.RoomLevel, x as float, y as float, z as float) as integer
      if m.flying
        return m.fitsFlying(level, x, y, z)
      end if
      return m.fitsWalking(level, x, y, z)
    end function

    ' The room (x, y, z) is in if a flyer fits there (clear of the floor, the ceiling unless
    ' it's a sky room, and every wall at its height by its radius, in an unblocked room), else -1.
    private function fitsFlying(level as BGE.RoomLevel, x as float, y as float, z as float) as integer
      r = m.radius
      found = level.findRoom(x, y, z, m.room)
      if found < 0
        return -1
      end if
      if m.isBlocked(found)
        return -1
      end if
      if y - r < level.roomFloor[found]
        return -1
      end if
      if y + r > level.roomCeiling[found] and not level.roomSky[found]
        return -1
      end if
      segments = level.segments
      portals = level.segmentPortal
      first = level.roomFirstSegment[found]
      limit = r * r
      for s = first to first + level.roomSegmentCount[found] - 1
        if portals[s] < 0
          seg = segments[s]
          if seg.top > y - r and seg.bottom < y + r
            qx = seg.bx - seg.ax
            qz = seg.bz - seg.az
            px = x - seg.ax
            pz = z - seg.az
            t = 0.0
            len2 = qx * qx + qz * qz
            if len2 > 0
              t = (px * qx + pz * qz) / len2
              if t < 0
                t = 0
              else if t > 1
                t = 1
              end if
            end if
            ex = px - qx * t
            ez = pz - qz * t
            if ex * ex + ez * ez < limit
              return -1
            end if
          end if
        end if
      end for
      return found
    end function

    ' The room a walker with its feet at (x, y, z) stands in if it fits there, else -1. It
    ' fits when:
    ' - the centre and its four radius points are each in an unblocked room;
    ' - the centre's room is tall enough;
    ' - no wall of those rooms between feet + stepUp and the head is inside the radius
    '   (less joinTolerance).
    private function fitsWalking(level as BGE.RoomLevel, x as float, y as float, z as float) as integer
      low = y + m.stepUp
      centre = level.findRoom(x, low, z, m.room)
      if centre < 0
        return -1
      end if
      if m.isBlocked(centre)
        return -1
      end if
      stand = y
      if level.roomFloor[centre] > stand
        stand = level.roomFloor[centre]
      end if
      if not level.roomSky[centre] and level.roomCeiling[centre] < stand + m.height
        return -1
      end if
      near = m.nearRooms
      near[0] = centre
      count = 1
      r = m.radius
      for i = 0 to 3
        px = x
        pz = z
        if i = 0
          px = x + r
        else if i = 1
          px = x - r
        else if i = 2
          pz = z + r
        else
          pz = z - r
        end if
        found = level.findRoom(px, low, pz, centre)
        if found < 0
          return -1
        end if
        if m.isBlocked(found)
          return -1
        end if
        known = false
        for k = 0 to count - 1
          if near[k] = found
            known = true
          end if
        end for
        if not known
          near[count] = found
          count++
        end if
      end for
      m.nearCount = count
      m.moveX = x
      m.moveZ = z
      if m.pushOutOfWalls(level, y, false)
        return -1
      end if
      return centre
    end function
```

- [ ] **Step 4: Add `fits` and `isFree` to `RoomLevel`**

Add a private field beside the other private fields of `RoomLevel`:

```brighterscript
    ' isFree()'s body, made on first use
    private freeBody as BGE.RoomBody = invalid
```

and these methods after `moveAndSlide()`:

```brighterscript
    ' The room a body would fit in at (x, y, z) (a walker's feet, a flyer's centre), or -1.
    ' Doesn't move it. For spawn checks and AI that looks before it moves.
    '
    ' @param {BGE.RoomBody} body
    ' @param {float} x
    ' @param {float} y
    ' @param {float} z
    ' @return {integer} room index or -1
    function fits(body as BGE.RoomBody, x as float, y as float, z as float) as integer
      return body.fitsIn(m, x, y, z)
    end function

    ' Whether a walking body of `radius`, twice as tall as it is wide and with no step, fits with
    ' its feet at `position` (see `fits()`). `BGE.MovementWorld`'s.
    '
    ' @param {BGE.Math.Vector} position its feet
    ' @param {float} radius
    ' @return {boolean}
    function isFree(position as BGE.Math.Vector, radius as float) as boolean
      if invalid = m.freeBody
        m.freeBody = new BGE.RoomBody({radius: radius})
      end if
      body = m.freeBody
      body.radius = radius
      body.height = radius * 2
      body.room = -1
      return body.fitsIn(m, position.x, position.y, position.z) >= 0
    end function
```

- [ ] **Step 5: Run the tests and lint**

Run: `TEST_SHARDS=renderer-parts npm run test:ci && npm run lint`
Expected: all pass (19 new tests); lint clean.

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomBody.bs src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomBodyFlying.spec.bs
git commit -m "Room levels: flying bodies, fits and isFree (#974)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Tracking bodies on a room level, and the guide

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (`RoomTrackedBody`, tracking methods)
- Modify: `docs/room-levels.md` (new `## Moving through the level`)
- Test: `src/source/engine/renderer/rooms/RoomLevelTracking.spec.bs`

**Interfaces:**
- Consumes: `BGE.RoomBody`, `placeAt`, `moveIn`, `BGE.RoomTrackOptions` (Tasks 1-2);
  `BGE.SolidTrackable` from `src/source/engine/colliders/SolidWorld.bs` (`id as dynamic`,
  `position as BGE.Math.Vector`).
- Produces, on `RoomLevel`:
  - `track(entity as BGE.SolidTrackable, radius as float, options = {} as BGE.RoomTrackOptions)`
  - `trackBody(entity as BGE.SolidTrackable, body as BGE.RoomBody)`
  - `getTrackedBody(entity as BGE.SolidTrackable) as BGE.RoomBody`
  - `untrack(entity) as boolean`, `untrackAll()`, `isTracked(entity) as boolean`,
    `getTrackedCount() as integer`
  - `resolveTracked(dt = 0.0 as float)`
  - `protected resolveTrackedBody(entry as BGE.RoomTrackedBody, dt as float)`

- [ ] **Step 1: Write the failing spec**

`src/source/engine/renderer/rooms/RoomLevelTracking.spec.bs`:

```brighterscript
import "pkg:/source/engine/Game.bs"
import "pkg:/source/engine/GameEntity.bs"
import "RoomLevel.bs"
import "RoomBody.bs"
import "../../../math/vector.bs"

namespace tests

  ' steps(): see "Shared test levels" in specs/2026-12-10-room-level-toolkit-plan-3-movement.md.
  @suite("BGE.RoomLevel tracking")
  class RoomLevelTrackingTests extends rooibos.BaseTestSuite

    private game as BGE.Game
    private level as BGE.RoomLevel

    protected override function beforeEach()
      m.game = new BGE.Game(320, 240)
      m.level = new BGE.RoomLevel([
        m.square(0, 0, 100, 0, 100)
        m.square(100, 0, 100, 10, 100)
        m.square(200, 0, 100, 40, 140)
        m.square(300, 0, 100, 0, 120)
      ])
    end function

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

    private function newBody(x as float, y as float, z as float) as BGE.GameEntity
      body = new BGE.GameEntity(m.game, {name: "Body"})
      m.game.addEntity(body)
      body.position.x = x
      body.position.y = y
      body.position.z = z
      return body
    end function

    private function walking() as BGE.RoomTrackOptions
      return {height: 60, stepUp: 15, gravity: 100}
    end function

    private sub assertClose(expected as float, actual as float, label as string)
      m.assertTrue(Abs(expected - actual) < 0.01, label + ": expected " + expected.toStr() + " but got " + actual.toStr())
    end sub

    @describe("track and resolveTracked")

    @it("does nothing when nothing is tracked")
    function _()
      entity = m.newBody(50, 0, -50)
      entity.position.z = 20
      m.level.resolveTracked(0.1)
      m.assertClose(20, entity.position.z, "z")
      m.assertEqual(m.level.getTrackedCount(), 0)
    end function

    @it("builds a walking body from the options and stands it on the floor")
    function _()
      entity = m.newBody(50, 3, -50)
      m.level.track(entity, 10, m.walking())
      m.assertTrue(m.level.isTracked(entity))
      m.assertEqual(m.level.getTrackedCount(), 1)
      m.assertClose(0, entity.position.y, "y")
      body = m.level.getTrackedBody(entity)
      m.assertEqual(body.radius, 10.0)
      m.assertEqual(body.height, 60.0)
      m.assertEqual(body.room, 0)
    end function

    @it("replays the entity's move since the last resolve through the rooms")
    function _()
      entity = m.newBody(50, 0, -15)
      m.level.track(entity, 10, m.walking())
      entity.position.x = 55
      entity.position.z = 5
      m.level.resolveTracked(0.1)
      ' the whole move leaves the room: x alone fits
      m.assertClose(55, entity.position.x, "x")
      m.assertClose(-15, entity.position.z, "z")
    end function

    @it("remembers the resolved position for the next frame")
    function _()
      entity = m.newBody(50, 0, -15)
      m.level.track(entity, 10, m.walking())
      entity.position.z = 5
      m.level.resolveTracked(0.1)
      entity.position.x = 60
      m.level.resolveTracked(0.1)
      m.assertClose(60, entity.position.x, "x")
      m.assertClose(-15, entity.position.z, "z")
    end function

    @it("lets a walker fall when it hasn't moved")
    function _()
      entity = m.newBody(50, 50, -50)
      m.level.track(entity, 10, m.walking())
      m.level.resolveTracked(0.1)
      m.assertClose(49, entity.position.y, "y")
    end function

    @it("passes flying and blockedRooms to the body")
    function _()
      entity = m.newBody(95, 50, -50)
      m.level.track(entity, 10, {flying: true, blockedRooms: [false, true]})
      entity.position.x = 105
      m.level.resolveTracked(0.1)
      m.assertClose(50, entity.position.y, "y")
      m.assertTrue(entity.position.x <= 100.5, "x " + entity.position.x.toStr())
    end function

    @it("trackBody uses a body made already")
    function _()
      entity = m.newBody(50, 50, -50)
      body = new BGE.RoomBody({radius: 10, flying: true})
      m.level.trackBody(entity, body)
      m.assertEqual(body.room, 0)
      entity.position.x = 60
      m.level.resolveTracked(0.1)
      m.assertClose(60, body.x, "body x")
      m.assertClose(50, entity.position.y, "y")
    end function

    @it("tracking again forgets the move so far, e.g. after a teleport")
    function _()
      entity = m.newBody(50, 0, -50)
      m.level.track(entity, 10, m.walking())
      entity.position.x = 350
      m.level.track(entity, 10, m.walking())
      m.level.resolveTracked(0.1)
      m.assertClose(350, entity.position.x, "x")
      m.assertEqual(m.level.getTrackedBody(entity).room, 3)
      m.assertEqual(m.level.getTrackedCount(), 1)
    end function

    @it("leaves a body that isn't in a room where it is, and places it once it is")
    function _()
      entity = m.newBody(-50, 0, -50)
      m.level.track(entity, 10, m.walking())
      m.assertEqual(m.level.getTrackedBody(entity).room, -1)
      entity.position.x = -40
      m.level.resolveTracked(0.1)
      m.assertClose(-40, entity.position.x, "x outside")
      entity.position.x = 50
      m.level.resolveTracked(0.1)
      m.assertEqual(m.level.getTrackedBody(entity).room, 0)
      m.assertClose(50, entity.position.x, "x inside")
    end function

    @describe("untrack")

    @it("stops resolving an untracked body")
    function _()
      entity = m.newBody(50, 0, -15)
      m.level.track(entity, 10, m.walking())
      m.assertTrue(m.level.untrack(entity))
      m.assertFalse(m.level.untrack(entity))
      m.assertFalse(m.level.isTracked(entity))
      m.assertInvalid(m.level.getTrackedBody(entity))
      entity.position.z = 20
      m.level.resolveTracked(0.1)
      m.assertClose(20, entity.position.z, "z")
    end function

    @it("untrackAll stops tracking everyone")
    function _()
      m.level.track(m.newBody(50, 0, -50), 10, m.walking())
      m.level.track(m.newBody(60, 0, -50), 10, m.walking())
      m.level.untrackAll()
      m.assertEqual(m.level.getTrackedCount(), 0)
    end function

    @it("drops invalidated bodies when it next resolves")
    function _()
      gone = m.newBody(50, 0, -50)
      m.level.track(gone, 10, m.walking())
      m.level.track(m.newBody(60, 0, -50), 10, m.walking())
      gone.invalidate()
      m.level.resolveTracked(0.1)
      m.assertEqual(m.level.getTrackedCount(), 1)
    end function

    @it("ignores an invalid body")
    function _()
      body = m.newBody(50, 0, -50)
      body.invalidate()
      m.level.track(body, 10, m.walking())
      m.assertEqual(m.level.getTrackedCount(), 0)
      m.assertFalse(m.level.isTracked(body))
    end function

  end class

end namespace
```

- [ ] **Step 2: Run it to see it fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: build fails: `track` isn't a member of `RoomLevel`.

- [ ] **Step 3: Add tracking to `RoomLevel`**

In `RoomLevel.bs`, add `import "../../colliders/SolidWorld.bs"` with the other imports. After
the `RoomEdge` interface (before the class), add:

```brighterscript
  ' A body `BGE.RoomLevel.track()` moves through the rooms. The body's x, y, z are where the
  ' entity was after the last resolve.
  interface RoomTrackedBody extends roAssociativeArray
    entity as BGE.SolidTrackable
    ' The entity's id when it was tracked: it no longer matches once the entity is invalidated
    entityId as string
    body as BGE.RoomBody
  end interface
```

Add a field beside the other private fields:

```brighterscript
    protected tracked = [] as BGE.RoomTrackedBody[]
```

Add these methods after `isFree()`:

```brighterscript
    ' Starts moving `entity` through the rooms from where it is now: `resolveTracked()` replays
    ' each move it makes after this through `moveAndSlide()` (and lets a walker fall). Its
    ' position is a walker's feet (stood on the floor when within stepUp of it) or a flyer's
    ' centre. Tracking an entity again rebuilds its body and forgets its move so far: do that
    ' after teleporting it, or the jump is replayed as a move.
    '
    ' @param {BGE.SolidTrackable} entity
    ' @param {float} radius
    ' @param {BGE.RoomTrackOptions} [options={}] `height`, `stepUp`, `gravity`, `flying`,
    '   `blockedRooms`, as `BGE.RoomBodyOptions`
    sub track(entity as BGE.SolidTrackable, radius as float, options = {} as BGE.RoomTrackOptions)
      if invalid = entity or invalid = entity.id
        return
      end if
      bodyOptions = {radius: radius} as BGE.RoomBodyOptions
      if invalid <> options
        bodyOptions.Append(options)
      end if
      bodyOptions.radius = radius
      m.trackBody(entity, new BGE.RoomBody(bodyOptions))
    end sub

    ' `track()` with a body made already, placed where the entity is now.
    '
    ' @param {BGE.SolidTrackable} entity
    ' @param {BGE.RoomBody} body
    sub trackBody(entity as BGE.SolidTrackable, body as BGE.RoomBody)
      if invalid = entity or invalid = entity.id or invalid = body
        return
      end if
      body.placeAt(m, entity.position)
      entity.position.y = body.y
      entry = m.findTracked(entity)
      if invalid = entry
        entry = {entity: entity, entityId: entity.id} as BGE.RoomTrackedBody
        m.tracked.push(entry)
      end if
      entry.body = body
    end sub

    ' The body tracking `entity` (its room, grounded, lastResult), or invalid if it isn't
    ' tracked.
    '
    ' @param {BGE.SolidTrackable} entity
    ' @return {BGE.RoomBody}
    function getTrackedBody(entity as BGE.SolidTrackable) as BGE.RoomBody
      entry = m.findTracked(entity)
      if invalid = entry
        return invalid
      end if
      return entry.body
    end function

    ' Stops moving `entity` through the rooms.
    '
    ' @param {BGE.SolidTrackable} entity
    ' @return {boolean} true if it was tracked
    function untrack(entity as BGE.SolidTrackable) as boolean
      index = m.findTrackedIndex(entity)
      if index < 0
        return false
      end if
      m.tracked.Delete(index)
      return true
    end function

    ' Stops tracking every body.
    sub untrackAll()
      m.tracked = []
    end sub

    ' @param {BGE.SolidTrackable} entity
    ' @return {boolean} whether `entity` is tracked (an invalidated entity never is)
    function isTracked(entity as BGE.SolidTrackable) as boolean
      return invalid <> m.findTracked(entity)
    end function

    ' @return {integer} how many bodies are tracked, counting invalidated ones not yet dropped by
    '   `resolveTracked()`
    function getTrackedCount() as integer
      return m.tracked.count()
    end function

    ' Moves every tracked body by its entity's move since the last resolve (or `track()`),
    ' through the rooms, and lets walkers fall; the entity's position becomes the result. Call
    ' once a frame after everything has moved the bodies, or set the scene's `trackedWorld` to
    ' have the game call it. Invalidated entities are dropped.
    '
    ' @param {float} [dt=0] seconds since the last resolve, for falling
    sub resolveTracked(dt = 0.0 as float)
      for i = m.tracked.count() - 1 to 0 step -1
        entry = m.tracked[i]
        if invalid <> entry.entity.id and entry.entity.id = entry.entityId
          m.resolveTrackedBody(entry, dt)
        else
          m.tracked.Delete(i)
        end if
      end for
    end sub

    ' Resolves one tracked body. Override to move some bodies differently.
    '
    ' @param {BGE.RoomTrackedBody} entry
    ' @param {float} dt
    protected sub resolveTrackedBody(entry as BGE.RoomTrackedBody, dt as float)
      body = entry.body
      position = entry.entity.position
      if body.room < 0
        ' in no room yet: tries again where the entity is now, without moving it there
        if body.placeAt(m, position)
          position.y = body.y
        end if
        return
      end if
      result = body.moveIn(m, position.x - body.x, position.y - body.y, position.z - body.z, dt)
      position.x = result.x
      position.y = result.y
      position.z = result.z
    end sub

    private function findTracked(entity as BGE.SolidTrackable) as BGE.RoomTrackedBody
      index = m.findTrackedIndex(entity)
      if index < 0
        return invalid
      end if
      return m.tracked[index]
    end function

    private function findTrackedIndex(entity as BGE.SolidTrackable) as integer
      if invalid = entity or invalid = entity.id
        return -1
      end if
      for i = 0 to m.tracked.count() - 1
        if m.tracked[i].entityId = entity.id
          return i
        end if
      end for
      return -1
    end function
```

- [ ] **Step 4: Run the tests and lint**

Run: `TEST_SHARDS=renderer-parts npm run test:ci && npm run lint`
Expected: all pass (13 new tests); lint clean.

- [ ] **Step 5: Add the guide section**

Append to `docs/room-levels.md` (after the "Spawns, exits and lights" section, at the end of
the file):

````markdown
## Moving through the level

A `BGE.RoomBody` moves room to room only through openings it fits. A walker is a circle with
feet:
- it climbs steps and sills up to `stepUp` and needs `height` of clearance under a lintel;
- it slides along walls and stays out of gaps narrower than itself;
- it falls off bigger drops under `gravity`.

A flyer is a sphere kept its radius clear of floors, ceilings (none in sky rooms) and walls.
Sizes are world units, so scale them by `level.unitsPerMetre`:

```brighterscript
u = level.unitsPerMetre
m.body = new BGE.RoomBody({radius: 0.3 * u, height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
if not m.body.placeAt(level, m.position)
  ' the position is in no room
end if

' each frame
result = level.moveAndSlide(m.body, dx, 0, dz, dt)
m.position.x = result.x
m.position.y = result.y
m.position.z = result.z
```

A walker's `y` is its feet, and it ignores `dy`. It tries the whole move, then x alone, then
z alone. `result.blocked` is true when the whole move didn't fit. Steps up to `stepUp` are
taken at once and reported in `result.stepHeight`, so a first-person camera can ease the eye
after them (the body doesn't). `result.landed` is true on the move a fall ends. With
`gravity` 0, every drop is a step.

A flyer (`flying: true`) moves by `dx`, `dy` and `dz`, in steps no longer than its radius so a
fast move can't cross a wall. A step that doesn't fit is tried along each axis alone.

`blockedRooms` (a boolean per room) keeps a body out of rooms. For example, a drone that keeps
to its own rooms:

```brighterscript
allowed = level.findRoomsNear(startRoom, 1, {minOpening: 2 * radius})
blocked = []
for r = 0 to allowed.count() - 1
  blocked.push(not allowed[r])
end for
m.body = new BGE.RoomBody({radius: radius, flying: true, blockedRooms: blocked})
```

Each body reuses one result, so read it before the body moves again. Moving allocates
nothing.

`level.fits(body, x, y, z)` gives the room a body would fit in there, or -1, without moving
it. `level.isFree(position, radius)` asks the same for a walker of that radius twice as tall
as it is wide. Use them for spawn checks and AI that looks before it moves.

### Tracking bodies

As with `BGE.SolidWorld`, the level can track entities and move each by its own move since the
last resolve. Walkers fall even when they haven't moved:

```brighterscript
level.track(m.player, 0.3 * u, {height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
level.trackBody(drone, droneBody)          ' a body made already

' once everything has moved, e.g. in the scene's onPostUpdate()
level.resolveTracked(dt)
```

`getTrackedBody(entity)` gives the body, for its room and `lastResult`. Track an entity again
after teleporting it, or the jump is replayed as a move. `untrack()`, `untrackAll()`,
`isTracked()` and `getTrackedCount()` work as they do on `SolidWorld`, and invalidated entities
are dropped on the next resolve.
````

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelTracking.spec.bs docs/room-levels.md
git commit -m "Room levels: track entities through the rooms; movement guide (#974)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `MovementWorld`, `SolidWorld` additions and `GameScene.trackedWorld`

**Files:**
- Create: `src/source/engine/colliders/MovementWorld.bs`
- Modify: `src/source/engine/colliders/SolidWorld.bs` (`resolveTracked(dt)`, `isFree`, `hasLineOfSight`, import `Raycast.bs`)
- Modify: `src/source/engine/GameScene.bs` (`trackedWorld`, `resolveTrackedSolids(deltaTime)`)
- Modify: `src/source/engine/Game.bs:1060` (pass `m.dt`)
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (import `MovementWorld.bs`, doc line)
- Modify: `docs/room-levels.md`, `docs/tile-maps.md`, `docs/game-engine-overview.md`
- Test: `src/source/engine/colliders/MovementWorld.spec.bs`

**Interfaces:**
- Consumes: `RoomLevel` tracking (Task 3), `RoomLevel.isFree` (Task 2), `RoomLevel.hasLineOfSight(from, target, options)` (Plan 2), `BGE.intersectRayAabb2d(origin, direction, maxDistance, minPoint, maxPoint) as BGE.RaycastHit` (`colliders/Raycast.bs`; 2D in x and y, direction a unit vector).
- Produces:
  - `interface BGE.MovementWorld`.
  - `SolidWorld.resolveTracked(dt = 0.0 as float)`.
  - `SolidWorld.isFree(position, radius, plane = BGE.SeparationPlane.xz)`.
  - `SolidWorld.hasLineOfSight(from, target, plane = BGE.SeparationPlane.xz)`.
  - `GameScene.trackedWorld as BGE.MovementWorld`.
  - `GameScene.resolveTrackedSolids(deltaTime = 0.0 as float)`.

Optional parameters have to be declared optional in the interface. bsc rejects a class method
with an optional parameter where the interface's is required (checked with bsc v1 alpha 59).
A class method may add parameters of its own if they're optional (`RoomLevel.hasLineOfSight`'s
`options`).

- [ ] **Step 1: Write the interface**

`src/source/engine/colliders/MovementWorld.bs`:

```brighterscript
import "../../math/vector.bs"
import "SolidWorld.bs"

namespace BGE

  ' What a scene's `trackedWorld` takes: a world that keeps tracked bodies out of walls and
  ' answers where things fit and what can see what. `BGE.SolidWorld` (top-down rectangles) and
  ' `BGE.RoomLevel` (rooms) both are one, so game code written against it works with either.
  interface MovementWorld
    ' Starts keeping `entity` out of walls from where it is now. The options are the world's own
    ' (`BGE.SolidTrackOptions`, `BGE.RoomTrackOptions`)
    sub track(entity as BGE.SolidTrackable, radius as float, options = {} as roAssociativeArray)
    function untrack(entity as BGE.SolidTrackable) as boolean
    sub untrackAll()
    function isTracked(entity as BGE.SolidTrackable) as boolean
    function getTrackedCount() as integer
    ' Moves every tracked body by its move since the last resolve; dt is seconds, for falling
    sub resolveTracked(dt = 0.0 as float)
    ' Whether a body of `radius` fits at `position`
    function isFree(position as BGE.Math.Vector, radius as float) as boolean
    ' Whether nothing solid lies between the two points
    function hasLineOfSight(from as BGE.Math.Vector, target as BGE.Math.Vector) as boolean
  end interface

end namespace
```

- [ ] **Step 2: Write the failing spec**

`src/source/engine/colliders/MovementWorld.spec.bs`:

```brighterscript
import "pkg:/source/engine/colliders/MovementWorld.bs"
import "pkg:/source/engine/colliders/SolidWorld.bs"
import "pkg:/source/engine/renderer/rooms/RoomLevel.bs"
import "pkg:/source/engine/Game.bs"
import "pkg:/source/engine/GameEntity.bs"
import "pkg:/source/engine/GameScene.bs"

namespace tests

  @suite("BGE.MovementWorld")
  class MovementWorldTests extends rooibos.BaseTestSuite

    private game as BGE.Game

    protected override function beforeEach()
      m.game = new BGE.Game(320, 240)
    end function

    private function at(x as float, y as float, z as float) as BGE.Math.Vector
      return BGE.Math.VectorOps.create(x, y, z)
    end function

    private sub assertClose(expected as float, actual as float, label as string)
      m.assertTrue(Abs(expected - actual) < 0.01, label + ": expected " + expected.toStr() + " but got " + actual.toStr())
    end sub

    private function newBody(x as float, y as float, z as float) as BGE.GameEntity
      body = new BGE.GameEntity(m.game, {name: "Body"})
      m.game.addEntity(body)
      body.position.x = x
      body.position.y = y
      body.position.z = z
      return body
    end function

    ' Two 100 x 100 rooms side by side, floor 0, ceiling 100; z 0 to -100
    private function rooms() as BGE.RoomLevel
      squares = [] as BGE.Room[]
      for each x in [0, 100]
        squares.push({
          outline: [m.at(x, 0, 0), m.at(x + 100, 0, 0), m.at(x + 100, 0, -100), m.at(x, 0, -100)],
          floor: 0,
          ceiling: 100
        })
      end for
      return new BGE.RoomLevel(squares)
    end function

    ' A wall from x 30 to 62, z -100 to 200
    private function solids() as BGE.SolidWorld
      world = new BGE.SolidWorld()
      world.addSolid(30, -100, 32, 300)
      return world
    end function

    ' Typed as the interface, so bsc checks both classes fit it
    private function asWorld(world as BGE.MovementWorld) as BGE.MovementWorld
      return world
    end function

    @describe("SolidWorld")

    @it("isFree checks the feet box on the x, z ground")
    function _()
      world = m.asWorld(m.solids())
      m.assertTrue(world.isFree(m.at(10, 999, 0), 10))
      m.assertFalse(world.isFree(m.at(25, 0, 0), 10))
    end function

    @it("isFree takes plane xy for a 2D game")
    function _()
      world = m.solids()
      m.assertFalse(world.isFree(m.at(25, 0, 999), 10, BGE.SeparationPlane.xy))
      m.assertTrue(world.isFree(m.at(25, 500, 0), 10, BGE.SeparationPlane.xy))
    end function

    @it("hasLineOfSight is false through a solid, true past it")
    function _()
      world = m.asWorld(m.solids())
      m.assertFalse(world.hasLineOfSight(m.at(0, 0, 0), m.at(100, 0, 0)))
      m.assertTrue(world.hasLineOfSight(m.at(0, 0, 0), m.at(20, 0, 50)))
      m.assertTrue(world.hasLineOfSight(m.at(70, 0, 0), m.at(100, 0, 150)))
    end function

    @it("hasLineOfSight takes plane xy, and is true between the same point")
    function _()
      world = m.solids()
      m.assertFalse(world.hasLineOfSight(m.at(0, 0, 0), m.at(100, 0, 0), BGE.SeparationPlane.xy))
      m.assertTrue(world.hasLineOfSight(m.at(0, 300, 0), m.at(100, 300, 0), BGE.SeparationPlane.xy))
      m.assertTrue(world.hasLineOfSight(m.at(40, 0, 0), m.at(40, 0, 0)))
    end function

    @it("resolveTracked takes a dt it doesn't need")
    function _()
      world = m.asWorld(m.solids())
      body = m.newBody(0, 0, 0)
      world.track(body, 10)
      body.position.x = 100
      world.resolveTracked(0.1)
      m.assertClose(20, body.position.x, "x")
    end function

    @describe("RoomLevel")

    @it("tracks, resolves, and answers isFree and hasLineOfSight as a MovementWorld")
    function _()
      world = m.asWorld(m.rooms())
      body = m.newBody(50, 0, -15)
      world.track(body, 10, {height: 60})
      body.position.z = 20
      world.resolveTracked(0.1)
      m.assertClose(-15, body.position.z, "z")
      m.assertTrue(world.isFree(m.at(150, 0, -50), 10))
      m.assertFalse(world.isFree(m.at(-50, 0, -50), 10))
      m.assertTrue(world.hasLineOfSight(m.at(20, 50, -50), m.at(180, 50, -50)))
      m.assertFalse(world.hasLineOfSight(m.at(20, 50, -50), m.at(20, 50, 50)))
      m.assertEqual(world.getTrackedCount(), 1)
    end function

    @describe("GameScene.trackedWorld")

    @it("is off by default")
    function _()
      testScene = new BGE.GameScene(m.game, {name: "Plain"})
      m.assertInvalid(testScene.trackedWorld)
    end function

    @it("once set, the game resolves it after onPostUpdate, with the frame's dt")
    function _()
      testScene = new PostUpdateRoomMoverScene(m.game, {name: "RoomMover"})
      m.game.defineScene(testScene)
      m.game.changeScene("RoomMover")
      level = m.rooms()
      faller = m.newBody(150, 50, -50)
      level.track(faller, 10, {height: 60, gravity: 100})
      mover = m.newBody(50, 0, -15)
      level.track(mover, 10, {height: 60})
      testScene.trackedWorld = level
      testScene.mover = mover
      m.game.processEntityUpdatesForTest(0.1)
      ' onPostUpdate moved it out through the wall, then the game put it back
      m.assertClose(-15, mover.position.z, "z")
      m.assertClose(49, faller.position.y, "fell")
    end function

    @it("resolves trackedSolidWorld as well when both are set")
    function _()
      testScene = new PostUpdateRoomMoverScene(m.game, {name: "Both"})
      m.game.defineScene(testScene)
      m.game.changeScene("Both")
      level = m.rooms()
      inRooms = m.newBody(50, 0, -15)
      level.track(inRooms, 10, {height: 60})
      world = m.solids()
      onGround = m.newBody(0, 0, 0)
      world.track(onGround, 10)
      onGround.position.x = 100
      testScene.trackedWorld = level
      testScene.trackedSolidWorld = world
      testScene.mover = inRooms
      m.game.processEntityUpdatesForTest(0.1)
      m.assertClose(-15, inRooms.position.z, "rooms z")
      m.assertClose(20, onGround.position.x, "solids x")
    end function

  end class

  ' Moves `mover` 35 along +z in onPostUpdate
  class PostUpdateRoomMoverScene extends BGE.GameScene
    mover as BGE.GameEntity = invalid

    sub new(game as BGE.Game, args = {} as roAssociativeArray)
      super(game, args)
    end sub

    override sub onPostUpdate(deltaTime as float)
      if invalid <> m.mover
        m.mover.position.z += 35
      end if
    end sub
  end class

end namespace
```

- [ ] **Step 3: Run it to see it fail**

Run: `TEST_SHARDS=engine npm run test:ci`
Expected: build fails: `isFree` isn't a member of `SolidWorld`, and there's no `trackedWorld`.

- [ ] **Step 4: Add the `SolidWorld` methods**

In `src/source/engine/colliders/SolidWorld.bs`, add `import "Raycast.bs"` after
`import "CircleSeparation.bs"`. Change `sub resolveTracked()` and its doc comment to:

```brighterscript
    ' Slides every tracked body back out of the solids: its move since the last resolve (or since
    ' `track()`) is replayed through `moveAndSlide()`, so it stops flush against solids and slides
    ' along them. Call once a frame after everything has moved the bodies, e.g. at the end of
    ' `GameScene.onPostUpdate()`, or set the scene's `trackedWorld` to have the game call it.
    ' Invalidated entities are dropped.
    '
    ' @param {float} [dt=0] unused here (bodies don't fall); `BGE.MovementWorld` passes it
    sub resolveTracked(dt = 0.0 as float)
```

(the body is unchanged). After `isAreaFree()`, add:

```brighterscript
    ' Whether a square feet box `radius * 2` wide, centred on `position`, overlaps no solid
    ' (`BGE.MovementWorld`'s). On the x, z ground unless `plane` is xy.
    '
    ' @param {BGE.Math.Vector} position
    ' @param {float} radius
    ' @param {BGE.SeparationPlane} [plane="xz"]
    ' @return {boolean}
    function isFree(position as BGE.Math.Vector, radius as float, plane = BGE.SeparationPlane.xz as BGE.SeparationPlane) as boolean
      y = position.z
      if plane = BGE.SeparationPlane.xy
        y = position.y
      end if
      return m.isAreaFree(position.x - radius, y - radius, radius * 2, radius * 2)
    end function

    ' Whether the line between two points crosses no solid (`BGE.MovementWorld`'s). On the
    ' x, z ground unless `plane` is xy. A target flush against a solid can be seen; a point
    ' inside a solid sees nothing.
    '
    ' @param {BGE.Math.Vector} from
    ' @param {BGE.Math.Vector} target
    ' @param {BGE.SeparationPlane} [plane="xz"]
    ' @return {boolean}
    function hasLineOfSight(from as BGE.Math.Vector, target as BGE.Math.Vector, plane = BGE.SeparationPlane.xz as BGE.SeparationPlane) as boolean
      fromY = from.z
      targetY = target.z
      if plane = BGE.SeparationPlane.xy
        fromY = from.y
        targetY = target.y
      end if
      dx = target.x - from.x
      dy = targetY - fromY
      distance = Sqr(dx * dx + dy * dy)
      if distance = 0
        return true
      end if
      minX = from.x
      maxX = target.x
      if maxX < minX
        minX = target.x
        maxX = from.x
      end if
      minY = fromY
      maxY = targetY
      if maxY < minY
        minY = targetY
        maxY = fromY
      end if
      origin = BGE.Math.VectorOps.create(from.x, fromY, 0)
      direction = BGE.Math.VectorOps.create(dx / distance, dy / distance, 0)
      for each solid in m.overlaps(minX, minY, maxX - minX, maxY - minY)
        hit = BGE.intersectRayAabb2d(origin, direction, distance, BGE.Math.VectorOps.create(solid.x, solid.y, 0), BGE.Math.VectorOps.create(solid.x + solid.w, solid.y + solid.h, 0))
        if invalid <> hit
          if hit.distance < distance
            return false
          end if
        end if
      end for
      return true
    end function
```

Update the class doc example's last two lines to read:

```brighterscript
  ' ' Or have the game call it right after onPostUpdate():
  ' m.trackedWorld = world
```

- [ ] **Step 5: Add `GameScene.trackedWorld` and pass `dt`**

In `src/source/engine/GameScene.bs`, add `import "colliders/MovementWorld.bs"` after
`import "colliders/SolidWorld.bs"`. Replace the `trackedSolidWorld` field and its comment with:

```brighterscript
    ' A world whose tracked bodies the game resolves every frame, right after `onPostUpdate()`,
    ' with the frame's time: a `BGE.SolidWorld` or a `BGE.RoomLevel` (see their `track()`).
    ' Invalid (the default) resolves nothing: call `resolveTracked()` yourself instead when it
    ' has to happen at another point, e.g. before the camera follows. Override
    ' `resolveTrackedSolids()` to change what runs.
    trackedWorld as BGE.MovementWorld = invalid

    ' Replaced by `trackedWorld`, for removal in a later breaking release. Still resolved (after
    ' `trackedWorld`) when set.
    trackedSolidWorld as BGE.SolidWorld = invalid
```

Replace `resolveTrackedSolids()` with:

```brighterscript
    ' Called by the game right after `onPostUpdate()`. By default resolves `trackedWorld`'s and
    ' then `trackedSolidWorld`'s tracked bodies, where set.
    '
    ' @param {float} [deltaTime=0] seconds since last frame, as onPostUpdate() gets
    sub resolveTrackedSolids(deltaTime = 0.0 as float)
      if invalid <> m.trackedWorld
        m.trackedWorld.resolveTracked(deltaTime)
      end if
      if invalid <> m.trackedSolidWorld
        m.trackedSolidWorld.resolveTracked(deltaTime)
      end if
    end sub
```

In `src/source/engine/Game.bs` (around line 1060), change `scene.resolveTrackedSolids()` to
`scene.resolveTrackedSolids(m.dt)`.

Check for overrides that now mismatch: `grep -rn "resolveTrackedSolids\|sub resolveTracked" src examples/*/src`
should list only `GameScene.bs`, `Game.bs`, `SolidWorld.bs`, `RoomLevel.bs` and specs. If an
override exists, give it the same `deltaTime = 0.0 as float` parameter.

- [ ] **Step 6: Point `RoomLevel` at the interface**

In `RoomLevel.bs`, add `import "../../colliders/MovementWorld.bs"` with the other imports.
Append one line to the `RoomLevel` class doc comment:

```brighterscript
  ' It's a `BGE.MovementWorld`: a scene's `trackedWorld` can be a room level.
```

- [ ] **Step 7: Run both shards and lint**

Run: `TEST_SHARDS=engine,renderer-parts npm run test:ci && npm run lint`
Expected: all pass (9 new tests in the engine shard); lint clean. The existing
`GameScene.trackedSolidWorld` tests in `SolidWorldTracking.spec.bs` still pass.

- [ ] **Step 8: Docs**

`docs/room-levels.md`: add at the end of the "Moving through the level" section (after
"Tracking bodies"):

````markdown
### MovementWorld

`BGE.RoomLevel` and `BGE.SolidWorld` are both a `BGE.MovementWorld`. Each has:
- `track()`, `untrack()`, `untrackAll()`, `isTracked()`, `getTrackedCount()`
- `resolveTracked(dt)`
- `isFree(position, radius)`
- `hasLineOfSight(from, target)`

Set a scene's `trackedWorld` to either one, and the game resolves its tracked bodies right
after `onPostUpdate()`, with the frame's time:

```brighterscript
override sub onCreate(args as roAssociativeArray)
  m.trackedWorld = m.level
  m.level.track(m.player, 0.3 * u, {height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
end sub
```

Game code written against `BGE.MovementWorld` works with both. `trackedSolidWorld` still works
but is replaced by `trackedWorld`.
````

`docs/tile-maps.md`, in "Tracking bodies": replace the paragraph starting "Or set the scene's
`trackedSolidWorld = m.solidWorld`" with:

```markdown
Or set the scene's `trackedWorld = m.solidWorld` and the game calls
`resolveTracked()` for you, right after `onPostUpdate()`. It's off until you
set it. Call it yourself when something has to see the resolved positions in
the same frame, like a camera that follows the player. `trackedWorld` takes any
`BGE.MovementWorld`, which a room level also is (see
[Room Levels](/room-levels#movementworld)); the older `trackedSolidWorld` still
works.

A `SolidWorld` also answers `isFree(position, radius)` (the feet box clear of
solids) and `hasLineOfSight(from, target)` (no solid between the two points),
on the x, z ground unless you pass `BGE.SeparationPlane.xy`.
```

`docs/game-engine-overview.md` (around line 513): change "Setting the scene's
`trackedSolidWorld` makes the game do that for you after `onPostUpdate()`." to "Setting the
scene's `trackedWorld` makes the game do that for you after `onPostUpdate()`; it also takes a
room level (see [Room Levels](/room-levels#moving-through-the-level))."

Then `grep -rn "trackedSolidWorld" docs examples/*/src` and update any remaining doc mention to
`trackedWorld`. Leave example code as it is unless it sets `trackedSolidWorld`, in which case
switch it to `trackedWorld`.

- [ ] **Step 9: Full check**

Run: `npm run check`
Expected: lint, validate and every shard pass.

- [ ] **Step 10: Commit**

```bash
git add src/source/engine/colliders/MovementWorld.bs src/source/engine/colliders/MovementWorld.spec.bs src/source/engine/colliders/SolidWorld.bs src/source/engine/GameScene.bs src/source/engine/Game.bs src/source/engine/renderer/rooms/RoomLevel.bs docs/room-levels.md docs/tile-maps.md docs/game-engine-overview.md
git commit -m "MovementWorld: SolidWorld and RoomLevel behind one interface; GameScene.trackedWorld (#974)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the tasks (controller)

- Device: `TEST_SHARDS=renderer-parts,engine npm run test:device` once, on the Express if it's
  free. Headless runs have missed device-only crashes.
- Cost: on the Express, a throwaway (uncommitted) spec timing 1000 walking moves through
  `moveAndSlide` against a pasted copy of firstPerson's `Player.tryMove` on the same level.
  The engine's cost must be no more than the example's. Give the numbers in the PR. The
  firstPerson `level=3 tour=1 perf=1` A/B moves to Plan 6, where firstPerson starts using this
  code; until then it doesn't run it.
- Roadmap (`specs/2026-12-10-room-level-toolkit-plan.md`): set Plan 3's status to written. Add
  Plan 6 notes:
  - the corner check's slack is `joinTolerance` where firstPerson used 1 world unit;
  - flyers split moves into radius steps and slide per axis, where the drone capped its step
    and kept its height on a blocked move;
  - `blockedRooms` is the inverse of the drone's `moveRooms`;
  - a walker's eye easing goes on `stepHeight`.
