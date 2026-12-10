# Room Level Toolkit, Plan 1: Format and Loader (#976) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load a `*.rooms.json` level (rooms with ids and properties, objects, level properties, textures) into a `BGE.RoomLevel` in one call, sync or through the asset loader, with spawn, light and exit objects turned into the engine's existing classes.

**Architecture:** `BGE.RoomLevel` (renderer/rooms) gains the level's data and lookups. Parsing stays in `BGE.RoomLevelData` (rooms: existing `roomsFromData`; objects: new `objectsFromData`). A new `BGE.RoomLevels` namespace (`fromData`, `fromFile`) builds the level, in its own file because of the bsc self-reference bug. `BGE.RoomLevelLoadTask` (modelled on `BGE.TiledMapLoadTask`) loads it over frames, and `Game` keeps loaded levels by name like Tiled maps.

**Tech Stack:** BrighterScript, Rooibos (headless via brs-cli, sharded), bslint.

Spec: `specs/2026-12-10-room-level-toolkit-design.md` §1, §2, §6 (docs for this part). Roadmap of all plans: `specs/2026-12-10-room-level-toolkit-plan.md`.

## Global Constraints

- No single-line `if` (bslint `inline-if-style: never`).
- Always `import` files whose symbols you use.
- Real types, not `as object`/`as dynamic`, except where a value may be `invalid` (use `as dynamic`, never unions with `invalid`). Options bags are interfaces with `optional` fields.
- No `??` anywhere in this plan's code (it compiles to an inline function).
- Never `=` between two objects; compare ids or scalars.
- A namespace function returning a class from the same file can corrupt types: `BGE.RoomLevels` lives in its own file.
- Doc comments (`'` JSDoc) are for consumers; rationale in short inline comments.
- Format header: `format` must be `"bge-rooms"` when present; `version` above 1 is rejected; both missing is accepted as version 1 (existing level files).
- Units: rooms and objects are metres in the file, multiplied by `unitsPerMetre` on load. Object `properties` are never scaled by the loader; a getter that reads a length from them (a light's `range`) scales it.
- Texture paths in the file are relative to the level file.
- Errors print as `[BGE.RoomLevels] <source>: <message>` via `BGE.Debug.logMessage(..., BGE.Debug.LogLevel.error)`.
- Run `npm run check` from the repo root before the final commit.

## Test commands

Each spec file belongs to a shard (`scripts/run-tests-sharded.js`):

| Spec location | Shard | Command (repo root) |
| --- | --- | --- |
| `src/source/engine/renderer/rooms/*.spec.bs` | `renderer-parts` | `TEST_SHARDS=renderer-parts npm run test:ci` |
| `src/source/engine/drawables/*.spec.bs` | `drawables` | `TEST_SHARDS=drawables npm run test:ci` |
| `src/source/engine/sceneFlow/*.spec.bs` | `engine` | `TEST_SHARDS=engine npm run test:ci` |
| `src/source/engine/loading/*.spec.bs` | `engine-ui` | `TEST_SHARDS=engine-ui npm run test:ci` |

A compile error (unknown function or field) fails the shard's build, which counts as the expected failure in a "run to see it fail" step.

## File structure

| File | Change |
| --- | --- |
| `src/source/engine/renderer/rooms/RoomLevel.bs` | `Room.id`, `Room.properties`; new `RoomLevelObject` interface; level data fields and lookups; `getSpawnPoints`, `getLights`, `getExitAreas` |
| `src/source/engine/renderer/rooms/RoomLevelData.bs` | `buildRoom` reads `id` and `properties`; `roomsFromData` checks and assigns ids |
| `src/source/engine/renderer/rooms/RoomLevelObjects.bs` | new: `BGE.RoomLevelData.objectsFromData` |
| `src/source/engine/renderer/rooms/RoomLevels.bs` | new: `BGE.RoomLevels.fromData`, `fromFile`, `RoomLevelLoadOptions` |
| `src/source/engine/sceneFlow/RoomsExitArea.bs` | new: `BGE.RoomsExitArea` |
| `src/source/engine/drawables/DrawableRoomLevel.bs` | `args.level`, `setLevel()` |
| `src/source/engine/loading/RoomLevelLoadTask.bs` | new: `BGE.RoomLevelLoadTask`, `BGE.getRoomLevelBitmapName` |
| `src/source/engine/loading/AssetLoader.bs` | `loadRoomLevel()` |
| `src/source/engine/Game.bs` | `addRoomLevel`, `getRoomLevel`, `unloadRoomLevel` |
| Specs | `RoomLevelData.spec.bs` (extend), `RoomLevelObjects.spec.bs`, `RoomLevelLookups.spec.bs`, `RoomLevels.spec.bs`, `sceneFlow/RoomsExitArea.spec.bs`, `drawables/DrawableRoomLevel.spec.bs`, `loading/AssetLoaderRoomLevels.spec.bs` |
| `docs/room-levels.md` | new guide (format, loading, lookups, objects) |
| `docs/drawables-and-scene-objects.md` | link to the guide from the room section |
| `specs/2026-12-10-room-level-toolkit-design.md` | `lastErrors` becomes an `errors` parameter; names were already kept |

---

### Task 1: Room ids and properties

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (the `Room` interface, near `optional name as string`)
- Modify: `src/source/engine/renderer/rooms/RoomLevelData.bs` (`roomsFromData` and `buildRoom`)
- Test: `src/source/engine/renderer/rooms/RoomLevelData.spec.bs`

**Interfaces:**
- Produces: `Room.id as integer` (optional on the interface, always set by `roomsFromData`), `Room.properties as roAssociativeArray` (optional; set when the data has one).

- [ ] **Step 1: Write the failing tests**

Add to `RoomLevelData.spec.bs`, inside the class, after the existing `@describe("loading")` tests:

```brighterscript
    @describe("ids and properties")

    @it("keeps ids and properties")
    function _()
      data = m.twoRoomData()
      data.rooms[0].id = 7
      data.rooms[0].properties = {space: true, zone: "a"}
      data.rooms[1].id = 3
      errors = [] as string[]
      rooms = BGE.roomsFromData(data, errors)
      m.assertEqual(errors.count(), 0)
      m.assertEqual(rooms[0].id, 7)
      m.assertEqual(rooms[1].id, 3)
      m.assertTrue(rooms[0].properties.space)
      m.assertEqual(rooms[0].properties.zone, "a")
      m.assertInvalid(rooms[1].properties)
    end function

    @it("gives rooms without an id the next free ones, in order")
    function _()
      data = m.twoRoomData()
      data.rooms[1].id = 4
      errors = [] as string[]
      rooms = BGE.roomsFromData(data, errors)
      m.assertEqual(errors.count(), 0)
      m.assertEqual(rooms[0].id, 5)
      m.assertEqual(rooms[1].id, 4)
    end function

    @it("numbers rooms from 0 when none has an id")
    function _()
      errors = [] as string[]
      rooms = BGE.roomsFromData(m.twoRoomData(), errors)
      m.assertEqual(rooms[0].id, 0)
      m.assertEqual(rooms[1].id, 1)
    end function

    @it("reports a repeated id")
    function _()
      data = m.twoRoomData()
      data.rooms[0].id = 2
      data.rooms[1].id = 2
      errors = [] as string[]
      rooms = BGE.roomsFromData(data, errors)
      m.assertEqual(rooms.count(), 0)
      m.assertEqual(errors.count(), 1)
      m.assertTrue(errors[0].Instr("id 2") >= 0)
      m.assertTrue(errors[0].Instr("hall2") >= 0)
    end function

    @it("reports properties that aren't an object, and an id that isn't a whole number")
    function _()
      data = m.twoRoomData()
      data.rooms[0].properties = "space"
      data.rooms[1].id = 1.5
      errors = [] as string[]
      BGE.roomsFromData(data, errors)
      m.assertEqual(errors.count(), 2)
      m.assertTrue(errors[0].Instr("properties") >= 0)
      m.assertTrue(errors[1].Instr("id") >= 0)
    end function
```

- [ ] **Step 2: Run to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: build error: `id`/`properties` aren't members of `BGE.Room`.

- [ ] **Step 3: Add the fields to `Room`**

In `RoomLevel.bs`, replace `    optional name as string` inside `interface Room` with:

```brighterscript
    optional name as string
    ' Unique among the level's rooms; roomsFromData always sets it (the file's, or the next free
    ' number). Rooms made in code may leave it out.
    optional id as integer
    ' The game's own data for this room, as in the level file
    optional properties as roAssociativeArray
```

- [ ] **Step 4: Read them in `buildRoom`**

In `RoomLevelData.bs` `buildRoom`, after the block that sets `room.name`:

```brighterscript
    if src.doesExist("id")
      if BGE.RoomLevelData.isNumber(src.id) and src.id = fix(src.id)
        room.id = fix(src.id)
      else
        errors.push(label + ": id must be a whole number")
      end if
    end if
    if src.doesExist("properties")
      if type(src.properties) = "roAssociativeArray"
        room.properties = src.properties
      else
        errors.push(label + ": properties must be an object")
      end if
    end if
```

(`buildRoom` returns the room even with these errors; `roomsFromData` sees the error count and returns `[]`.)

- [ ] **Step 5: Check and assign ids in `roomsFromData`**

In `roomsFromData`, replace:

```brighterscript
    if errors.count() > errorCount
      return [] as BGE.Room[]
    end if
    return rooms
```

with:

```brighterscript
    BGE.RoomLevelData.assignRoomIds(rooms, errors)
    if errors.count() > errorCount
      return [] as BGE.Room[]
    end if
    return rooms
```

and add to `namespace BGE.RoomLevelData` (after `isTrue`):

```brighterscript
  ' Reports ids used twice, then gives every room without one the next free number, in order
  ' (from one past the highest id, or 0).
  sub assignRoomIds(rooms as BGE.Room[], errors as string[])
    seen = {}
    nextId = 0
    for i = 0 to rooms.count() - 1
      room = rooms[i]
      if invalid <> room.id
        key = room.id.toStr()
        if seen.doesExist(key)
          label = "room " + i.toStr()
          if invalid <> room.name
            label = "room """ + room.name + """"
          end if
          errors.push(label + ": id " + key + " is used by another room")
        end if
        seen[key] = true
        if room.id >= nextId
          nextId = room.id + 1
        end if
      end if
    end for
    for each room in rooms
      if invalid = room.id
        room.id = nextId
        nextId++
      end if
    end for
  end sub
```

Also add `id` and `properties` to the `roomsFromData` doc comment's field list (after "`edges` is ..."): `` `id` (a whole number, unique; missing ids get the next free numbers) and `properties` (any object, kept as is). ``

- [ ] **Step 6: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS, including the existing `BGE.roomsFromData` tests.

- [ ] **Step 7: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelData.bs src/source/engine/renderer/rooms/RoomLevelData.spec.bs
git commit -m "Room levels: room ids and properties from level data (#976)"
```

---

### Task 2: Level objects

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (add the `RoomLevelObject` interface after `interface Room`)
- Create: `src/source/engine/renderer/rooms/RoomLevelObjects.bs`
- Test: `src/source/engine/renderer/rooms/RoomLevelObjects.spec.bs`

**Interfaces:**
- Consumes: `Room.id`, `Room.name` (Task 1).
- Produces: `interface BGE.RoomLevelObject { id as integer, type as string, name as string, position as BGE.Math.Vector, heading as float, room as integer, properties as roAssociativeArray }`; `BGE.RoomLevelData.objectsFromData(data as dynamic, scale as float, rooms as BGE.Room[], errors as string[]) as BGE.RoomLevelObject[]`.

- [ ] **Step 1: Write the failing tests**

Create `RoomLevelObjects.spec.bs`:

```brighterscript
import "RoomLevelObjects.bs"
import "RoomLevel.bs"
import "../../../math/vector.bs"

namespace tests

  @suite("BGE.RoomLevelData.objectsFromData")
  class RoomLevelObjectsTests extends rooibos.BaseTestSuite

    private function rooms() as BGE.Room[]
      return [
        {outline: [], floor: 0, ceiling: 96, name: "hall", id: 4},
        {outline: [], floor: 0, ceiling: 96, name: "lift", id: 9}
      ] as BGE.Room[]
    end function

    @it("reads objects, scaling positions")
    function _()
      data = {objects: [
        {id: 2, type: "spawn", name: "start", x: 1, y: 0.5, z: -2, heading: 1.5, properties: {team: "red"}}
      ]}
      errors = [] as string[]
      objects = BGE.RoomLevelData.objectsFromData(data, 32, m.rooms(), errors)
      m.assertEqual(errors.count(), 0)
      m.assertEqual(objects.count(), 1)
      o = objects[0]
      m.assertEqual(o.id, 2)
      m.assertEqual(o.type, "spawn")
      m.assertEqual(o.name, "start")
      m.assertEqual(o.position.x, 32.0)
      m.assertEqual(o.position.y, 16.0)
      m.assertEqual(o.position.z, -64.0)
      m.assertEqual(o.heading, 1.5)
      m.assertEqual(o.room, -1)
      m.assertEqual(o.properties.team, "red")
    end function

    @it("fills defaults: position 0, heading 0, no name, empty properties, next free id")
    function _()
      data = {objects: [{id: 5, type: "a"}, {type: "b"}]}
      errors = [] as string[]
      objects = BGE.RoomLevelData.objectsFromData(data, 1, m.rooms(), errors)
      m.assertEqual(errors.count(), 0)
      m.assertEqual(objects[1].id, 6)
      m.assertEqual(objects[1].name, "")
      m.assertEqual(objects[1].position.x, 0.0)
      m.assertEqual(objects[1].heading, 0.0)
      m.assertEqual(objects[1].properties.count(), 0)
    end function

    @it("finds the room by name or by id")
    function _()
      data = {objects: [{type: "exit", room: "lift"}, {type: "exit", room: 4}]}
      errors = [] as string[]
      objects = BGE.RoomLevelData.objectsFromData(data, 1, m.rooms(), errors)
      m.assertEqual(errors.count(), 0)
      m.assertEqual(objects[0].room, 1)
      m.assertEqual(objects[1].room, 0)
    end function

    @it("gives none without an objects array")
    function _()
      errors = [] as string[]
      m.assertEqual(BGE.RoomLevelData.objectsFromData({}, 1, m.rooms(), errors).count(), 0)
      m.assertEqual(errors.count(), 0)
    end function

    @it("reports each bad object, naming it")
    function _()
      data = {objects: [
        "spawn",
        {name: "nameless"},
        {type: "exit", room: "cellar"},
        {type: "a", x: "1"},
        {type: "a", id: 1}, {type: "b", id: 1},
        {type: "a", properties: 3}
      ]}
      errors = [] as string[]
      objects = BGE.RoomLevelData.objectsFromData(data, 1, m.rooms(), errors)
      m.assertEqual(objects.count(), 0)
      m.assertEqual(errors.count(), 6)
      m.assertTrue(errors[0].Instr("object 0") >= 0)
      m.assertTrue(errors[1].Instr("nameless") >= 0)
      m.assertTrue(errors[2].Instr("cellar") >= 0)
      m.assertTrue(errors[3].Instr("x") >= 0)
      m.assertTrue(errors[4].Instr("id 1") >= 0)
      m.assertTrue(errors[5].Instr("properties") >= 0)
    end function

    @it("reports objects that aren't an array")
    function _()
      errors = [] as string[]
      BGE.RoomLevelData.objectsFromData({objects: {}}, 1, m.rooms(), errors)
      m.assertEqual(errors.count(), 1)
    end function

  end class

end namespace
```

- [ ] **Step 2: Run to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: build error: `RoomLevelObjects.bs` not found.

- [ ] **Step 3: Add the interface**

In `RoomLevel.bs`, after `interface Room ... end interface`:

```brighterscript
  ' One object placed in a level file (a spawn, a light, an enemy: see BGE.RoomLevel.getObjects()).
  ' Positions are world units; `properties` are as in the file.
  interface RoomLevelObject
    ' Unique among the level's objects
    id as integer
    type as string
    ' "" when the file gives none
    name as string
    position as BGE.Math.Vector
    ' Radians; 0 faces -z (see BGE.SpawnPoint)
    heading as float
    ' The room it belongs to (an index), or -1
    room as integer
    properties as roAssociativeArray
  end interface
```

- [ ] **Step 4: Write `objectsFromData`**

Create `RoomLevelObjects.bs`:

```brighterscript
import "RoomLevel.bs"
import "RoomLevelData.bs"
import "../../../math/vector.bs"

namespace BGE.RoomLevelData

  ' Reads a level file's `objects` (see BGE.RoomLevelObject). Positions are metres, multiplied
  ' by `scale`; `room` is a room's name or id; missing ids get the next free numbers.
  '
  ' @param {dynamic} data the parsed level file
  ' @param {float} scale world units per metre
  ' @param {BGE.Room[]} rooms the level's rooms (from roomsFromData), for `room`
  ' @param {string[]} errors receives one message per problem (naming the object)
  ' @return {BGE.RoomLevelObject[]} the objects, or [] if anything was wrong
  function objectsFromData(data as dynamic, scale as float, rooms as BGE.Room[], errors as string[]) as BGE.RoomLevelObject[]
    objects = [] as BGE.RoomLevelObject[]
    if type(data) <> "roAssociativeArray" or not data.doesExist("objects")
      return objects
    end if
    if type(data.objects) <> "roArray"
      errors.push("objects must be an array")
      return objects
    end if
    errorCount = errors.count()
    seen = {}
    nextId = 0
    index = 0
    for each src in data.objects
      label = "object " + index.toStr()
      if type(src) <> "roAssociativeArray"
        errors.push(label + ": not an object")
      else
        if BGE.RoomLevelData.isString(src.name)
          label = label + " (" + src.name + ")"
        end if
        obj = BGE.RoomLevelData.buildObject(src, scale, rooms, label, errors)
        if invalid <> obj
          if obj.id >= 0
            key = obj.id.toStr()
            if seen.doesExist(key)
              errors.push(label + ": id " + key + " is used by another object")
            end if
            seen[key] = true
            if obj.id >= nextId
              nextId = obj.id + 1
            end if
          end if
          objects.push(obj)
        end if
      end if
      index++
    end for
    if errors.count() > errorCount
      return [] as BGE.RoomLevelObject[]
    end if
    for each obj in objects
      if obj.id < 0
        obj.id = nextId
        nextId++
      end if
    end for
    return objects
  end function

  ' One object from its data (id -1 when it has none yet), or invalid (with errors added).
  function buildObject(src as roAssociativeArray, scale as float, rooms as BGE.Room[], label as string, errors as string[]) as dynamic
    errorCount = errors.count()
    if not BGE.RoomLevelData.isString(src.type) or src.type = ""
      errors.push(label + ": needs a type")
    end if
    obj = {
      id: -1,
      type: "",
      name: "",
      position: BGE.Math.VectorOps.create(0, 0, 0),
      heading: 0.0,
      room: -1,
      properties: {}
    } as BGE.RoomLevelObject
    if errors.count() = errorCount
      ' unboxed, so consumers get an intrinsic string
      obj.type = "" + src.type
    end if
    if BGE.RoomLevelData.isString(src.name)
      obj.name = "" + src.name
    end if
    if src.doesExist("id")
      if BGE.RoomLevelData.isNumber(src.id) and src.id = fix(src.id) and src.id >= 0
        obj.id = fix(src.id)
      else
        errors.push(label + ": id must be a whole number, 0 or more")
      end if
    end if
    for each axis in ["x", "y", "z"]
      if src.doesExist(axis)
        if BGE.RoomLevelData.isNumber(src[axis])
          obj.position[axis] = src[axis] * scale
        else
          errors.push(label + ": " + axis + " must be a number")
        end if
      end if
    end for
    if src.doesExist("heading")
      if BGE.RoomLevelData.isNumber(src.heading)
        obj.heading = src.heading
      else
        errors.push(label + ": heading must be a number")
      end if
    end if
    if src.doesExist("properties")
      if type(src.properties) = "roAssociativeArray"
        obj.properties = src.properties
      else
        errors.push(label + ": properties must be an object")
      end if
    end if
    if src.doesExist("room")
      obj.room = BGE.RoomLevelData.findRoomRef(src.room, rooms)
      if obj.room < 0
        errors.push(label + ": no room " + FormatJson(src.room))
      end if
    end if
    if errors.count() > errorCount
      return invalid
    end if
    return obj
  end function

  ' The index of the room a reference names: a string matches a name, a number an id. -1 if none.
  function findRoomRef(ref as dynamic, rooms as BGE.Room[]) as integer
    byName = BGE.RoomLevelData.isString(ref)
    byId = BGE.RoomLevelData.isNumber(ref)
    for i = 0 to rooms.count() - 1
      room = rooms[i]
      if byName
        if invalid <> room.name
          if room.name = ref
            return i
          end if
        end if
      else if byId
        if invalid <> room.id
          if room.id = ref
            return i
          end if
        end if
      end if
    end for
    return -1
  end function

end namespace
```

- [ ] **Step 5: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelObjects.bs src/source/engine/renderer/rooms/RoomLevelObjects.spec.bs
git commit -m "Room levels: objects from level data (#976)"
```

---

### Task 3: Level data and room lookups on RoomLevel

**Files:**
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (class fields, `new()`, new methods after `getCeiling`)
- Test: `src/source/engine/renderer/rooms/RoomLevelLookups.spec.bs`

**Interfaces:**
- Consumes: `Room.id`, `Room.properties`, `RoomLevelObject` (Tasks 1-2).
- Produces on `BGE.RoomLevel`: fields `unitsPerMetre as float = 1.0`, `textures as roAssociativeArray`, `properties as roAssociativeArray`, `objects as BGE.RoomLevelObject[]`; methods `findRoomNamed(name as string) as integer`, `findRoomById(id as integer) as integer`, `getRoomName(r as integer) as string`, `getRoomId(r as integer) as integer`, `getRoomProperties(r as integer) as roAssociativeArray`, `getRoomCentre(r as integer) as BGE.Math.Vector`, `getObjects(objectType = "" as string) as BGE.RoomLevelObject[]`.

- [ ] **Step 1: Write the failing tests**

Create `RoomLevelLookups.spec.bs`:

```brighterscript
import "RoomLevel.bs"
import "../../../math/vector.bs"

namespace tests

  @suite("BGE.RoomLevel lookups")
  class RoomLevelLookupsTests extends rooibos.BaseTestSuite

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

    private function level() as BGE.RoomLevel
      a = m.square(0, 0, 100, 0)
      a.name = "hall"
      a.id = 10
      a.properties = {space: false}
      b = m.square(100, 0, 100, 20)
      b.id = 3
      return new BGE.RoomLevel([a, b])
    end function

    @it("finds rooms by name and id")
    function _()
      level = m.level()
      m.assertEqual(level.findRoomNamed("hall"), 0)
      m.assertEqual(level.findRoomNamed("cellar"), -1)
      m.assertEqual(level.findRoomById(3), 1)
      m.assertEqual(level.findRoomById(99), -1)
    end function

    @it("gives a room's name, id and properties, or blanks")
    function _()
      level = m.level()
      m.assertEqual(level.getRoomName(0), "hall")
      m.assertEqual(level.getRoomName(1), "")
      m.assertEqual(level.getRoomId(0), 10)
      m.assertFalse(level.getRoomProperties(0).space)
      m.assertEqual(level.getRoomProperties(1).count(), 0)
    end function

    @it("gives -1 for the id of a room made without one")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 100, 0)])
      m.assertEqual(level.getRoomId(0), -1)
      m.assertEqual(level.findRoomById(0), -1)
    end function

    @it("gives a room's plan centre at its floor")
    function _()
      centre = m.level().getRoomCentre(1)
      m.assertEqual(centre.x, 150.0)
      m.assertEqual(centre.y, 20.0)
      m.assertEqual(centre.z, -50.0)
    end function

    @it("lists objects, all or of one type")
    function _()
      level = m.level()
      level.objects = [
        {id: 0, type: "spawn", name: "a", position: BGE.Math.VectorOps.create(0, 0, 0), heading: 0, room: -1, properties: {}},
        {id: 1, type: "light", name: "", position: BGE.Math.VectorOps.create(0, 0, 0), heading: 0, room: -1, properties: {}},
        {id: 2, type: "spawn", name: "b", position: BGE.Math.VectorOps.create(0, 0, 0), heading: 0, room: -1, properties: {}}
      ] as BGE.RoomLevelObject[]
      m.assertEqual(level.getObjects().count(), 3)
      spawns = level.getObjects("spawn")
      m.assertEqual(spawns.count(), 2)
      m.assertEqual(spawns[1].name, "b")
      m.assertEqual(level.getObjects("drone").count(), 0)
    end function

    @it("starts with no level data")
    function _()
      level = m.level()
      m.assertEqual(level.unitsPerMetre, 1.0)
      m.assertEqual(level.textures.count(), 0)
      m.assertEqual(level.properties.count(), 0)
      m.assertEqual(level.objects.count(), 0)
    end function

  end class

end namespace
```

- [ ] **Step 2: Run to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: build error: `findRoomNamed` is not a member of `BGE.RoomLevel`.

- [ ] **Step 3: Add the fields**

In `class RoomLevel`, after the `wallTextureFit` field:

```brighterscript
    ' Level data, set by BGE.RoomLevels.fromData() (left empty for levels built from rooms in code)
    ' World units per metre in the level file
    unitsPerMetre as float = 1.0
    ' Texture name to roRegion
    textures as roAssociativeArray = {}
    ' The level file's own `properties`
    properties as roAssociativeArray = {}
    ' The level file's objects, positions in world units
    objects = [] as BGE.RoomLevelObject[]

    ' Room id (as a string) to index
    private roomById as roAssociativeArray = {}
```

In `sub new(...)`, before `m.build()`, add:

```brighterscript
      for i = 0 to rooms.count() - 1
        if invalid <> rooms[i].id
          m.roomById[rooms[i].id.toStr()] = i
        end if
      end for
```

- [ ] **Step 4: Add the lookups**

After `getCeiling()` in `class RoomLevel`:

```brighterscript
    ' The room with this name, or -1 (the first, if several share it).
    '
    ' @param {string} name
    ' @return {integer} room index or -1
    function findRoomNamed(name as string) as integer
      for i = 0 to m.rooms.count() - 1
        roomName = m.rooms[i].name
        if invalid <> roomName
          if roomName = name
            return i
          end if
        end if
      end for
      return -1
    end function

    ' The room with this id (see BGE.Room.id), or -1.
    '
    ' @param {integer} id
    ' @return {integer} room index or -1
    function findRoomById(id as integer) as integer
      index = m.roomById[id.toStr()]
      if invalid = index
        return -1
      end if
      return index
    end function

    ' @param {integer} r room index
    ' @return {string} its name, or "" if it has none
    function getRoomName(r as integer) as string
      name = m.rooms[r].name
      if invalid = name
        return ""
      end if
      return name
    end function

    ' @param {integer} r room index
    ' @return {integer} its id, or -1 if it has none
    function getRoomId(r as integer) as integer
      id = m.rooms[r].id
      if invalid = id
        return -1
      end if
      return id
    end function

    ' @param {integer} r room index
    ' @return {roAssociativeArray} its `properties` from the level file, or an empty one
    function getRoomProperties(r as integer) as roAssociativeArray
      properties = m.rooms[r].properties
      if invalid = properties
        return {}
      end if
      return properties
    end function

    ' The middle of a room's outline, at its floor.
    '
    ' @param {integer} r room index
    ' @return {BGE.Math.Vector}
    function getRoomCentre(r as integer) as BGE.Math.Vector
      return BGE.Math.VectorOps.create(m.roomCentreX[r], m.roomFloor[r], m.roomCentreZ[r])
    end function

    ' The level file's objects, all or of one type.
    '
    ' @param {string} [objectType=""] e.g. "spawn"; "" for every object
    ' @return {BGE.RoomLevelObject[]}
    function getObjects(objectType = "" as string) as BGE.RoomLevelObject[]
      if objectType = ""
        return m.objects
      end if
      found = [] as BGE.RoomLevelObject[]
      for each obj in m.objects
        if obj.type = objectType
          found.push(obj)
        end if
      end for
      return found
    end function
```

Update the class doc comment's last paragraph to: `Built once (new()); the room queries are for game code: findRoom(), getFloor(), getCeiling(), findRoomNamed(), findRoomById(), getRoomName(), getRoomProperties(), getRoomCentre(), getObjects(). A level loaded from a file (BGE.RoomLevels) also has its unitsPerMetre, textures, properties and objects.`

- [ ] **Step 5: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS (and the existing `BGE.RoomLevel` tests still pass).

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelLookups.spec.bs
git commit -m "Room levels: level data and room lookups on RoomLevel (#976)"
```

---

### Task 4: Spawn, light and exit objects

**Files:**
- Create: `src/source/engine/sceneFlow/RoomsExitArea.bs`
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs` (imports; three methods after `getObjects`)
- Test: `src/source/engine/sceneFlow/RoomsExitArea.spec.bs`, `src/source/engine/renderer/rooms/RoomLevelLookups.spec.bs` (extend)

**Interfaces:**
- Consumes: `RoomLevel.objects`, `unitsPerMetre`, `findRoom` (Task 3); `BGE.SpawnPoints` (`add(id, position, heading)`), `BGE.PointLight(position, range, color, intensity)`, `BGE.AmbientLight(color, intensity)`, `BGE.ExitArea`.
- Produces: `class BGE.RoomsExitArea extends BGE.ExitArea { level as BGE.RoomLevel, room as integer, name as string, properties as roAssociativeArray; sub new(level as BGE.RoomLevel, room as integer, name = "" as string, properties = {} as roAssociativeArray); override function contains(position as BGE.Math.Vector) as boolean }`; on `RoomLevel`: `getSpawnPoints() as BGE.SpawnPoints`, `getLights() as BGE.Light[]`, `getExitAreas() as BGE.RoomsExitArea[]`.
- Object properties: `light`: `color` ("RRGGBB" hex string, default "FFFFFF"), `range` (metres, default 0 = no falloff), `intensity` (default 1). `ambient`: `color`, `intensity` (default 0.25). A spawn's id is its `name`, or its `id` as a string when it has no name.

- [ ] **Step 1: Write the failing tests**

Create `src/source/engine/sceneFlow/RoomsExitArea.spec.bs`:

```brighterscript
import "RoomsExitArea.bs"
import "../renderer/rooms/RoomLevel.bs"
import "../../math/vector.bs"

namespace tests

  @suite("BGE.RoomsExitArea")
  class RoomsExitAreaTests extends rooibos.BaseTestSuite

    private function square(x as float, z as float, floor as float) as BGE.Room
      return {
        outline: [
          BGE.Math.VectorOps.create(x, 0, z)
          BGE.Math.VectorOps.create(x + 100, 0, z)
          BGE.Math.VectorOps.create(x + 100, 0, z - 100)
          BGE.Math.VectorOps.create(x, 0, z - 100)
        ],
        floor: floor,
        ceiling: floor + 100
      }
    end function

    @it("holds positions in its room only")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 0), m.square(100, 0, 0)])
      area = new BGE.RoomsExitArea(level, 1, "lift", {scene: "next"})
      m.assertTrue(area.contains(BGE.Math.VectorOps.create(150, 0, -50)))
      m.assertFalse(area.contains(BGE.Math.VectorOps.create(50, 0, -50)))
      m.assertFalse(area.contains(BGE.Math.VectorOps.create(500, 0, -50)))
      m.assertEqual(area.name, "lift")
      m.assertEqual(area.properties.scene, "next")
    end function

    @it("tells rooms over rooms apart by height")
    function _()
      level = new BGE.RoomLevel([m.square(0, 0, 0), m.square(0, 0, 200)])
      upstairs = new BGE.RoomsExitArea(level, 1)
      m.assertTrue(upstairs.contains(BGE.Math.VectorOps.create(50, 210, -50)))
      m.assertFalse(upstairs.contains(BGE.Math.VectorOps.create(50, 10, -50)))
    end function

  end class

end namespace
```

Add to `RoomLevelLookupsTests` in `RoomLevelLookups.spec.bs`:

```brighterscript
    private function withObjects() as BGE.RoomLevel
      level = m.level()
      level.unitsPerMetre = 32
      level.objects = [
        {id: 0, type: "spawn", name: "gate", position: BGE.Math.VectorOps.create(10, 0, -20), heading: 1.5, room: -1, properties: {}},
        {id: 7, type: "spawn", name: "", position: BGE.Math.VectorOps.create(1, 2, 3), heading: 0, room: -1, properties: {}},
        {id: 1, type: "light", name: "", position: BGE.Math.VectorOps.create(5, 64, -5), heading: 0, room: -1, properties: {color: "FF8000", range: 6, intensity: 0.5}},
        {id: 2, type: "light", name: "", position: BGE.Math.VectorOps.create(0, 0, 0), heading: 0, room: -1, properties: {}},
        {id: 3, type: "ambient", name: "", position: BGE.Math.VectorOps.create(0, 0, 0), heading: 0, room: -1, properties: {color: "202040"}},
        {id: 4, type: "exit", name: "out", position: BGE.Math.VectorOps.create(0, 0, 0), heading: 0, room: 1, properties: {scene: "next"}}
      ] as BGE.RoomLevelObject[]
      return level
    end function

    @it("makes spawn points from spawn objects, by name or id")
    function _()
      spawns = m.withObjects().getSpawnPoints()
      gate = spawns.get("gate")
      m.assertEqual(gate.position.x, 10.0)
      m.assertEqual(gate.position.z, -20.0)
      m.assertEqual(gate.heading, 1.5)
      m.assertNotInvalid(spawns.get("7"))
    end function

    @it("makes lights, scaling range by unitsPerMetre")
    function _()
      lights = m.withObjects().getLights()
      m.assertEqual(lights.count(), 3)
      point = lights[0] as BGE.PointLight
      m.assertEqual(point.type, BGE.LightType.point)
      m.assertEqual(point.color, &hFF8000)
      m.assertEqual(point.range, 192.0)
      m.assertEqual(point.intensity, 0.5)
      m.assertEqual(point.position.y, 64.0)
      plain = lights[1] as BGE.PointLight
      m.assertEqual(plain.color, &hFFFFFF)
      m.assertEqual(plain.range, 0.0)
      m.assertEqual(plain.intensity, 1.0)
      ambient = lights[2]
      m.assertEqual(ambient.type, BGE.LightType.ambient)
      m.assertEqual(ambient.color, &h202040)
      m.assertEqual(ambient.intensity, 0.25)
    end function

    @it("makes exit areas for exit objects")
    function _()
      exits = m.withObjects().getExitAreas()
      m.assertEqual(exits.count(), 1)
      m.assertEqual(exits[0].room, 1)
      m.assertEqual(exits[0].name, "out")
      m.assertEqual(exits[0].properties.scene, "next")
      m.assertTrue(exits[0].contains(BGE.Math.VectorOps.create(150, 25, -50)))
    end function
```

(Check `SpawnPoints` has `get(id)`: `grep -n "function get" src/source/engine/sceneFlow/SpawnPoints.bs`. It's used by the existing SpawnPoints spec as `spawns.get("door")`.)

- [ ] **Step 2: Run to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci` and `TEST_SHARDS=engine npm run test:ci`
Expected: build errors: `RoomsExitArea.bs` not found; `getSpawnPoints` not a member.

- [ ] **Step 3: Write `RoomsExitArea`**

Create `src/source/engine/sceneFlow/RoomsExitArea.bs`:

```brighterscript
import "ExitArea.bs"
import "../renderer/rooms/RoomLevel.bs"
import "../../math/vector.bs"

namespace BGE

  ' A scene exit that is one room of a BGE.RoomLevel: a position is inside when the level's
  ' findRoom() puts it in that room (so rooms over rooms are told apart by height). A level
  ' file's `exit` objects become these (BGE.RoomLevel.getExitAreas()).
  '
  ' @example
  ' for each area in level.getExitAreas()
  '   m.exits.add(area, area.properties.scene)
  ' end for
  class RoomsExitArea extends ExitArea

    level as BGE.RoomLevel
    ' The room's index
    room as integer = -1
    ' The exit object's name ("" for none)
    name as string = ""
    ' The exit object's properties
    properties as roAssociativeArray = {}

    ' @param {BGE.RoomLevel} level
    ' @param {integer} room the room's index
    ' @param {string} [name=""]
    ' @param {roAssociativeArray} [properties={}]
    sub new(level as BGE.RoomLevel, room as integer, name = "" as string, properties = {} as roAssociativeArray)
      super()
      m.level = level
      m.room = room
      m.name = name
      m.properties = properties
    end sub

    override function contains(position as BGE.Math.Vector) as boolean
      z = position.z
      if invalid = z
        z = 0.0
      end if
      return m.level.findRoom(position.x, position.y, z, m.room) = m.room
    end function

  end class

end namespace
```

(If `ExitArea` has no `sub new()`, `super()` is still valid in BrighterScript for a base class without a constructor; keep it.)

- [ ] **Step 4: Add the getters to `RoomLevel`**

At the top of `RoomLevel.bs`, add imports:

```brighterscript
import "../lighting/Light.bs"
import "../../sceneFlow/SpawnPoints.bs"
import "../../sceneFlow/RoomsExitArea.bs"
```

(`RoomsExitArea.bs` imports `RoomLevel.bs` back. BrighterScript resolves import cycles; if `npm run validate:build` reports a problem with the cycle, type `RoomsExitArea.level` as `object` with the inline comment `' as object: RoomLevel.bs imports this file`, and drop the `RoomLevel.bs` import from `RoomsExitArea.bs`.)

After `getObjects()`:

```brighterscript
    ' The level file's `spawn` objects as spawn points, each named by its object's name (or id
    ' when it has none), so scene args like `{spawn: "gate"}` pick one.
    '
    ' @return {BGE.SpawnPoints}
    function getSpawnPoints() as BGE.SpawnPoints
      spawns = new BGE.SpawnPoints()
      for each obj in m.getObjects("spawn")
        id = obj.name
        if id = ""
          id = obj.id.toStr()
        end if
        position = BGE.Math.VectorOps.create(obj.position.x, obj.position.y, obj.position.z)
        spawns.add(id, position, obj.heading)
      end for
      return spawns
    end function

    ' The level file's `light` objects as BGE.PointLight (properties `color` "RRGGBB", `range`
    ' in metres, `intensity`) and `ambient` objects as BGE.AmbientLight (`color`, `intensity`),
    ' in the file's order.
    '
    ' @return {BGE.Light[]}
    function getLights() as BGE.Light[]
      lights = [] as BGE.Light[]
      for each obj in m.objects
        if obj.type = "light"
          props = obj.properties
          range = 0.0
          if BGE.RoomLevelValues.isNumberValue(props.range)
            range = props.range * m.unitsPerMetre
          end if
          intensity = 1.0
          if BGE.RoomLevelValues.isNumberValue(props.intensity)
            intensity = props.intensity
          end if
          position = BGE.Math.VectorOps.create(obj.position.x, obj.position.y, obj.position.z)
          lights.push(new BGE.PointLight(position, range, BGE.RoomLevelValues.hexColor(props.color), intensity))
        else if obj.type = "ambient"
          props = obj.properties
          intensity = 0.25
          if BGE.RoomLevelValues.isNumberValue(props.intensity)
            intensity = props.intensity
          end if
          lights.push(new BGE.AmbientLight(BGE.RoomLevelValues.hexColor(props.color), intensity))
        end if
      end for
      return lights
    end function

    ' The level file's `exit` objects as exit areas for BGE.SceneExits. An exit object names its
    ' room (`"room": "lift"`); its properties (e.g. the scene to go to) are on the area.
    '
    ' @return {BGE.RoomsExitArea[]}
    function getExitAreas() as BGE.RoomsExitArea[]
      areas = [] as BGE.RoomsExitArea[]
      for each obj in m.getObjects("exit")
        if obj.room >= 0
          areas.push(new BGE.RoomsExitArea(m, obj.room, obj.name, obj.properties))
        end if
      end for
      return areas
    end function
```

The getters use two small helpers. A namespace can't share the class's name, so add them at the end of `RoomLevel.bs`, after `end namespace`, in their own namespace:

```brighterscript
namespace BGE.RoomLevelValues

  ' True for an integer, float or double (boxed or not).
  function isNumberValue(value as dynamic) as boolean
    t = type(value)
    return t = "Integer" or t = "roInt" or t = "Float" or t = "roFloat" or t = "Double" or t = "roDouble" or t = "LongInteger" or t = "roLongInteger"
  end function

  ' An "RRGGBB" hex string as an RGB integer; white for anything else.
  function hexColor(value as dynamic) as integer
    if type(value) = "String" or type(value) = "roString"
      if len(value) = 6
        return val(value, 16)
      end if
    end if
    return &hFFFFFF
  end function

end namespace
```

- [ ] **Step 5: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci` and `TEST_SHARDS=engine npm run test:ci`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/source/engine/sceneFlow/RoomsExitArea.bs src/source/engine/sceneFlow/RoomsExitArea.spec.bs src/source/engine/renderer/rooms/RoomLevel.bs src/source/engine/renderer/rooms/RoomLevelLookups.spec.bs
git commit -m "Room levels: spawn, light and exit objects (#976)"
```

---

### Task 5: `BGE.RoomLevels.fromData` and `fromFile`

**Files:**
- Create: `src/source/engine/renderer/rooms/RoomLevels.bs`
- Test: `src/source/engine/renderer/rooms/RoomLevels.spec.bs`

**Interfaces:**
- Consumes: `BGE.roomsFromData` (+ ids, Task 1), `BGE.RoomLevelData.objectsFromData` (Task 2), `RoomLevel` fields (Task 3), `BGE.Urls.parentFolder`, `BGE.Urls.joinPath`, `BGE.Debug.logMessage`.
- Produces:
  - `interface BGE.RoomLevelLoadOptions extends roAssociativeArray { optional wallTextureFit as BGE.WallTextureFitOptions; optional textures as roAssociativeArray; optional source as string }`
  - `BGE.RoomLevels.fromData(data as dynamic, options = {} as BGE.RoomLevelLoadOptions, errors = invalid as dynamic) as BGE.RoomLevel` (invalid on error)
  - `BGE.RoomLevels.fromFile(path as string, options = {} as BGE.RoomLevelLoadOptions, errors = invalid as dynamic) as BGE.RoomLevel` (invalid on error)
  - `BGE.RoomLevels.texturePaths(data as dynamic, baseDir as string, errors as string[]) as roAssociativeArray` (name → resolved path; used by Task 7)

- [ ] **Step 1: Write the failing tests**

Create `RoomLevels.spec.bs`:

```brighterscript
import "RoomLevels.bs"
import "RoomLevel.bs"

namespace tests

  @suite("BGE.RoomLevels")
  class RoomLevelsTests extends rooibos.BaseTestSuite

    private function levelData() as roAssociativeArray
      return {
        format: "bge-rooms",
        version: 1,
        unitsPerMetre: 32,
        textures: {stone: "art/stone.png"},
        defaults: {wallTexture: "stone"},
        properties: {title: "Hall"},
        rooms: [
          {id: 1, name: "hall", outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3, properties: {zone: "a"}},
          {id: 2, name: "lift", outline: [[4, 0], [6, 0], [6, -4], [4, -4]], floor: 0, ceiling: 3}
        ],
        objects: [
          {id: 1, type: "spawn", name: "start", x: 1, y: 0, z: -1},
          {id: 2, type: "exit", room: "lift"}
        ],
        editor: {grid: 0.1}
      }
    end function

    private function writeLevelFiles(data as roAssociativeArray)
      fs = CreateObject("roFileSystem")
      fs.CreateDirectory("tmp:/bge_rooms")
      fs.CreateDirectory("tmp:/bge_rooms/art")
      bitmap = CreateObject("roBitmap", {width: 8, height: 8, AlphaEnable: true})
      bitmap.GetPng(0, 0, 8, 8).WriteFile("tmp:/bge_rooms/art/stone.png")
      WriteAsciiFile("tmp:/bge_rooms/hall.rooms.json", FormatJson(data))
    end sub

    @describe("fromData")

    @it("builds the level with its data")
    function _()
      level = BGE.RoomLevels.fromData(m.levelData(), {textures: {stone: CreateObject("roRegion", CreateObject("roBitmap", {width: 8, height: 8}), 0, 0, 8, 8)}})
      m.assertNotInvalid(level)
      m.assertEqual(level.rooms.count(), 2)
      m.assertEqual(level.unitsPerMetre, 32.0)
      m.assertEqual(level.properties.title, "Hall")
      m.assertEqual(level.findRoomNamed("lift"), 1)
      m.assertEqual(level.getRoomProperties(0).zone, "a")
      m.assertEqual(level.objects.count(), 2)
      m.assertEqual(level.objects[0].position.x, 32.0)
      m.assertEqual(level.objects[1].room, 1)
      m.assertNotInvalid(level.textures.stone)
    end function

    @it("accepts files with no header as version 1")
    function _()
      data = m.levelData()
      data.Delete("format")
      data.Delete("version")
      m.assertNotInvalid(BGE.RoomLevels.fromData(data))
    end function

    @it("rejects another format and a newer version")
    function _()
      data = m.levelData()
      data.format = "tiled"
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromData(data, {}, errors))
      m.assertTrue(errors[0].Instr("format") >= 0)
      data = m.levelData()
      data.version = 2
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromData(data, {}, errors))
      m.assertTrue(errors[0].Instr("version") >= 0)
    end function

    @it("reports every room problem, then stops before objects")
    function _()
      data = m.levelData()
      data.rooms[0].wallTexture = "brick"
      data.rooms[1].ceiling = -1
      data.objects[1].room = "cellar"
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromData(data, {}, errors))
      m.assertEqual(errors.count(), 2)
      m.assertTrue(errors[0].Instr("brick") >= 0)
      m.assertTrue(errors[1].Instr("ceiling") >= 0)
    end function

    @it("reports every object problem")
    function _()
      data = m.levelData()
      data.objects[0].x = "far"
      data.objects[1].room = "cellar"
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromData(data, {}, errors))
      m.assertEqual(errors.count(), 2)
    end function

    @it("reports textures that aren't name to path")
    function _()
      data = m.levelData()
      data.textures = {stone: 3}
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromData(data, {}, errors))
      m.assertTrue(errors[0].Instr("stone") >= 0)
    end function

    @describe("fromFile")

    @it("loads the file and its textures relative to it")
    function _()
      m.writeLevelFiles(m.levelData())
      level = BGE.RoomLevels.fromFile("tmp:/bge_rooms/hall.rooms.json")
      m.assertNotInvalid(level)
      m.assertEqual(level.textures.stone.GetWidth(), 8)
      m.assertEqual(level.getSpawnPoints().get("start").position.z, -32.0)
    end function

    @it("names a missing texture file")
    function _()
      m.writeLevelFiles(m.levelData())
      CreateObject("roFileSystem").Delete("tmp:/bge_rooms/art/stone.png")
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromFile("tmp:/bge_rooms/hall.rooms.json", {}, errors))
      m.assertTrue(errors[0].Instr("tmp:/bge_rooms/art/stone.png") >= 0)
    end function

    @it("reports a missing or unparseable file")
    function _()
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromFile("tmp:/bge_rooms/none.rooms.json", {}, errors))
      m.assertEqual(errors.count(), 1)
      WriteAsciiFile("tmp:/bge_rooms/bad.rooms.json", "{rooms:")
      errors = [] as string[]
      m.assertInvalid(BGE.RoomLevels.fromFile("tmp:/bge_rooms/bad.rooms.json", {}, errors))
      m.assertEqual(errors.count(), 1)
    end function

  end class

end namespace
```

- [ ] **Step 2: Run to see them fail**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: build error: `RoomLevels.bs` not found.

- [ ] **Step 3: Write `RoomLevels.bs`**

```brighterscript
import "RoomLevel.bs"
import "RoomLevelData.bs"
import "RoomLevelObjects.bs"
import "../../debug/Log.bs"
import "../../../utils/urls.bs"

' Its own file (not RoomLevel.bs): functions returning a class from the same file trip the bsc
' self-reference bug.
namespace BGE

  ' Options for BGE.RoomLevels.fromData() and fromFile().
  interface RoomLevelLoadOptions extends roAssociativeArray
    ' How wall textures fit unless a room says otherwise (see BGE.RoomLevel.wallTextureFit)
    optional wallTextureFit as BGE.WallTextureFitOptions
    ' Texture name to roRegion, already loaded (fromData doesn't load images; fromFile sets this)
    optional textures as roAssociativeArray
    ' Names the level in error messages, e.g. its path
    optional source as string
  end interface

end namespace

' Loading room levels (`*.rooms.json`, see docs/room-levels.md), like BGE.VoxelMaps and
' BGE.Tiled: from parsed data, or a local file with its textures. To load behind a loading
' screen or from a URL, use AssetLoader.loadRoomLevel().
namespace BGE.RoomLevels

  const FORMAT = "bge-rooms"
  const VERSION = 1

  ' Builds a level from a parsed level file: rooms (BGE.roomsFromData()), objects, properties,
  ' unitsPerMetre and the textures passed in options.
  '
  ' @param {dynamic} data the ParseJson() result
  ' @param {BGE.RoomLevelLoadOptions} [options={}]
  ' @param {dynamic} [errors] a string[] that receives one message per problem
  ' @return {BGE.RoomLevel} the level, or invalid (each problem printed)
  function fromData(data as dynamic, options = {} as BGE.RoomLevelLoadOptions, errors = invalid as dynamic) as BGE.RoomLevel
    if invalid = errors
      errors = [] as string[]
    end if
    errorCount = errors.count()
    if type(data) = "roAssociativeArray"
      BGE.RoomLevels.checkHeader(data, errors)
      BGE.RoomLevels.checkTextureNames(data, errors)
    end if
    if errors.count() > errorCount
      return BGE.RoomLevels.fail(options, errors, errorCount)
    end if
    textureNames = {}
    if type(data) = "roAssociativeArray" and type(data.textures) = "roAssociativeArray"
      textureNames = data.textures
    end if
    rooms = BGE.roomsFromData(data, errors, textureNames)
    if errors.count() > errorCount
      ' objects name rooms: with none built, every room reference would be reported too
      return BGE.RoomLevels.fail(options, errors, errorCount)
    end if
    scale = 1.0
    if type(data) = "roAssociativeArray" and BGE.RoomLevelData.isNumber(data.unitsPerMetre)
      scale = data.unitsPerMetre
    end if
    objects = BGE.RoomLevelData.objectsFromData(data, scale, rooms, errors)
    if errors.count() > errorCount
      return BGE.RoomLevels.fail(options, errors, errorCount)
    end if
    fit = options.wallTextureFit
    if invalid = fit
      fit = {} as BGE.WallTextureFitOptions
    end if
    level = new BGE.RoomLevel(rooms, fit)
    level.unitsPerMetre = scale
    level.objects = objects
    if type(data.properties) = "roAssociativeArray"
      level.properties = data.properties
    end if
    if invalid <> options.textures
      level.textures = options.textures
    end if
    return level
  end function

  ' Reads a local level file and loads its textures (paths relative to the file), then builds
  ' the level as fromData() does.
  '
  ' @param {string} path e.g. "pkg:/levels/reactor.rooms.json"
  ' @param {BGE.RoomLevelLoadOptions} [options={}]
  ' @param {dynamic} [errors] a string[] that receives one message per problem
  ' @return {BGE.RoomLevel} the level, or invalid (each problem printed)
  function fromFile(path as string, options = {} as BGE.RoomLevelLoadOptions, errors = invalid as dynamic) as BGE.RoomLevel
    if invalid = errors
      errors = [] as string[]
    end if
    errorCount = errors.count()
    fileOptions = {} as BGE.RoomLevelLoadOptions
    fileOptions.Append(options)
    if invalid = fileOptions.source
      fileOptions.source = path
    end if
    text = ""
    if CreateObject("roFileSystem").Exists(path)
      text = ReadAsciiFile(path)
    end if
    if text = ""
      errors.push("is missing or empty")
      return BGE.RoomLevels.fail(fileOptions, errors, errorCount)
    end if
    data = ParseJson(text)
    if type(data) <> "roAssociativeArray"
      errors.push("isn't a JSON object")
      return BGE.RoomLevels.fail(fileOptions, errors, errorCount)
    end if
    paths = BGE.RoomLevels.texturePaths(data, BGE.Urls.parentFolder(path), errors)
    regions = {}
    for each name in paths
      bitmap = CreateObject("roBitmap", paths[name])
      if invalid = bitmap
        errors.push("texture " + name + ": can't load " + paths[name])
      else
        regions[name] = CreateObject("roRegion", bitmap, 0, 0, bitmap.GetWidth(), bitmap.GetHeight())
      end if
    end for
    if errors.count() > errorCount
      return BGE.RoomLevels.fail(fileOptions, errors, errorCount)
    end if
    fileOptions.textures = regions
    return BGE.RoomLevels.fromData(data, fileOptions, errors)
  end function

  ' Each texture's path resolved against the level file's folder (name to path). A malformed
  ' textures entry adds an error.
  '
  ' @param {dynamic} data the parsed level file
  ' @param {string} baseDir the level file's folder (BGE.Urls.parentFolder())
  ' @param {string[]} errors
  ' @return {roAssociativeArray}
  function texturePaths(data as dynamic, baseDir as string, errors as string[]) as roAssociativeArray
    paths = {}
    if type(data) <> "roAssociativeArray" or invalid = data.textures
      return paths
    end if
    if type(data.textures) <> "roAssociativeArray"
      errors.push("textures must be an object of name to image path")
      return paths
    end if
    for each name in data.textures
      file = data.textures[name]
      if BGE.RoomLevelData.isString(file) and file <> ""
        paths[name] = BGE.Urls.joinPath(baseDir, file)
      end if
    end for
    return paths
  end function

  ' Adds an error unless `format` is missing or "bge-rooms" and `version` is missing or at most 1.
  sub checkHeader(data as roAssociativeArray, errors as string[])
    if data.doesExist("format")
      if not BGE.RoomLevelData.isString(data.format) or data.format <> BGE.RoomLevels.FORMAT
        errors.push("format must be """ + BGE.RoomLevels.FORMAT + """")
      end if
    end if
    if data.doesExist("version")
      if not BGE.RoomLevelData.isNumber(data.version) or data.version > BGE.RoomLevels.VERSION
        errors.push("version " + FormatJson(data.version) + " is newer than this engine reads (" + BGE.RoomLevels.VERSION.toStr() + ")")
      end if
    end if
  end sub

  ' Adds an error per texture entry that isn't a name to a non-empty path.
  sub checkTextureNames(data as roAssociativeArray, errors as string[])
    if invalid = data.textures
      return
    end if
    if type(data.textures) <> "roAssociativeArray"
      errors.push("textures must be an object of name to image path")
      return
    end if
    for each name in data.textures
      file = data.textures[name]
      if not BGE.RoomLevelData.isString(file) or file = ""
        errors.push("texture " + name + ": needs an image path")
      end if
    end for
  end sub

  ' Prints the errors added since errorCount, naming the level, and returns invalid.
  function fail(options as BGE.RoomLevelLoadOptions, errors as string[], errorCount as integer) as dynamic
    source = options.source
    if invalid = source
      source = "room level"
    end if
    for i = errorCount to errors.count() - 1
      BGE.Debug.logMessage("[BGE.RoomLevels] " + source + ": " + errors[i], BGE.Debug.LogLevel.error)
    end for
    return invalid
  end function

end namespace
```

- [ ] **Step 4: Run the tests**

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS. If bsc rejects `const` inside a namespace that also has functions, replace the two consts with literal `"bge-rooms"` / `1` and a comment.

- [ ] **Step 5: Commit**

```bash
git add src/source/engine/renderer/rooms/RoomLevels.bs src/source/engine/renderer/rooms/RoomLevels.spec.bs
git commit -m "Room levels: BGE.RoomLevels.fromData and fromFile (#976)"
```

---

### Task 6: `DrawableRoomLevel` shares a loaded level

**Files:**
- Modify: `src/source/engine/drawables/DrawableRoomLevel.bs` (`new()`, new `setLevel()`)
- Test: `src/source/engine/drawables/DrawableRoomLevel.spec.bs`

**Interfaces:**
- Consumes: `BGE.RoomLevel`.
- Produces: `DrawableRoomLevel` args field `level` (a `BGE.RoomLevel` to share); `sub setLevel(level as BGE.RoomLevel)`.

- [ ] **Step 1: Write the failing test**

Create `src/source/engine/drawables/DrawableRoomLevel.spec.bs`:

```brighterscript
import "DrawableRoomLevel.bs"
import "../renderer/rooms/RoomLevel.bs"
import "../../math/vector.bs"

namespace tests

  @suite("BGE.DrawableRoomLevel")
  class DrawableRoomLevelTests extends rooibos.BaseTestSuite

    private function square() as BGE.Room
      return {
        outline: [
          BGE.Math.VectorOps.create(0, 0, 0)
          BGE.Math.VectorOps.create(100, 0, 0)
          BGE.Math.VectorOps.create(100, 0, -100)
          BGE.Math.VectorOps.create(0, 0, -100)
        ],
        floor: 0,
        ceiling: 100
      }
    end function

    @it("shares a level passed in args instead of building one")
    function _()
      level = new BGE.RoomLevel([m.square()])
      level.properties = {marker: 42}
      drawable = new BGE.DrawableRoomLevel(invalid, level.rooms, {}, {level: level})
      m.assertEqual(drawable.level.properties.marker, 42)
      m.assertEqual(drawable.getRoomCount(), 1)
      m.assertEqual(drawable.segments.count(), level.segments.count())
    end function

    @it("builds its own level from rooms alone")
    function _()
      drawable = new BGE.DrawableRoomLevel(invalid, [m.square()], {})
      m.assertEqual(drawable.getRoomCount(), 1)
      m.assertEqual(drawable.level.properties.count(), 0)
    end function

    @it("takes another level with setLevel()")
    function _()
      drawable = new BGE.DrawableRoomLevel(invalid, [m.square()], {})
      other = new BGE.RoomLevel([m.square()])
      other.properties = {marker: 7}
      drawable.setLevel(other)
      m.assertEqual(drawable.level.properties.marker, 7)
    end function

  end class

end namespace
```

- [ ] **Step 2: Run to see it fail**

Run: `TEST_SHARDS=drawables npm run test:ci`
Expected: build error: `setLevel` not a member (and the first test fails: the drawable rebuilt the level, losing `marker`).

- [ ] **Step 3: Implement**

In `DrawableRoomLevel.bs` `new()`, replace `      m.setRooms(rooms)` with:

```brighterscript
      if invalid <> args.level
        m.setLevel(args.level)
      else
        m.setRooms(rooms)
      end if
```

After `setRooms()`:

```brighterscript
    ' Draws an already built level (e.g. one from BGE.RoomLevels or game.getRoomLevel()), sharing
    ' it rather than joining the rooms again. Its own wallTextureFit is used.
    '
    ' @param {BGE.RoomLevel} level
    sub setLevel(level as BGE.RoomLevel)
      m.level = level
      m.segments = level.segments
      m.bsp = level.parts
      m.invalidateGeometry()
    end sub
```

Update the `new()` doc: `' @param {object} [args={}] Drawable fields, e.g. `{isShaded: true}`; `level` shares a built BGE.RoomLevel (rooms are then ignored)`.

- [ ] **Step 4: Run the tests**

Run: `TEST_SHARDS=drawables npm run test:ci` and `TEST_SHARDS=renderer npm run test:ci` (RendererRoomLevel uses the drawable).
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/source/engine/drawables/DrawableRoomLevel.bs src/source/engine/drawables/DrawableRoomLevel.spec.bs
git commit -m "DrawableRoomLevel: share a loaded RoomLevel (#976)"
```

---

### Task 7: `loader.loadRoomLevel` and the game's loaded levels

**Files:**
- Create: `src/source/engine/loading/RoomLevelLoadTask.bs`
- Modify: `src/source/engine/loading/AssetLoader.bs` (import; `loadRoomLevel()` after `loadTiledMap()`)
- Modify: `src/source/engine/Game.bs` (import; `private roomLevels`, `private roomLevelBitmaps`; three methods after `unloadTiledMap()`)
- Test: `src/source/engine/loading/AssetLoaderRoomLevels.spec.bs`

**Interfaces:**
- Consumes: `BGE.RoomLevels.fromData`, `BGE.RoomLevels.texturePaths` (Task 5); `BGE.FileLoadTask` (`loadFile(budgetMs) as boolean`, `m.path`, `m.source`, `m.error`, `waitingForNextFrame`, `isDownloadedFileBad()`, `abort()`, `getFileProgress()`); `BGE.BitmapLoadTask(game, bitmapName, path)` with `.download`, `.step(ms)`, `.error`; `AssetLoader.getDownloadTask(url, options)`, `attachDownload`, `addTask`.
- Produces: `BGE.getRoomLevelBitmapName(levelName as string, imagePath as string) as string` (`"rooms:" + levelName + ":" + imagePath`); `AssetLoader.loadRoomLevel(levelName as string, pathOrUrl as string, options = {} as BGE.DownloadOptions) as BGE.LoadTask`; `Game.addRoomLevel(levelName as string, level as BGE.RoomLevel, bitmapNames as string[])`, `Game.getRoomLevel(levelName as string) as BGE.RoomLevel`, `Game.unloadRoomLevel(levelName as string)`.

- [ ] **Step 1: Write the failing tests**

Create `src/source/engine/loading/AssetLoaderRoomLevels.spec.bs`:

```brighterscript
import "pkg:/source/engine/loading/AssetLoader.bs"
import "pkg:/source/engine/loading/AssetLoaderDownloads.spec.bs"
import "pkg:/source/engine/loading/AssetLoaderSpriteAtlas.spec.bs"
import "pkg:/source/engine/loading/TextureLoader.spec.bs"

namespace tests

  @suite("BGE.AssetLoader room levels")
  class AssetLoaderRoomLevelTests extends rooibos.BaseTestSuite

    game as BGE.Game
    loader as tests.ServedAssetLoader
    textureLoader as tests.FakeTextureLoader

    protected override function beforeEach()
      m.game = new BGE.Game(320, 240)
      m.textureLoader = new tests.FakeTextureLoader()
      m.game.textureLoader = m.textureLoader
      m.loader = new tests.ServedAssetLoader(m.game)
      fs = CreateObject("roFileSystem")
      fs.CreateDirectory("tmp:/bge_rlevel")
      fs.CreateDirectory("tmp:/bge_rlevel/art")
      fs.CreateDirectory("tmp:/bge_rlevel/levels")
      tests.writeAtlasSheet("tmp:/bge_rlevel/art/stone.png", 16, 16)
      WriteAsciiFile("tmp:/bge_rlevel/levels/hall.rooms.json", FormatJson({
        format: "bge-rooms", version: 1, unitsPerMetre: 32,
        textures: {stone: "../art/stone.png"},
        rooms: [{name: "hall", outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3, wallTexture: "stone"}],
        objects: [{type: "spawn", name: "start", x: 1, y: 0, z: -1}]
      }))
    end function

    @describe("loadRoomLevel")

    @it("loads a local level and its textures")
    function _()
      m.loader.loadRoomLevel("hall", "tmp:/bge_rlevel/levels/hall.rooms.json")
      tests.runLoader(m.loader)
      m.assertEqual(0, m.loader.getErrors().count())
      level = m.game.getRoomLevel("hall")
      m.assertNotInvalid(level)
      m.assertEqual(level.findRoomNamed("hall"), 0)
      m.assertEqual(level.textures.stone.GetWidth(), 16)
      m.assertEqual(1, m.textureLoader.requests.count())
    end function

    @it("downloads a URL level and its textures relative to it")
    function _()
      m.loader.files["https://example.com/levels/hall.rooms.json"] = "tmp:/bge_rlevel/levels/hall.rooms.json"
      m.loader.files["https://example.com/art/stone.png"] = "tmp:/bge_rlevel/art/stone.png"
      m.loader.loadRoomLevel("hall", "https://example.com/levels/hall.rooms.json")
      tests.runLoader(m.loader)
      m.assertEqual(0, m.loader.getErrors().count())
      m.assertEqual("https://example.com/art/stone.png", m.loader.requested[1])
      m.assertNotInvalid(m.game.getRoomLevel("hall"))
    end function

    @it("fails, naming the texture, when one is missing")
    function _()
      CreateObject("roFileSystem").Delete("tmp:/bge_rlevel/art/stone.png")
      task = m.loader.loadRoomLevel("hall", "tmp:/bge_rlevel/levels/hall.rooms.json")
      tests.runLoader(m.loader)
      m.assertEqual(1, m.loader.getErrors().count())
      m.assertTrue(task.error.Instr("stone.png") >= 0)
      m.assertInvalid(m.game.getRoomLevel("hall"))
    end function

    @it("fails on a bad level file")
    function _()
      WriteAsciiFile("tmp:/bge_rlevel/levels/hall.rooms.json", FormatJson({rooms: []}))
      task = m.loader.loadRoomLevel("hall", "tmp:/bge_rlevel/levels/hall.rooms.json")
      tests.runLoader(m.loader)
      m.assertEqual(1, m.loader.getErrors().count())
      m.assertInvalid(m.game.getRoomLevel("hall"))
    end function

    @it("unloads the level and its textures")
    function _()
      m.loader.loadRoomLevel("hall", "tmp:/bge_rlevel/levels/hall.rooms.json")
      tests.runLoader(m.loader)
      m.game.unloadRoomLevel("hall")
      m.assertInvalid(m.game.getRoomLevel("hall"))
      m.assertInvalid(m.game.getBitmap(BGE.getRoomLevelBitmapName("hall", "tmp:/bge_rlevel/art/stone.png"), false))
    end function

  end class

end namespace
```

- [ ] **Step 2: Run to see them fail**

Run: `TEST_SHARDS=engine-ui npm run test:ci`
Expected: build error: `loadRoomLevel` not a member of `ServedAssetLoader`.

- [ ] **Step 3: Write the load task**

Create `src/source/engine/loading/RoomLevelLoadTask.bs` (modelled on `TiledMapLoadTask.bs`; read that file first for the `FileLoadTask` contract):

```brighterscript
import "../../utils/urls.bs"
import "../Game.bs"
import "../renderer/rooms/RoomLevels.bs"
import "AssetLoadTasks.bs"
import "DownloadTask.bs"

namespace BGE

  ' The game bitmap name AssetLoader.loadRoomLevel() stores a level's texture under.
  '
  ' @param {string} levelName
  ' @param {string} imagePath the texture's resolved path or URL
  ' @return {string}
  function getRoomLevelBitmapName(levelName as string, imagePath as string) as string
    return "rooms:" + levelName + ":" + imagePath
  end function

  ' Loads a room level file and its textures over as many frames as it takes - see
  ' AssetLoader.loadRoomLevel().
  class RoomLevelLoadTask extends FileLoadTask

    ' Makes the texture downloads. Set by AssetLoader.
    loader as BGE.AssetLoader = invalid
    ' Options for those downloads. Set by AssetLoader.
    downloadOptions as BGE.DownloadOptions

    private game as BGE.Game
    private levelName as string
    private data as dynamic = invalid
    ' texture name -> resolved path
    private paths as roAssociativeArray
    private imageTasks as BGE.BitmapLoadTask[]
    private imageCount as integer = 0
    private imageErrors as string[]
    ' the level file itself was bad, so a downloaded copy shouldn't be kept
    private fileBad as boolean = false

    sub new(game as BGE.Game, levelName as string, path as string)
      super(path)
      m.name = "room level " + path
      m.game = game
      m.levelName = levelName
      m.downloadOptions = {}
      m.paths = {}
      m.imageTasks = []
      m.imageErrors = []
      m.downloadShare = 0.1
    end sub

    override function loadFile(budgetMs as integer) as boolean
      if invalid = m.data
        if not m.readLevel()
          return true
        end if
      end if
      if not m.stepImages(budgetMs)
        m.waitingForNextFrame = true
        return false
      end if
      bitmapNames = [] as string[]
      for each name in m.paths
        bitmapNames.push(BGE.getRoomLevelBitmapName(m.levelName, m.paths[name]))
      end for
      if m.imageErrors.count() > 0
        m.error = "room level " + m.levelName + " (" + m.source + "): " + m.imageErrors.Join("; ")
        m.unloadImages(bitmapNames)
        return true
      end if
      regions = {}
      for each name in m.paths
        bitmap = m.game.getBitmap(BGE.getRoomLevelBitmapName(m.levelName, m.paths[name]))
        regions[name] = CreateObject("roRegion", bitmap, 0, 0, bitmap.GetWidth(), bitmap.GetHeight())
      end for
      errors = [] as string[]
      level = BGE.RoomLevels.fromData(m.data, {textures: regions, source: m.source}, errors)
      if invalid = level
        m.fileBad = true
        m.error = "room level " + m.source + ": " + errors.Join("; ")
        m.unloadImages(bitmapNames)
        return true
      end if
      m.game.addRoomLevel(m.levelName, level, bitmapNames)
      return true
    end function

    override function getFileProgress() as float
      if invalid = m.data
        return 0.0
      end if
      if m.imageCount = 0
        return 1.0
      end if
      return 0.1 + 0.9 * (m.imageCount - m.imageTasks.count()) / m.imageCount
    end function

    override function isDownloadedFileBad() as boolean
      return m.fileBad
    end function

    ' Also releases the texture tasks.
    override sub abort()
      super.abort()
      for each imageTask in m.imageTasks
        imageTask.abort()
      end for
      m.imageTasks = []
    end sub

    ' Reads and parses the level file and starts a task per texture. Returns false with `error`
    ' set if it can't be read.
    private function readLevel() as boolean
      content = ""
      if CreateObject("roFileSystem").Exists(m.path)
        content = ReadAsciiFile(m.path)
      end if
      if content = ""
        m.error = "room level not found: " + m.source
        return false
      end if
      parsed = ParseJson(content)
      if type(parsed) <> "roAssociativeArray"
        m.fileBad = true
        m.error = "room level " + m.source + " isn't a JSON object"
        return false
      end if
      errors = [] as string[]
      ' the source, not the downloaded copy, so relative paths resolve against a URL
      m.paths = BGE.RoomLevels.texturePaths(parsed, BGE.Urls.parentFolder(m.source), errors)
      if errors.count() > 0
        m.fileBad = true
        m.error = "room level " + m.source + ": " + errors.Join("; ")
        return false
      end if
      m.data = parsed
      for each name in m.paths
        imagePath = m.paths[name]
        imageTask = new BGE.BitmapLoadTask(m.game, BGE.getRoomLevelBitmapName(m.levelName, imagePath), imagePath)
        if BGE.Urls.isUrl(imagePath)
          imageTask.download = m.newDownload(imagePath)
        end if
        m.imageTasks.push(imageTask)
      end for
      m.imageCount = m.imageTasks.count()
      return true
    end function

    ' Steps every unfinished texture, sharing the budget (the first always gets a step). Returns
    ' true when none are left.
    private function stepImages(budgetMs as integer) as boolean
      timer = CreateObject("roTimespan")
      remainingTasks = [] as BGE.BitmapLoadTask[]
      steppedAny = false
      for each imageTask in m.imageTasks
        remainingMs = budgetMs - timer.TotalMilliseconds()
        if steppedAny and remainingMs <= 0
          remainingTasks.push(imageTask)
        else
          steppedAny = true
          if not imageTask.step(remainingMs)
            remainingTasks.push(imageTask)
          else if imageTask.error <> invalid
            m.imageErrors.push(imageTask.error)
          end if
        end if
      end for
      m.imageTasks = remainingTasks
      return m.imageTasks.count() = 0
    end function

    ' No level is registered to unload the textures that did load.
    private sub unloadImages(bitmapNames as string[])
      for each bitmapName in bitmapNames
        m.game.unloadBitmap(bitmapName)
      end for
    end sub

    private function newDownload(url as string) as BGE.DownloadTask
      if m.loader <> invalid
        return m.loader.getDownloadTask(url, m.downloadOptions)
      end if
      task = new BGE.DownloadTask(url, m.downloadOptions)
      return task
    end function

  end class

end namespace
```

- [ ] **Step 4: Add `loadRoomLevel` to the loader**

In `AssetLoader.bs`, add `import "RoomLevelLoadTask.bs"` beside `import "TiledMapLoadTask.bs"`, and after `loadTiledMap()`:

```brighterscript
    ' Queues loading a room level (`*.rooms.json`, see BGE.RoomLevels) and its textures, over as
    ' many frames as it takes. Texture paths resolve relative to the level file, so a level at a
    ' URL loads them from beside it; downloads are cached like any other. Once done,
    ' `game.getRoomLevel(levelName)` returns the level.
    '
    ' @param {string} levelName - name to get it by
    ' @param {string} pathOrUrl - local file path or URL of the level file
    ' @param {BGE.DownloadOptions} [options={}] - for URLs: caching, timeout and retries
    ' @return {BGE.LoadTask} the queued task
    function loadRoomLevel(levelName as string, pathOrUrl as string, options = {} as BGE.DownloadOptions) as BGE.LoadTask
      task = new BGE.RoomLevelLoadTask(m.game, levelName, pathOrUrl)
      task.loader = m
      task.downloadOptions = options
      levelOptions = {} as BGE.DownloadOptions
      levelOptions.Append(options)
      levelOptions.extension = ".json"
      m.attachDownload(task, pathOrUrl, levelOptions)
      return m.addTask(task)
    end function
```

- [ ] **Step 5: Keep loaded levels on the game**

In `Game.bs`: add `import "renderer/rooms/RoomLevel.bs"` near `import "loading/TiledMapLoadTask.bs"` (skip if already imported). After `private tiledMaps as roAssociativeArray = {}`:

```brighterscript
    ' BGE.RoomLevel by name, and the bitmap names of each one's textures
    private roomLevels as roAssociativeArray = {}
    private roomLevelBitmaps as roAssociativeArray = {}
```

After `unloadTiledMap()`:

```brighterscript
    ' Registers a room level whose textures are already loaded. Used by
    ' BGE.AssetLoader.loadRoomLevel().
    '
    ' @param {string} levelName
    ' @param {BGE.RoomLevel} level
    ' @param {string[]} bitmapNames - its textures' game bitmap names, unloaded with it
    sub addRoomLevel(levelName as string, level as BGE.RoomLevel, bitmapNames as string[])
      m.roomLevels[levelName] = level
      m.roomLevelBitmaps[levelName] = bitmapNames
    end sub

    ' A room level loaded with `AssetLoader.loadRoomLevel()`, or invalid if none is loaded under
    ' that name.
    '
    ' @param {string} levelName
    ' @return {BGE.RoomLevel}
    function getRoomLevel(levelName as string) as BGE.RoomLevel
      return m.roomLevels[levelName]
    end function

    ' Forgets a room level and unloads its textures.
    '
    ' @param {string} levelName
    sub unloadRoomLevel(levelName as string)
      bitmapNames = m.roomLevelBitmaps[levelName]
      if invalid <> bitmapNames
        for each bitmapName in bitmapNames
          m.unloadBitmap(bitmapName)
        end for
      end if
      m.roomLevels.Delete(levelName)
      m.roomLevelBitmaps.Delete(levelName)
    end sub
```

- [ ] **Step 6: Run the tests**

Run: `TEST_SHARDS=engine-ui npm run test:ci`
Expected: PASS (and the Tiled loader tests still pass).

- [ ] **Step 7: Commit**

```bash
git add src/source/engine/loading/RoomLevelLoadTask.bs src/source/engine/loading/AssetLoader.bs src/source/engine/Game.bs src/source/engine/loading/AssetLoaderRoomLevels.spec.bs
git commit -m "AssetLoader.loadRoomLevel and Game.getRoomLevel (#976)"
```

---

### Task 8: The room levels guide, spec corrections, full check

**Files:**
- Create: `docs/room-levels.md`
- Modify: `docs/drawables-and-scene-objects.md` (the "Rooms from JSON" paragraph in `## Room levels`)
- Modify: `specs/2026-12-10-room-level-toolkit-design.md` (§2)

**Interfaces:**
- Consumes: every API above. Later plans add sections to this guide (queries, movement, building levels).

- [ ] **Step 1: Write the guide**

Create `docs/room-levels.md`. Pick `order` one after the highest existing guide order near tile maps: run `grep -h "^order:" docs/*.md | sort -n | tail -3` and use the next free number.

````markdown
---
title: Room Levels
group: Guides
order: <next free number>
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
`wallTexture`, `floorTexture`, `ceilingTexture`, tile sizes, `wallTextureFit` and `edges`
(per-edge openings, windows and textures), as described in
[Drawables and scene objects](/drawables-and-scene-objects#room-levels-drawableroomlevel--sceneobjectroomlevel),
plus:

- `id`: a whole number, unique among the rooms. Rooms without one get the next free numbers.
- `name`: for finding it (`findRoomNamed()`), error messages and tools.
- `properties`: your game's own data for the room.

An object has `type`, and optionally `id`, `name`, `x`/`y`/`z` (metres, default 0), `heading`
(radians, 0 faces -z), `room` (a room's name or id) and `properties`. The engine understands
four types; every other type is yours to read with `getObjects()`:

| Type | Becomes | Properties |
| --- | --- | --- |
| `spawn` | a spawn point in `getSpawnPoints()`, named by `name` | |
| `light` | a `BGE.PointLight` in `getLights()` | `color` (`"RRGGBB"`), `range` (metres; 0 never fades), `intensity` |
| `ambient` | a `BGE.AmbientLight` in `getLights()` | `color`, `intensity` (default 0.25) |
| `exit` | a `BGE.RoomsExitArea` for its `room` in `getExitAreas()` | yours, e.g. the scene to go to |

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
a second time.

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

A level that won't load fails its task and isn't registered. `m.game.unloadRoomLevel("reactor")`
frees it and its textures.

`BGE.RoomLevels.fromData(data, options, errors)` builds a level from data you've parsed or
made yourself; pass already loaded textures as `options.textures` (name to `roRegion`). Both
`fromData` and `fromFile` take an optional `errors` array that receives every problem as well.

## Asking the level

| Want | Call |
| --- | --- |
| The room a point is in | `findRoom(x, y, z, hint)` |
| A room by name or id | `findRoomNamed(name)`, `findRoomById(id)` (-1 if none) |
| A room's floor, ceiling, middle | `getFloor(r)`, `getCeiling(r)`, `getRoomCentre(r)` |
| A room's name, id, properties | `getRoomName(r)`, `getRoomId(r)`, `getRoomProperties(r)` |
| The level's own data | `level.properties`, `level.unitsPerMetre`, `level.textures` |
| Objects | `getObjects(type)`, `getSpawnPoints()`, `getLights()`, `getExitAreas()` |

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
  m.game.addLight(light)
end for
```
````

Before writing the last code block, check the real names: `grep -n "function resolve" src/source/engine/sceneFlow/SpawnPoints.bs`, `grep -n "function copy" src/source/math/vector.bs`, and how lights are added to a scene (`grep -rn "addLight\|lights.push" src/source/engine/Game.bs src/source/engine/GameScene.bs | head`). Use the names you find; if there's no `copy`, set `x`, `y`, `z` one by one.

- [ ] **Step 2: Link it from the drawables guide**

In `docs/drawables-and-scene-objects.md`, at the end of the `**Rooms from JSON.**` paragraph (around line 1500), add: `To load a whole level file (rooms, textures, objects and your own data) in one call, see [Room Levels](/room-levels).`

- [ ] **Step 3: Correct the design spec**

In `specs/2026-12-10-room-level-toolkit-design.md` §2, replace the sentence starting `` `BGE.RoomLevels.lastErrors` keeps the last call's errors `` with: `` Both take an optional `errors` string array that receives every problem (a namespace can't keep state, so there's no `lastErrors`). `` In §1's room bullet, replace `` `name`: now kept on `BGE.Room` (it was dropped). `` with `` `name`: kept on `BGE.Room` (it already was; firstPerson read names again needlessly). ``

- [ ] **Step 4: Full check**

Run: `npm run check`
Expected: lint clean, validate clean, every shard PASS.

Then `npm run validate-examples` (the drawable's constructor change touches every example that builds a room level): expected PASS.

- [ ] **Step 5: Commit**

```bash
git add docs/room-levels.md docs/drawables-and-scene-objects.md specs/2026-12-10-room-level-toolkit-design.md
git commit -m "Room levels guide: the level file and loading it (#976)"
```

---

## After this plan

Open the PR for #976 (do not merge; the maintainer merges). Then write Plan 2 (queries, #973) against the merged code, per the roadmap in `specs/2026-12-10-room-level-toolkit-plan.md`.
