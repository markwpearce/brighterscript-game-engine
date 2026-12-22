# Sloped floors spike: results

## Question

Can a room level draw a truly sloped floor (a ramp) on a Roku Express for no more than 1.5x
the cost of the same area of flat floor, with the frame rate holding?

Design: `specs/2026-12-21-sloped-floors-spike-design.md`. Plan:
`specs/2026-12-21-sloped-floors-spike-plan.md`. Branch `spike/sloped-floors`.

## Answer

Nearly. The ramp's floor costs 1.0x to 1.7x a flat floor's on the Express, depending on how
much of the screen it fills. The frame held in every leg: render time was within or under the
flat comparison. It also looks right, arguably better than the flat floors (below). The
recommendation is to build limited true slopes.

## What was built

1. **Plane and joins** (`RoomLevel`): `BGE.Room` gains `floorTo` and `slopeEdge`. A ramp is a
   rectangular room whose floor rises from its low edge to `floorTo` at the far edge. `floorAt(r,
   x, z)` gives any room's floor height. A ramp that isn't a rectangle, or whose ceiling doesn't
   clear its top, prints a warning and is built flat. Its low and high edges join the rooms
   beside them at the plane's height there. Its side edges never join, and their walls get a
   sloped foot (`WallSegment.bottomB`).
2. **Sloped feet in the walk** (`WallsView`, `RoomsView`): only the general path reads a
   sloped foot. While a level has a ramp, every frame takes the general path. The ramp's floor
   slices are recorded whenever the eye is above its plane.
3. **`RoomSlopeSurface`**: draws a ramp's floor as tilted spans. On a sloped plane, lines of
   constant camera depth are parallel on screen at one angle per frame, and the texture maps
   affinely along each. The ramp's floor texture is tiled once into a plane bitmap. That is
   turned into a second bitmap so its rows run along those lines, rebuilt only when the angle
   changes. Each span is one `DrawTransformedObject` of a row band of it, clipped to the box of
   the visit's floor slices through an `roRegion` over the canvas.
4. **The demo**: rendererTest `room-level ramp=slope|flat` swaps the stairs for a 10 m ramp
   rising 4 m into a "ramp top" room (`flat` gives the ramp room a flat floor at 2 m). `general=1`
   forces the general walk path, and the tour walks the ramp.

Left out, as planned: movement and collision on slopes, `raycast()`, nav, `findRoom()`, the
level file format, the editor, depth mips, ceilings, and slopes in plain `WallsView` levels.

## Results

### Express (192.168.41.118)

`room-level bench=1 passes=2`, pass 1, µs a frame. Legs:
- **2**: walking up the ramp, facing up it; the ramp fills about the lower two-thirds of the
  screen.
- **5**: walking down it. The ramp is 22 degrees, so looking level from the top its floor is
  below the frame (27 to 58 degrees down, against the screen's 29). This leg mostly measures
  the hall seen through the opening.
- **8 and 9**: mid-ramp, turning to face across it at +45 and -45 degrees.

"flat-gen" is `ramp=flat general=1`: the flat room on the walk path a ramp forces.

The flat comparison isn't exact. Its ramp room is a step at 2 m, so it has a 2 m riser at
each end that the slope doesn't: 245 strips against 169 on leg 2. That flatters the render
ratios, not the `surfaces` ones.

**Low** (level=1, the Express default):

| leg | surfaces slope / flat (µs) | ratio | walk slope / flat-gen / flat | slope/gen | slope/flat | render slope / flat (ms) | render ratio |
|---|---|---|---|---|---|---|---|
| 2 | 2629 / 1633 | 1.61 | 20665 / 21213 / 18139 | 0.97 | 1.14 | 35.4 / 42.1 | 0.84 |
| 5 | 9426 / 7914 | 1.19 | 40229 / 40381 / 35058 | 1.00 | 1.15 | 86.3 / 87.3 | 0.99 |
| 8 | 4833 / 4700 | 1.03 | 15682 / 16240 / 16305 | 0.97 | 0.96 | 41.3 / 50.3 | 0.82 |
| 9 | 2310 / 2251 | 1.03 | 10284 / 10118 / 9942 | 1.02 | 1.03 | 26.5 / 30.5 | 0.87 |
| total | 6150 / 4434 | 1.39 | 23365 / 24010 / 20897 | 0.97 | 1.12 | 49.2 / 52.6 | 0.93 |

**Medium** (level=2):

| leg | surfaces slope / flat (µs) | ratio | walk slope / flat-gen / flat | slope/gen | slope/flat | render slope / flat (ms) | render ratio |
|---|---|---|---|---|---|---|---|
| 2 | 3043 / 1814 | 1.68 | 20590 / - / 18149 | - | 1.13 | 35.5 / 48.4 | 0.73 |
| 5 | 11190 / 9617 | 1.16 | 40024 / - / 35027 | - | 1.14 | 85.7 / 92.4 | 0.93 |
| 8 | 6289 / 5468 | 1.15 | 16467 / - / 17835 | - | 0.92 | 42.9 / 58.6 | 0.73 |
| 9 | 2885 / 2655 | 1.09 | 10313 / - / 11457 | - | 0.90 | 27.0 / 39.6 | 0.68 |
| total | 7433 / 5365 | 1.39 | 23501 / - / 21585 | - | 1.09 | 50.4 / 59.2 | 0.85 |

The pass bar was `surfaces` slope/flat at most 1.5 on legs 2 and 5, with render within 10%.
Leg 5 passes (1.19 at Low, 1.16 at Medium). Leg 2 doesn't quite: 1.61 at Low, 1.68 at Medium.
That's 1.0 to 1.2 ms a frame more than the flat floor, on a 35 ms frame that came out 16%
(Low) to 27% (Medium) cheaper than the flat comparison's. Across (legs 8 and 9) costs about
the same as flat.

**Where the time went.** The first version drew a span every `roomSurfaceRowStep` rows and
cost 9.3 ms on leg 2 (5.7x flat). A build with the span draws removed still cost 7.7 ms, and
dropping the clip region changed nothing. So the cost was the per-span BrightScript (about
50 µs of it each), not the drawing. Growing spans by `roomSurfaceBandRatio` near the camera,
as the flat floors do, took leg 2 from about 130 spans to about 26 and its cost from 9.3 ms
to 2.6 ms.

**The walk.** The general path costs the same with a ramp as without (slope/flat-gen 0.97 to
1.02). Forcing it at all costs 13 to 15% of the walk (2.5 ms up, 5 ms down at Low), against
the flat level's fast path.

### Roku Ultra (192.168.41.102)

Same runs, with level=2 and level=3.

**Medium** (level=2, the Ultra default):

| leg | surfaces slope / flat (µs) | ratio | walk slope / flat-gen / flat | slope/gen | slope/flat | render slope / flat (ms) | render ratio |
|---|---|---|---|---|---|---|---|
| 2 | 1569 / 993 | 1.58 | 10219 / 10676 / 9043 | 0.96 | 1.13 | 18.8 / 26.0 | 0.72 |
| 5 | 6120 / 5651 | 1.08 | 20088 / 20354 / 17774 | 0.99 | 1.13 | 45.5 / 50.5 | 0.90 |
| 8 | 3339 / 2537 | 1.32 | 6006 / 6112 / 5418 | 0.98 | 1.11 | 19.1 / 22.7 | 0.84 |
| 9 | 1484 / 1218 | 1.22 | 3618 / 3845 / 3496 | 0.94 | 1.03 | 11.6 / 14.5 | 0.80 |
| total | 4035 / 2963 | 1.36 | 10487 / 10908 / 9711 | 0.96 | 1.08 | 25.2 / 29.5 | 0.85 |

**High** (level=3):

| leg | surfaces slope / flat (µs) | ratio | walk slope / flat-gen / flat | slope/gen | slope/flat | render slope / flat (ms) | render ratio |
|---|---|---|---|---|---|---|---|
| 2 | 2122 / 1355 | 1.57 | 13158 / - / 11785 | - | 1.12 | 23.5 / 38.2 | 0.62 |
| 5 | 8327 / 7160 | 1.16 | 25350 / - / 21646 | - | 1.17 | 55.9 / 63.1 | 0.88 |
| 8 | 4105 / 3216 | 1.28 | 12238 / - / 11451 | - | 1.07 | 29.9 / 39.5 | 0.76 |
| 9 | 1830 / 1596 | 1.15 | 8023 / - / 8441 | - | 0.95 | 19.2 / 30.5 | 0.63 |
| total | 5284 / 3687 | 1.43 | 15838 / - / 14103 | - | 1.12 | 34.2 / 43.4 | 0.79 |

The Ultra matches the Express: walking up costs about 1.6x, every other leg 1.1 to 1.3x, and the frame stays cheaper than the flat comparison's.

## What went wrong or looked wrong

- **Notches along a side wall.** At first, a dotted line of background showed where the ramp
  met one side wall: one notch every span. Each span is a band of rows drawn at its middle
  row's scale. Perspective moves the wall's foot across the band, but the span's end was
  square. Now each span reaches both its rows' edges plus 4 px, reading a 16 px pad of tiling
  past the ramp's edges. The overdraw lands under the side walls, which draw after the floor.
  The headless test that reproduced it (327 empty pixels) now finds none. On the Ultra, a few
  faint single-pixel dots are left at Medium.
- **Overdraw at the joined ends.** The same overdraw crosses the ramp's low and high edges by
  a few pixels. Looking down onto the hall from the ramp, it can paint over the hall's floor
  just past the edge. It hasn't been visible in the demo, but it's unhandled.
- **It looks better than the flat floors.** The ramp's spans read one sharp texture at each
  row's exact depth, where flat floors use a camera-aligned texture with depth mips. So the
  ramp looks crisper than the floors beside it. A real version should match them, one way or
  the other.
- **Clipping.** Spans are clipped through an `roRegion` over the canvas. Whether the devices
  give one (`clipped`) wasn't read out. A build that never clipped cost the same, and showed
  no spill in the views checked. Without one, the spans draw at their full width.
- **Sloped side walls.** Their texture is stretched from foot to top on every strip, so the
  bricks are taller at the low end than at the high one.
- **No depth mips.** Far spans alias more than the flat floors' (rendererTest's ramp is short
  enough that it barely shows).
- **`recordFarSurfaces` ignores ramps**, so the far-surface pass would treat one as flat.
- **Steep ramps leave the view.** Looking level down this 22-degree ramp, its floor is out of
  frame. A real version wants the camera to pitch with the slope, which the general path
  already handles.

## Recommendation

**Build limited true slopes.** The ramp draws correctly, joins its neighbours, holds the
frame rate on an Express, and costs within 1.0 to 1.7x a flat floor. The leftover 0.2 over
the bar on the worst leg is a millisecond, and the per-span loop still has easy savings. Its
four-edge crossing can become two edges that are linear in depth, and the box pass can be
folded into the walk.

Banded ramps (stepped floors drawn flat) would need more strips for the risers than this
draws spans, and they'd look worse.

What the real version needs, beyond this spike:
- Movement and collision on slopes (`floorAt` per body), `raycast()`, nav and `findRoom()`
  heights.
- The level file format and editor: a ramp room's `floorTo` and `slopeEdge`, and their checks.
- The sloped foot in the level and pitched walk paths, or a cheaper general path, to win back
  the walk's 13 to 15%.
- Depth mips or matching the flat floors' look; ceilings that slope, if wanted.
- Handling for the overdraw at joined ends; `recordFarSurfaces` for ramps.
- A wall texture fit for sloped feet (anchored at the foot or the top, not stretched).
