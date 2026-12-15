# Room level glass (see-through openings)

## Goal

A room level's window (an opening, usually narrowed by `openingBottom`/`openingTop`) can hold a
pane of glass: a texture with alpha drawn across the opening, over whatever is seen through it.
Asked for by the DRIFT PROTOCOL example (firstPerson), whose bridges and observation rooms look out
through openings onto other rooms and space.

## Data

A new `RoomEdge` field, `glassTexture` (a texture name from the level's `textures`, like
`wallTexture`), on an edge that is (or contains) an opening. Accepted everywhere edge options are
today: a room's `edges` in the file, `bge-rooms` level scripts (`deco()`, `sides()`, poly `edges`),
Tiled polylines, and validation (`tools/rooms/validate.mjs`). Tile size and fit come from the edge's
or room's wall tile size and fit, as for a wall.

Either side's edge setting it glazes the opening (as `solid` does). An edge with `glassTexture` but
no opening (a plain wall) is a validation warning, not an error.

## Behaviour

- **Drawn:** a glazed opening draws its glass from each side: from room A, after the room seen
  through it (B) and before A's own nearer walls. The pane covers the opening's height range only
  (sill to head), clipped like the opening.
- **Seen through:** the glass doesn't narrow or close the rays through the opening; the walk goes on
  into the room behind exactly as for an open opening. Objects behind the glass (models, sprites)
  draw as they do through an open window: v1 doesn't tint them, and they may draw over the pane.
- **Movement:** solid. `RoomBody` movement and `MovementWorld` queries treat a glazed opening as a
  wall (a full-height glass wall can't be walked through).
- **Raycasts:** `RoomLevel.raycast()` stops at glass (a hit on that edge, so a shot hits the pane);
  `hasLineOfSight()` sees through it (an enemy behind glass still sees you) unless its
  `RoomQueryOptions.stopsAtGlass` is true (#1052), for callers whose sight means "can reach" or
  "can hit". `RoomNavFollower` sets it by default (`seesThroughGlass` opts out): in sight it steers
  straight at the target, which would press it against the pane instead of pathing round.
  firstPerson's Rammer blast check and gun aim assist set it; drones' "sees the player" check
  doesn't.
- **Cost:** no cost for levels without glass. A glazed opening costs what a wall piece over the same
  rays costs, plus alpha blending.

## Implementation sketch

- `RoomLevel`: a glazed opening gets, besides its portal segment, a glass segment per side (in that
  room's segments, facing into it) spanning the opening's bottom..top, textured with the glass,
  flagged in a new `segmentGlass` array. It's not a portal and not `segmentBesideWall`.
- `RoomsView`/`WallsView` walk: a glass segment records its pieces over the rays' current windows
  but leaves `rayLow`/`rayHigh`/`rayCloseDepth` (and whatever occludes sprites per ray) unchanged.
  Pieces are recorded in the visit of the room the glass belongs to, so the far-to-near draw order
  already puts it after the room behind.
- `SceneObjectWalls`: glass pieces draw with alpha blending (the canvas must have alpha enabled while
  drawing them; check every draw path: level, pitched, merged strips, cut pieces, fog). They must
  not merge into neighbouring opaque strips.
- Movement/raycast: wherever an opening is crossed (`RoomBody`, `raycast()`), a glazed one blocks
  bodies and raycasts, and `hasLineOfSight()` only with `stopsAtGlass`.

## Out of scope

Tinting what's behind the glass, breakable glass, glass on floors/ceilings, glass in the
grid-walls (`DrawableWalls` without rooms) path.
