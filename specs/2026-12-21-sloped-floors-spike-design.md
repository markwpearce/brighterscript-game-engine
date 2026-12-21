# Sloped floors spike: design

## Question

Can a room level draw a truly sloped floor (a ramp) on a Roku Express for no more than 1.5x
the cost of the same area of flat floor, with the frame rate holding?

Room levels assume one floor height per room everywhere: `RoomSurfaces` draws floors DOOM
style (a screen row of a flat floor is one depth, so each span is one scaled texel row of a
camera-aligned top-down texture), `WallSegment` has one `bottom` and `top`, joins compare
floor-to-ceiling ranges, and `RoomBody`, `raycast()`, `findRoom()` and nav read `roomFloor`.
The renderer is the hard, risky part, so this spike measures it before any slope work is
designed for real. Its answer picks between:

1. **Banded ramps**: a real slope in the data and for gameplay, drawn as thin flat bands
   with tiny risers (no new renderer code).
2. **Limited true slopes**: the floor tilts along one direction, the ceiling stays flat,
   openings only at the ends (what this spike prototypes).
3. Stop: keep `stairs()` with a small `rise`.

Fully general slopes (any floor and ceiling plane, openings anywhere) are out of scope.

## Key idea

On a sloped plane, lines of constant camera depth are parallel in 3D and parallel to the
image plane, so they project to parallel screen lines, tilted by one angle per room per
frame. Along each one the texture maps affinely, exactly as a flat floor's screen rows do.
So a slope can be drawn as tilted spans, each one scaled texel row of a top-down texture
aligned to the slope, drawn rotated with `DrawTransformedObject`.

Room visits draw farthest first, and within a visit the floor draws before the room's
walls. Whatever covers a room's floor outside its window (its own far walls, nearer rooms'
walls, floors and ceilings) draws after it. So the ramp's projected outline can be drawn
whole and left to be painted over, as walls behind an opening already are, clipped only to
the visit's ray range so it can't spill onto a sibling room seen through another opening.

## What gets built

### 1. Data (spike only, not the final format)

- `BGE.Room` (rooms built in code; the level file format isn't touched) gains optional
  `floorTo` (the floor's height at the far edge) and `slopeEdge` (the index of the low edge;
  the floor rises away from it, square to it).
- `RoomLevel` keeps a per-room plane: `floorAt(r, x, z) = roomFloor[r] + gx * x + gz * z`
  (gx = gz = 0 for flat rooms), with `roomFloor[r]` adjusted to suit.
- A sloped room that isn't a rectangle, or whose flat ceiling doesn't clear `floorTo`, prints
  a warning and is built flat (`RoomLevel` has no error list; the file loader isn't touched).
- Joins take an end edge's floor as the plane's height along it (constant there). Side
  edges (the two along the slope) are walls whose foot rises along the edge, and never join,
  from either side.

### 2. Walls with a sloped foot

- `WallSegment` gains optional `bottomB`: the foot at end b (default `bottom`, a flat foot).
- Only `WallsView`'s general path reads it: the foot where a ray meets the wall is the
  linear blend of the two ends' feet at that point. While a visible segment slopes, the
  frame takes the general path (the level and pitched paths stay as they are).
- The walk records the ramp room's floor slices as now (at the foot where each ray meets the
  wall), so windows close at the floor's far edge and visibility is right. A flat floor is
  recorded only below eye height; a ramp's is recorded wherever the eye is above its plane,
  as looking up a ramp its far end rises above the eye. Drawing the ramp's floor uses the
  slices only for its clip box.

### 3. `RoomSlopeSurface` (in `renderer/rooms/`)

- Per frame, per sloped room drawn: the screen tilt of its constant-depth lines, from the
  plane and the camera.
- A top-down texture aligned to the slope's constant-depth direction, built from the room's
  floor texture and tile size, reusing `RoomSurfaceTexture` where it fits, and kept while the
  camera neither turns nor moves past its margin.
- The room's outline, clipped to the near plane and projected, covered by tilted spans
  `roomSurfaceRowStep` apart, each one `DrawTransformedObject` of one texel row, overlapping
  its neighbour by about a pixel to hide seams.
- Clipped to the visit's ray range by drawing through a `roRegion` over the screen. If the
  device won't give one (or doesn't clip to it), the spike notes that and draws unclipped, so
  the cost is still measured.
- One shade per room (as flat floors) and fade by each span's depth.
- `SceneObjectRoomLevel.drawPieces()` calls it in place of `RoomSurfaces.drawRuns()` for a
  sloped room's floor; its ceiling draws as now.

### 4. Measuring

- rendererTest `room-level` gets a ramp room on its tour, and a `ramp=slope|flat` launch
  param: `flat` gives the same room a flat floor at the ramp's middle height, same textures,
  same tour, for an A/B.
- `bench=1` on the Roku Express (Low, its default, and Medium), then the Ultra: µs for
  `surfaces`, `walk` and `render` over the tour's ramp leg, two passes each, `runid=` to read
  only this run's console lines.
- **Pass:** on the Express, the ramp leg's `surfaces` time is at most 1.5x the flat case's,
  and its frame rate holds.
- Also recorded: seams between spans, wobble while turning or walking, glitches with a
  sibling doorway or stacked openings beside the ramp, screen `roRegion` support, and
  Carabiner capture screenshots of each.

### 5. Output

- `specs/2026-12-21-sloped-floors-spike.md`: the question, what was built, the numbers,
  problems found, and a recommendation: build limited true slopes, build banded ramps, or
  stop.
- The spike code goes on a branch and PR for the record. It isn't an engine feature: no docs,
  no movement, `raycast()`, nav, `findRoom()`, editor, `check` or importer changes, and no
  headless tests beyond what keeps `npm run check` green.

## Not in the spike

- Movement on slopes (`RoomBody`, `fits()`), `raycast()` / `hasLineOfSight()` against the
  plane, `findRoom()` heights, `RoomNav`, `RoomsCameraBoom`, `roomLightZones`.
- Sloped ceilings, non-rectangular ramps, openings on side edges.
- The level and pitched `WallsView` paths with sloped feet.
- `bge-rooms` (format, `check`, editor, Tiled and Doom import).
