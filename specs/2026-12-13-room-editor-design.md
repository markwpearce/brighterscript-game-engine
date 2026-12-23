# Room editor: `bge-rooms edit`

Issue: #983 (Phase 2 of specs/2026-12-10-room-level-toolkit-design.md). One PR.

## Intent

A browser editor for `*.rooms.json` levels that ships with the engine (`npx bge-rooms edit`),
reuses the build tool's modules (validator, splitter, helpers, importers) so it can never
disagree with `bge-rooms build`/`check`, and plays the level on a Roku as it's edited.

## Shape

```
tools/room-editor/
  server.mjs        local HTTP server, Node built-ins only
  app/index.html    the page; app/style.css
  app/*.mjs         ES modules, no build step, no dependencies
  test/*.test.mjs   node:test for the pure modules (doc, ops, geometry, walls, server)
examples/roomViewer a Roku channel that loads a level by URL and reloads it on save
```

Pure modules (no DOM): `doc.mjs` (the level being edited, undo/redo, ids), `ops.mjs` (edits:
make rooms with the helpers, move vertices, split edges, delete, objects, storeys),
`geometry.mjs` (hit tests, snapping), `walls.mjs` (rooms to 3D wall pieces, floors and ceilings),
`selection.mjs` (one or several items), `clipboard.mjs` (copy and paste).
DOM modules: `main.mjs` (boot, toolbar, keys), `plan.mjs` (2D plan canvas), `panel.mjs`
(properties), `preview.mjs` (WebGL), `splitters.mjs` (the draggable dividers between the plan,
panel and preview; sizes kept in localStorage, double-click resets). App modules import the build tool's as
`../../rooms/<module>.mjs`: that path works on disk (tests) and over HTTP, where the server
serves `tools/` under `/tools/`.

## CLI and server

```sh
npx bge-rooms edit levels/reactor.rooms.json [--port 8090] [--roku 192.168.1.20]
npx bge-rooms edit maps/deck2.tmj -o levels/deck2.rooms.json     # .tmj, .wad, level .js
```

- A `.rooms.json` that doesn't exist yet starts as a new level (one 4 x 4 m room). Any other
  input is imported with the build tool's importers (same code as `build`), and saved to `-o`
  (default: beside the input, `<name>.rooms.json`). The source map isn't changed.
- Binds `0.0.0.0` (the Roku has to reach it) and prints the local and LAN URLs. Routes:
  - `GET /` the app; `GET /tools/room-editor/app/*`, `GET /tools/rooms/*.mjs` its modules
  - `GET /api/level` `{text, file, levelPath, version, roku, levelUrl}`; `PUT /api/level` writes the body
    (re-formatted with `formatLevel`, so files stay diff-friendly), bumps `version`. Writes (and Play)
    are accepted only from loopback, with a local `Host` and, when sent, a matching `Origin`:
    not from another site's page, nor a DNS-rebound host name.
  - `GET /api/images` (loopback only) the images near the level, as paths relative to it, nearest
    first (at most 500)
  - `GET /api/version` the save counter, as text (the Roku viewer polls it)
  - `GET /files/<path>` files under a root folder (the current folder when the level is in it,
    else the level's folder), so `../textures/a.png` beside or above the level resolves. It's open
    to the LAN, so only `.json` and image files, never dot files, `node_modules` or anything
    outside the root
  - `POST /api/play` (loopback only, with `--roku`): ECP `launch/dev?url=<LAN url of the level>`
- No dependencies: `node:http`, `node:fs`, `node:path`, `node:os`.

## The document

`Doc` holds the parsed level, a selection, and undo/redo as JSON snapshots (one per edit, at
most 200). Every edit is `doc.apply(label, fn)`: snapshot, run `fn(data)`, validate, notify.
Unknown fields pass through untouched (lossless, as the format requires).

Ids: rooms and objects get `max(existing ids, editor.nextIds) + 1`, and `editor.nextIds` records
the high mark, so a deleted id is never reused.

Validation runs `validateLevel()` after each edit; each error is listed, and errors naming a
room (`room "name"`, `room <index>`) or object outline it on the plan in red.

## Tools

| Key | Tool | What it does |
| --- | --- | --- |
| V | Select | Click a room, edge (near the selected room's outline), vertex handle or object. Drag a vertex (every room's vertex at that point moves with it, so joins hold), a room, or an object. Delete removes. |
| R | Room | Drag a rectangle: `room()` |
| A | Area | Drag a rectangle: `area()`. With an area selected, drags inside it add blocks (Shift: a solid pillar, else a block with `top` 1 m); the area's rooms are rebuilt from its group |
| S | Stairs | Drag a rectangle; direction is the drag's longer axis toward where it ended; steps and rise from the panel's defaults |
| M | Ramp | Drag a rectangle toward the top: `ramp()`, rising by the tool option |
| P | Poly | Click points, Enter or click the first point to close: `poly()` (concave outlines split) |
| E | Edge | Click an edge to select it; Alt-click splits it at that point (a straight-on vertex), or deletes the corner there. Alt-click does the same to the selected room with the Select tool |
| O | Object | Click to place an object of the panel's type (`spawn`, `light`, `ambient`, `exit`, or any name) |
| T | Paint | Click, or drag over, rooms (floor, ceiling or walls, as chosen) or edges with the chosen swatch; one stroke is one undo step. On one of several selected it paints them all. Alt-click picks up a texture. In the preview it paints the surface clicked |

New rooms take the current storey's floor, a 3 m ceiling and the defaults' textures; names
are made unique (`room 3`). Rooms made by `area`, `stairs` and `poly` keep their
`editor.groups` entry; the editor adds `rect` and `options` to the groups it makes so it can
rebuild them. Moving a whole area moves its `rect` and blocks with it; an area changed room by
room (moved, reshaped, re-floored, a room deleted) no longer matches what its group makes, so
it isn't rebuilt and takes no more blocks. Deleting a group's room removes it from the group (the group goes when empty).

Snapping: points snap to the grid (`editor.grid`, default 0.1 m, Shift off) and to existing
vertices within 8 px.

Multi-select: Shift-click adds or removes a room, edge or object (one kind at a time);
Shift-drag, or a drag from outside every room, boxes the rooms wholly inside (else the objects);
Ctrl+A selects the storey's rooms. A selection of several keeps the last picked as its primary
(`{kind, room, items}`), so code that works on one item still reads `selection.room`. Dragging
a selected room or object moves the whole selection; Delete removes it.

Copy and paste: Ctrl+C / Ctrl+X / Ctrl+V put the selected rooms (each with its whole area or
stairs group) or objects on the system clipboard as JSON (`format: "bge-rooms-clipboard"`), so
they paste into another editor's level, bringing the textures they name (not replacing any).
The clip records the copying level's folder (`levelDir`, which `/api/level` gives only to the
editor page on this computer), and a paste moves relative texture paths from that folder to
its own (`app/paths.mjs`: plain string work, Windows folders too; `pkg:/`, URL and absolute
paths stay as they are). A texture whose name the level already has (ignoring case) for the same
image reuses it; for another image it goes in as the level's name for that image, or a fresh
one (`wall 2`), renamed in the pasted rooms, edges, and area options and blocks.
A paste lands under the pointer, moved by whole grid steps, with new ids and names (groups
renamed with their rooms: `stairs 2 step1`); onto a shown storey it moves to that floor. A
pasted object keeps its height over the floor it lands on and names the room it's in. Ctrl+D
duplicates 1 m over.

Storeys: `editor.storeys` (`{name, floor}`); the filter shows one storey (rooms with floors
from its floor up to the next storey's), the others faint and not clickable.

## Panel

- Level: `unitsPerMetre`, textures (name to path, add/remove), defaults, properties (JSON),
  grid, storeys.
- Room: name, floor, ceiling, sky, textures, tile sizes, properties (JSON), group.
- Edge: solid, openingBottom/openingTop (a window), wall texture, tile sizes.
- Object: type, name, x/y/z, heading (degrees in the panel), room, properties (JSON).
- Several rooms, edges or objects: the fields they can share (not names, positions or
  properties). A field they differ on shows blank with "mixed" (a "(mixed)" texture, a
  half-ticked box); a change sets it on every one, as one undo step.

## Slopes (#1132)

- `planesOf(room)` (`geometry.mjs`) gives a room's floor and ceiling heights from the validator's
  own `planeAt()`; a slope the checks refuse reads as level, so a broken level still draws.
- Adding a corner after an edge before `slopeEdge` moves it up one; deleting corner `v` joins edges
  `v - 1` and `v` (the longer one's options win) and shifts it back. Rotation keeps the outline's
  order, so indexes stay.
- Heights move together (`shiftHeights()`: floor, ceiling, `floorTo`, `ceilingTo`, edges' openings
  and `wallTop`), for raising rooms and for pasting onto a storey.
- A storey shows a room by its lowest floor. Objects land on, and keep their height over, the
  floor at their own point.
- `walls.mjs` takes heights at both ends of every stretch and cuts an edge where heights cross; an
  opening closed at one end is a wall. That mirrors `RoomLevel.buildEdge`.
- `addRoomBeyond()` gives the new room the heights at the shared edge's ends, sloping along it when
  they differ.

## 3D preview

A WebGL pane beside the plan, rebuilt (debounced) on each edit. `walls.mjs` turns the level
into pieces: a convex floor and ceiling (none for sky rooms) per room, and per edge the walls
around its openings: for each stretch of another room's edge lying along it, running the other
way, the opening is the two rooms' overlapping height range (narrowed by the edge's
`openingBottom`/`openingTop`, nothing for `solid`; a sky room doesn't cap it), with walls below
and above; the rest of the edge is wall. That follows `RoomLevel`'s joining closely enough to
preview; the engine stays the authority (play on device for that).

Textures load from `/files/<path>`, tiled by the room's tile sizes (defaults 2 m); missing
ones show as a grey checker. Faces are lit by their direction. Faces are drawn from inside
their room only, so an orbit sees in; the selection is tinted (not while painting), and a click picks
a room or, in the selected room, a wall (`pickPiece()`). Orbit (drag, wheel, right-drag
pans) or walk (Tab toggles: WASD/arrows, drag to look, eye 1.6 m over the floor below).

## Play on device: examples/roomViewer

A demo channel (splash off). Launch param `url=<level URL>` (default: a small level in the
package). It loads with `loader.loadRoomLevel()`, draws `DrawableRoomLevel` shaded with the
level's lights, and walks a `RoomBody` with `BGE.FirstPersonControls` from the `start` spawn
(else the first spawn, else room 0's middle). Every second it fetches `<origin>/api/version`;
when it changes, the scene reloads the level, keeping the player where they were. A Play
while it's running arrives as an ECP input event and loads that level. `replay` goes back to
the start, `back` quits.

The editor's "Play on Roku" button (with `--roku`) launches it via ECP; without `--roku` it
shows the URL and `npm run run-example -- roomViewer url=...`.

## Tests

`node:test` (added to `test:tools`): Doc undo/redo and ids, ops (rooms from each tool keep
groups, vertex moves carry joined rooms, split edge shifts edge indices, delete fixes groups,
area blocks rebuild), selection (toggle, box add), clipboard (groups, renames, textures, object
heights, between levels), geometry hit tests, walls (an opening between two rooms gives the right
pieces; a window; solid; sky), and the server (routes, loopback-only writes, no path escape,
version bump). The browser side is checked by hand and with headless Chrome screenshots.

## Docs

`docs/room-levels.md` gets an "Editing levels" section; `package.json` `files` adds
`tools/room-editor/**` (not its tests).
