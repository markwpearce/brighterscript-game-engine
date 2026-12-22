# Sloped floors and ceilings in room levels — design

Any convex room in a room level can have a sloped floor and/or ceiling: a plane rising square
to one of its edges. What's drawn, what bodies walk on, what rays hit and what nav plans over
all use the same plane.

Background: the spike (draft PR #1122, branch `spike/sloped-floors`, results in its
`specs/2026-12-21-sloped-floors-spike.md`) drew a rectangular ramp's floor as tilted spans for
1.0x to 1.7x a flat floor's cost on an Express, with the frame holding. This design turns that
into an engine feature. The spike's `RoomSlopeSurface`, its walk changes and its rendererTest
demo are carried over and generalised; its shortcuts (rectangles only, no movement, rays, nav or
file format) are not.

Scope: engine plus the room CLI tools (`bge-rooms check`, the level-script helper, the Tiled
import). Editing slopes in the room editor is a follow-up issue.

## 1. Data and the level model

### File format

A room may add:

- `slopeEdge`: an integer index into its outline. That edge is the low edge, at `floor` along
  its whole length.
- `floorTo`: the floor's height at the outline point farthest from that edge.
- `ceilingTo`: the ceiling's height at that same point (the ceiling rises from `ceiling` at the
  same edge).

The rise runs square to the low edge. Without `slopeEdge` a room is level, exactly as today.
`floorTo` defaults to `floor` and `ceilingTo` to `ceiling`, so a room can slope only its
ceiling. All three scale by `unitsPerMetre` like `floor`.

`RoomLevelData` and `tools/rooms/validate.mjs` check, with the same messages:

- error: `slopeEdge` isn't an integer index into the outline;
- error: `floorTo` or `ceilingTo` given without `slopeEdge`;
- error: `ceilingTo` on a sky room (there `ceiling` is the wall height);
- error: the ceiling meets or passes the floor at an outline point;
- warning: a floor or ceiling steeper than 45 degrees;
- warning: an edge whose opening closes partway along (walled off, below).

### Model (`RoomLevel`)

Per room: floor plane `roomFloorH0`/`roomFloorGx`/`roomFloorGz` (`floorAt = H0 + Gx x + Gz z`),
the same three for the ceiling, a `roomSloped` flag (either plane sloped), and each plane's
unit normal (`(-Gx, 1, -Gz)` normalised; the ceiling's points down). Level rooms have zero
gradients and the normal straight up/down.

Public API: `floorAt(r, x, z)`, `ceilingAt(r, x, z)`, `isSloped(r)`.

`roomFloor[r]`/`roomCeiling[r]` and `getFloor(r)`/`getCeiling(r)` become the room's lowest
floor and highest ceiling (over its outline). For a level room that's today's number; their
docs point to `floorAt`/`ceilingAt`. `getRoomCentre()` takes the floor at the centre.

### Edges and joins

- An edge's heights at each end come from both rooms' planes there.
- Where two rooms share an edge, the opening runs from the higher floor to the lower ceiling
  at each end, so its bottom and top can slope: segment data gains `segmentOpenBottomB` and
  `segmentOpenTopB` (the existing arrays are the `a` end).
- Where one floor stands above the other, the face between is a wall piece; with sloped planes
  its foot and top can slope: `WallSegment` gains `bottomB` and `topB` (`bottom`/`top` are the
  `a` end). Ceilings the same.
- If the opening is closed at both ends the edge is a wall, as today.
- **An edge whose opening closes partway along** (a ramp beside a level floor, rising past a
  lintel) is built as a wall over its whole length, and `check` warns. Splitting the edge at
  the crossing would touch every edge consumer; it can come later if levels need it.

## 2. Movement and collision (`RoomBody`)

**A step is a jump between floor planes, measured where the body crosses into the new
room**: the new room's floor at the crossing against the feet there, with the feet following
their own floor's slope between crossings. On level floors that's today's floor difference;
across a smooth join (a ramp's end meeting a level floor at its height) it's zero.
(Measuring at the new point instead, with the old plane carried on, gives a false step of
the slope times the distance past the crossing: up to 6 units a sub-step from a level hall
onto a 45-degree ramp.)

Walkers:

- `fall()` sets the feet to `floorAt(room, x, z)`. A grounded walker stays snapped going down
  while the step (as above) is within `stepUp`, so it keeps to a steep ramp instead of
  hopping off it every frame.
- `tryMove`/`fitsWalking` judge "too high to climb" by the same step, so any slope is
  walkable whatever the frame rate. How steep a ramp is is the level's choice (`check` warns
  past 45 degrees).
- `lastResult.stepHeight` reports only the step, so walking a ramp reports 0 and first-person
  cameras that ease steps don't lag on it.
- Head room is the lowest ceiling over the body's circle: `ceilingAt(centre)` less the radius
  times the ceiling's gradient length.

Walls and openings:

- `pushOutOfWalls` finds the closest point `t` on each segment first, then reads the foot and
  top there (lerping `bottom`..`bottomB`, `top`..`topB`, and the opening's bottom/top at each
  end) for the solid test.
- `reach()` reads an opening's sill and lintel at the crossing point, and the floor beyond as
  `floorAt(target, crossing)`.
- Level rooms and segments with equal ends give exactly today's numbers.

Fliers: `fitsFlying`, `flyOverlaps` and `isUnderRoom` measure the sphere against each plane
along its normal (`(y - floorAt) * normalY` against the radius), so a flier skims a ramp at
its radius.

`placeAt()` uses `floorAt` at the start point.

Not in v1: sliding down steep slopes, slope-dependent speed. Games can read
`isRoomSloped`/`getFloorAt` themselves.

## 3. Queries and navigation

- `findRoom`: the "above the floor" test uses `floorAt(r, x, z)`, for the hint and for the
  stacked-room search. `roomHintTop` stays the highest ceiling (a safe bound).
- `trace` (so `raycast`, `hasLineOfSight`, projectiles): the floor hit is a ray-plane hit,
  `d = (floorAt(o) - oy) / (dy - Gx dx - Gz dz)` when the ray heads into the plane, reported
  with the plane's normal (decals and bounces lie on the ramp). Ceilings the same. Level rooms
  give today's numbers.
- `RoomNav.fitsHeight` judges an opening at both ends (each end's sill and lintel, both rooms'
  floors and ceilings there); it fits only if the body fits at both. Heights are linear along
  the opening, so both ends cover the span. A wide opening fitting at one end only counts as
  closed: rare (two mismatched planes), and narrowing the funnel would add work to every
  opening.
- `RoomPathSearch`: walker waypoints (and the end point) get `y = floorAt(room, x, z)`; flier
  clamps use `floorAt`/`ceilingAt` at the waypoint.
- `DrawableRoomLevel` gains `getFloorAt(room, x, z)`, `getCeilingAt(room, x, z)` and
  `isRoomSloped(room)`. `getRoomFloor`/`getRoomCeiling` keep their numbers, documented as the
  lowest floor and highest ceiling.
- Examples: firstPerson's `followFloor` and its objects (Player, Heavy, Drone, LockedDoor,
  `ship-objects.js` placement) use `getFloorAt`; roomViewer shows whether the room it's in is
  sloped.

## 4. Drawing

### Surfaces (`RoomSlopeSurface`)

- Carried over from the spike, generalised to any convex outline (`edgeCrossings` loops over
  the room's N edges) and to ceilings (seen from below: the same plane maths mirrored, its own
  turned bitmap).
- Level surfaces, including a sloped room's level floor or ceiling, stay with `RoomSurfaces`
  as today.
- Spans keep the spike's growth by `roomSurfaceBandRatio` and reach both their rows' edges.
- The 4 px margin past the edges applies only past wall edges (the walls, drawn after, cover
  it). Past an opening a span ends at the exact crossing, so it can't paint over the
  neighbour's floor (the spike's unhandled overdraw).
- No depth mips in v1: the spike's sharp look was liked. Far aliasing on long ramps is a
  follow-up if it shows.

### The walk (`WallsView`, `RoomsView`)

- The general path runs only while a sloped room is among the visits, held for about half a
  second after the last one so a doorway doesn't flicker the cost. Levels without slopes, and
  views without one, keep the fast path.
- Strips take sloped feet (`bottomB`, from the spike) and sloped tops (`topB`: risers,
  lintels).
- A sloped wall's texture is anchored to world height: each strip's texture rows start from
  its top's world height, so bricks keep their size along the wall (the spike stretched them).
- `recordFarSurfaces` and the run heights (`segSurfaceFloor`/`segSurfaceCeiling`) take a sloped
  room's height where the ray meets its far edge.

### Lighting

- `prepareRoomShades` lights a sloped surface at its plane's height at the room centre with
  the plane's normal, so a ramp facing a light is brighter than one facing away. One shade per
  surface, as today.
- Floor light pools (`RoomFloorPools`, #1112, which landed after the spike): a sloped floor
  gets no pools in v1, only the ambient/directional shade. As a blocker between a light and a
  lower floor it's taken at its lowest floor (`roomFloor`), as now. Pools on ramps are a
  follow-up.

### To confirm on a device during the work

- whether spans really clip (`clipped`, never read out in the spike);
- the faint single-pixel dots the spike left at Medium;
- the Express cost of walking up a ramp against the spike's 1.6x.

Not in v1: slopes in plain `WallsView` (non-room) levels; the camera pitching with the slope
(a game's choice).

## 5. Tools and docs

`bge-rooms check` (`validate.mjs`): the checks in section 1, worded as `RoomLevelData` words
them, with shared cases in `tools/rooms/test/fixtures/`. Its "does this room open onto
another" check uses both ends' heights.

Level-script helper (`helpers.mjs`):

- `room`, `area` and `poly` pass `slopeEdge`, `floorTo` and `ceilingTo` through.
- New `ramp(name, rect, dir, floor0, floorTo, opts)`, shaped like `stairs`: `dir` is the side
  it rises toward, and it works out `slopeEdge`, so scripts never count edges.
  `opts.headroom` gives a ceiling following the floor (`ceilingTo = floorTo + headroom`).

Tiled (`import-tiled.mjs`): `slopeEdge`, `floorTo` and `ceilingTo` are room custom
properties (`ROOM_FIELDS`); `slopeEdge` counts the polygon's points in Tiled's order, and the
docs say how to read that off.

Doom import: unchanged (classic maps have no slopes).

Room editor: it edits the document in place, so the fields survive load and save; a
round-trip test pins that. A follow-up issue, opened with the PR, covers editing slopes,
keeping `slopeEdge` right when points are inserted or deleted, and drawing slopes in the 3D
preview.

Docs: `docs/room-levels.md` (fields, joins and risers, the walled-off edge, the general-path
cost), `docs/drawables-and-scene-objects.md` (`getFloorAt`/`getCeilingAt`/`isRoomSloped`),
`docs/pathfinding.md` (openings judged at both ends), and a line in the renderer rule.
rendererTest's `room-level ramp=slope` demo stays as the bench.

## 6. Testing

Headless (Rooibos):

- `RoomLevelData`/`RoomLevel`: field checks (fixtures shared with `validate.mjs`);
  `floorAt`/`ceilingAt` on a non-rectangular room; joins: a matching ramp end opens, a riser
  gets a sloped `topB`, a partly closing edge is walled off.
- `RoomBody`: up and down a ramp stays grounded with `stepHeight` 0 at 30 and 60 fps steps; a
  riser over `stepUp` blocks; head room under a sloped ceiling; a flier skims a ramp at its
  radius; push-out against a wall with a sloped foot.
- Rays: a ramp hit's distance and normal; a sloped ceiling's.
- Nav: a path up a ramp has waypoints on the plane; an opening fitting at one end only is
  closed.
- Drawing: the spike's no-gap test, also for a sloped ceiling and a non-rectangular room; no
  overdraw across an open edge (pixels past a ramp's low edge keep the neighbour's floor
  colour); sloped wall texture rows anchored to world height; the general path turns on with a
  sloped visit and off after the hold.
- Unchanged levels: the existing room-level specs pass untouched.

Node (`tools/rooms/test`): check messages, `ramp()` output, the Tiled import, the editor
round-trip.

Device, at the end: rendererTest `room-level bench=1` on the Express against the spike's
table, reading out `clipped`, and a look at a sloped ceiling. The Ultra only when it's free.

`npm run check` after each engine change; `npm run check:all` once examples change.
