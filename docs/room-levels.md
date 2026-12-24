---
title: Room Levels
group: Guides
order: 10
---

# Room Levels

A room level is a 3D level built from rooms: each a convex floor outline with a floor and
ceiling height, joined to its neighbours where their edges touch. Buildings with storeys,
stairs, windows and courtyards, for first- and third-person games.
`BGE.DrawableRoomLevel` draws one (see
[Drawables and scene objects](/drawables-and-scene-objects#room-levels-drawableroomlevel--sceneobjectroomlevel));
this guide is about the level file, loading it, and what game code can ask it.

## The level file

A level is a `*.rooms.json` file. Everything is in metres; `unitsPerMetre` turns metres into
world units when it loads.

```json
{
  "format": "bge-rooms", "version": 1,
  "unitsPerMetre": 32,
  "textures": { "plate": "textures/plate.webp", "pipes": "textures/pipes.webp" },
  "defaults": { "wallTileHeight": 2.8, "floorTexture": "plate" },
  "properties": { "title": "Reactor" },
  "rooms": [
    { "id": 1, "name": "corridor", "outline": [[0, 0], [3, 0], [3, -8], [0, -8]],
      "floor": 0, "ceiling": 3, "wallTexture": "pipes",
      "edges": [ { "index": 1, "openingBottom": 1, "openingTop": 2.2 } ],
      "properties": { "zone": "a" } }
  ],
  "objects": [
    { "id": 1, "type": "spawn", "name": "start", "x": 1.5, "y": 0, "z": -1, "heading": 0 },
    { "id": 2, "type": "light", "x": 1.5, "y": 2.5, "z": -4,
      "properties": { "color": "FFC080", "range": 6, "intensity": 0.9 } },
    { "id": 3, "type": "exit", "room": "corridor", "properties": { "scene": "next" } }
  ]
}
```

| Key | What it is |
| --- | --- |
| `format`, `version` | `"bge-rooms"` and `1`. Another format or a newer version won't load; a file without them is read as version 1. |
| `unitsPerMetre` | World units per metre. Rooms and object positions are multiplied by it. |
| `textures` | Texture name to image path, **relative to the level file**, so a level loads from `pkg:/` or a URL alike. |
| `defaults` | Fills any texture, tile size or `wallTextureFit` a room leaves out. |
| `properties` | Your game's own data for the level: anything. |
| `rooms` | The rooms (fields below). |
| `objects` | Things placed in the level (below). |
| `editor` | Left alone by the engine: level tools keep their own state here. |

A room has `outline` (`[[x, z], ...]`, convex, either winding), `floor`, `ceiling`, `sky`,
`wallTexture`, `floorTexture`, `ceilingTexture`, tile sizes, `wallTextureFit`, `edges`
(per-edge openings, windows and textures) and the slope fields (see [Slopes](#slopes)), as described in
[Drawables and scene objects](/drawables-and-scene-objects#room-levels-drawableroomlevel--sceneobjectroomlevel),
plus:

- `id`: a whole number, unique among the rooms. Rooms without one get the next free numbers.
- `name`: for finding it (`findRoomNamed()`), error messages and tools.
- `properties`: your game's own data for the room.

### Glass

Put a pane in a window with the edge's `glassTexture` (a texture with alpha, from `textures`):

```json
"edges": [ { "index": 1, "openingBottom": 1, "openingTop": 2.2, "glassTexture": "glass" } ]
```

The pane fills the opening's height range and is drawn from both rooms, over what's seen
through it; sprites and models behind it draw under it. It takes the edge's wall tile size and
fit. Either room's edge setting it glazes the opening. Bodies can't pass it and `raycast()`
stops at it (a shot hits the pane), but `hasLineOfSight()` sees through unless its options set
`stopsAtGlass`. On an edge with no opening it does nothing, and the build tool warns. A level
without glass pays nothing for it.

### Sky room wall heights

A `sky: true` room's `ceiling` is the height of the walls round it. An edge's `wallTop` (an
absolute height, like `openingTop`) sets the wall's height along that edge only, so a terrace
can have a 1 m railing on three sides and the building's face on the fourth:

```json
{ "name": "terrace", "sky": true, "floor": 0, "ceiling": 1,
  "outline": [[-8.5, -2], [-0.5, -2], [-0.5, -10], [-0.5, -12], [-8.5, -12]],
  "edges": [ { "index": 1, "wallTop": 7.5 } ] }
```

A room's walls face into it, so without this the building's own walls are never drawn from
the terrace: you'd see its doorway standing alone against the sky. Rooms still join by the
`ceiling`, so a raised edge doesn't open onto a room higher up; over an opening into a lower
room, the wall rises from that room's ceiling to `wallTop`. To end the face where the building
does, cut the edge there with a straight-on outline point, as above. Rays (`raycast()`,
`hasLineOfSight()`) hit the raised wall, and pass over a lowered one. `wallTop` does nothing in
a room without sky; the build tool warns about that, and about a `wallTop` at or under the
room's floor (no wall at all: it's a height, not a size).

An object has `type`, and optionally `id`, `name`, `x`/`y`/`z` (metres, default 0), `heading`
(radians, 0 faces -z), `room` (a room's name or id) and `properties`. The engine understands
four types; every other type is yours to read with `getObjects()`:

| Type | Becomes | Properties |
| --- | --- | --- |
| `spawn` | a spawn point in `getSpawnPoints()`, named by `name` (or its `id` when it has no name) | |
| `light` | a static `BGE.PointLight` in `getLights()` (it pools on its room's floor) | `color` (`"RRGGBB"`), `range` (metres; 0 never fades), `intensity` |
| `ambient` | a `BGE.AmbientLight` in `getLights()` | `color`, `intensity` (default 0.25) |
| `exit` | a `BGE.RoomsExitArea` for its `room`, or the room at its position, in `getExitAreas()` | yours, e.g. the scene to go to |

### Slopes

A room can have a sloped floor, a sloped ceiling or both: a plane rising square to one of its
edges. Three more room fields:

| Field | What it is |
| --- | --- |
| `slopeEdge` | The low edge, an index into `outline` as written in the file. The floor is `floor` along that whole edge. |
| `floorTo` | The floor's height at the outline point farthest from that edge (default `floor`: level). |
| `ceilingTo` | The ceiling's height at that same point (default `ceiling`). Not for a `sky` room: there `ceiling` is the wall height, so it's an error. |

`floorTo` and `ceilingTo` need a `slopeEdge`. All are metres. A room with a `floorTo` and no
`ceilingTo` has a level ceiling; the ceiling alone can slope too.

```json
{ "name": "ramp", "outline": [[0, 0], [3, 0], [3, -6], [0, -6]],
  "slopeEdge": 0, "floor": 0, "floorTo": 1.5, "ceiling": 3, "ceilingTo": 4.5 }
```

Edge 0 runs from `[0, 0]` to `[3, 0]`, so the floor starts at 0 there and rises to 1.5 at the
far edge (`z = -6`), with the ceiling keeping 3 m over it. The checks refuse a ceiling that
meets or passes the floor anywhere, and `bge-rooms check` warns about a floor or ceiling steeper
than 45 degrees (it's still built and walkable).

**Joins.** Openings and risers take their heights at both ends of the shared stretch, and an edge
is also cut where the two rooms' heights cross. An opening runs from the higher floor to the lower
ceiling at each end, so it can slope; where one floor stands above the other, the face between
is a riser whose foot and top can slope. A ramp's end that meets a level floor at its height
joins smoothly, with no step. If the opening is closed at both ends, the edge is a wall as
usual.

An edge whose opening is open at one end of its shared stretch and closed at the other (a ramp
beside a level floor, rising past a lintel) is built as a wall along its whole length. The
engine prints, and `bge-rooms check` warns, with the same words:

```
room "ramp" edge 1: its opening closes partway along, so it's built as a wall
```

(An unnamed room reads `room 3 edge 1`; the edge number is as the file gives it.) The engine
doesn't split the edge where the opening closes. To get a doorway there, give the neighbouring
room the same slope, or split the rooms so each edge's opening is open or closed all along.

**Asking the level.** `level.floorAt(r, x, z)` and `level.ceilingAt(r, x, z)` give the heights at
a point, and `isSloped(r)` says whether either plane slopes. `getFloor(r)` and `getCeiling(r)`
are the room's lowest floor and highest ceiling, which for a level room are the heights as
written. `findRoom()` compares the point to the floor at that point, and `getRoomCentre()` takes
the floor at the centre.

**Moving.** Any slope is walkable. A walker's floor is `floorAt()` under it, and a step is
measured where the body crosses into a room (that room's floor there against the feet), so
walking a ramp reports `stepHeight` 0 and a camera that eases steps doesn't lag, whatever the
frame rate. A riser still has to be within `stepUp`. Head room is the lowest ceiling over the
body's circle. A flyer keeps its radius from a slope measured square to the plane, so it skims a
ramp. There's no sliding down steep slopes: how steep a ramp is is the level's choice.

`raycast()`, `hasLineOfSight()` and projectiles hit the plane itself, and report its normal, so a
decal or a bounce lies along the ramp. `BGE.RoomNav` judges an opening at both ends, and a
walker's waypoints lie on the floor ([Pathfinding](/pathfinding#room-levels)).

**Drawing and cost.** A sloped floor or ceiling draws as tilted spans, and a sloped wall's bricks
stay one world size along it. A sloped floor is shaded by its normal (a ramp facing a light is
brighter than one facing away) and gets ambient and directional light only, no floor light
pools. While a sloped room is among the rooms being drawn, the renderer takes its slower general
path, held half a second after the last one so a doorway doesn't flicker the cost. Levels without
slopes, and views that don't see one, keep the fast path.

What it costs (rendererTest `room-level ramp=slope bench=1`, a 22-degree ramp against the same
room with a flat floor): on a Roku Ultra the ramp's floor costs about 1.7 times a flat floor's
walking up it, where it fills most of the screen, and 1.1 to 1.3 times otherwise. The general
path costs about 12% more walk than the fast path, and the frame still came out cheaper than the
flat comparison's (which has risers to draw). On a Roku Express at Low, over the whole tour, the
ramp's floor costs about 1.4 times a flat floor's and the walk 1.1 times, and the frame again came
out cheaper. A level without slopes costs what it did before slopes (within 1%). The frame a
sloped room first comes into view is walked twice, once (about 6 ms more on the Express). Each
sloped floor or ceiling holds about 1.4 MB of texture memory from when it's first drawn until the
level is unloaded (#1140).

Not yet: slopes in plain (non-room) wall levels, the camera pitching to follow a slope (a game's
choice), sliding on steep slopes, depth mips on sloped surfaces (far, long ramps can alias), and
splitting an edge where its opening closes.

## Building levels

Write level files by hand, build them from a level script, or import them from a Tiled map or a
Doom-format map. The `bge-rooms` tool ships with the engine:

```sh
npx bge-rooms build levels/reactor.js -o src/levels/reactor.rooms.json
npx bge-rooms build maps/deck2.tmj -o src/levels/deck2.rooms.json
npx bge-rooms build maps/e1.wad --map E1M1 -o src/levels/e1m1.rooms.json
npx bge-rooms check src/levels/reactor.rooms.json
```

`check` reports what the engine's loader would about the file's structure and texture names,
with the same messages: run it in your build or CI so a malformed level never reaches a Roku. It
doesn't check that the texture image files exist. `build` checks what it writes.

### Editing levels

`bge-rooms edit` opens a level in a room editor in the browser: a plan view to draw and
reshape rooms, a properties panel, a 3D preview, and the same checks as `check` as you go.
Give it a `.rooms.json` (one that doesn't exist yet starts as a new level), or a map or level
script to import first (saved beside it as `<name>.rooms.json`, or to `-o`; the source isn't
changed):

```sh
npx bge-rooms edit src/levels/reactor.rooms.json
npx bge-rooms edit maps/deck2.tmj -o src/levels/deck2.rooms.json --roku 192.168.1.20
```

It prints a local URL to open. Tools (keys in brackets): select and drag points, edges, rooms
and objects (V), room (R), area with blocks and pillars inside it (A), stairs (S), ramp (M), any
convex outline (P), edges: windows, solid edges, splitting (E), objects (O), paint textures (T).
The `?` button lists every key.
Drawing snaps to the grid and to nearby points (Shift turns snapping off). Shift-click adds rooms, edges or objects to the selection (or takes them out; the
**Multi** button does the same without Shift, and both work in the 3D preview),
Shift-drag (or a drag from outside every room) boxes rooms, and Ctrl+A selects every room shown; the
panel then edits the fields they share (blank or "(mixed)" where they differ), and dragging moves
them together. Ctrl+Z / Ctrl+Shift+Z undo
and redo. Ctrl+C / Ctrl+X / Ctrl+V copy, cut and paste the selected room or object under the
pointer (a room in an area or stairs copies the whole group), into the same level or another
editor's, bringing the textures it names (their paths moved to suit the level's folder; a name the
level already uses for another image gets a fresh one, such as `wall 2`); Ctrl+D duplicates. Ctrl+S saves (formatted as `build` writes it), F fits the view and
Shift+F the selection. The editor keeps its
own state (grid, storeys, which rooms an area or stairs made) in the file's `editor` field,
which the engine ignores.

**Slopes.** Drag out a ramp with the Ramp tool, toward its top. To slope a room you have, pick its
**low edge** in the panel (or select the edge and press **Slope the room up from this edge**), then set
`floorTo` and `ceilingTo`; **Ceiling follows floor** keeps the headroom all the way up. The plan
marks the low edge in green, with an arrow uphill and the rise, and the panel gives the angle.
Adding or deleting corners keeps `slopeEdge` on the same edge. The preview draws the slopes, with
their risers and openings, and the panel lists what `check` warns about (too steep, an opening
that closes partway along): click a problem or warning to select its room or edge.

**Shaping rooms.** Alt-click an edge of the selected room to add a corner, or a corner to delete it;
the panel's **Corners** list takes exact positions. With an edge selected, **Add a room beyond** (N)
makes a room open to it all along, at the same heights: off the side of a ramp it slopes the same way.
The arrow keys move the selection a grid step and Page Up / Page Down raise or lower it, slopes and
windows included (Shift: a metre); `.` rotates it a quarter turn. **Put on the floor** stands objects on
the floor under them, sloped or not.

**Textures.** **Browse images...** in the level's panel adds textures from the images near the level.
The Paint tool shows them as swatches: click or drag over rooms on the plan, or click a floor,
ceiling or wall in the preview. Painting one of several selected rooms or edges paints them all;
painting `walls` also clears the edges' own textures. Alt-click picks a texture up, and the
`default` swatch takes a room's own texture off. The plan shows textures while you paint, or all the
time with **Textures** ticked. The preview shows each surface from inside its room only, so you can
look in from outside; a click there selects a room, and then its walls.

To walk the level on a Roku as you edit it, run the `roomViewer` example with the level's URL
(the editor prints the command), or start the editor with `--roku <address>` and press Play.
The viewer reloads the level each time you save, keeping where you stand. The editor serves
the level and its textures to your network (only `.json` and image files, from the folder it
was started in, or the level's folder if the level is outside that), and saves only from
your computer. If the Roku can't load the level, check your firewall
lets `node` accept incoming connections.

### Level scripts

A level script exports a function that gets the helpers and returns the level's textures and
settings (synchronously). Use `module.exports` in a `.js` or `.cjs` file, or `export default` in
a `.mjs` file (or a `.js` file in a `"type": "module"` package). Sizes are metres; rectangles are `[x0, z0, x1, z1]` in any corner order, x east and
z south (heading 0 faces north, -z).

```js
module.exports = ({ room, area, stairs, ramp, poly, deco, sides, object, properties }) => {
  room('corridor', [0, 0, 2, -8], {
    floor: 0, ceiling: 3, wall: 'pipes', floorTex: 'plate',
    deco: [deco('e', -6, -4, { tex: 'panel', h: 3 })],          // a stretch of wall
    sides: sides({ w: { openingBottom: 1, openingTop: 2 } })    // a window along the west side
  });
  area('store', [2, -2, 6, -6], {
    floor: 0, ceiling: 3, wall: 'pipes',
    blocks: [{ name: 'crate', rect: [4, -5, 5, -6], top: 1, wall: 'panel' }]
  });
  stairs('steps', [0, -8, 2, -10], 'n', 0, 2, { rise: 0.25 });
  ramp('slope', [0, -10, 2, -14], 'n', 0, 1.5, { headroom: 2.5 });
  poly('yard', [[6, 0], [12, 0], [12, -6], [9, -3], [6, -6]], { floor: 0, ceiling: 5, sky: true });
  object('spawn', { name: 'start', x: 1, y: 0, z: -1, heading: 0 });
  object('exit', { room: 'yard', properties: { scene: 'next' } });
  properties({ title: 'Reactor' });
  return {
    unitsPerMetre: 32,
    textures: { pipes: 'textures/pipes.png', plate: 'textures/plate.png', panel: 'textures/panel.png' },
    defaults: { wallTileHeight: 2.5 }
  };
};
```

| Helper | Makes |
| --- | --- |
| `room(name, rect, opts)` | One rectangular room. `opts`: `floor`, `ceiling`, `wall`, `floorTex`, `ceilingTex`, `sky`, `tile` (`[w, h]`), `deco`, `sides`, `properties` |
| `area(name, rect, opts)` | A room with blocks in it, cut into as few rectangles as the blocks allow. A block with `top` is a room of its own (a crate's top is its floor), its `properties` merged over the area's; without, it's solid (a pillar) |
| `stairs(name, rect, dir, floor0, steps, opts)` | A flight of rooms rising `rise` (default 0.5) each towards `dir` (`'n'`, `'s'`, `'e'`, `'w'`) |
| `ramp(name, rect, dir, floor0, floorTo, opts)` | One room with a sloped floor, rising from `floor0` to `floorTo` towards `dir` (`'n'`, `'s'`, `'e'`, `'w'`, the side it rises toward). It works out `slopeEdge` for you. `opts` as `room`, plus `headroom` (default 3): the ceiling follows the floor, `headroom` over it (with `sky`, the walls stand `headroom` over the higher end) |
| `poly(name, points, opts)` | A room from `[x, z]` points (at least 3, enclosing some area). A concave outline, or one with `opts.holes`, is split into convex rooms: `name`, `name 2`, ... It takes no `deco` or `sides`: on a convex poly without holes, give `edges` (edge `index` i runs from point i to point i + 1, as written) and slope fields (`slopeEdge` counts the same way) |
| `deco(side, from, to, opts)` | A stretch of a side with its own texture (`tex`, `w`, `h`) and edge options (`openingBottom`, `openingTop`, `wallTop`, `solid`, `glassTexture`) |
| `sides(map)` | Edge options for whole sides: `{n: {openingBottom, openingTop, wallTop, solid, glassTexture}, ...}` |
| `object(type, fields)` | A level object: `name`, `x`, `y`, `z`, `heading`, `room`, `properties` |
| `properties(fields)` | The level's own data |

An object's `room` names one room: for a split polygon, that's its first piece only.

`room` and `poly` also pass `slopeEdge`, `floorTo` and `ceilingTo` through. For `poly`, `slopeEdge` counts the points as you wrote them.

Rooms get ids in the order they're made. `area`, `stairs` and split polygons record what they
made in `editor.groups`, so an editor can treat them as one thing.

### Tiled maps

`build` reads Tiled maps saved as JSON (`.tmj`, orthogonal). Draw rooms as rectangles (rotated
if you like) and polygons, on object layers:

| In Tiled | In the level |
| --- | --- |
| Map property `pixelsPerMetre` | Pixels a metre (default: the tile width) |
| Map property `unitsPerMetre` | The level's `unitsPerMetre` |
| Map property `texture:<name>` (a file) | A texture, its path relative to the map |
| Map properties `wallTexture`, `floorTexture`, `ceilingTexture`, `wallTileWidth`, `wallTileHeight` | The level's `defaults` |
| Other map properties | The level's `properties` |
| An object layer | A storey (`editor.storeys`); its `floor`, `ceiling`, textures and tile sizes are its rooms' defaults, its other properties go into each room's `properties` |
| A group layer | Its offset and properties apply to the layers in it |
| A rectangle or polygon | A room named by the object's name (`room <id>` without one); custom properties are room fields (`floor`, `ceiling`, `slopeEdge`, `floorTo`, `ceilingTo`, `wallTexture`, `floorTexture`, `ceilingTexture`, `sky`, `wallTileWidth`, `wallTileHeight`, `wallTextureFit`) or go into its `properties` |
| A polyline along rooms' edges | Its `openingBottom`, `openingTop`, `wallTop`, `solid`, `wallTexture`, `glassTexture`, `wallTextureFit` and tile sizes set the options of the edges it lies along, in rooms on its layer. Each segment must lie along one room's edge: put a vertex where the line crosses from one room's wall to the next |
| A point | An object: Class is `type`; `y` (metres, default the layer's floor), `heading` (radians, default the rotation) and `room` from custom properties, the rest its `properties` |

A room's floor defaults to 0 and its ceiling to 3 m over its floor. For a sloped room, `slopeEdge`
counts the polygon's points in the order you clicked them, following its outline from the
first. A rectangle's points run top left, top right, bottom right, bottom left. Edge `i` runs from
point `i` to point `i + 1`, so `slopeEdge` 0 is the edge between the first two points you
clicked. (The importer turns a polygon into the engine's winding, reversing the points if it has
to, and remaps `slopeEdge` to match.) A sloped room must be convex with no holes: the importer
stops with an error otherwise. Concave polygons without a slope are split,
as `poly` splits them. Ellipses, text, tile and template objects are skipped with a warning (the map doesn't hold a template object's shape: detach it in Tiled). Texture paths
are rewritten relative to the output file.

### Doom-format maps

`build` reads WAD files from Doom-format editors (SLADE, Ultimate Doom Builder, Eureka): UDMF
maps and classic binary maps. Hexen-format binary maps aren't read: save them as UDMF. Name the
map with `--map` (not needed when the WAD has one map).

Each sector becomes a room: holes and concave sectors are split. Rooms either side of a
two-sided line join there. Things become objects, standing on their sector's floor. A sector's
tag and special go into the room's `properties`. A line marked impassable between two sectors
is a `solid` edge. A sector closed at the floor (a shut door) is left out with a warning, so its
sides are walls, and things inside it are left out with a warning.

A mapping file says what the map's names mean. `build` looks for `<MAP>.doom.json` beside the
WAD, then `<wad name>.doom.json`, or takes `--mapping <file>`:

```jsonc
{
  "unitsPerMetre": 32,                            // map units a metre (default 32)
  "textures": { "brick": "textures/brick.png" },  // the level's textures, relative to this file
  "walls": { "STARTAN3": "brick", "*": "brick" }, // wall textures to level textures; "*" for the rest
  "flats": { "FLOOR4_8": "plate" },               // flats to level textures
  "sky": ["F_SKY1"],                              // ceiling flats that are open sky (the default)
  "things": { "1": "spawn", "3004": { "type": "drone", "name": "guard", "properties": { "wake": 2 } } },
  "defaults": { "wallTileHeight": 4 },            // the level's defaults
  "properties": { "title": "Hangar" }             // the level's properties
}
```

Names ignore case. A wall texture or flat missing from `walls` or `flats` uses the level texture
of the same name if there is one, then `"*"`, and is otherwise left to the level's defaults (with
a warning): an unmapped wall gets the mapping's `defaults.wallTexture`, or, without one, its
room's wall texture. Things whose type isn't mapped are skipped with a warning; multiplayer-only things
are skipped silently. A `things` entry is a type name, or an object with a `type`, an optional
`name` (the object's name) and optional `properties`.

The limits:
- There are no rooms over rooms.
- Each edge gets one wall texture: a two-sided line's upper texture, else its lower, else its
  middle; a one-sided line's middle texture.
- Texture offsets, light levels and line specials are dropped.

## Loading a level

From a file in the channel, all at once:

```brighterscript
level = BGE.RoomLevels.fromFile("pkg:/levels/reactor.rooms.json")
if invalid = level
  ' each problem was printed: "[BGE.RoomLevels] pkg:/levels/reactor.rooms.json: room "pump": outline is not convex"
end if
m.addDrawable("level", new BGE.DrawableRoomLevel(m, level.rooms, level.textures, {level: level, isShaded: true}))
```

Passing `{level: level}` makes the drawable share the loaded level rather than join the rooms
a second time. The textures argument still feeds the drawable's surfaces; `level` only stops it
joining the rooms again.

Behind a loading screen, or from a URL, use the scene's loader. It loads the file and every
texture over as many frames as it takes; textures resolve relative to the level file, so a
level at a URL fetches them from beside it:

```brighterscript
override sub onLoad(loader as BGE.AssetLoader, args as roAssociativeArray)
  loader.loadRoomLevel("reactor", "https://example.com/levels/reactor.rooms.json")
end sub

override sub onCreate(args as roAssociativeArray)
  level = m.game.getRoomLevel("reactor")
end sub
```

A level that won't load fails its task and isn't registered. Loading a level under a name that's
already loaded replaces it, unloading the old textures the new level doesn't use; if the new one
fails, the old one stays, textures and all. The new level's textures only take the name once it
loads, so loads of one name can overlap (the last to finish wins). `m.game.unloadRoomLevel("reactor")`
frees it and its textures; a reload still running then finishes and registers its level.

`BGE.RoomLevels.fromData(data, options, errors)` builds a level from data you've parsed or
made yourself; pass already loaded textures as `options.textures` (name to `roRegion`). `fromFile` doesn't
load the names already in `options.textures`: it uses your regions for them and loads the rest. Both
`fromData` and `fromFile` take an optional `errors` array that receives every problem as well.

## Asking the level

| Want | Call |
| --- | --- |
| The room a point is in | `findRoom(x, y, z, hint)` |
| A room by name or id | `findRoomNamed(name)`, `findRoomById(id)` (-1 if none) |
| A room's floor, ceiling, middle | `getFloor(r)`, `getCeiling(r)` (lowest floor, highest ceiling), `getRoomCentre(r)` |
| The floor or ceiling at a point | `floorAt(r, x, z)`, `ceilingAt(r, x, z)`, `isSloped(r)`: see [Slopes](#slopes) |
| A room's name, id, properties | `getRoomName(r)`, `getRoomId(r)`, `getRoomProperties(r)` |
| The level's own data | `level.properties`, `level.unitsPerMetre`, `level.textures` |
| Objects | `getObjects(type)`, `getSpawnPoints()`, `getLights()`, `getExitAreas()` |
| The nearest wall, floor or ceiling along a ray | `raycast(origin, direction, maxDistance, options)` |
| Whether one point can see another | `hasLineOfSight(from, target, options)` |
| Rooms within N openings | `findRoomsNear(room, hops, options)`: a boolean per room |
| A path to somewhere | `BGE.RoomNav` and `BGE.RoomNavFollower`: see [Pathfinding](/pathfinding#room-levels) |
| The strongest light in each room | `BGE.roomLightZones(level, lights, height)`: a light index per room, or -1 |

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
(distance 0). Glass in an opening stops it, with `hit.segment` the pane. Above a sky room's walls a ray stops at the room's edge (`hit.segment` -1), and
a ray going up out of a sky room passes through any room over it, so bridges aren't hit
(unless it leaves through an opening taller than the sky room's walls, into the room beyond).
`BGE.RoomQueryOptions` takes:

| Option | Meaning |
| --- | --- |
| `room` | the room the ray starts in, if you know it, saving a lookup (-1 or left out: looked up) |
| `passRooms` | rooms the ray leaves the level through, with no hit (open space); a ray starting in one has no hit either |
| `blockedRooms` | rooms never entered: their openings are walls |
| `stopsAtGlass` | `hasLineOfSight()` only: glass blocks the sight line (default false, sight goes through glass) |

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

### Sight and nearby rooms

`hasLineOfSight()` is the same walk without building a hit, so it's cheap enough for every
enemy, a few times a second (left out, the options default to a new AA per call: pass a
reused one, as above, to allocate nothing). A target right against a wall still counts as seen,
and so does one behind glass, unless the options set `stopsAtGlass`. Set it when sight means
"can reach" or "can hit" rather than "can see": an attack that can't pass a pane (a blast, aim
assist for a shot `raycast()` will stop), or a chaser that heads straight for what it sees.
`BGE.RoomNavFollower` sets it unless its `seesThroughGlass` is true.

`findRoomsNear(room, hops, options)` gives a boolean per room: the room itself, and the rooms
reached through at most `hops` openings. Set `minOpening` to skip openings too low to pass
(a hatch a drone can't fly through), and `blockedRooms` to stop at rooms. Its result works as
another query's `passRooms` or `blockedRooms`:

```brighterscript
m.wakeRooms = level.findRoomsNear(m.room, 2, {blockedRooms: m.space})
m.moveRooms = level.findRoomsNear(m.room, 1, {minOpening: 2 * m.radius, blockedRooms: m.space})
```

### Light zones

`BGE.roomLightZones(level, lights, height)` gives, per room, the point light strongest at the
room's middle, `height` over its floor (an index into `lights`), or -1. Rooms sharing a light
are lit alike, so a game can bake one shading per light and pick it by room, as firstPerson
does for its gun. A light with range 0 never fades, so it counts at full strength in every room.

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

### Spawns, exits and lights

Spawns and exits plug into the engine's scene flow as they do elsewhere:

```brighterscript
m.spawns = level.getSpawnPoints()
spawn = m.spawns.resolve(args, "start")
m.player.position = BGE.Math.VectorOps.copy(spawn.position)

m.exits = new BGE.SceneExits(m.game)
for each area in level.getExitAreas()
  m.exits.add(area, area.properties.scene)
end for

for each light in level.getLights()
  m.addLight(light)
end for
```

## Moving through the level

A `BGE.RoomBody` moves room to room only through openings it fits. A walker is a circle with
feet:
- it climbs steps and sills up to `stepUp` and needs `height` of clearance under a lintel;
- it slides along walls and stays out of gaps narrower than itself;
- it falls off bigger drops under `gravity`.

A flyer is a sphere kept its radius clear of floors, ceilings (none in sky rooms), rooms over
a sky room (a bridge over a yard) and walls.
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

A walker's `y` is its feet, and it ignores `dy`. It moves in steps no longer than its radius,
so a long move (knockback, a big `dt`) still ends flush against a wall, or against an opening
it can't go through (into a blocked room, or under a lintel too low for it). A step that
still doesn't fit (going under a room too low over it, say) closes in on what stopped it, to
within `BGE.ROOM_CONTACT_GAP`, then tries the rest along x alone, then z alone.
`result.blocked` is true when a step was refused (walls only push it back: sliding along one
isn't blocked). Steps up to `stepUp` are
taken at once and reported in `result.stepHeight` (up is +, down is -), so a first-person
camera can ease the eye after them (the body doesn't). `result.landed` is true on the move a fall ends. With
`gravity` 0, every drop is a step. A walker won't go under a room over a sky room lower than
its head (checked at its centre).

A flyer (`flying: true`) moves by `dx`, `dy` and `dz`, in steps no longer than its radius so a
fast move can't cross a wall. A step that doesn't fit closes in on what stopped it (to within
`BGE.ROOM_CONTACT_GAP`), then the rest is tried along each axis alone. An opening into a room
in its `blockedRooms` stops it like a wall. A flyer that doesn't fit where it is (placed
within its radius of a wall, say) isn't pushed out, but may take any step that keeps it in its
room, gets it no deeper into what it overlaps and doesn't touch anything else, so it can always
move away.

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
it. `level.isFree(position, radius)` asks the same for a walker of that radius as tall as it
is wide. Use them for spawn checks and AI that looks before it moves.

### Tracking bodies

As with `BGE.SolidWorld`, the level can track entities and move each by its own move since the
last resolve. Walkers fall even when they haven't moved:

```brighterscript
level.track(m.player, 0.3 * u, {height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
level.trackBody(drone, droneBody)          ' a body made already

' once everything has moved, e.g. in the scene's onPostUpdate()
level.resolveTracked(dt)
```

A tracked walker's `y` is set to its feet on every resolve, so changing it yourself (to jump, say)
is undone. `getTrackedBody(entity)` gives the body, for its room and `lastResult`. Track an entity again
after teleporting it, or the jump is replayed as a move. `untrack()`, `untrackAll()`,
`isTracked()` and `getTrackedCount()` work as they do on `SolidWorld`, and invalidated entities
are dropped on the next resolve.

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
  u = m.level.unitsPerMetre
  m.trackedWorld = m.level
  m.level.track(m.player, 0.3 * u, {height: 1.8 * u, stepUp: 0.5 * u, gravity: 9.8 * u})
end sub
```

Game code written against `BGE.MovementWorld` works with both, with two differences. Through
the interface a `SolidWorld` reads the x, z ground, so a 2D (xy) world has to be asked
directly, passing `BGE.SeparationPlane.xy`. And a `SolidWorld` ignores heights where a room
level doesn't: pass `hasLineOfSight()` eye positions, not feet, or a step between two walkers
blocks the view. `trackedSolidWorld` still works but is replaced by `trackedWorld`, which
passes `resolveTracked()` the frame's time: an override of it in a `SolidWorld` subclass has
to take `dt` too.
