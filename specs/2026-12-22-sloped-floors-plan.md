# Sloped floors and ceilings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any convex room in a room level can have a sloped floor and/or ceiling (a plane
rising square to one edge), used alike by drawing, movement, rays and nav.

**Architecture:** `RoomLevel` gets a floor and ceiling plane per room (`floorAt`/`ceilingAt`);
edges get heights at both ends (`bottomB`/`topB`, `segmentOpenBottomB`/`TopB`). Every reader
of `roomFloor[r]`/`roomCeiling[r]` at a known point moves to the planes. Drawing carries over
the spike's `RoomSlopeSurface` (tilted spans) and walk changes from branch
`spike/sloped-floors`, generalised.

**Tech Stack:** BrighterScript (namespace `BGE`), Rooibos specs (headless brs-engine), Node
ESM tools in `tools/rooms` (`node --test`).

**Spec:** `specs/2026-12-22-sloped-floors-design.md`. Read it first; section numbers below
refer to it.

## Global Constraints

- `npm run check` must pass after every task that touches `src/` (targeted shards while
  iterating: `TEST_SHARDS=renderer,renderer-parts npm run test:ci`; see
  `scripts/run-tests-sharded.js` for shard names).
- CLAUDE.md conventions: no single-line `if`; `import` every file whose symbols you use; real
  types, not `as object`; no `??` in per-frame code (level build is fine, tagged
  `' nullish-ok: level build`); never `=` between two objects; `continue for` after an inner
  loop is banned.
- `WallsView.walkParts` is at BrightScript's 253-local cap: add no locals there. Fold new
  terms into existing expressions (the spike shows how).
- Level rooms (no `slopeEdge`) must give exactly today's numbers everywhere. The existing
  room-level specs must pass unmodified.
- `slopeEdge` indexes the outline **as given in the file**. `RoomLevel.build()` may reverse
  an anticlockwise outline; map the index when it does.
- Error messages are shared word for word between `RoomLevelData.bs` and
  `tools/rooms/validate.mjs`, driven by `tools/rooms/test/fixtures/expected.json`.
- Don't read `.env`; don't name `ROKU_HOST`/`ROKU_PASSWORD` in commands. Device runs go
  through the `rokubot-examples` skill; check the device's dev app before sideloading.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Reference: the plane

For room `r` with outline (as given) `p[0..n-1]`, low edge `e = slopeEdge` from `A = p[e]`
to `B = p[(e+1) mod n]`:

```
ux, uz = unit(B - A)               ' along the low edge
dx, dz = -uz, ux  or  uz, -ux      ' square to it, pointing into the room (pick the one with
                                   ' (centre - A) . d > 0)
run    = max over points of (p - A) . d
gFloor = (floorTo - floor) / run   ' rise per unit, 0 when floorTo is absent
H0     = floor - gFloor * (A.x * dx + A.z * dz)
Gx, Gz = gFloor * dx, gFloor * dz
floorAt(x, z) = H0 + Gx * x + Gz * z
```

The ceiling's plane is the same with `ceiling`/`ceilingTo`. Normal (floor) =
`(-Gx, 1, -Gz) / sqrt(1 + Gx^2 + Gz^2)`; ceiling normal points down (negate). `run` is 0 only
for a degenerate outline, which `isConvex` already rejects.

## File map

| File | Change |
|---|---|
| `src/source/engine/renderer/rooms/RoomLevel.bs` | `Room` fields; planes; per-end edge heights; findRoom; trace |
| `src/source/engine/renderer/rooms/RoomLevelData.bs` | parse and check the fields |
| `src/source/engine/renderer/walls/WallSegment.bs` | `bottomB`, `topB`, `tileFromB`, `tileToB` |
| `src/source/engine/renderer/walls/WallsView.bs` | general path: sloped foot and top, texture rows per end |
| `src/source/engine/renderer/rooms/RoomsView.bs` | sticky general path, sloped surfaces recorded |
| `src/source/engine/renderer/rooms/RoomSlopeSurface.bs` | new (from spike), N edges, ceilings |
| `src/source/engine/renderer/sceneObjects/SceneObjectRoomLevel.bs` | draw sloped surfaces, shade by normal |
| `src/source/engine/renderer/rooms/RoomBody.bs` | step rule, per-end walls, plane overlap |
| `src/source/engine/navigation/RoomNav.bs`, `RoomPathSearch.bs` | both-ends fit, waypoint y |
| `src/source/engine/drawables/DrawableRoomLevel.bs` | `getFloorAt`/`getCeilingAt`/`isRoomSloped` |
| `tools/rooms/validate.mjs`, `helpers.mjs`, `import-tiled.mjs` + tests/fixtures | checks, `ramp()`, properties |
| `tools/room-editor/test/model.test.mjs` | round-trip test |
| `examples/rendererTest/...RoomLevelTest.bs` | ramp demo (from spike) |
| `examples/firstPerson/...`, `examples/roomViewer/...` | `getFloorAt` |
| `docs/room-levels.md`, `docs/drawables-and-scene-objects.md`, `docs/pathfinding.md`, `.claude/rules/renderer.md` | docs |

New spec files: `RoomLevelSlopes.spec.bs`, `RoomBodySlopes.spec.bs`, `RoomSlopeSurface.spec.bs`,
`RoomsViewSlopes.spec.bs`, `WallsViewSlopedFoot.spec.bs` (rooms dir / walls dir), plus cases in
`RendererRoomLevel.spec.bs`, `RoomNav.spec.bs`, `RoomLevelData.spec.bs`.

Shared spec helper (copy into each new suite; suites don't share code):

```brighterscript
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

' square() rising from its south edge (z = 0, edge 0) toward -z
private function ramp(x as float, z as float, floor as float, floorTo as float, ceiling as float) as BGE.Room
  room = m.square(x, z, 100, floor, ceiling)
  room.floorTo = floorTo
  room.slopeEdge = 0
  return room
end function

private sub assertNear(expected as float, actual as float, tolerance = 0.01 as float)
  m.assertTrue(abs(expected - actual) <= tolerance, `expected ${expected} but got ${actual}`)
end sub
```

---

### Task 1: File fields and checks (engine + `bge-rooms check`)

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (interface `Room`, ~line 56)
- Modify: `src/source/engine/renderer/rooms/RoomLevelData.bs` (`buildRoom`, ~line 339)
- Modify: `tools/rooms/validate.mjs` (room checks ~line 380; warnings near the `wallTop` one ~line 120)
- Create: `tools/rooms/test/fixtures/bad/slope-edge-range.rooms.json`, `slope-without-edge.rooms.json`, `slope-sky-ceiling.rooms.json`, `slope-ceiling-meets.rooms.json`; `tools/rooms/test/fixtures/good/slopes.rooms.json`
- Modify: `tools/rooms/test/fixtures/expected.json`, `tools/rooms/test/validate.test.mjs`

**Interfaces:**
- Produces: `BGE.Room` optional fields `slopeEdge as integer`, `floorTo as float`, `ceilingTo as float` (world units after scaling). Checks run only on well-formed outlines/heights.

- [ ] **Step 1: Add the fields to `BGE.Room`** after `ceiling`:

```brighterscript
    ' A slope: edge `slopeEdge` (an index into outline, as given) is the low edge, at `floor`
    ' and `ceiling`; the floor rises square to it to `floorTo` and the ceiling to `ceilingTo`
    ' at the outline point farthest from it (each defaults to level). Without slopeEdge the
    ' room is level
    optional slopeEdge as integer
    optional floorTo as float
    optional ceilingTo as float
```

- [ ] **Step 2: Write the fixtures.** Each is a minimal level (copy `bad/low-ceiling.rooms.json`'s shape: format, version, one square room "a" 0..4 by 0..-4, floor 0, ceiling 3):
  - `slope-edge-range`: `"slopeEdge": 4, "floorTo": 1` → error `room "a": slopeEdge must be an edge index (0 to 3)`
  - `slope-without-edge`: `"floorTo": 1` → `room "a": floorTo and ceilingTo need a slopeEdge`
  - `slope-sky-ceiling`: `"sky": true, "slopeEdge": 0, "ceilingTo": 4` → `room "a": a sky room's ceiling can't slope (ceilingTo)`
  - `slope-ceiling-meets`: `"slopeEdge": 0, "floorTo": 3.5` → `room "a": its ceiling must be above its floor everywhere (floorTo, ceilingTo)`
  - `good/slopes.rooms.json`: two rooms, "hall" square 0..4 floor 0 ceiling 3, and "ramp" 4..8 by 0..-4 with `"slopeEdge": 3` (its west edge, shared with the hall), `"floorTo": 1`, `"ceilingTo": 4`.
  Add all to `expected.json` (`good` list and `bad` entries with those exact strings).

- [ ] **Step 3: Run the fixture suites and see them fail**

Run: `node --test tools/rooms/test/validate.test.mjs` → FAIL (new bad files pass validation).
Run: `TEST_SHARDS=renderer-parts npm run test:ci` (whichever shard holds `RoomLevelFixtures.spec.bs`; `grep -n Fixtures scripts/run-tests-sharded.js` if unsure) → FAIL on the same files.

- [ ] **Step 4: Implement in `RoomLevelData.buildRoom`**, after the floor/ceiling check and before `if errors.count() > errorCount`:

```brighterscript
    hasEdge = src.doesExist("slopeEdge")
    if hasEdge
      e = src.slopeEdge
      n = points.count()
      if not BGE.RoomLevelData.isNumber(e) or e <> fix(e) or e < 0 or e >= n
        errors.push(label + ": slopeEdge must be an edge index (0 to " + (n - 1).toStr() + ")")
        hasEdge = false
      end if
    else if src.doesExist("floorTo") or src.doesExist("ceilingTo")
      errors.push(label + ": floorTo and ceilingTo need a slopeEdge")
    end if
    for each field in ["floorTo", "ceilingTo"]
      if src.doesExist(field) and not BGE.RoomLevelData.isNumber(src[field])
        errors.push(label + ": " + field + " must be a number")
        hasEdge = false
      end if
    end for
    if hasEdge and BGE.RoomLevelData.isTrue(src.sky) and src.doesExist("ceilingTo")
      errors.push(label + ": a sky room's ceiling can't slope (ceilingTo)")
    else if hasEdge and errors.count() = errorCount
      if not BGE.RoomLevelData.slopeClears(points, src)
        errors.push(label + ": its ceiling must be above its floor everywhere (floorTo, ceilingTo)")
      end if
    end if
```

`isNumber(e)` must be checked before `fix(e)` (nest the `if`s if bslint/brs complains that `or` doesn't short-circuit — CLAUDE.md notes `and` doesn't). Add, as a namespace function in the same file:

```brighterscript
  ' Whether a slope's ceiling stays above its floor: both planes are linear across the room,
  ' so the low edge and the farthest point decide it.
  function slopeClears(points as BGE.Math.Vector[], src as roAssociativeArray) as boolean
    floorTo = src.floor
    if src.doesExist("floorTo")
      floorTo = src.floorTo
    end if
    ceilingTo = src.ceiling
    if src.doesExist("ceilingTo")
      ceilingTo = src.ceilingTo
    end if
    return src.ceiling > src.floor and ceilingTo > floorTo
  end function
```

Then after `room` is built, copy the fields:

```brighterscript
    if hasEdge
      room.slopeEdge = fix(src.slopeEdge)
      if src.doesExist("floorTo")
        room.floorTo = src.floorTo * scale
      end if
      if src.doesExist("ceilingTo")
        room.ceilingTo = src.ceilingTo * scale
      end if
    end if
```

Field names: the data's keys are read with `src.slopeEdge` (dot access is case-insensitive) — follow how `buildRoom` already reads `src.floor`. Check `fitFields()`/`case-ignored-fields` fixture: if validate.mjs keeps an exact-case field list, add the three names there too.

- [ ] **Step 5: Mirror in `validate.mjs`** (same messages, same order), using its `get(src, ...)`/`hasExact` helpers. Also add warnings (validate.mjs only; it already has a `warnings` array):

```js
// a slope steeper than 45 degrees (rise over run > 1)
if (slope && Math.abs(rise) > run) {
  warnings.push(`${label}: its ${which} rises more than 45 degrees`);
}
```

computing `run` as in "Reference: the plane" (write a small `slopeRun(points, edge)` helper; points are `[x, z]`), for the floor (`floorTo - floor`) and ceiling (`ceilingTo - ceiling`), `which` = `floor`/`ceiling`. Add a `validate.test.mjs` case for each warning with an inline level.

- [ ] **Step 6: Run both suites; expect PASS.** Then `npm run check`.

- [ ] **Step 7: Commit** — `git commit -m "Rooms: slopeEdge, floorTo and ceilingTo in level files"`

---

### Task 2: Planes in `RoomLevel`, and the public API

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs`
- Modify: `src/source/engine/drawables/DrawableRoomLevel.bs` (~line 128)
- Create: `src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs`

**Interfaces:**
- Consumes: Task 1's `Room` fields.
- Produces (all public on `BGE.RoomLevel`): arrays `roomFloorH0`, `roomFloorGx`, `roomFloorGz`, `roomCeilingH0`, `roomCeilingGx`, `roomCeilingGz`, `roomFloorNy` (floor normal's y, 1 when level), `roomSloped as boolean[]`, `hasSlopes as boolean`; methods `floorAt(r, x, z) as float`, `ceilingAt(r, x, z) as float`, `isSloped(r) as boolean`. `roomFloor[r]` = lowest floor over the outline, `roomCeiling[r]` = highest ceiling. `DrawableRoomLevel.getFloorAt(room, x, z)`, `getCeilingAt(room, x, z)`, `isRoomSloped(room)`.

- [ ] **Step 1: Write the failing spec** `RoomLevelSlopes.spec.bs` (suite `"BGE.RoomLevel - slopes"`, helpers above, plus a `pentagon` builder):

```brighterscript
    @describe("planes")

    @it("gives a sloped floor's height anywhere in the room")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200)])
      m.assertTrue(level.hasSlopes)
      m.assertTrue(level.isSloped(0))
      m.assertNear(0, level.floorAt(0, 30, 0))
      m.assertNear(25, level.floorAt(0, 30, -50))
      m.assertNear(50, level.floorAt(0, 70, -100))
      m.assertNear(0, level.roomFloor[0])
      m.assertNear(200, level.ceilingAt(0, 30, -100))
    end function

    @it("slopes a ceiling from the same edge")
    function _()
      room = m.ramp(0, 0, 0, 0, 100)
      room.ceilingTo = 160
      level = new BGE.RoomLevel([room])
      m.assertNear(0, level.floorAt(0, 50, -100))
      m.assertNear(130, level.ceilingAt(0, 50, -50))
      m.assertNear(160, level.roomCeiling[0])
      m.assertNear(1, level.roomFloorNy[0])
    end function

    @it("slopes any convex room from any edge, to its farthest point")
    function _()
      ' a pentagon: square 0..100 with a point at (50, -150); low edge 2 runs (100,-100)->(50,-150)
      room = {
        outline: [
          BGE.Math.VectorOps.create(0, 0, 0)
          BGE.Math.VectorOps.create(100, 0, 0)
          BGE.Math.VectorOps.create(100, 0, -100)
          BGE.Math.VectorOps.create(50, 0, -150)
          BGE.Math.VectorOps.create(0, 0, -100)
        ],
        floor: 0, ceiling: 300, floorTo: 60, slopeEdge: 2
      } as BGE.Room
      level = new BGE.RoomLevel([room])
      m.assertNear(0, level.floorAt(0, 100, -100))
      m.assertNear(0, level.floorAt(0, 50, -150))
      ' (0, 0) is the farthest point from that edge's line
      m.assertNear(60, level.floorAt(0, 0, 0))
    end function

    @it("reads slopeEdge from the outline as given, even anticlockwise")
    function _()
      room = m.ramp(0, 0, 0, 50, 200)
      room.outline.Reverse()
      ' reversed: edge 0 is now (0,-100)->(100,-100)... the north edge
      room.slopeEdge = 0
      level = new BGE.RoomLevel([room])
      m.assertNear(0, level.floorAt(0, 50, -100))
      m.assertNear(50, level.floorAt(0, 50, 0))
    end function

    @it("leaves level rooms level")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 100, 10, 90)])
      m.assertFalse(level.hasSlopes)
      m.assertFalse(level.isSloped(0))
      m.assertNear(10, level.floorAt(0, 50, -50))
      m.assertNear(90, level.ceilingAt(0, 50, -50))
    end function

    @it("tilts the floor normal with the slope")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 100, 300)])
      ' 45 degrees
      m.assertNear(0.7071, level.roomFloorNy[0], 0.001)
    end function
```

(Check `roArray.Reverse()` exists in brs-engine; if not, build the reversed list by hand.)

- [ ] **Step 2: Run, expect FAIL** (`floorAt` missing): `TEST_SHARDS=renderer-parts npm run test:ci` (or the shard that picks up `renderer/rooms/*.spec.bs`).

- [ ] **Step 3: Implement.** In `RoomLevel`, beside `roomFloor`/`roomCeiling`:

```brighterscript
    ' Per room, its floor and ceiling planes: floorAt(r, x, z) = roomFloorH0[r] +
    ' roomFloorGx[r] * x + roomFloorGz[r] * z (level rooms: no gradient); the floor normal's
    ' y; whether either plane slopes. roomFloor/roomCeiling are the lowest floor and highest
    ' ceiling over the room
    roomFloorH0 = [] as float[]
    roomFloorGx = [] as float[]
    roomFloorGz = [] as float[]
    roomCeilingH0 = [] as float[]
    roomCeilingGx = [] as float[]
    roomCeilingGz = [] as float[]
    roomFloorNy = [] as float[]
    roomSloped = [] as boolean[]
    hasSlopes as boolean = false
```

Public methods next to `getFloor`:

```brighterscript
    ' A room's floor height at (x, z) (a sloped room's rises across it).
    '
    ' @param {integer} r room index
    ' @param {float} x
    ' @param {float} z
    ' @return {float}
    function floorAt(r as integer, x as float, z as float) as float
      return m.roomFloorH0[r] + m.roomFloorGx[r] * x + m.roomFloorGz[r] * z
    end function

    ' A room's ceiling height at (x, z).
    '
    ' @param {integer} r room index
    ' @param {float} x
    ' @param {float} z
    ' @return {float}
    function ceilingAt(r as integer, x as float, z as float) as float
      return m.roomCeilingH0[r] + m.roomCeilingGx[r] * x + m.roomCeilingGz[r] * z
    end function

    ' @param {integer} r room index
    ' @return {boolean} whether its floor or ceiling slopes
    function isSloped(r as integer) as boolean
      return m.roomSloped[r]
    end function
```

Update `getFloor`/`getCeiling` doc comments: "its lowest floor (a sloped room's low edge; see floorAt())" / "highest ceiling". In `build()`, where `m.roomFloor.push(room.floor)` is: compute the planes with a private `pushPlanes(room, points)` that implements "Reference: the plane" on the outline **as given** (`room.outline`, `p.z ?? 0` with `' nullish-ok: level build`), pushes the eight arrays, then pushes `roomFloor` = min of `floorAt` over the outline points and `roomCeiling` = max of `ceilingAt` (for a level room these equal `floor`/`ceiling`; keep pushing `room.floor`/`room.ceiling` exactly in that case so float rounding can't change existing levels). `roomWallLow` keeps `room.ceiling` (sky rooms can't slope their ceiling). `getRoomCentre()` returns `floorAt(r, centreX, centreZ)` as y.

In `DrawableRoomLevel`, beside `getRoomFloor`:

```brighterscript
    ' @param {integer} room index
    ' @param {float} x
    ' @param {float} z
    ' @return {float} its floor height at (x, z) (a sloped room's rises across it)
    function getFloorAt(room as integer, x as float, z as float) as float
      return m.level.floorAt(room, x, z)
    end function

    ' @param {integer} room index
    ' @param {float} x
    ' @param {float} z
    ' @return {float} its ceiling height at (x, z)
    function getCeilingAt(room as integer, x as float, z as float) as float
      return m.level.ceilingAt(room, x, z)
    end function

    ' @param {integer} room index
    ' @return {boolean} whether its floor or ceiling slopes
    function isRoomSloped(room as integer) as boolean
      return m.level.isSloped(room)
    end function
```

and reword `getRoomFloor`/`getRoomCeiling` docs to "its lowest floor height (see getFloorAt())" / "highest ceiling height". Add a `DrawableRoomLevel.spec.bs` case for the three.

- [ ] **Step 4: Run, expect PASS; then `npm run check`.**
- [ ] **Step 5: Commit** — `"Rooms: floor and ceiling planes per room (floorAt, ceilingAt)"`

---

### Task 3: Heights at both ends of every edge (joins, risers, walled-off edges)

**Files:**
- Modify: `src/source/engine/renderer/walls/WallSegment.bs`
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (`buildEdge` ~1309-1440, `addSegment`, `addGlass`)
- Modify: `src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs`

**Interfaces:**
- Consumes: Task 2's planes.
- Produces: `WallSegment` optional `bottomB`, `topB` (heights at `b`; absent = equal to `bottom`/`top`), and `tileFromB`, `tileToB` (texture copies at the b end's foot/top; absent = `tileFrom`/`tileTo`). `WallSegmentOptions` optional `bottomB`, `topB` read by `createWallSegment`. `RoomLevel.segmentOpenBottomB`, `segmentOpenTopB` (float[], per segment; equal to the a-end arrays on level edges). `RoomLevel.walledOffEdges as string[]`: `room "<name>" edge <i>` (or `room <index> edge <i>` unnamed) per edge built as a wall because its opening closed partway (for `check` and tests; also printed once at build).

- [ ] **Step 1: Failing specs** (append to `RoomLevelSlopes.spec.bs`; add the spike's `onLineZ`/`onLineX`/`describe` helpers, with `describe` extended):

```brighterscript
    private function describe(level as BGE.RoomLevel, k as integer) as string
      seg = level.segments[k]
      if level.segmentPortal[k] >= 0
        return ">" + level.segmentPortal[k].toStr() + " " + m.ends(level.segmentOpenBottom[k], level.segmentOpenBottomB[k]) + "-" + m.ends(level.segmentOpenTop[k], level.segmentOpenTopB[k])
      end if
      bottomB = seg.bottom
      if invalid <> seg.bottomB
        bottomB = seg.bottomB
      end if
      topB = seg.top
      if invalid <> seg.topB
        topB = seg.topB
      end if
      return m.ends(seg.bottom, bottomB) + "-" + m.ends(seg.top, topB)
    end function

    ' "a" if both ends match, else "a/b"
    private function ends(a as float, b as float) as string
      if abs(a - b) < 0.01
        return a.toStr()
      end if
      return a.toStr() + "/" + b.toStr()
    end function

    @describe("joins")

    @it("opens a ramp's low end onto the room it starts level with")
    function _()
      level = new BGE.RoomLevel([m.square(0, 100, 100, 0, 200), m.ramp(0, 0, 0, 50, 200)])
      ' the hall (room 0) is south of the ramp: they share z = 0
      m.assertEqual(m.onLineZ(level, 0, 0), [">1 0-200"])
    end function

    @it("puts a riser with a sloped top where a ramp's side meets a lower level floor")
    function _()
      ' room 1 east of the ramp, floor 0: the ramp's east edge (x = 100) rises 0 -> 50 along -z
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 50, 200), m.square(100, 0, 100, 0, 200)])
      ' from room 1's side (its west edge runs north to south: a = (100,-100), b = (100,0))
      m.assertEqual(m.onLineX(level, 1, 100), ["0/0-50/0", ">0 50/0-200"])
    end function

    @it("walls off an edge whose opening closes partway, and lists it")
    function _()
      ' ramp rising 0 -> 150 beside a room whose ceiling is 100: the side opening closes partway
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 150, 300), m.square(100, 0, 100, 0, 100)])
      sides = m.onLineX(level, 1, 100)
      m.assertEqual(sides.count(), 1)
      m.assertEqual(level.walledOffEdges.count(), 2)
    end function

    @it("keeps level joins exactly as before")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 100, 0, 100), m.square(100, 0, 100, 20, 120)])
      m.assertEqual(m.onLineX(level, 0, 100), ["0-20", ">1 20-100"])
    end function
```

Work out the exact expected strings for the riser test by hand from the segment direction (a→b) before running; fix the expectation, not the code, if the direction is the only difference. Also a `createWallSegment` spec (in the existing `WallSegment`/`DrawableWalls` spec file) that a wall with `bottomB`/`topB` and `verticalFit: repeat, verticalAnchor: world`, `tileHeight: 50` gets `tileFrom = bottom / 50`, `tileFromB = bottomB / 50`, `tileTo = top / 50`, `tileToB = topB / 50`.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: `WallSegment`.** Add to the interface:

```brighterscript
    ' A sloped foot or top: the heights at b (absent: `bottom`/`top` all along), and the
    ' texture copies there (absent: tileFrom/tileTo). Only WallsView's general path reads them
    optional bottomB as float
    optional topB as float
    optional tileFromB as float
    optional tileToB as float
```

and to `WallSegmentOptions`: `optional bottomB as float`, `optional topB as float`. In `createWallSegment`, when either is given and differs from its a-end value, set them on the segment and compute `tileFromB`/`tileToB` by running the existing vertical-fit code a second time with `bottomB`/`topB` (refactor that code into a private namespace function `verticalTiles(bottom, top, options) as float[]` returning `[tileCount, tileFrom, tileTo]`; with `verticalFit` stretch the b end gets the same `tileFrom`/`tileTo` as a — a stretched texture spans the wall whatever its height). For `verticalAnchor` bottom/top on a sloped wall, use world: bottom/top anchors are relative to a foot that moves (spec section 4, "anchored to world height").

- [ ] **Step 4: `buildEdge`, per end.** The current code works with one height per stretch. Make every height a pair (a end, b end of the stretch `pa`..`pb`):
  1. `floorA/floorB = floorAt(r, pa)/floorAt(r, pb)`, same for `ceiling` (sky rooms: `roomCeiling[r]` both ends), computed per stretch inside the `for i = 1 to cuts.count() - 1` loop (they're needed per stretch, not per edge). Remove the spike's `edgeSloped` short-circuit.
  2. For each candidate join (other room `q` on the line), compute at the overlap's two ends `bottom = max(floor_r, floor_q)` and `top = min(ceiling_r, ceiling_q)` (with the existing sky and `openingBottom`/`openingTop` edge-option rules applied to each end; an edge's `openingBottom`/`openingTop` are absolute heights, the same at both ends). Store `joinBottomA/B`, `joinTopA/B` instead of `joinBottom`/`joinTop`, evaluated at the join's `u0`/`u1` (the overlap's ends along this edge).
  3. A join is open where `top - bottom > tolerance`. Open at both ends: keep. Closed at both: drop (as today). Open at one end only: drop it, push `"room " + label + " edge " + localEdge` to `m.walledOffEdges` and print `[BGE.RoomLevel] <that>: its opening closes partway along, so it's built as a wall` once.
  4. Per stretch, interpolate each covering join's pair to `pa`/`pb` (`lerp by (prev - u0)/(u1 - u0)` and `(cut - u0)/(u1 - u0)`), sort openings by their mid-height bottom (`(bottomA + bottomB) / 2`) instead of `openBottom`.
  5. Walls between openings: `wallFrom` becomes a pair; a wall piece from `wallFrom` to `openBottom[j]` is added when either end has positive height, and passes `bottomB`/`topB` via `segOptions` (copy `segOptions` per call or set and clear the two keys — `segOptions` is reused across calls, so clear them after each `addSegment`).
  6. Openings: `m.segmentOpenBottom[k]`/`Top[k]` get the a-end values, new `m.segmentOpenBottomB[k]`/`TopB[k]` the b-end. Opening segments are zero height at the floor: pass `floorA`, `floorA` as today (their own bottom/top are unused).
  7. `addSegment` pushes `0.0` to both new arrays; `addGlass` passes `bottomB`/`topB` (from the opening's b-end values) through options.
  8. Level-room result must be bit-identical: when both ends match, don't set `bottomB`/`topB` on the segment at all.

- [ ] **Step 5: Run the new specs and the whole room shard; expect PASS** (existing room-level, fixtures, glass and stacked-opening specs untouched). `npm run check`.
- [ ] **Step 6: Commit** — `"Rooms: edges take heights at both ends: sloped openings and risers"`

---

### Task 4: Walkers on slopes (`RoomBody`)

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomBody.bs` (`placeAt` ~97, `fitsWalking` ~250, `isUnderRoom` ~319, `tryMove` ~611, `pushOutOfWalls` ~703, `reach` ~790, `fall` ~869)
- Create: `src/source/engine/renderer/rooms/RoomBodySlopes.spec.bs`

**Interfaces:**
- Consumes: `floorAt`, `ceilingAt`, `roomCeilingGx/Gz`, `segmentOpenBottomB/TopB`, `WallSegment.bottomB/topB`.
- Produces: `RoomBody` keeps its public API; `lastResult.stepHeight` excludes slope-following. Private helper on `RoomBody`: `stepFrom(level, fromRoom, toRoom, x, z) as float` = `floorAt(toRoom, x, z) - floorAt(fromRoom, x, z)` (inline it in hot loops).

- [ ] **Step 1: Failing spec** `RoomBodySlopes.spec.bs` (imports `RoomLevel.bs`, `RoomBody.bs`, vector; helpers above). Level for most cases: hall `square(0, 100, 100, 0, 300)` south of `ramp(0, 0, 0, 100, 300)` (45°) north of which `square(0, -100, 100, 100, 400)` ("top").

```brighterscript
    private function rampLevel() as BGE.RoomLevel
      return new BGE.RoomLevel([m.square(0, 100, 100, 0, 300), m.ramp(0, 0, 0, 100, 300), m.square(0, -100, 100, 100, 400)])
    end function

    private function walker() as BGE.RoomBody
      return new BGE.RoomBody({radius: 10, height: 60, stepUp: 8, gravity: 980})
    end function

    ' Walks the body north (-z) in steps of `stride` until it passes z, or 400 steps
    private function walkNorth(body as BGE.RoomBody, level as BGE.RoomLevel, toZ as float, stride as float, dt as float) as float
      maxStep = 0.0
      for i = 0 to 399
        result = body.moveIn(level, 0, 0, -stride, dt)
        if abs(result.stepHeight) > maxStep
          maxStep = abs(result.stepHeight)
        end if
        if body.z <= toZ
          exit for
        end if
      end for
      return maxStep
    end function

    @it("walks up a ramp on its floor, reporting no steps, at 60 fps")
    function _()
      level = m.rampLevel()
      body = m.walker()
      body.placeAt(level, BGE.Math.VectorOps.create(50, 0, 50))
      maxStep = m.walkNorth(body, level, -150, 3, 1 / 60)
      m.assertNear(100, body.y)
      m.assertNear(0, maxStep)
      m.assertTrue(body.grounded)
    end function

    @it("walks up the same ramp at 30 fps strides too")
    function _()
      level = m.rampLevel()
      body = m.walker()
      body.placeAt(level, BGE.Math.VectorOps.create(50, 0, 50))
      ' a 12-unit stride rises 12 on a 45-degree ramp: more than stepUp per stride
      m.walkNorth(body, level, -150, 12, 1 / 30)
      m.assertNear(100, body.y)
    end function

    @it("stays on the ramp going down instead of falling off it each frame")
    function _()
      level = m.rampLevel()
      body = m.walker()
      body.placeAt(level, BGE.Math.VectorOps.create(50, 100, -150))
      for i = 0 to 399
        result = body.moveIn(level, 0, 0, 12, 1 / 30)
        m.assertFalse(result.landed and not body.grounded)
        m.assertTrue(body.grounded, `airborne at z ${body.z}`)
        if body.z >= 50
          exit for
        end if
      end for
      m.assertNear(0, body.y)
    end function

    @it("is blocked by a riser taller than stepUp beside a ramp")
    function _()
      ' ramp east edge vs a room at floor 0: at z = -80 the ramp's floor is 80
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 100, 300), m.square(100, 0, 100, 0, 300)])
      body = m.walker()
      body.placeAt(level, BGE.Math.VectorOps.create(150, 0, -80))
      body.moveIn(level, -60, 0, 0, 1 / 60)
      m.assertTrue(body.x >= 100 + 10 - 0.5, `x ${body.x}`)
    end function

    @it("bumps its head on a sloped ceiling's low side")
    function _()
      room = m.ramp(0, 0, 0, 0, 100)
      room.ceilingTo = 30
      level = new BGE.RoomLevel([room])
      body = m.walker()
      body.placeAt(level, BGE.Math.VectorOps.create(50, 0, -10))
      ' the ceiling falls to 30 going north: below the body's 60 height
      for i = 0 to 99
        body.moveIn(level, 0, 0, -2, 1 / 60)
      end for
      m.assertTrue(level.ceilingAt(0, body.x, body.z) - 10 * 0.7 >= body.y + 60 - 1, `z ${body.z}`)
    end function

    @it("is pushed out of a wall with a sloped foot by where its foot is")
    function _()
      ' the ramp's west side wall (x = 0, outer wall) rises with the floor; walking into it
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 100, 300)])
      body = m.walker()
      body.placeAt(level, BGE.Math.VectorOps.create(30, 70, -70))
      body.moveIn(level, -40, 0, 0, 1 / 60)
      m.assertTrue(body.x >= 10 - 0.5)
    end function
```

Keep the expectations of the head-room test honest: compute the stop point by hand (ceiling 100 → 30 over 100 units; the head clears while `ceilingAt(centre) - radius * |Gz| >= y + height`, i.e. `100 - 0.7 z' - 7 >= 60`) and assert `body.z` against that number instead, once you've done the arithmetic.

- [ ] **Step 2: Run, expect FAIL** (30 fps climb fails, step heights non-zero, downhill falls).

- [ ] **Step 3: Implement.** Read each function first; changes:
  - `fall()`: `floor = level.floorAt(m.room, m.x, m.z)`. Track `m.lastFloorRoom` (room the feet were last grounded in; set wherever `m.grounded = true`). The snap-down test `m.y - floor <= m.stepUp` becomes `m.y - floor - slopeDrop <= m.stepUp` where `slopeDrop = level.floorAt(m.lastFloorRoom, prevX, prevZ) - level.floorAt(m.lastFloorRoom, m.x, m.z)`... simpler and equivalent to the spec's rule: keep `m.groundY = level.floorAt(m.lastFloorRoom, m.x, m.z)` (the old plane carried to the new point) and judge `step = floor - groundY`; grounded walkers snap if `abs(step) <= stepUp` or `step > 0` (climbs are judged by tryMove). `stepHeight = step` when grounded and not falling (so ramps report 0, level steps report today's values).
  - `tryMove()`/`fitsWalking()`: "floor more than stepUp above the feet" becomes "floor at the new point more than stepUp above the plane the feet are on, carried there": `level.floorAt(centre, nx, nz) > level.floorAt(m.lastFloorRoom, nx, nz) + m.stepUp` with `low = feet + stepUp` replaced accordingly. `stand` = `floorAt(centre, x, z)`. Head room: `ceil = level.ceilingAt(centre, x, z) - m.radius * Sqr(gx * gx + gz * gz)` (`gx/gz` = `roomCeilingGx/Gz[centre]`; 0 for level rooms, skip the `Sqr` when both are 0).
  - `pushOutOfWalls()`: compute `t` (closest point) **before** the solid tests, then `segBottom = seg.bottom + (bottomB - bottom) * t` etc. Read `seg.bottomB`/`seg.topB` into locals with an `invalid` check (no `??`). Openings: `openBottom[s] + (openBottomB[s] - openBottom[s]) * t`, same for top. `standY` uses `level.floorAt(target, px, pz)` at the closest point. The `low` threshold (`feet + stepUp`) is compared against the foot at `t`.
  - `reach()`: compute `u` (along the opening) first; sill = `openBottom[s] + (openBottomB[s] - openBottom[s]) * u`, lintel likewise; `standY` = max(feet, `floorAt(target, crossing)`). Keep the `facing` and `t` tests as is.
  - `isUnderRoom()`/`placeAt()`: `floorAt` at the point.
  - Level rooms: all gradients 0 and B ends equal, so the numbers match today's.

- [ ] **Step 4: Run new and existing `RoomBody*` specs; expect PASS. `npm run check`.**
- [ ] **Step 5: Commit** — `"RoomBody: walk sloped floors and ceilings"`

---

### Task 5: Fliers against planes

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomBody.bs` (`fitsFlying` ~173, `flyNoDeeper` ~436, `flyOverlaps` ~459)
- Modify: `src/source/engine/renderer/rooms/RoomBodySlopes.spec.bs`

**Interfaces:** Consumes `roomFloorNy`; adds `roomCeilingNy` to `RoomLevel` (Task 2 pattern: ceiling normal's y magnitude, 1 when level). Produces no new API.

- [ ] **Step 1: Failing spec:**

```brighterscript
    @it("lets a flier skim a ramp at its radius, measured square to the plane")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 100, 300)])
      body = new BGE.RoomBody({radius: 10, height: 20, flying: true})
      ' at (50, -50) the floor is 50; square to a 45-degree plane, 10 units is 14.14 up
      body.placeAt(level, BGE.Math.VectorOps.create(50, 70, -50))
      body.moveIn(level, 0, -30, 0, 1 / 60)
      m.assertNear(50 + 14.142, body.y, 0.2)
    end function
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement:** every `y - r < roomFloor[room]` becomes `(y - level.floorAt(room, x, z)) * level.roomFloorNy[room] < r` (depth `= r - (y - floorAt) * ny`); ceilings likewise with `ceilingAt`/`roomCeilingNy`. Add `roomCeilingNy` in `pushPlanes`.
- [ ] **Step 4: Run; PASS; `npm run check`.**
- [ ] **Step 5: Commit** — `"RoomBody: fliers meet sloped planes square on"`

---

### Task 6: `findRoom` and rays

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (`findRoom` ~260-300, `trace` ~806-900)
- Modify: `src/source/engine/renderer/rooms/RoomLevelSlopes.spec.bs`

**Interfaces:** Consumes the planes and `roomFloorNy`/`roomCeilingNy`. `raycast()`'s hit normal for floors/ceilings becomes the plane's.

- [ ] **Step 1: Failing specs:**

```brighterscript
    @describe("queries")

    @it("finds the sloped room a point stands in, by its floor there")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 100, 300), m.square(0, 0, 100, -200, -10)])
      ' room 1 sits under the ramp's plan (stacked); at z = -80 the ramp's floor is 80
      m.assertEqual(level.findRoom(50, 81, -80), 0)
      m.assertEqual(level.findRoom(50, -50, -80), 1)
    end function

    @it("hits a ramp's floor where the ray meets its plane, with its normal")
    function _()
      level = new BGE.RoomLevel([m.ramp(0, 0, 0, 100, 300)])
      ' straight down from (50, 200, -50): the floor is 50 there
      hit = level.raycast(BGE.Math.VectorOps.create(50, 200, -50), BGE.Math.VectorOps.create(0, -1, 0), 1000)
      m.assertNear(150, hit.distance, 0.05)
      m.assertNear(0.7071, hit.normal.y, 0.001)
      m.assertNear(-0.7071 * -1, -hit.normal.z, 0.001)
    end function

    @it("hits a sloped ceiling's plane")
    function _()
      room = m.ramp(0, 0, 0, 0, 100)
      room.ceilingTo = 200
      level = new BGE.RoomLevel([room])
      hit = level.raycast(BGE.Math.VectorOps.create(50, 10, -50), BGE.Math.VectorOps.create(0, 1, 0), 1000)
      m.assertNear(140, hit.distance, 0.05)
    end function
```

Check `raycast()`'s actual signature and hit fields (`grep -n "function raycast" -A20 src/source/engine/renderer/rooms/RoomLevel.bs`) and the `findRoom` argument order before running; adjust the calls (not the expectations). Work out the ramp normal's z sign from "Reference: the plane" (rise toward -z ⇒ `Gz < 0` ⇒ normal z = `-Gz/len` > 0) and assert that directly.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement:**
  - `findRoom`: replace `m.roomFloor[hint]` and the loop's `f = m.roomFloor[r]` with `m.floorAt(...)` at `(x, z)`.
  - `trace`: replace `floor = m.roomFloor[room]` / `ceiling = m.roomCeiling[room]` block. For a sloped room (`m.roomSloped[room]`), the ray hits the floor plane at `d = (floorAt(room, ox, oz) - oy) / (dy - Gx*dx - Gz*dz)` when the denominator is < 0 and `0 <= d <= exitT`; normal `(-Gx, 1, -Gz) * ny`. Ceiling: denominator > 0, normal negated. Keep today's code path for level rooms untouched (branch on `m.roomSloped[room]`) so level numbers stay exact. The "start just below the floor is a hit at once" rule clamps `d` at 0 as now. The sky-escape test uses `y <= ceiling` with `ceiling = roomCeiling[room]` (sky rooms can't slope).
- [ ] **Step 4: Run; PASS; `npm run check`.**
- [ ] **Step 5: Commit** — `"Rooms: findRoom and raycast on sloped floors and ceilings"`

---

### Task 7: Nav over slopes

**Files:**
- Modify: `src/source/engine/navigation/RoomNav.bs` (`fitsHeight` ~107; and wherever `openBottom`/`openTop` per opening are filled from the level — `grep -n "openBottom" src/source/engine/navigation/RoomNav.bs`)
- Modify: `src/source/engine/navigation/RoomPathSearch.bs` (~302, ~357, ~528-558)
- Modify: `src/source/engine/navigation/RoomNav.spec.bs`

**Interfaces:** Consumes `segmentOpenBottomB/TopB`, planes. Adds `openBottomB`, `openTopB`, and per-opening end points (`openAx/Az/Bx/Bz` if not already present) to `RoomNav`'s per-opening arrays.

- [ ] **Step 1: Failing specs** (in `RoomNav.spec.bs`, reusing its helpers; add `ramp` from above):

```brighterscript
    @it("paths up a ramp with waypoints on its floor")
    function _()
      level = new BGE.RoomLevel([m.square(0, 100, 100, 0, 300), m.ramp(0, 0, 0, 100, 300), m.square(0, -100, 100, 100, 400)])
      nav = new BGE.RoomNav(level)
      body = new BGE.RoomBody({radius: 10, height: 60, stepUp: 8})
      path = nav.findPath(body, BGE.Math.VectorOps.create(50, 0, 50), BGE.Math.VectorOps.create(50, 100, -150))
      m.assertTrue(path.count() >= 2)
      for each p in path
        r = level.findRoom(p.x, p.y + 1, p.z)
        m.assertNear(level.floorAt(r, p.x, p.z), p.y, 0.05)
      end for
    end function

    @it("treats an opening the body fits at one end only as closed")
    function _()
      ' a ramp whose top end meets a room with a low ceiling: at the ramp's east side the
      ' opening is tall at the south end and too low at the north end
      ...
    end function
```

Build the second level so `RoomLevel` keeps the opening (open at both ends) but the body fits at one end only: e.g. a 100-wide shared edge along x where room A (level, floor 0, ceiling 100) meets room B whose floor slopes across that edge from 0 at one end to 50 at the other (B's `slopeEdge` square to the shared edge), body height 60: the opening is 100 tall at one end and 50 at the other. Assert `findPath` returns an empty path (check `findPath`'s "no path" return in the spec file's existing tests). Match `findPath`'s real signature.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement:**
  - `fitsHeight`: evaluate the existing logic at each end (`floorFrom = floorAt(from, end)`, `floorTo = floorAt(target, end)`, `openBottom`/`openTop` → that end's value, ceilings → `ceilingAt`), return `fitsA and fitsB`. Write it as a private `fitsHeightAt(body, o, x, z, bottom, top) as boolean` called twice; level openings give the same answer as today.
  - `RoomPathSearch`: `endY` and pushed waypoints use `m.level.floorAt(room, x, z)`; flier clamps (~528-558) use `floorAt`/`ceilingAt` at the point.
- [ ] **Step 4: Run; PASS; `npm run check`.**
- [ ] **Step 5: Commit** — `"Nav: paths over sloped rooms; openings fit at both ends"`

---

### Task 8: The walk draws sloped feet and tops (carry over + extend the spike)

**Files:**
- Modify: `src/source/engine/renderer/walls/WallsView.bs`, `src/source/engine/renderer/rooms/RoomsView.bs`
- Create: `src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs`, `src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs` (from the spike, extended)

**Interfaces:**
- Consumes: `WallSegment.bottomB/topB/tileFromB/tileToB`, `RoomLevel.roomSloped`, `hasSlopes`, `floorAt`/`ceilingAt`, `segmentRoom`.
- Produces: `WallsView` protected arrays `segFootRise`, `segTopRise`, `segSurfaceFloorRise`, `segSurfaceCeilingRise`, `segOnSlope`, `segFloorSeen`, `segCeilingSeen`; `RoomsView.generalHoldSeconds as float = 0.5`; `RoomsView.usingGeneralPath as boolean` (read-only state for specs/bench).

- [ ] **Step 1: Bring the spike's walk changes over:**

```bash
git diff origin/main...spike/sloped-floors -- src/source/engine/renderer/walls/WallsView.bs src/source/engine/renderer/rooms/RoomsView.bs > /tmp/spike-walk.patch
git apply --3way /tmp/spike-walk.patch
git show spike/sloped-floors:src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs > src/source/engine/renderer/walls/WallsViewSlopedFoot.spec.bs
git show spike/sloped-floors:src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs > src/source/engine/renderer/rooms/RoomsViewSlopes.spec.bs
```

Then replace the spike's `level.segmentFloor`/`segmentFloorRise`/`level.roomSlope[r]` reads in `RoomsView.setLevel` with values computed there from the planes: `floors[k] = level.floorAt(r, seg.ax, seg.az)`, `segSurfaceFloorRise[k] = level.floorAt(r, seg.bx, seg.bz) - floors[k]`, ceilings likewise (`skyTop[r]` for sky rooms), `segOnSlope[k] = level.roomSloped[r]`. Remove the spike's "Spike:" comment prefixes. Rename suites from "(spike)" to plain names. Run the two carried specs; fix until they PASS.

- [ ] **Step 2: Failing specs for the new parts** (in `RoomsViewSlopes.spec.bs`):
  - a riser with a sloped top (`topB`) draws its strip top along the slope: project the wall's top at both ends with the walk's camera and assert the recorded strip tops at the first and last ray of the part are within 1 px of those rows (follow how the carried foot spec asserts the foot).
  - a sloped ceiling's surface slices are recorded when the eye is below its plane (`segCeilingSeen`), mirroring the floor's spike test.
  - the general path: with `level.hasSlopes` but the sloped room out of view, after `generalHoldSeconds` of walks (`view.walk(...)` with a fake clock: pass `dt` the way RoomsView gets time — check `beginWalk` args), `usingGeneralPath` is false; with it in view, true; leaving it, still true until the hold runs out.
  - world-anchored texture rows: a sloped side wall with `tileHeight` 50 records texture `v` at each strip's top equal to `top_at_strip / 50` (fractional part) — assert through the walk's recorded strip texture coords (find the array name in `walkParts`: grep `tileTo`).

- [ ] **Step 3: Run, expect FAIL.**

- [ ] **Step 4: Implement:**
  - `topB`: like the spike's foot — `segTopRise[k] = topB - top`; in `walkParts` fold `topSlope = segTopRise[segIndex] * du` into the existing top expressions (`t0*`, `czT`, `tx/ty`, `eT`) the same way the spike folded `footSlope` into `czF`/`dfx`/`dfy`/`eB`. **No new locals**: reuse the spike's pattern of computing into an existing scratch local per part, and write `(dvz + topSlope * a12)` inline. If the cap bites, merge `footSlope`/`floorSlope` handling into one per-part precompute stored on `m` arrays indexed by part (read once per part, not per ray).
  - texture rows per end: where `walkParts` reads `seg.tileFrom`/`tileTo` for a part, lerp to `tileFromB`/`tileToB` by the part's `u` at each ray (the per-ray `s` along the part already exists: `tile = tileFrom + (tileFromB - tileFrom) * (u0 + s * du)`); precompute per part the b-minus-a deltas into the per-part scratch so the per-ray cost is one multiply-add.
  - ceiling slices: mirror the spike's `floorSeen`/`floorSlope` for `dyC`/`eC` with `segCeilingSeen`/`segSurfaceCeilingRise` (`ceilingSeen = originY < ceilingAt(...)`, set per frame in `RoomsView.walk()` like the spike's floor loop).
  - sticky general path in `RoomsView`: replace the spike's `if level.hasSlopes then m.allowLevelPath = false` with per-walk logic: after the visit list is built, if any visited room is sloped, set `m.slopeSeenAt = now`; `m.allowLevelPath = not level.hasSlopes or (now - m.slopeSeenAt) > m.generalHoldSeconds`; `m.usingGeneralPath = not m.allowLevelPath`. The path choice for **this** frame must be made before `walkParts` runs — so decide from the previous frame's visits (a one-frame lag entering a slope's view is fine; the hold covers leaving). Document that in a comment.
  - `recordFarSurfaces`: `floorS`/`ceilS` (`segSurfaceFloor[seg]`) for a sloped room's segment becomes the plane's height where the far ray meets the draw distance: `level.floorAt(room, ox + dirX * drawDistance, oz + dirZ * drawDistance)` per ray would be per-ray work; instead use the segment's mid-height (`floorS + 0.5 * segSurfaceFloorRise[seg]`) — the far edge row moves by at most the room's rise over the draw distance, under a pixel at draw distances. Comment why.
- [ ] **Step 5: Run; PASS.** Run the walls demos' specs too (`TEST_SHARDS=renderer,renderer-parts`). `npm run check`.
- [ ] **Step 6: Commit** — `"Walls: sloped feet, tops and texture rows; general path only near slopes"`

---

### Task 9: Draw sloped floors and ceilings (`RoomSlopeSurface`)

**Files:**
- Create: `src/source/engine/renderer/rooms/RoomSlopeSurface.bs`, `RoomSlopeSurface.spec.bs` (from spike)
- Modify: `src/source/engine/renderer/sceneObjects/SceneObjectRoomLevel.bs`
- Modify: `src/source/engine/renderer/RendererRoomLevel.spec.bs`
- Modify: `src/source/engine/renderer/rooms/RoomFloorPools.bs` (+ its spec)

**Interfaces:**
- Consumes: planes, `roomSloped`, `RoomsView` visit runs (`visitFloorRunFirst/End`, `visitCeilingRunFirst/End`), `segCeilingSeen`.
- Produces: `BGE.RoomSlopeSurface` with `beginFrame()`, `clear()`, `drawRoom(draw2d, view, v, r, camera, ceiling as boolean, tile, tileSize, rgba, fadeStart, rowStep, finish, bandRatio) as integer`, fields `spanDraws`, `textureDraws`, `textureBuilds`, `clipped`, `recordSpans`, `spans`. Drops the spike's `BGE.RoomSlope` interface: it reads the plane from `RoomLevel` and the outline from `level.rooms[r].outline` (clockwise points: use the level's built outline arrays if `RoomLevel` keeps them — grep `roomOutline`/`edgeAx`).

- [ ] **Step 1: Carry over:**

```bash
git show spike/sloped-floors:src/source/engine/renderer/rooms/RoomSlopeSurface.bs > src/source/engine/renderer/rooms/RoomSlopeSurface.bs
git show spike/sloped-floors:src/source/engine/renderer/rooms/RoomSlopeSurface.spec.bs > src/source/engine/renderer/rooms/RoomSlopeSurface.spec.bs
git diff origin/main...spike/sloped-floors -- src/source/engine/renderer/sceneObjects/SceneObjectRoomLevel.bs src/source/engine/renderer/RendererRoomLevel.spec.bs > /tmp/spike-draw.patch
git apply --3way /tmp/spike-draw.patch
```

- [ ] **Step 2: Port it off `BGE.RoomSlope`.** `stateFor(r, ...)` currently builds its frame from `ramp.x0/z0/dirX/dirZ/slope/width/run/acrossEnd`. Replace with: the low edge's start and direction from the room's built outline and `slopeEdge` mapping (Task 2 stores the mapped clockwise index: add `roomSlopeEdge as integer[]`, -1 when level, to `RoomLevel` in this task if Task 2 didn't), slope = gradient length (`Sqr(Gx^2 + Gz^2)`), and the outline's extent in that frame (min/max along the edge, max across) replacing `width`/`run`/`acrossEnd`. `edgeCrossings` loops over `n` edges (`ca`/`cb` sized to the outline). `SceneObjectRoomLevel`: replace `invalid <> level.roomSlope[r]` with a check of the floor gradient (`roomFloorGx[r] <> 0 or roomFloorGz[r] <> 0`), and draw the ceiling's runs with `drawRoom(..., ceiling = true, ...)` when the ceiling slopes (else `surfaces.drawRuns` as today). Run the carried specs; PASS (the pinned 289.1 width spec must still hold within 2 px).

- [ ] **Step 3: Failing specs:**
  - `RendererRoomLevel.spec.bs`: the carried "no gaps between a ramp's floor and its side walls" test, duplicated for (a) a sloped ceiling (camera looking up a room whose `ceilingTo` rises; scan rows 0..560 for alpha-0 pixels) and (b) a pentagon room sloping from edge 2.
  - no overdraw across an open edge: hall (red floor, solid colour fill, no texture) south of a ramp (blue floor), camera on the ramp looking down at the hall; scan the hall's floor rows below the ramp's low-edge row (compute it by projecting the edge) and assert no blue pixel: `tests.readPixels` and compare RGB.
- [ ] **Step 4: Run, expect FAIL** (ceiling not drawn; overdraw present).
- [ ] **Step 5: Implement:**
  - ceilings: the plane maths is the same with the plane below the eye replaced by above (`dh = ceilingAt - eye` > 0): rows above the horizon. Where the spike uses `floor`/`dh < 0` assumptions, take the sign from `ceiling` (grep `dh`, `sMax`, `bFar`, `bNear` in `drawRoom`). The turned bitmap cache keys on `r * 2 + (ceiling ? 1 : 0)` so a room with both sloped keeps two.
  - margin only past walls: in `edgeCrossings`, record for `crossLo`/`crossHi` whether the crossing edge is an opening (`level.segmentPortal` along that edge: precompute per room per edge `edgeOpen as boolean[]` in `stateFor` from `RoomLevel` segments: an edge is "open" if any opening segment lies on it). Apply `aLo -= a` only if the low crossing's edge is a wall, `aHi += a` only if the high one's is.
  - floor light pools: a room with a sloped floor gets no pools (spec section 4). In `RoomFloorPools` (`makePool`, and wherever rooms are listed as pool targets) skip a room whose floor gradient isn't 0; as a blocker it keeps `roomFloor` (its lowest floor). Spec: a static light over a level room beside a ramp pools on the level room and not on the ramp.
  - shades: in `prepareRoomShades`, for a sloped room set `point.y = floorAt(centre)` and pass a per-room normal vector (`(-Gx, 1, -Gz) * ny`; keep one scratch vector per surface on `m`, not a new AA per room per frame).
- [ ] **Step 6: Run; PASS; `npm run check`.**
- [ ] **Step 7: Commit** — `"Rooms: draw sloped floors and ceilings as tilted spans"`

---

### Task 10: Tools — helper, Tiled, editor round-trip, open-edge check

**Files:**
- Modify: `tools/rooms/helpers.mjs`, `tools/rooms/import-tiled.mjs`, `tools/rooms/validate.mjs`
- Modify: `tools/rooms/test/helpers.test.mjs`, `tiled.test.mjs`, `validate.test.mjs`; `tools/room-editor/test/model.test.mjs`
- Modify: `tools/rooms/test/fixtures/tiled/` (add a sloped room to the Tiled fixture, if the test reads one)

**Interfaces:** `ramp(name, rect, dir, floor0, floorTo, opts)` returns one room (as `room()` does). `dir` is `'north'|'south'|'east'|'west'` — use whatever side names `stairs()` accepts (read it; match exactly).

- [ ] **Step 1: Failing tests:**

```js
// helpers.test.mjs
test('ramp() slopes a room up toward dir from the opposite edge', () => {
  const lib = makeLib();
  const r = lib.ramp('up', [0, 0, 4, 10], 'north', 0, 2, { headroom: 3 });
  assert.equal(r.floor, 0);
  assert.equal(r.floorTo, 2);
  assert.equal(r.ceiling, 3);
  assert.equal(r.ceilingTo, 5);
  // the low edge is the south one: both its points have the rect's south z
  const [a, b] = [r.outline[r.slopeEdge], r.outline[(r.slopeEdge + 1) % r.outline.length]];
  assert.equal(a[1], b[1]);
});
```

Match `rect`'s real form and which z is "south" from `stairs()` and its test; assert the low edge is the side opposite `dir`. Also: `room()`/`poly()` pass the three fields through; Tiled: a polygon object with properties `slopeEdge`, `floorTo`, `ceilingTo` imports with them; editor: load a level with a sloped room through the editor's doc model (see `model.test.mjs` for how a doc is loaded and serialised) and assert the saved JSON keeps the three fields; validate: a level where a ramp's side partly closes an opening prints the walled-off warning `room "x" edge N: its opening closes partway along, so it's built as a wall` (same wording as Task 3's print — update Task 3's print to this exact text).

- [ ] **Step 2: Run `node --test tools/rooms/test tools/room-editor/test`; expect FAIL.**
- [ ] **Step 3: Implement:** `ramp()` beside `stairs()` (build the rect's outline the way `room()` does, pick `slopeEdge` = index of the edge on the side opposite `dir` in that outline; `ceiling = opts.ceiling ?? floor0 + headroom`, `ceilingTo = floorTo + headroom` unless `opts.ceilingTo`); add the names to `buildRoom`'s copied fields in helpers.mjs; add to `ROOM_FIELDS` in import-tiled.mjs; in validate.mjs, the "opens onto another room" check (~line 170) evaluates both rooms' heights at both ends of the shared stretch using a JS `floorAt` from the plane reference, and emits the partly-closing warning. Document `ramp()` in helpers.mjs's header comment beside `stairs`.
- [ ] **Step 4: Run; PASS. `npm run check` (lint covers tools).**
- [ ] **Step 5: Commit** — `"bge-rooms: ramp() helper, Tiled slope properties, partly closing edges"`

---

### Task 11: Examples

**Files:**
- Modify: `examples/rendererTest/src/source/Tests/Rooms/RoomLevelTest.bs` (carry spike's `ramp=` / `general=`; add `ceiling=slope`)
- Modify: firstPerson files using room floors (`grep -rn "getRoomFloor\|followFloor\|roomFloor" examples/firstPerson`)
- Modify: roomViewer HUD (`grep -rn "getRoomFloor\|room " examples/roomViewer/src | head`)

- [ ] **Step 1: Carry the rendererTest demo:** `git diff origin/main...spike/sloped-floors -- examples/rendererTest > /tmp/spike-demo.patch && git apply --3way /tmp/spike-demo.patch`. The spike's ramp room data uses `floorTo`/`slopeEdge` already; add a `ceiling=slope` param giving the ramp room `ceilingTo` (ceiling following the floor at 3 m headroom) so a sloped ceiling can be seen and benched.
- [ ] **Step 2: firstPerson:** every place that sets an object's y from `getRoomFloor(room)` at a known x/z uses `getFloorAt(room, x, z)`. In `ship-objects.js` (level script) no change unless it hardcodes floor heights for objects placed in rooms that become sloped (none do today).
- [ ] **Step 3: roomViewer:** add "sloped" to the HUD line that names the current room when `isRoomSloped(room)`.
- [ ] **Step 4: `npm run check:all`** (validates every example). Then run rendererTest `room-level ramp=slope` and firstPerson once each in the simulator or headless runner if one exists (`scripts/examples.js` tasks) — at least `validate`.
- [ ] **Step 5: Commit** — `"Examples: ramp demo with a sloped ceiling; floors via getFloorAt"`

---

### Task 12: Docs and rules

**Files:** `docs/room-levels.md`, `docs/drawables-and-scene-objects.md`, `docs/pathfinding.md`, `.claude/rules/renderer.md`, `tools/rooms` README or docs page (`grep -rln "stairs(" docs tools/docs`)

- [ ] **Step 1:** `room-levels.md`: a "Slopes" section — the three fields with a small JSON example, how joins work (open where both ranges overlap at both ends; risers with sloped tops; an edge whose opening closes partway is a wall, `check` warns), sky rooms can't slope their ceiling, the 45° warning, `floorAt`/`ceilingAt`, movement (any slope walkable, `stepHeight` 0 on ramps), and the cost (general walk path while a slope is in view: ~13-15% of the walk on an Express; ramp floor 1-1.7x a flat floor). Tiled: how to read polygon point order for `slopeEdge`.
- [ ] **Step 2:** `drawables-and-scene-objects.md`: `getFloorAt`/`getCeilingAt`/`isRoomSloped`; `getRoomFloor`/`getRoomCeiling` are lowest/highest. `pathfinding.md`: openings judged at both ends. `ramp()` wherever `stairs()` is documented.
- [ ] **Step 3:** `.claude/rules/renderer.md` Room levels bullet: append "Slopes (`Room.slopeEdge`/`floorTo`/`ceilingTo`): per-room planes (`floorAt`/`ceilingAt`), per-end edge heights (`bottomB`/`topB`, `segmentOpenBottomB`/`TopB`), `RoomSlopeSurface` tilted spans, general walk path held while a sloped room is visited."
- [ ] **Step 4:** `npm run check` (docs aren't linted, but run it anyway as the final headless gate) and `npm run docs` to see the pages build.
- [ ] **Step 5: Commit** — `"Docs: sloped floors and ceilings in room levels"`

---

### Task 13: Device checks

Use the `rokubot-examples` skill. Both devices were reported free on 2026-12-22; still check the dev app first.

- [ ] **Step 1:** Add a one-line `clipped` readout to the bench output: in the rendererTest room-level bench, print `RoomSlopeSurface.clipped` once per run (`ROOMSBENCH clipped=<bool>`).
- [ ] **Step 2:** Express: `room-level bench=1 passes=2 ramp=slope` and `ramp=flat general=1` and `ramp=flat`, level 1 and 2; table `surfaces`/`walk`/`render` per leg against the spike's (`specs/2026-12-21-sloped-floors-spike.md` on `spike/sloped-floors`). Pass: leg 2 `surfaces` slope/flat no worse than the spike's 1.61 (Low) / 1.68 (Medium); render within 10% of flat; walk slope/flat-gen within 1.05.
- [ ] **Step 3:** Ultra: same at level 2 and 3. Screenshots of views 0, 1, 4, 8 with `ceiling=slope` on both devices; look for gaps along side walls (the spike's faint Medium dots) and overdraw past the low edge.
- [ ] **Step 4:** Record the numbers and findings in a short results section appended to `specs/2026-12-22-sloped-floors-design.md` ("Device results"). Commit — `"specs: sloped floors device results"`.

---

## Self-review notes

- Spec §1 → Tasks 1-3; §2 → 4-5; §3 → 6-7 (+ DrawableRoomLevel in 2, examples in 11); §4 → 8-9 (lighting and floor pools in 9); §5 → 10, 12; §6 → tests in each task, device in 13.
- Names used across tasks: `roomFloorH0/Gx/Gz`, `roomCeilingH0/Gx/Gz`, `roomFloorNy`, `roomCeilingNy` (Task 5), `roomSloped`, `roomSlopeEdge` (Task 9, if not in 2), `hasSlopes`, `segmentOpenBottomB/TopB`, `walledOffEdges`, `bottomB/topB/tileFromB/tileToB`, `segTopRise`, `segSurfaceCeilingRise`, `segCeilingSeen`, `generalHoldSeconds`, `usingGeneralPath`.
