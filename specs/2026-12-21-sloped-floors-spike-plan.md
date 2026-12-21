# Sloped Floors Spike Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prototype a truly sloped room floor (a ramp) in room levels and measure, on a Roku
Express, whether drawing it costs at most 1.5x the same area of flat floor.

**Architecture:** `RoomLevel` gets a floor plane per room (ramps: rectangles rising from one
edge). Ramp side walls get a sloped foot (`WallSegment.bottomB`), read only on `WallsView`'s
general path, which a level with slopes always takes. A new `RoomSlopeSurface` draws a ramp's
floor as tilted spans: lines of one camera depth on a plane are parallel on screen, so each
span is one scaled texel row of a bitmap of the ramp turned to line up with them. rendererTest
`room-level` gets `ramp=slope|flat` for an A/B under `bench=1`.

**Tech Stack:** BrighterScript, Rooibos (headless brs-engine), Roku `ifDraw2D`
(`DrawTransformedObject`, `roRegion`), rokubot for the device runs.

Design: [`specs/2026-12-21-sloped-floors-spike-design.md`](2026-12-21-sloped-floors-spike-design.md).

## Global Constraints

- Pass bar: on the Express, the ramp leg's `surfaces` µs at most 1.5x the flat case's, frame
  rate holding.
- Spike only: no docs, no movement, `raycast()`, nav, `findRoom()`, editor, `check` or
  importer changes. The level file format isn't touched (rooms built in code).
- Ramps: rectangles; flat ceiling that clears `floorTo`; side edges never join (either side).
- Never pass a negative scale with a nonzero rotation to a native draw (Roku only mirrors at
  rotation 0).
- `Finish()` a bitmap you build before drawing from it; per-frame scratch only when
  `finish` (`rendererObj.drawsOffScreen`). Never draw into a bitmap after reading from it in
  the same frame.
- No `??` in per-frame code. No single-line `if`. Real types (no `as object` except where a
  native interface can't be named). `import` every file whose symbols you use.
- `npm run check` must pass at the end of every task (new specs land in the `renderer-parts`
  shard, or `renderer` for `RendererRoomLevel.spec.bs`).
- Branch: `spike/sloped-floors` (exists, holds the design). Commit per task.

---

## File map

| File | Change |
| --- | --- |
| `src/source/engine/renderer/rooms/RoomLevel.bs` | `Room.floorTo`/`slopeEdge`, `RoomSlope`, floor planes, `floorAt()`, joins and side walls on ramps, per-segment floors |
| `src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs` | new: RoomLevel ramp tests |
| `src/source/engine/renderer/walls/WallSegment.bs` | `WallSegment.bottomB` |
| `src/source/engine/renderer/walls/WallsView.bs` | per-segment foot and floor rise, floor-seen flag; general path reads them |
| `src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs` | new: sloped-foot walk tests |
| `src/source/engine/renderer/rooms/RoomsView.bs` | per-segment floors from the level, floor-seen per frame for ramp rooms |
| `src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs` | new: ramp floor slices |
| `src/source/engine/renderer/rooms/RoomSlopeSurface.bs` | new: the tilted-span ramp floor drawer |
| `src/source/engine/renderer/rooms/RoomSlopeSurface.spec.bs` | new: span angle and placement tests |
| `src/source/engine/renderer/sceneObjects/SceneObjectRoomLevel.bs` | draws a ramp room's floor with `RoomSlopeSurface` |
| `src/source/engine/renderer/RendererRoomLevel.spec.bs` | one test: a ramp renders its floor |
| `examples/rendererTest/src/source/Tests/Rooms/RoomLevelTest.bs` | `ramp=slope\|flat`, `general=1`, ramp tour, eye height from `floorAt()` |
| `specs/2026-12-21-sloped-floors-spike.md` | new: results |

---

### Task 1: Ramps in `RoomLevel`

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs`
- Test: `src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs` (new)

**Interfaces:**
- Produces:
  - `BGE.Room.floorTo as float` (optional), `BGE.Room.slopeEdge as integer` (optional)
  - `interface BGE.RoomSlope` with `x0, z0, dirX, dirZ, slope, width, run, acrossEnd` (floats)
  - `RoomLevel.roomSlope as dynamic[]` (a `BGE.RoomSlope` per ramp room, else `invalid`)
  - `RoomLevel.hasSlopes as boolean`
  - `RoomLevel.floorAt(r as integer, x as float, z as float) as float`
  - `RoomLevel.segmentFloor as float[]`, `RoomLevel.segmentFloorRise as float[]` (per
    segment: its room's floor at the segment's start, and how much higher at its end)
  - `BGE.WallSegment.bottomB as float` (optional; added in this task because `buildEdge()`
    sets it: the type change is in `WallSegment.bs`)

- [ ] **Step 1: Write the failing tests**

Create `src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "../../../math/vector.bs"

namespace tests

  ' Rooms are 100 x 100 squares in plan, x to the right and -z forward. A ramp rises from its
  ' south edge (z = 0, edge 0) to its north edge (z = -100).
  @suite("BGE.RoomLevel - ramps (spike)")
  class RoomLevelSlopesTests extends rooibos.BaseTestSuite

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
        ceiling: ceiling,
        wallTexture: "stone"
      }
    end function

    private function ramp(x as float, z as float, floor as float, floorTo as float, ceiling as float) as BGE.Room
      room = m.square(x, z, 100, floor, ceiling)
      room.floorTo = floorTo
      room.slopeEdge = 0
      return room
    end function

    ' Room r's segments on the line z = lineZ: walls as "bottom-top" (a sloped foot as
    ' "bottom/bottomB-top"), openings as ">room bottom-top".
    private function onLineZ(level as BGE.RoomLevel, r as integer, lineZ as float) as string[]
      out = [] as string[]
      first = level.roomFirstSegment[r]
      for k = first to first + level.roomSegmentCount[r] - 1
        seg = level.segments[k]
        if abs(seg.az - lineZ) < 0.01 and abs(seg.bz - lineZ) < 0.01
          out.push(m.describe(level, k))
        end if
      end for
      return out
    end function

    private function onLineX(level as BGE.RoomLevel, r as integer, lineX as float) as string[]
      out = [] as string[]
      first = level.roomFirstSegment[r]
      for k = first to first + level.roomSegmentCount[r] - 1
        seg = level.segments[k]
        if abs(seg.ax - lineX) < 0.01 and abs(seg.bx - lineX) < 0.01
          out.push(m.describe(level, k))
        end if
      end for
      return out
    end function

    private function describe(level as BGE.RoomLevel, k as integer) as string
      seg = level.segments[k]
      if level.segmentPortal[k] >= 0
        return ">" + level.segmentPortal[k].toStr() + " " + level.segmentOpenBottom[k].toStr() + "-" + level.segmentOpenTop[k].toStr()
      end if
      if invalid <> seg.bottomB
        return seg.bottom.toStr() + "/" + seg.bottomB.toStr() + "-" + seg.top.toStr()
      end if
      return seg.bottom.toStr() + "-" + seg.top.toStr()
    end function

    private sub assertNear(expected as float, actual as float, tolerance = 0.01 as float)
      m.assertTrue(abs(expected - actual) <= tolerance, `expected ${expected} but got ${actual}`)
    end sub

    @describe("floor planes")

    @it("gives a ramp's floor height anywhere on it")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200)])
      m.assertTrue(level.hasSlopes)
      m.assertNear(0, level.floorAt(0, 30, 0))
      m.assertNear(25, level.floorAt(0, 30, -50))
      m.assertNear(50, level.floorAt(0, 70, -100))
    end function

    @it("keeps flat rooms flat")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 100, 10, 200)])
      m.assertFalse(level.hasSlopes)
      m.assertInvalid(level.roomSlope[0])
      m.assertNear(10, level.floorAt(0, 30, -70))
    end function

    @it("builds a ramp that isn't a rectangle flat")
    function _()
      room = m.ramp(0, 0, 0, 50, 200)
      room.outline.pop()
      level = new BGE.RoomLevel([room])
      m.assertFalse(level.hasSlopes)
      m.assertInvalid(level.roomSlope[0])
    end function

    @it("builds a ramp flat when its ceiling doesn't clear the top")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 250, 200)])
      m.assertFalse(level.hasSlopes)
    end function

    @describe("walls and joins")

    @it("gives the side walls a foot rising along them")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200)])
      ' east runs (100, 0) to (100, -100), west (0, -100) to (0, 0)
      m.assertEqual(["0/50-200"], m.onLineX(level, 0, 100))
      m.assertEqual(["50/0-200"], m.onLineX(level, 0, 0))
    end function

    @it("walls the low and high ends from the floor there")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200)])
      m.assertEqual(["0-200"], m.onLineZ(level, 0, 0))
      m.assertEqual(["50-200"], m.onLineZ(level, 0, -100))
    end function

    @it("joins rooms at the low and high ends at the floor there")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200), m.square(0, -100, 100, 50, 200), m.square(0, 100, 100, 0, 200)])
      m.assertEqual([">2 0-200"], m.onLineZ(level, 0, 0))
      m.assertEqual([">1 50-200"], m.onLineZ(level, 0, -100))
      m.assertEqual([">0 50-200"], m.onLineZ(level, 1, -100))
      m.assertEqual([">0 0-200"], m.onLineZ(level, 2, 0))
    end function

    @it("never opens a side edge, from either side")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200), m.square(100, 0, 100, 0, 200)])
      m.assertEqual(["0/50-200"], m.onLineX(level, 0, 100))
      m.assertEqual(["0-200"], m.onLineX(level, 1, 100))
    end function

    @it("records each segment's floor at its start and its rise to its end")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200)])
      first = level.roomFirstSegment[0]
      for k = first to first + level.roomSegmentCount[0] - 1
        seg = level.segments[k]
        if abs(seg.ax - 100) < 0.01 and abs(seg.bx - 100) < 0.01
          m.assertNear(0, level.segmentFloor[k])
          m.assertNear(50, level.segmentFloorRise[k])
        else if abs(seg.az + 100) < 0.01 and abs(seg.bz + 100) < 0.01
          m.assertNear(50, level.segmentFloor[k])
          m.assertNear(0, level.segmentFloorRise[k])
        end if
      end for
    end function

  end class

end namespace
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: FAIL. The build fails, since `floorTo`, `slopeEdge`, `hasSlopes`, `roomSlope`,
`floorAt`, `segmentFloor` and `bottomB` don't exist.

- [ ] **Step 3: Add `bottomB` to `WallSegment`**

In `src/source/engine/renderer/walls/WallSegment.bs`, in `interface WallSegment`, after
`top as float`:

```brighterscript
    ' Spike (sloped floors): the foot's height at the end (b); left out, `bottom` all along.
    ' Only WallsView's general path reads it, and a walk over one always takes that path
    optional bottomB as float
```

- [ ] **Step 4: Add the ramp fields to `Room` and the `RoomSlope` interface**

In `RoomLevel.bs`, in `interface Room`, after `ceiling as float`:

```brighterscript
    ' Spike (sloped floors): a ramp. The floor rises from `floor` at edge `slopeEdge` (the low
    ' edge, an index into outline) to `floorTo` at the opposite edge. Rectangles only, under a
    ' flat ceiling clearing floorTo; the two side edges never open onto another room
    optional floorTo as float
    optional slopeEdge as integer
```

After `interface RoomLevelObject ... end interface`, add:

```brighterscript
  ' Spike (sloped floors): a ramp room's plane, from BGE.Room.floorTo and slopeEdge.
  interface RoomSlope
    ' The low edge's start, in plan, and the unit direction up the ramp (square to that edge)
    x0 as float
    z0 as float
    dirX as float
    dirZ as float
    ' Rise per unit run
    slope as float
    ' The low edge's length, and the ramp's length in plan
    width as float
    run as float
    ' Across the ramp, (-dirZ, dirX) from (x0, z0): where the low edge ends (+width or -width)
    acrossEnd as float
  end interface
```

- [ ] **Step 5: Add the fields and `floorAt()` to `RoomLevel`**

After `roomSky = [] as boolean[]`:

```brighterscript
    ' Spike (sloped floors): per room, its floor plane, floorAt(r, x, z) = roomFloorH0[r] +
    ' roomFloorGx[r] * x + roomFloorGz[r] * z (flat rooms: gx = gz = 0), and its ramp
    ' (BGE.RoomSlope, invalid when flat). roomFloor stays a ramp's low end
    roomFloorH0 = [] as float[]
    roomFloorGx = [] as float[]
    roomFloorGz = [] as float[]
    roomSlope = [] as dynamic[]
    hasSlopes as boolean = false
    ' Per segment: its room's floor at the segment's start, and how much higher at its end
    segmentFloor = [] as float[]
    segmentFloorRise = [] as float[]
```

After `function getFloor(...) ... end function`, add:

```brighterscript
    ' A room's floor height at (x, z): a ramp's rises across it, every other room's is flat.
    '
    ' @param {integer} r room index
    ' @param {float} x
    ' @param {float} z
    ' @return {float}
    function floorAt(r as integer, x as float, z as float) as float
      return m.roomFloorH0[r] + m.roomFloorGx[r] * x + m.roomFloorGz[r] * z
    end function
```

- [ ] **Step 6: Work out each room's plane in `build()`**

In `build()`, replace:

```brighterscript
        m.roomFloor.push(room.floor)
```

with:

```brighterscript
        m.roomFloor.push(room.floor)
        slopeInfo = m.slopeOf(room)
        m.roomSlope.push(slopeInfo)
        if invalid = slopeInfo
          m.roomFloorH0.push(room.floor)
          m.roomFloorGx.push(0.0)
          m.roomFloorGz.push(0.0)
        else
          ramp = slopeInfo as BGE.RoomSlope
          gx = ramp.slope * ramp.dirX
          gz = ramp.slope * ramp.dirZ
          m.roomFloorH0.push(room.floor - gx * ramp.x0 - gz * ramp.z0)
          m.roomFloorGx.push(gx)
          m.roomFloorGz.push(gz)
          m.hasSlopes = true
        end if
```

At the end of `build()`, after `parts.segmentCount = m.segments.count()`:

```brighterscript
      for k = 0 to m.segments.count() - 1
        seg = m.segments[k]
        sr = m.segmentRoom[k]
        f = m.floorAt(sr, seg.ax, seg.az)
        m.segmentFloor.push(f)
        m.segmentFloorRise.push(m.floorAt(sr, seg.bx, seg.bz) - f)
      end for
```

Add the private function after `build()`:

```brighterscript
    ' Spike (sloped floors): a room's ramp, or invalid when it's flat, or can't be a ramp
    ' (printed, and built flat). Read from the outline as given, before build() puts it clockwise.
    private function slopeOf(room as BGE.Room) as dynamic
      if invalid = room.floorTo or invalid = room.slopeEdge
        return invalid
      end if
      name = room.name ?? "" ' nullish-ok: level build
      outline = room.outline
      e = room.slopeEdge
      if outline.count() <> 4 or e < 0 or e > 3
        print "[BGE.RoomLevel] room "; name; ": a ramp needs a rectangle and a slopeEdge of 0 to 3; built flat"
        return invalid
      end if
      a = outline[e]
      b = outline[(e + 1) mod 4]
      c = outline[(e + 2) mod 4]
      d = outline[(e + 3) mod 4]
      ax = a.x
      az = a.z ?? 0 ' nullish-ok: level build
      ex = b.x - ax
      ez = (b.z ?? 0) - az ' nullish-ok: level build
      gx = c.x - b.x
      gz = (c.z ?? 0) - (b.z ?? 0) ' nullish-ok: level build
      width = sqr(ex * ex + ez * ez)
      run = sqr(gx * gx + gz * gz)
      square = width > 0.001 and run > 0.001 and Abs(ex * gx + ez * gz) <= 0.001 * width * run
      closes = Abs(d.x - (ax + gx)) <= m.joinTolerance and Abs((d.z ?? 0) - (az + gz)) <= m.joinTolerance ' nullish-ok: level build
      if not square or not closes
        print "[BGE.RoomLevel] room "; name; ": a ramp must be a rectangle; built flat"
        return invalid
      end if
      if room.ceiling <= BGE.Math.Max(room.floor, room.floorTo)
        print "[BGE.RoomLevel] room "; name; ": a ramp's ceiling must clear its top; built flat"
        return invalid
      end if
      dirX = gx / run
      dirZ = gz / run
      return {
        x0: ax,
        z0: az,
        dirX: dirX,
        dirZ: dirZ,
        slope: (room.floorTo - room.floor) / run,
        width: width,
        run: run,
        acrossEnd: -ex * dirZ + ez * dirX
      } as BGE.RoomSlope
    end function
```

- [ ] **Step 7: Ramps in `buildEdge()`**

In `buildEdge()`, replace:

```brighterscript
      floor = m.roomFloor[r]
      ceiling = m.roomCeiling[r]
      sky = m.roomSky[r]
      tolerance = m.joinTolerance
```

with:

```brighterscript
      ceiling = m.roomCeiling[r]
      sky = m.roomSky[r]
      tolerance = m.joinTolerance
      ' the floor along this edge (a ramp's side edges rise: all wall, never joined)
      floor = m.floorAt(r, a.x, a.z)
      edgeSloped = Abs(m.floorAt(r, b.x, b.z) - floor) > tolerance
```

In the join loop, replace:

```brighterscript
            if q <> r and invalid = seen[fKey] and m.edgeNx[f] * nx + m.edgeNz[f] * nz < -0.999
```

with:

```brighterscript
            if not edgeSloped and q <> r and invalid = seen[fKey] and m.edgeNx[f] * nx + m.edgeNz[f] * nz < -0.999
```

Then replace:

```brighterscript
                if u1 - u0 > tolerance
                  qCeiling = m.roomCeiling[q]
                  bottom = BGE.Math.Max(floor, m.roomFloor[q])
```

with:

```brighterscript
                ' the other room's floor along its edge (a ramp's side edge never joins)
                qFloor = m.floorAt(q, c.x, c.z)
                qSloped = Abs(m.floorAt(q, d.x, d.z) - qFloor) > tolerance
                if u1 - u0 > tolerance and not qSloped
                  qCeiling = m.roomCeiling[q]
                  bottom = BGE.Math.Max(floor, qFloor)
```

In the per-stretch walls, replace:

```brighterscript
        if wallTop > wallFrom
          m.addSegment(r, pa, pb, wallFrom, wallTop, texture, segOptions)
          hasWall = true
        end if
```

with:

```brighterscript
        if wallTop > wallFrom
          w = m.addSegment(r, pa, pb, wallFrom, wallTop, texture, segOptions)
          if edgeSloped
            ' a ramp's side wall: its foot rises with the floor
            m.segments[w].bottomB = m.floorAt(r, pb.x, pb.z)
          end if
          hasWall = true
        end if
```

(A sloped edge has no joins, so its one stretch runs a to b and its only wall starts at
`floor`.)

- [ ] **Step 8: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS. Every existing `RoomLevel*` test still passes: flat rooms get the same
`floor` (`floorAt()` returns `roomFloor`) and never set `bottomB`.

- [ ] **Step 9: Lint and commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs src/source/engine/renderer/walls/WallSegment.bs
git commit -m "spike: ramps in RoomLevel (floor planes, sloped side walls)"
```

---

### Task 2: Sloped feet in the walk

**Files:**
- Modify: `src/source/engine/renderer/walls/WallsView.bs`
- Modify: `src/source/engine/renderer/rooms/RoomsView.bs`
- Test: `src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs` (new)
- Test: `src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs` (new)

**Interfaces:**
- Consumes: `WallSegment.bottomB`, `RoomLevel.roomSlope`, `hasSlopes`, `floorAt()`,
  `segmentFloor`, `segmentFloorRise`, `segmentRoom` (Task 1)
- Produces (all `protected` on `WallsView`, per segment index):
  - `segFootRise as float[]`: `bottomB - bottom`, or 0
  - `segSurfaceFloorRise as float[]`: how much higher the recorded floor is at the end
  - `segOnSlope as boolean[]`: the floor in front is a ramp's (RoomsView sets it)
  - `segFloorSeen as boolean[]`: for `segOnSlope` segments, whether the eye is above the
    plane this frame (RoomsView sets it in `update()`)
  - A walk over any segment with a foot rise has `allowLevelPath = false`.

- [ ] **Step 1: Write the failing walls test**

Create `src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs`:

```brighterscript
import "WallSegment.bs"
import "WallsBsp.bs"
import "WallsView.bs"
import "../cameras/Camera3d.bs"
import "../../../math/vector.bs"

namespace tests

  ' The eye 50 up at the origin looking down -z, 90 degrees across a 1280 x 720 frame.
  @suite("BGE.WallsView - sloped feet (spike)")
  class WallsViewSlopedFootTests extends rooibos.BaseTestSuite

    private camera as BGE.Camera3d

    protected override sub beforeEach()
      m.camera = new BGE.Camera3d()
      m.camera.setFrameSize(1280, 720)
      m.camera.fieldOfViewDegrees = 90
      m.camera.maxDrawDistance = 2000
      m.camera.drawDistanceTransitionSeconds = 0
      m.camera.drawDistanceFadeFraction = 0
      m.camera.position = BGE.Math.VectorOps.create(0, 50, 0)
      m.camera.orientation = BGE.Math.VectorOps.create(0, 0, -1)
      m.camera.computeWorldToCameraMatrix()
    end sub

    ' A wall across the view at z facing the eye, its foot footA at x = 1000 and footB at -1000.
    private function slopedAcross(z as float, footA as float, footB as float, top as float) as BGE.WallSegment
      seg = BGE.createWallSegment(BGE.Math.VectorOps.create(1000, 0, z), BGE.Math.VectorOps.create(-1000, 0, z), footA, top, "stone")
      seg.bottomB = footB
      return seg
    end function

    private function view(segments as BGE.WallSegment[]) as BGE.WallsView
      bsp = new BGE.WallsBsp(segments)
      return new BGE.WallsView(segments, bsp)
    end function

    private sub assertNear(expected as float, actual as float, tolerance = 0.001 as float)
      m.assertTrue(abs(expected - actual) <= tolerance, `expected ${expected} but got ${actual}`)
    end sub

    @it("takes the general path for a wall with a sloped foot")
    function _()
      view = m.view([m.slopedAcross(-300, 0, 100, 1000)])
      m.assertFalse(view.allowLevelPath)
      m.assertTrue(view.update(m.camera, 8))
      m.assertFalse(view.usedLevelPath)
    end function

    @it("puts each strip's foot on the foot's line where it stands")
    function _()
      view = m.view([m.slopedAcross(-300, 0, 100, 1000)])
      m.assertTrue(view.update(m.camera, 8))
      m.assertTrue(view.pieceCount > 10)
      for k = 0 to view.pieceCount - 1
        foot = 100 * view.pieceAlong[k]
        m.assertNear((foot - 50) / view.pieceDepth[k], view.pieceSlopeLow[k])
      end for
    end function

    @it("leaves a wall whose ends are level on the fast paths")
    function _()
      view = m.view([m.slopedAcross(-300, 20, 20, 1000)])
      m.assertTrue(view.allowLevelPath)
      m.assertTrue(view.update(m.camera, 8))
      m.assertTrue(view.usedLevelPath)
    end function

  end class

end namespace
```

- [ ] **Step 2: Write the failing rooms test**

Create `src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "RoomsView.bs"
import "../cameras/Camera3d.bs"
import "../../../math/vector.bs"

namespace tests

  ' A ramp 400 wide, rising 200 over 1000 towards -z (slope 0.2), ceiling 600. The eye is 100
  ' up, 10 in, looking down -z, 90 degrees across a 1280 x 720 frame (focal 640, a level view:
  ' slope e is row 360 - 640 e).
  @suite("BGE.RoomsView - ramps (spike)")
  class RoomsViewSlopesTests extends rooibos.BaseTestSuite

    private camera as BGE.Camera3d

    protected override sub beforeEach()
      m.camera = new BGE.Camera3d()
      m.camera.setFrameSize(1280, 720)
      m.camera.fieldOfViewDegrees = 90
      m.camera.maxDrawDistance = 2000
      m.camera.drawDistanceTransitionSeconds = 0
      m.camera.drawDistanceFadeFraction = 0
      m.camera.position = BGE.Math.VectorOps.create(0, 100, -10)
      m.camera.orientation = BGE.Math.VectorOps.create(0, 0, -1)
      m.camera.computeWorldToCameraMatrix()
    end sub

    private function rampView() as BGE.RoomsView
      room = {
        outline: [
          BGE.Math.VectorOps.create(-200, 0, 0)
          BGE.Math.VectorOps.create(200, 0, 0)
          BGE.Math.VectorOps.create(200, 0, -1000)
          BGE.Math.VectorOps.create(-200, 0, -1000)
        ],
        floor: 0,
        ceiling: 600,
        floorTo: 200,
        slopeEdge: 0,
        wallTexture: "stone"
      } as BGE.Room
      level = new BGE.RoomLevel([room])
      view = new BGE.RoomsView(level)
      m.assertTrue(view.update(m.camera, 8))
      return view
    end function

    ' The recorded floor slice's top row on ray i, or -1.
    private function floorTopOn(view as BGE.RoomsView, i as integer) as float
      for j = 0 to view.floorCount - 1
        if view.floorRay[j] = i
          return view.floorTop[j]
        end if
      end for
      return -1.0
    end function

    private sub assertNear(expected as float, actual as float, tolerance = 1.0 as float)
      m.assertTrue(abs(expected - actual) <= tolerance, `expected ${expected} but got ${actual}`)
    end sub

    @it("records the floor up to the high end's foot, above the eye")
    function _()
      view = m.rampView()
      mid = int(view.rayCount / 2)
      ' the high end's foot is 200, 990 ahead: slope (200 - 100) / 990
      m.assertNear(360 - 640 * 100 / 990, m.floorTopOn(view, mid))
    end function

    @it("records the floor up to a side wall's foot where the ray meets it")
    function _()
      view = m.rampView()
      i = int((0.5 - view.firstTan) / view.tanStep)
      t = view.firstTan + i * view.tanStep
      ' the east wall (x = 200) is 200 / t ahead, at z = -10 - fwd, its foot 0.2 * (10 + fwd)
      fwd = 200 / t
      foot = 0.2 * (10 + fwd)
      m.assertNear(360 - 640 * (foot - 100) / fwd, m.floorTopOn(view, i))
    end function

  end class

end namespace
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: FAIL. `allowLevelPath` is still true with a sloped foot, `pieceSlopeLow` takes the
flat foot (`bottom`), the high end's floor isn't recorded (above the eye), and the side
wall's floor slice is at the room's flat floor.

- [ ] **Step 4: Per-segment rises in `WallsView.setSegments()`**

In `WallsView.bs`, after `protected segSurfaceFloor = [] as float[]` (and its
`segSurfaceCeiling` line), add:

```brighterscript
    ' Spike (sloped floors), per segment: how much higher its foot is at its end (bottomB), and
    ' the floor recorded in front of it; whether that floor is a ramp's (RoomsView), and if so
    ' whether the eye is above the ramp's plane this frame (a ramp's floor is recorded then,
    ' even above eye height, where a flat floor's would be a ceiling)
    protected segFootRise = [] as float[]
    protected segSurfaceFloorRise = [] as float[]
    protected segOnSlope = [] as boolean[]
    protected segFloorSeen = [] as boolean[]
```

In `setSegments()`, replace:

```brighterscript
      floors = m.segSurfaceFloor
      ceilings = m.segSurfaceCeiling
      floors.Clear()
      ceilings.Clear()
      for each seg in segments
        floors.push(seg.bottom)
        ceilings.push(seg.top)
      end for
```

with:

```brighterscript
      floors = m.segSurfaceFloor
      ceilings = m.segSurfaceCeiling
      floors.Clear()
      ceilings.Clear()
      m.segFootRise.Clear()
      m.segSurfaceFloorRise.Clear()
      m.segOnSlope.Clear()
      m.segFloorSeen.Clear()
      for each seg in segments
        floors.push(seg.bottom)
        ceilings.push(seg.top)
        rise = 0.0
        footB = seg.bottomB
        if invalid <> footB
          rise = footB - seg.bottom
        end if
        m.segFootRise.push(rise)
        m.segSurfaceFloorRise.push(rise)
        m.segOnSlope.push(false)
        m.segFloorSeen.push(false)
        if rise <> 0
          ' only the general path reads a sloped foot
          m.allowLevelPath = false
        end if
      end for
```

- [ ] **Step 5: Read them in `walkParts()`**

With the other locals at the top of `walkParts()`, after `segCeilings = m.segSurfaceCeiling`:

```brighterscript
      segFootRises = m.segFootRise
      segFloorRises = m.segSurfaceFloorRise
      segOnSlopes = m.segOnSlope
      segFloorSeens = m.segFloorSeen
      ' spike: per part, a sloped foot's (and recorded floor's) rise over the part, and
      ' whether the floor in front is seen from above
      footSlope = 0.0
      floorSlope = 0.0
      sloped = false
      floorSeen = false
      dfx = 0.0
      dfy = 0.0
      dfz = 0.0
      dyBs = 0.0
      dyFs = 0.0
```

In the per-part setup, right after:

```brighterscript
        dvx = ex * a00 + ez * a20
        dvy = ex * a01 + ez * a21
        dvz = ex * a02 + ez * a22
```

add:

```brighterscript
        ' spike: the foot's view coordinates are still linear in s, along dv plus the rise
        dfx = dvx
        dfy = dvy
        dfz = dvz
        footSlope = segFootRises[segIndex] * du
        floorSlope = 0.0
        sloped = false
        if footSlope <> 0
          sloped = true
          footA = bottom + segFootRises[segIndex] * u0
          f0x = bcx + footA * a10
          f0y = bcy + footA * a11
          f0z = bcz + footA * a12
          dfx = dvx + footSlope * a10
          dfy = dvy + footSlope * a11
          dfz = dvz + footSlope * a12
          dyB = footA - oy
        end if
        floorSeen = dyF < 0
        if recordSurfaces and segOnSlopes[segIndex]
          floorSeen = segFloorSeens[segIndex]
          floorSlope = segFloorRises[segIndex] * du
          if floorSlope <> 0
            sloped = true
            dyF = floorS + segFloorRises[segIndex] * u0 - oy
          end if
        end if
```

In the general path (`if not upright and not pitched`), replace the foot's projection:

```brighterscript
            czF = f0z + s * dvz
```

with:

```brighterscript
            czF = f0z + s * dfz
```

replace:

```brighterscript
              fx = hw + (f0x + s * dvx) * inv
              fy = hh - (f0y + s * dvy) * inv
```

with:

```brighterscript
              fx = hw + (f0x + s * dfx) * inv
              fy = hh - (f0y + s * dfy) * inv
```

and replace:

```brighterscript
            else if m.clipSegment(f0x + s * dvx, f0y + s * dvy, czF, t0x + s * dvx, t0y + s * dvy, czT)
```

with:

```brighterscript
            else if m.clipSegment(f0x + s * dfx, f0y + s * dfy, czF, t0x + s * dvx, t0y + s * dvy, czT)
```

Still in the general path, replace:

```brighterscript
              rLow = low[i]
              rHigh = high[i]
              eB = dyB / fwd
              eT = dyT / fwd
              if recordSurfaces and rLow < rHigh
                eF = dyF / fwd
```

with:

```brighterscript
              rLow = low[i]
              rHigh = high[i]
              dyBs = dyB
              dyFs = dyF
              if sloped
                dyBs = dyB + s * footSlope
                dyFs = dyF + s * floorSlope
              end if
              eB = dyBs / fwd
              eT = dyT / fwd
              if recordSurfaces and rLow < rHigh
                eF = dyFs / fwd
```

then, a few lines down in the same block, replace:

```brighterscript
                if dyF < 0 and eF > rLow
```

with:

```brighterscript
                if floorSeen and eF > rLow
```

and, at the end of the general path's ray loop, replace:

```brighterscript
              else if i >= fullFirst and i <= fullLast and standsOnFloor and dyB < 0 and eB >= rHigh and rLow < rHigh
```

with:

```brighterscript
              else if i >= fullFirst and i <= fullLast and standsOnFloor and dyBs < 0 and eB >= rHigh and rLow < rHigh
```

Only the general path changes. The upright and pitched paths keep `dvx`/`dyB`/`dyF < 0`,
which is right for every segment they see: a sloped foot turns them off.

- [ ] **Step 6: Ramp floors in `RoomsView`**

In `RoomsView.bs`, after `private roomOnPath = [] as boolean[]`:

```brighterscript
    ' Spike (sloped floors): the segments of ramp rooms, whose floor-seen flag update() sets
    private slopedSegments = [] as integer[]
```

In `setSegments()`, replace:

```brighterscript
      for k = 0 to segments.count() - 1
        r = rooms[k]
        floors[k] = level.roomFloor[r]
        ceilings[k] = skyTop[r]
      end for
```

with:

```brighterscript
      m.slopedSegments.Clear()
      for k = 0 to segments.count() - 1
        r = rooms[k]
        ' spike: a ramp's floor in front of each segment is at its height there
        floors[k] = level.segmentFloor[k]
        m.segSurfaceFloorRise[k] = level.segmentFloorRise[k]
        ceilings[k] = skyTop[r]
        onSlope = invalid <> level.roomSlope[r]
        m.segOnSlope[k] = onSlope
        if onSlope
          m.slopedSegments.push(k)
        end if
      end for
      if level.hasSlopes
        m.allowLevelPath = false
      end if
```

In `update()`, replace:

```brighterscript
      while flags.count() < m.rayCount
        flags.push(false)
      end while
      m.visit(room, 0, m.rayCount - 1, 0)
```

with:

```brighterscript
      while flags.count() < m.rayCount
        flags.push(false)
      end while
      ' spike: a ramp's floor is seen (and recorded) wherever the eye is above its plane
      level = m.level
      seen = m.segFloorSeen
      for each k in m.slopedSegments
        seen[k] = m.originY > level.floorAt(level.segmentRoom[k], m.originX, m.originZ)
      end for
      m.visit(room, 0, m.rayCount - 1, 0)
```

- [ ] **Step 7: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS, including `WallsWalkCompare.spec.bs` (the three paths still agree on flat
walls) and every `RoomsView`/`RoomLevel` test.

- [ ] **Step 8: Full check and commit**

Run: `npm run check`
Expected: lint clean, every shard passes.

```bash
git add src/source/engine/renderer/walls/WallsView.bs src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs src/source/engine/renderer/rooms/RoomsView.bs src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs
git commit -m "spike: sloped wall feet and ramp floors in the room walk"
```

---

### Task 3: `RoomSlopeSurface`, the tilted-span drawer

**Files:**
- Create: `src/source/engine/renderer/rooms/RoomSlopeSurface.bs`
- Test: `src/source/engine/renderer/rooms/RoomSlopeSurface.spec.bs` (new)

**Interfaces:**
- Consumes: `RoomLevel.roomSlope`, `roomFloor` (Task 1); `RoomsView.visitFloorRunFirst/End`,
  `floorRunFirst`, `floorRunCount`, `floorCount`, `floorRay`, `floorTop`, `floorBottom`,
  `firstTan`, `tanStep`, `level` (existing, public)
- Produces:
  - `class BGE.RoomSlopeSurface`
  - `sub beginFrame()`, `sub clear()`
  - `function drawRoom(draw2d as object, view as BGE.RoomsView, v as integer, r as integer, camera as BGE.Camera3d, tile as dynamic, tileSize as float, rgba as integer, fadeStart as float, rowStep as integer, finish as boolean) as integer` (draws made)
  - fields `spanDraws`, `textureDraws`, `textureBuilds` (integers), `clipped` (boolean),
    `recordSpans` (boolean), `spans` (float[]: 9 per span: x, y, degrees, scaleX, scaleY,
    region x, y, w, h, in canvas coordinates)

The maths, for the implementer:

- Camera: `cx = p . (m0[0], m1[0], m2[0]) + m3[0]`, `cy` likewise with column 1, depth
  `d = -(p . f + m3[2])` with `f = (m0[2], m1[2], m2[2])`; screen
  `(hw + focal cx / d, hh - focal cy / d)` (as `WallsView`'s walk).
- Ramp basis (unit, 3D): across `c3 = (-dirZ, 0, dirX)`, up `s3 = (dirX, slope, dirZ) / L`,
  `L = sqrt(1 + slope^2)`; normal `n = c3 x s3` (its y is `1 / L > 0`). Plane coordinates of
  a point: `c` along `c3`, `s` along `s3` from the low corner `(x0, floor, z0)`; the ramp is
  `c` in `[min(0, acrossEnd), max(0, acrossEnd)]`, `s` in `[0, run * L]`.
- Per frame: `w = normalise(n x f)` (on the plane, one depth along it), `v = n x w`; depth
  grows along `v` by `kd = -(v . f) = |n x f| > 0`. `(w, v)` is `(c3, s3)` turned by
  `phi = atan2(w . s3, w . c3)`: `a = c cos phi + s sin phi`, `b = -c sin phi + s cos phi`.
- Spans: along `w` on screen, direction `(wcx, -wcy) / wl` (`wcx`, `wcy` = `w`'s camera x and
  y; `wl` their length), i.e. `DrawTransformedObject` angle `atan2(wcy, wcx)` in degrees (it
  maps the source's +x to `(cos, -sin)` and +y to `(sin, cos)`). Across them,
  `nrm = (wcy, wcx) / wl`. A span's place across is `q = screen . nrm`:
  `q(b) = cq + (alpha + beta b) / (dQ + kd b)`, so `b(q) = (alpha - Q dQ) / (Q kd - beta)`
  with `Q = q - cq`. From above the plane `q` falls as `b` grows (`beta dQ - alpha kd < 0`);
  otherwise nothing is drawn.
- Turned bitmap: rows are `b` (far, larger `b`, at the top: row `k (bMax - b) + 1`), columns
  `a` (`k (a - aMin) + 1`). Built from the plane bitmap (x along `c`, y down `s`) by one
  `DrawTransformedObject` at angle `-phi` degrees, scale 1, so every span draws with positive
  scales.

- [ ] **Step 1: Write the failing tests**

Create `src/source/engine/renderer/rooms/RoomSlopeSurface.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "RoomsView.bs"
import "RoomSlopeSurface.bs"
import "../cameras/Camera3d.bs"
import "../../../math/vector.bs"

namespace tests

  ' Ramps 1000 long under a 600 ceiling; the eye looks down -z, 90 degrees across 1280 x 720.
  @suite("BGE.RoomSlopeSurface (spike)")
  class RoomSlopeSurfaceTests extends rooibos.BaseTestSuite

    private camera as BGE.Camera3d
    private target as roBitmap
    private tile as roRegion

    protected override sub beforeEach()
      m.camera = new BGE.Camera3d()
      m.camera.setFrameSize(1280, 720)
      m.camera.fieldOfViewDegrees = 90
      m.camera.maxDrawDistance = 2000
      m.camera.drawDistanceTransitionSeconds = 0
      m.camera.drawDistanceFadeFraction = 0
      m.camera.orientation = BGE.Math.VectorOps.create(0, 0, -1)
      m.target = CreateObject("roBitmap", {width: 1280, height: 720, alphaEnable: true})
      bitmap = CreateObject("roBitmap", {width: 16, height: 16, alphaEnable: false})
      bitmap.Clear(&hFF0000FF)
      m.tile = CreateObject("roRegion", bitmap, 0, 0, 16, 16)
    end sub

    protected override sub afterEach()
      m.target = invalid
      m.tile = invalid
    end sub

    ' A ramp from x0 to x1 and z 0 to -1000, rising 200 from edge slopeEdge.
    private function ramp(x0 as float, x1 as float, slopeEdge as integer) as BGE.Room
      return {
        outline: [
          BGE.Math.VectorOps.create(x0, 0, 0)
          BGE.Math.VectorOps.create(x1, 0, 0)
          BGE.Math.VectorOps.create(x1, 0, -1000)
          BGE.Math.VectorOps.create(x0, 0, -1000)
        ],
        floor: 0,
        ceiling: 600,
        floorTo: 200,
        slopeEdge: slopeEdge,
        wallTexture: "stone",
        floorTexture: "floor"
      } as BGE.Room
    end function

    ' Walks the level from the eye and draws the ramp's (room 0's) first visit, recording spans.
    private function draw(room as BGE.Room, eye as BGE.Math.Vector) as BGE.RoomSlopeSurface
      m.camera.position = eye
      m.camera.computeWorldToCameraMatrix()
      level = new BGE.RoomLevel([room])
      view = new BGE.RoomsView(level)
      m.assertTrue(view.update(m.camera, 8))
      m.assertTrue(view.visitCount > 0)
      surface = new BGE.RoomSlopeSurface()
      surface.recordSpans = true
      surface.beginFrame()
      draws = surface.drawRoom(m.target, view, 0, 0, m.camera, m.tile, 64, &hFFFFFFFF, 1.0e30, 4, true)
      m.assertTrue(draws > 0)
      return surface
    end function

    private sub assertNear(expected as float, actual as float, tolerance as float)
      m.assertTrue(abs(expected - actual) <= tolerance, `expected ${expected} but got ${actual}`)
    end sub

    @it("draws level spans looking straight up a ramp")
    function _()
      surface = m.draw(m.ramp(-200, 200, 0), BGE.Math.VectorOps.create(0, 100, -10))
      m.assertTrue(surface.spanDraws > 10)
      for j = 0 to surface.spans.count() - 1 step 9
        m.assertNear(0, surface.spans[j + 2], 0.01)
      end for
    end function

    @it("tilts the spans on a ramp rising across the view")
    function _()
      ' rising towards +x from the west edge (edge 3), slope 200 / 1000: one depth runs up and
      ' right on screen, atan(0.2) = 11.31 degrees
      surface = m.draw(m.ramp(-500, 500, 3), BGE.Math.VectorOps.create(0, 200, -100))
      m.assertTrue(surface.spanDraws > 10)
      for j = 0 to surface.spans.count() - 1 step 9
        m.assertNear(11.31, surface.spans[j + 2], 0.05)
      end for
    end function

    @it("reads the turned bitmap far rows first, top of the screen down")
    function _()
      surface = m.draw(m.ramp(-200, 200, 0), BGE.Math.VectorOps.create(0, 100, -10))
      spans = surface.spans
      for j = 9 to spans.count() - 1 step 9
        m.assertTrue(spans[j + 1] >= spans[j - 9 + 1], "spans go down the screen")
        m.assertTrue(spans[j + 6] >= spans[j - 9 + 6], "and down the bitmap")
      end for
    end function

    @it("builds the turned bitmap once while the view holds")
    function _()
      surface = m.draw(m.ramp(-200, 200, 0), BGE.Math.VectorOps.create(0, 100, -10))
      m.assertEqual(1, surface.textureBuilds)
    end function

  end class

end namespace
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: FAIL. The build fails: `RoomSlopeSurface.bs` doesn't exist.

- [ ] **Step 3: Write `RoomSlopeSurface.bs`**

Create `src/source/engine/renderer/rooms/RoomSlopeSurface.bs`:

```brighterscript
import "../../../math/math.bs"
import "../cameras/Camera3d.bs"
import "../RendererHelpers.bs"
import "RoomLevel.bs"
import "RoomsView.bs"

namespace BGE

  ' Spike (specs/2026-12-21-sloped-floors-spike-design.md): one ramp's drawing state, made on
  ' first draw.
  interface RoomSlopeState extends roAssociativeArray
    ' the low corner (3D), the plane's across and up axes and normal (unit)
    ox as float
    oy as float
    oz as float
    cx as float
    cz as float
    sx as float
    sy as float
    sz as float
    nx as float
    ny as float
    nz as float
    ' the ramp in plane coordinates: c from cMin to cMax, s from 0 to sMax
    cMin as float
    cMax as float
    sMax as float
    ' bitmap pixels per world unit
    k as float
    ' the ramp's floor tiled over (c, s): x along c, y down s
    plane as roBitmap
    ' the plane bitmap turned to line up with one-depth lines, its region, where that is now
    turned as roBitmap
    region as roRegion
    rx as integer
    ry as integer
    rw as integer
    rh as integer
    side as integer
    ' the turn the turned bitmap was built for (1e30: none), and its origin in (a, b)
    builtPhi as float
    aMin as float
    bMax as float
    ' the corners in (a, b) for builtPhi
    ca as float[]
    cb as float[]
  end interface

  ' Spike (specs/2026-12-21-sloped-floors-spike-design.md): draws a ramp's floor as tilted
  ' spans. On a plane, lines of one camera depth are parallel on screen at one angle a frame,
  ' and the texture maps affinely along each, so each span is one scaled texel row of the ramp
  ' turned to line up with them (rebuilt only when the turn changes). The ramp's whole outline
  ' is drawn, inside the box of the visit's recorded floor slices: whatever covers it there is
  ' nearer, and draws later.
  class RoomSlopeSurface

    ' span draws, turned-bitmap draws and rebuilds since beginFrame()
    spanDraws as integer = 0
    textureDraws as integer = 0
    textureBuilds as integer = 0
    ' whether the last drawRoom() drew through a region over the canvas (false: the device gave
    ' none, so it drew unclipped)
    clipped as boolean = false
    ' tests: every span drawn adds x, y, degrees, scaleX, scaleY and its region's x, y, w, h
    ' (canvas coordinates)
    recordSpans as boolean = false
    spans = [] as float[]

    ' room index (as a string) to its BGE.RoomSlopeState
    private states = {} as roAssociativeArray

    sub beginFrame()
      m.spanDraws = 0
      m.textureDraws = 0
      m.textureBuilds = 0
      m.spans.Clear()
    end sub

    ' Lets go of every ramp's bitmaps (another level, say).
    sub clear()
      m.states = {}
    end sub

    ' Draws ramp room r's floor for visit v of the view's walk. Returns the draws made.
    '
    ' @param {object} draw2d the canvas (an roBitmap or roScreen)
    ' @param {BGE.RoomsView} view walked this frame
    ' @param {integer} v the visit
    ' @param {integer} r its room, a ramp
    ' @param {BGE.Camera3d} camera
    ' @param {dynamic} tile the floor texture's roRegion (invalid: nothing drawn)
    ' @param {float} tileSize world units one copy covers
    ' @param {integer} rgba the floor's shade
    ' @param {float} fadeStart depth the fade starts at
    ' @param {integer} rowStep screen pixels between spans
    ' @param {boolean} finish Finish() a rebuilt bitmap (drawing off-screen)
    ' @return {integer}
    function drawRoom(draw2d as object, view as BGE.RoomsView, v as integer, r as integer, camera as BGE.Camera3d, tile as dynamic, tileSize as float, rgba as integer, fadeStart as float, rowStep as integer, finish as boolean) as integer
      level = view.level
      ramp = level.roomSlope[r]
      if invalid = ramp or invalid = tile
        return 0
      end if
      ' the box of this visit's floor slices: none recorded, no floor shows
      runFirst = view.visitFloorRunFirst[v]
      runEnd = view.visitFloorRunEnd[v]
      if runEnd <= runFirst
        return 0
      end if
      sliceEnd = view.floorCount
      if runEnd < view.floorRunCount
        sliceEnd = view.floorRunFirst[runEnd]
      end if
      rays = view.floorRay
      tops = view.floorTop
      bottoms = view.floorBottom
      minRay = 1000000
      maxRay = -1
      boxT = 1.0e30
      boxB = -1.0e30
      for j = view.floorRunFirst[runFirst] to sliceEnd - 1
        i = rays[j]
        if i < minRay
          minRay = i
        end if
        if i > maxRay
          maxRay = i
        end if
        if tops[j] < boxT
          boxT = tops[j]
        end if
        if bottoms[j] > boxB
          boxB = bottoms[j]
        end if
      end for
      if maxRay < 0 or boxB <= boxT
        return 0
      end if
      hw = camera.frameSize.x * 0.5
      hh = camera.getPrincipalY()
      focal = camera.getFocalLength()
      boxL = hw + focal * (view.firstTan + minRay * view.tanStep)
      boxR = hw + focal * (view.firstTan + (maxRay + 1) * view.tanStep)

      st = m.stateFor(r, ramp, level.roomFloor[r], tile, tileSize)
      if invalid = st
        return 0
      end if
      if invalid = camera.worldToCamera
        camera.computeWorldToCameraMatrix()
      end if
      mat = camera.worldToCamera
      m0 = mat[0]
      m1 = mat[1]
      m2 = mat[2]
      m3 = mat[3]
      fx = m0[2]
      fy = m1[2]
      fz = m2[2]
      nx = st.nx
      ny = st.ny
      nz = st.nz
      ' w: on the plane, along one depth
      wx = ny * fz - nz * fy
      wy = nz * fx - nx * fz
      wz = nx * fy - ny * fx
      kd = sqr(wx * wx + wy * wy + wz * wz)
      if kd < 0.0001
        ' looking along the normal: the whole plane is one depth
        return 0
      end if
      wx /= kd
      wy /= kd
      wz /= kd
      ' v: on the plane, square to w, depth growing along it by kd
      vx = ny * wz - nz * wy
      vy = nz * wx - nx * wz
      vz = nx * wy - ny * wx
      wcx = wx * m0[0] + wy * m1[0] + wz * m2[0]
      wcy = wx * m0[1] + wy * m1[1] + wz * m2[1]
      vcx = vx * m0[0] + vy * m1[0] + vz * m2[0]
      vcy = vx * m0[1] + vy * m1[1] + vz * m2[1]
      wl = sqr(wcx * wcx + wcy * wcy)
      if wl < 0.0001
        return 0
      end if
      ox = st.ox
      oy = st.oy
      oz = st.oz
      cx0 = ox * m0[0] + oy * m1[0] + oz * m2[0] + m3[0]
      cy0 = ox * m0[1] + oy * m1[1] + oz * m2[1] + m3[1]
      dQ = -(ox * fx + oy * fy + oz * fz + m3[2])
      ' across the spans: nrm = (uy, ux)
      ux = wcx / wl
      uy = wcy / wl
      deg = BGE.Math.Atan2(wcy, wcx) * 57.29578
      cq = hw * uy + hh * ux
      alpha = focal * (cx0 * uy - cy0 * ux)
      beta = focal * (vcx * uy - vcy * ux)
      if beta * dQ - alpha * kd >= 0
        ' seen from below
        return 0
      end if

      ' the turn from (c, s) to (a, b); rebuilt only when it changes
      wc = wx * st.cx + wz * st.cz
      ws = wx * st.sx + wy * st.sy + wz * st.sz
      phi = BGE.Math.Atan2(ws, wc)
      if Abs(phi - st.builtPhi) > 0.003
        m.buildTurned(st, phi, finish)
      end if
      ca = st.ca
      cb = st.cb
      k = st.k
      aMin = st.aMin
      bMax = st.bMax

      ' the ramp between the near plane and the draw distance
      far = camera.getCurrentDrawDistance()
      bLo = (1.0 - dQ) / kd
      bHi = (far - dQ) / kd
      bMinC = cb[0]
      bMaxC = cb[0]
      for e = 1 to 3
        if cb[e] < bMinC
          bMinC = cb[e]
        end if
        if cb[e] > bMaxC
          bMaxC = cb[e]
        end if
      end for
      if bMinC > bLo
        bLo = bMinC
      end if
      if bMaxC < bHi
        bHi = bMaxC
      end if
      if bHi <= bLo
        return 0
      end if
      ' q falls as b grows: the far end is the smaller q
      qStart = cq + (alpha + beta * bHi) / (dQ + kd * bHi)
      qEnd = cq + (alpha + beta * bLo) / (dQ + kd * bLo)
      ' and within the box (its corners across the spans)
      qBoxMin = 1.0e30
      qBoxMax = -1.0e30
      for each corner in [[boxL, boxT], [boxR, boxT], [boxL, boxB], [boxR, boxB]]
        qc = corner[0] * uy + corner[1] * ux
        if qc < qBoxMin
          qBoxMin = qc
        end if
        if qc > qBoxMax
          qBoxMax = qc
        end if
      end for
      if qBoxMin > qStart
        qStart = qBoxMin
      end if
      if qBoxMax < qEnd
        qEnd = qBoxMax
      end if
      if qEnd <= qStart
        return 0
      end if

      ' clip to the box through a region over the canvas, where the device gives one
      frameW = camera.frameSize.x
      frameH = camera.frameSize.y
      bx = BGE.Math.Max(0, Int(boxL) - 2)
      by = BGE.Math.Max(0, Int(boxT) - 2)
      bw = BGE.Math.Min(frameW, Int(boxR) + 3) - bx
      bh = BGE.Math.Min(frameH, Int(boxB) + 3) - by
      if bw < 1 or bh < 1
        return 0
      end if
      target = draw2d
      offX = 0
      offY = 0
      clip = CreateObject("roRegion", draw2d, bx, by, bw, bh)
      m.clipped = invalid <> clip
      if m.clipped
        target = clip
        offX = bx
        offY = by
      end if

      fades = fadeStart < far
      fadeSpan = far - fadeStart
      region = st.region
      rx = st.rx
      ry = st.ry
      rw = st.rw
      rh = st.rh
      side = st.side
      draws = 0
      record = m.recordSpans
      q0 = qStart
      while q0 < qEnd
        q1 = q0 + rowStep
        if q1 > qEnd
          q1 = qEnd
        end if
        qm = (q0 + q1) * 0.5
        qq = qm - cq
        bc = (alpha - qq * dQ) / (qq * kd - beta)
        qq = q0 - cq
        bFar = (alpha - qq * dQ) / (qq * kd - beta)
        qq = q1 - cq
        bNear = (alpha - qq * dQ) / (qq * kd - beta)
        d = dQ + kd * bc
        ' the ramp across this span: its edges crossing b = bc
        aLo = 1.0e30
        aHi = -1.0e30
        for e = 0 to 3
          n = (e + 1) mod 4
          b0 = cb[e]
          b1 = cb[n]
          if (b0 - bc) * (b1 - bc) <= 0 and b0 <> b1
            a = ca[e] + (bc - b0) * (ca[n] - ca[e]) / (b1 - b0)
            if a < aLo
              aLo = a
            end if
            if a > aHi
              aHi = a
            end if
          end if
        end for
        if aHi > aLo and d > 0
          sxr = Int(k * (aLo - aMin) + 1)
          swr = -Int(-(k * (aHi - aMin) + 1)) - sxr
          syr = Int(k * (bMax - bFar) + 1)
          shr = -Int(-(k * (bMax - bNear) + 1)) - syr
          if shr < 1
            shr = 1
          end if
          if sxr < 0
            swr += sxr
            sxr = 0
          end if
          if syr < 0
            syr = 0
          end if
          if sxr + swr > side
            swr = side - sxr
          end if
          if syr + shr > side
            shr = side - syr
          end if
          if swr >= 1 and shr >= 1
            region.Offset(sxr - rx, syr - ry, swr - rw, shr - rh)
            rx = sxr
            ry = syr
            rw = swr
            rh = shr
            px = focal * wl / d
            scaleX = (swr * px / k + 1) / swr
            ' the span's start: column sxr's a, on the far edge (q0)
            aStart = (sxr - 1) / k + aMin
            ccx = cx0 + aStart * wcx + bc * vcx
            ccy = cy0 + aStart * wcy + bc * vcy
            shift = q0 - qm
            sx = hw + focal * ccx / d + uy * shift
            sy = hh - focal * ccy / d + ux * shift
            scaleY = (q1 - q0 + 1) / shr
            color = rgba
            if fades and d > fadeStart
              color = BGE.RendererHelpers.applyAlphaFade(rgba, (far - d) / fadeSpan)
            end if
            target.DrawTransformedObject(sx - offX, sy - offY, deg, scaleX, scaleY, region, color)
            draws++
            if record
              m.spans.Append([sx, sy, deg, scaleX, scaleY, sxr, syr, swr, shr])
            end if
          end if
        end if
        q0 = q1
      end while
      st.rx = rx
      st.ry = ry
      st.rw = rw
      st.rh = rh
      m.spanDraws += draws
      return draws
    end function

    ' Ramp r's state: its plane basis and plane bitmap, made the first time it's drawn.
    private function stateFor(r as integer, ramp as BGE.RoomSlope, floor as float, tile as roRegion, tileSize as float) as dynamic
      key = r.toStr()
      st = m.states[key]
      if invalid <> st
        return st
      end if
      slope = ramp.slope
      cx = -ramp.dirZ
      cz = ramp.dirX
      l = sqr(1 + slope * slope)
      sx = ramp.dirX / l
      sy = slope / l
      sz = ramp.dirZ / l
      ' n = across x up (up is +y)
      nx = -cz * sy
      ny = cz * sx - cx * sz
      nz = cx * sy
      cMin = BGE.Math.Min(0, ramp.acrossEnd)
      cMax = BGE.Math.Max(0, ramp.acrossEnd)
      sMax = ramp.run * l
      ' the tile's own resolution, at most ~510 px across the turned bitmap's diagonal
      tileW = tile.GetWidth()
      tileH = tile.GetHeight()
      if tileW < 1 or tileH < 1 or tileSize <= 0
        return invalid
      end if
      k = tileW / tileSize
      diag = sqr((cMax - cMin) * (cMax - cMin) + sMax * sMax)
      if k * diag > 510
        k = 510 / diag
      end if
      pw = Int(k * (cMax - cMin)) + 1
      ph = Int(k * sMax) + 1
      plane = CreateObject("roBitmap", {width: pw, height: ph, AlphaEnable: false})
      if invalid = plane
        return invalid
      end if
      ' tiles lined up with the low corner (c = 0, s = 0: the plane bitmap's bottom)
      tilePx = k * tileSize
      scaleX = tilePx / tileW
      scaleY = tilePx / tileH
      x0 = k * -cMin
      x0 -= (Int(x0 / tilePx) + 1) * tilePx
      y = ph - tilePx
      while y > -tilePx
        x = x0
        while x < pw
          plane.DrawScaledObject(x, y, scaleX, scaleY, tile)
          x += tilePx
        end while
        y -= tilePx
      end while
      plane.Finish()
      side = Int(k * diag) + 3
      turned = CreateObject("roBitmap", {width: side, height: side, AlphaEnable: true})
      if invalid = turned
        return invalid
      end if
      st = {
        ox: ramp.x0, oy: floor, oz: ramp.z0,
        cx: cx, cz: cz, sx: sx, sy: sy, sz: sz,
        nx: nx, ny: ny, nz: nz,
        cMin: cMin, cMax: cMax, sMax: sMax,
        k: k,
        plane: plane,
        turned: turned,
        region: CreateObject("roRegion", turned, 0, 0, 1, 1),
        rx: 0, ry: 0, rw: 1, rh: 1,
        side: side,
        builtPhi: 1.0e30,
        aMin: 0.0, bMax: 0.0,
        ca: [0.0, 0.0, 0.0, 0.0] as float[],
        cb: [0.0, 0.0, 0.0, 0.0] as float[]
      } as BGE.RoomSlopeState
      m.states[key] = st
      return st
    end function

    ' Draws the plane bitmap into the turned one, turned by -phi so its rows are b (far at the
    ' top) and its columns a, and keeps the corners' (a, b).
    private sub buildTurned(st as BGE.RoomSlopeState, phi as float, finish as boolean)
      cosP = Cos(phi)
      sinP = Sin(phi)
      ' corners (c, s): (cMin, 0), (cMax, 0), (cMax, sMax), (cMin, sMax)
      cs = [st.cMin, st.cMax, st.cMax, st.cMin]
      ss = [0.0, 0.0, st.sMax, st.sMax]
      aMin = 1.0e30
      bMax = -1.0e30
      for e = 0 to 3
        a = cs[e] * cosP + ss[e] * sinP
        b = -cs[e] * sinP + ss[e] * cosP
        st.ca[e] = a
        st.cb[e] = b
        if a < aMin
          aMin = a
        end if
        if b > bMax
          bMax = b
        end if
      end for
      k = st.k
      ' the plane bitmap's top left is (c, s) = (cMin, sMax)
      tlA = st.cMin * cosP + st.sMax * sinP
      tlB = -st.cMin * sinP + st.sMax * cosP
      turned = st.turned
      turned.Clear(&h00000000)
      turned.DrawTransformedObject(k * (tlA - aMin) + 1, k * (bMax - tlB) + 1, -phi * 57.29578, 1, 1, st.plane)
      if finish
        turned.Finish()
      end if
      st.aMin = aMin
      st.bMax = bMax
      st.builtPhi = phi
      m.textureDraws++
      m.textureBuilds++
    end sub

  end class

end namespace
```

- [ ] **Step 4: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS. If "tilts the spans" gets -11.31, the sign of the turn convention is backwards
somewhere: check `deg` against `DrawTransformedObject`'s mapping (+x to `(cos, -sin)`; see
`SceneObjectVoxelTerrain.drawRolledRect()`), and don't negate the test.

- [ ] **Step 5: Lint and commit**

Run: `npm run lint`
Expected: no errors (`check-nullish-hot-paths` sees no `??` in this file).

```bash
git add src/source/engine/renderer/rooms/RoomSlopeSurface.bs src/source/engine/renderer/rooms/RoomSlopeSurface.spec.bs
git commit -m "spike: RoomSlopeSurface draws a ramp's floor as tilted spans"
```

---

### Task 4: Draw ramps from `SceneObjectRoomLevel`

**Files:**
- Modify: `src/source/engine/renderer/sceneObjects/SceneObjectRoomLevel.bs`
- Test: `src/source/engine/renderer/RendererRoomLevel.spec.bs`

**Interfaces:**
- Consumes: `BGE.RoomSlopeSurface` (Task 3), `RoomLevel.roomSlope` (Task 1)
- Produces: `SceneObjectRoomLevel.slopes as BGE.RoomSlopeSurface` (public, for the demo's
  stats and tests)

- [ ] **Step 1: Write the failing test**

In `RendererRoomLevel.spec.bs`, after the test "draws the floor below, the ceiling above and
the far wall between", add:

```brighterscript
    @it("draws a ramp's floor with tilted spans (spike)")
    function _()
      ramp = m.room(0, 0, 800, 1000, 0, 400)
      ramp.floorTo = 200
      ramp.slopeEdge = 0
      m.addLevel([ramp])
      m.renderFrames()
      m.assertTrue(m.rooms.slopes.spanDraws > 0)
      ' the eye is 100 up, 50 in, where the floor is 10. The far wall's foot is 200 at 950
      ' ahead (row 360 - 640 * 100 / 950 = 293): rows below it are ramp, above it wall (its top,
      ' 400, is at row 158)
      m.assertEqual(&hFF0000FF, m.pixel(640, 700))
      m.assertEqual(&hFF0000FF, m.pixel(640, 320))
      m.assertEqual(&h00FF00FF, m.pixel(640, 250))
    end function
```

- [ ] **Step 2: Run it to see it fail**

Run: `TEST_SHARDS=renderer npm run test:ci`
Expected: FAIL. The build fails: `slopes` isn't a member of `SceneObjectRoomLevel`.

- [ ] **Step 3: Wire it in**

In `SceneObjectRoomLevel.bs`, add the import after `import "../rooms/RoomsView.bs"`:

```brighterscript
import "../rooms/RoomSlopeSurface.bs"
```

After `surfaces as BGE.RoomSurfaces`:

```brighterscript
    ' Spike (sloped floors): draws ramp rooms' floors
    slopes as BGE.RoomSlopeSurface
```

After `private roomTextures = [] as dynamic[]`:

```brighterscript
    ' Spike: per room, its floor texture's region (invalid: none) and tile size
    private roomFloorTile = [] as dynamic[]
    private roomFloorTileSize = [] as float[]
```

In `new()`, after `m.surfaces = new BGE.RoomSurfaces()`:

```brighterscript
      m.slopes = new BGE.RoomSlopeSurface()
```

In `resetGeometry()`, after `m.surfaces.clearTextures()`:

```brighterscript
      m.slopes.clear()
```

In `resetRoomCaches()`, after `m.roomTextures = []`:

```brighterscript
      m.roomFloorTile = []
      m.roomFloorTileSize = []
```

and in its loop, after `m.roomTextures.push(invalid)` (the second one):

```brighterscript
        m.roomFloorTile.push(invalid)
        m.roomFloorTileSize.push(64.0)
```

In `resolveTextures()`, replace:

```brighterscript
      name = room.floorTexture ?? ""
      if name <> ""
        m.roomTextures[r * 2] = m.surfaces.getTexture(name, textures[name], room.floorTileSize ?? d.defaultSurfaceTileSize) ' nullish-ok: once per room
      end if
```

with:

```brighterscript
      name = room.floorTexture ?? ""
      if name <> ""
        m.roomTextures[r * 2] = m.surfaces.getTexture(name, textures[name], room.floorTileSize ?? d.defaultSurfaceTileSize) ' nullish-ok: once per room
        m.roomFloorTile[r] = textures[name]
        m.roomFloorTileSize[r] = room.floorTileSize ?? d.defaultSurfaceTileSize ' nullish-ok: once per room
      end if
```

In `drawPieces()`, after `surfaces.beginFrame(...)`:

```brighterscript
      m.slopes.beginFrame()
      rowStep = rendererObj.qualitySettings.roomSurfaceRowStep
```

and replace the floor block:

```brighterscript
        runFirst = view.visitFloorRunFirst[v]
        runEnd = view.visitFloorRunEnd[v]
        if runEnd > runFirst
          tex = m.roomTextures[r * 2]
          if invalid <> tex and surfaces.prepareTexture(tex, maxPixels, finish)
            surfaceDraws += surfaces.drawRuns(draw2d, view, false, runFirst, runEnd, level.roomFloor[r], tex, roomRgba[r * 2], fadeStart)
          end if
        end if
```

with:

```brighterscript
        runFirst = view.visitFloorRunFirst[v]
        runEnd = view.visitFloorRunEnd[v]
        if invalid <> level.roomSlope[r]
          ' spike: a ramp's floor as tilted spans
          surfaceDraws += m.slopes.drawRoom(draw2d, view, v, r, camera, m.roomFloorTile[r], m.roomFloorTileSize[r], roomRgba[r * 2], fadeStart, rowStep, finish)
        else if runEnd > runFirst
          tex = m.roomTextures[r * 2]
          if invalid <> tex and surfaces.prepareTexture(tex, maxPixels, finish)
            surfaceDraws += surfaces.drawRuns(draw2d, view, false, runFirst, runEnd, level.roomFloor[r], tex, roomRgba[r * 2], fadeStart)
          end if
        end if
```

After the loop, replace:

```brighterscript
      textureDraws = surfaces.textureDraws
```

with:

```brighterscript
      textureDraws = surfaces.textureDraws + m.slopes.textureDraws
```

- [ ] **Step 4: Run the tests**

Run: `TEST_SHARDS=renderer,drawables npm run test:ci`
Expected: PASS.

- [ ] **Step 5: Full check and commit**

Run: `npm run check`
Expected: lint clean, every shard passes.

```bash
git add src/source/engine/renderer/sceneObjects/SceneObjectRoomLevel.bs src/source/engine/renderer/RendererRoomLevel.spec.bs
git commit -m "spike: draw ramp floors in room levels"
```

---

### Task 5: The ramp in rendererTest `room-level`

**Files:**
- Modify: `examples/rendererTest/src/source/Tests/Rooms/RoomLevelTest.bs`

**Interfaces:**
- Consumes: `Room.floorTo`/`slopeEdge`, `RoomLevel.floorAt()` (Task 1),
  `SceneObjectRoomLevel.slopes`, `roomsView.allowLevelPath` (Tasks 2, 4)
- Produces: launch params `ramp=slope|flat` and `general=1`; the ramp tour's legs (for the
  results): 1 to the ramp's foot, 2 up the ramp, 3 to the top, 4 turning to face down,
  5 down the ramp, 6 and 7 turning across the ramp at its foot, 8 and 9 mid-ramp turning
  across it, 10 back to the start.

- [ ] **Step 1: Header and fields**

In the header comment, after the `fit=repeat ...` sentence ending "default stretched).", add:

```brighterscript
' Spike (sloped floors): ramp=slope swaps the staircase for a 4 m wide ramp east of the hall,
' rising 4 m over 10 m to a top room, and tours it instead; ramp=flat gives it a flat floor at
' 2 m, for an A/B. general=1 makes the walls walk take its general path (a ramp always does).
```

After `private tour = [ ... ]`, add:

```brighterscript
  ' spike: ramp=slope|flat, "" for the staircase
  private rampMode = ""
  ' the ramp tour (see the header): x, z, heading, seconds, as `tour`
  private rampTour = [
    [8, -3, -90, 0]
    [14, -3, -90, 3]
    [25, -3, -90, 6]
    [27, -3, -90, 1.5]
    [27, -3, 90, 2]
    [17, -3, 90, 6]
    [17, -3, 180, 1.5]
    [17, -3, 0, 3]
    [21, -3, 45, 2]
    [21, -3, -45, 3]
    [8, -3, -90, 5]
  ]
```

- [ ] **Step 2: Read the params before building the rooms**

In `setup()`, right after `print "ROOMS start "; params.runid`:

```brighterscript
    if params.ramp = "slope" or params.ramp = "flat"
      m.rampMode = params.ramp
      m.tour = m.rampTour
      print "ROOMS ramp "; m.rampMode
    end if
```

After `m.rooms = m.level.addToRenderer(renderer) as BGE.SceneObjectRoomLevel`:

```brighterscript
    if params.general = "1"
      m.rooms.roomsView.allowLevelPath = false
      print "ROOMS general path"
    end if
```

- [ ] **Step 3: The ramp rooms**

In `buildRooms()`, replace:

```brighterscript
    stepDepth = 10.0 / 9
    for i = 0 to 8
      rooms.push(m.rect(16, -i * stepDepth, 20, -(i + 1) * stepDepth, i * 0.5, 8, "step" + i.toStr()))
    end for
```

with:

```brighterscript
    if m.rampMode = ""
      stepDepth = 10.0 / 9
      for i = 0 to 8
        rooms.push(m.rect(16, -i * stepDepth, 20, -(i + 1) * stepDepth, i * 0.5, 8, "step" + i.toStr()))
      end for
    else
      ' spike: a 4 m wide ramp off the hall's east wall, rising east 4 m over 10 m from its west
      ' edge (edge 3), to a top room; ramp=flat puts its floor at 2 m
      ramp = m.rect(16, -1, 26, -5, 0, 7.5, "ramp")
      if m.rampMode = "slope"
        ramp.floorTo = 4 * m.metre
        ramp.slopeEdge = 3
      else
        ramp.floor = 2 * m.metre
      end if
      rooms.push(ramp)
      rooms.push(m.rect(26, -1, 28, -5, 4, 7.5, "ramp top"))
    end if
```

`addPeopleAndCrates()` puts a figure "halfway up the stairs": in ramp mode it stands in the
ramp's plan area at the old height. Wrap that one `addFigure` call (under the comment
`' halfway up the stairs`) in `if m.rampMode = ""` ... `end if`.

- [ ] **Step 4: Eye height from the floor under the eye**

In `placeCamera()`, replace:

```brighterscript
      target = m.level.getRoomFloor(room) + m.eyeMetres * u
```

with:

```brighterscript
      target = m.level.level.floorAt(room, px, pz) + m.eyeMetres * u
```

- [ ] **Step 5: Validate the example**

Run: `node scripts/examples.js validate`
Expected: exits 0 (rendererTest validates with the engine changes).

- [ ] **Step 6: Commit**

```bash
git add examples/rendererTest/src/source/Tests/Rooms/RoomLevelTest.bs
git commit -m "spike: ramp=slope|flat and general=1 in rendererTest room-level"
```

---

### Task 6: Measure on the Roku and write the results

**Files:**
- Create: `specs/2026-12-21-sloped-floors-spike.md`

Use the `rokubot-examples` skill to sideload and launch rendererTest on each device (memory:
sideload with the sandbox off and `NO_PROXY='*'`; the Rokus are shared, so check what's in
the dev slot first; read the console after the run's `ROOMS start <runid>` line only). The
demo is chosen by its rendererTest name (`room-level`); pass the params below as launch
params.

- [ ] **Step 1: Look at it first (Ultra, 192.168.41.102)**

Launch `room-level ramp=slope level=2 manual=1` and walk up and down the ramp, turning on
it. Screenshot (Carabiner capture, per memory: wait 8 s after launch) at: the foot of the
ramp looking up; mid-ramp looking across at 45 degrees; the top looking down; the hall
looking through the low-end opening. Note seams between spans, gaps at the ramp's edges,
wobble while turning or walking, spill onto the walls or the landing seen through the stacked
opening, and whether `m.rooms.slopes.clipped` is true (add a `print` of it to
`reportTiming()` for this run only if needed, and don't commit that).

If the floor is badly wrong (mirrored, sliding as the camera turns), fix the drawer before
timing: a wrong picture's timing answers nothing. Add a headless test reproducing the fault
first.

- [ ] **Step 2: Express timings (192.168.41.118)**

For each of these, run `bench=1 passes=2 runid=<new id>` and keep the `ROOMSBENCH leg=` and
`total` lines:

1. `ramp=slope level=1` (Low, the Express default)
2. `ramp=flat level=1`
3. `ramp=flat general=1 level=1` (the flat case on the slope case's walk path)
4. `ramp=slope level=2` (Medium)
5. `ramp=flat level=2`

- [ ] **Step 3: Ultra timings**

Repeat runs 1 to 5 on the Ultra with `level=2` and `level=3` in place of 1 and 2.

- [ ] **Step 4: Work out the answer**

For legs 2 (up) and 5 (down), and 8 and 9 (across), per device and level: `surfaces` µs a
frame (sum / frames), slope over flat; `walk` µs, slope over flat-general (the general path's
own cost) and over flat (what a ramp costs the walk overall); `render` µs and the fps it
gives. The pass bar: Express Low legs 2 and 5 `surfaces` slope/flat at most 1.5, and the frame
rate holding (render within 10% of flat).

- [ ] **Step 5: Write `specs/2026-12-21-sloped-floors-spike.md`**

Sections, as `specs/2026-11-07-segment-walls-spike.md`:
- **Question** (from the design).
- **What was built**: the four parts (plane and joins, sloped feet, `RoomSlopeSurface`, the
  demo), and what was left out.
- **Results**: a table per device of the legs above (µs and ratios), with the run params;
  screenshots linked if committed under `specs/images/` (check `npm run check:credits` only
  covers assets in examples; screenshots in `specs/` need no credit).
- **What went wrong or looked wrong**: seams, spill, clipping support (`clipped`),
  stacked-opening or sibling glitches, texture stretch on the sloped side walls (their texture
  is stretched foot to top on every strip), the general path's walk cost, no depth mips.
- **Recommendation**: build limited true slopes (and what the real version needs: movement,
  `raycast()`, `findRoom()`, nav, the level format, the editor, the fast walk paths), or banded
  ramps, or stop; with the numbers behind it.

- [ ] **Step 6: Commit, push and open a draft PR**

```bash
git add specs/2026-12-21-sloped-floors-spike.md
git commit -m "specs: sloped floors spike results"
git push -u origin spike/sloped-floors
gh pr create --draft --title "Spike: sloped floors (ramps) in room levels" --body-file <a file with the summary>
```

The PR body (via the `pr-voice` skill) summarises the results doc and says this is a spike for
the record, not to merge as is. The maintainer merges or closes it.
