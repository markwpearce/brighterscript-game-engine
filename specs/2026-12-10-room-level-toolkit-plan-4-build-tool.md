# Room Level Toolkit Plan 4: Build Tool (#977)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `bge-rooms`, a Node tool shipped in the engine's npm package. It builds
`*.rooms.json` level files from JS level scripts (firstPerson's helpers, moved into the
engine) and checks level files with the same rules and messages as the engine's loader.

**Architecture:** Plain ES modules under `tools/rooms/` with no npm dependencies, so the
Phase 2 editor can run the same files in a browser. The modules:
- `validate.mjs`: a line-for-line port of `BGE.RoomLevels.fromData`'s checks.
- `format.mjs`: read and write, lossless.
- `split.mjs`: concave outlines and holes to convex rooms.
- `helpers.mjs`: the level-script helpers.
- `build.mjs`: script to level data.
- `main.mjs` / `cli.mjs`: the command line.

Shared fixture files under `tools/rooms/test/fixtures/` are checked by both `node:test` and a
Rooibos spec, so the two validators can't drift.

**Tech Stack:** Node 24 (CI), `node:test`, ES modules; BrighterScript + Rooibos for the shared
fixture spec.

Spec: `specs/2026-12-10-room-level-toolkit-design.md` §1 (format), §5 (build tool), §6 (docs).
Roadmap: `specs/2026-12-10-room-level-toolkit-plan.md`. Stacked on Plan 3
(`feature/room-level-movement`).

## Global Constraints

- `tools/rooms/` is plain Node: no npm dependencies, `node:` built-ins only (`fs`, `path`,
  `url`, `child_process`, `test`, `assert`). It must run on Windows: build paths with
  `path.join` / `path.resolve`, import files with `pathToFileURL`, and always write `\n`.
- The core modules (`validate.mjs`, `format.mjs`, `split.mjs`, `helpers.mjs`) touch no `fs`, no
  `process` and no `path`, so a browser can load them. Only `build.mjs`, `main.mjs` and
  `cli.mjs` use Node APIs.
- The validator's messages are the engine's, character for character
  (`src/source/engine/renderer/rooms/RoomLevels.bs`, `RoomLevelData.bs`,
  `RoomLevelObjects.bs`). It applies the same checks in the same order and stops at the same
  stages.
- Lossless: the reader and writer keep every field, known or not, including `editor`, in key
  order. Writing a file the writer produced gives the identical text.
- File format: `"format": "bge-rooms"`, `"version": 1`. Rooms and objects are in metres.
  Outlines are `[[x, z], ...]`.
- `npm run test:tools` runs `node --test "tools/rooms/test/*.test.mjs"`. `npm run check` runs it,
  and so does CI's validate job.
- Engine-side changes follow CLAUDE.md: no single-line `if`, no `??`, real types, imports. Spec
  files need `@describe`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: The validator, the reader and writer, and shared fixtures

**Files:**
- Create: `tools/rooms/validate.mjs`
- Create: `tools/rooms/format.mjs`
- Create: `tools/rooms/test/validate.test.mjs`
- Create: `tools/rooms/test/format.test.mjs`
- Create: `tools/rooms/test/fixtures/expected.json`, `tools/rooms/test/fixtures/good/*.rooms.json`, `tools/rooms/test/fixtures/bad/*.rooms.json`
- Create: `src/source/engine/renderer/rooms/RoomLevelFixtures.spec.bs`
- Modify: `bsconfig.test.json` (copy the fixtures into test builds)
- Modify: `package.json` (`test:tools`, `check`)
- Modify: `.github/workflows/validate.yml` (run `test:tools`)

**Interfaces:**
- Produces, in `validate.mjs`:
  - `FORMAT`, `VERSION`
  - `isNumber(v)`, `isString(v)`, `isObject(v)`, `isConvex(points)` (points `[[x, z], ...]`)
  - `validateLevel(data, options = {}) → { errors: string[] }` (`options.textures`: extra
    known texture names)
  - `textureNamesUsed(data) → Set<string>`
- Produces, in `format.mjs`:
  - `parseLevel(text, source = 'level') → data`: throws `Error("<source>: isn't valid JSON (...)")`
  - `formatLevel(data) → string`

- [ ] **Step 1: Write the fixtures**

`tools/rooms/test/fixtures/good/minimal.rooms.json`:

```json
{
  "rooms": [
    {"outline": [[0, 0], [4, 0], [4, -4], [0, -4]], "floor": 0, "ceiling": 3}
  ]
}
```

`tools/rooms/test/fixtures/good/full.rooms.json`. This is the writer's canonical form, which
the round-trip test relies on. Arrays hold one entry per line; every other value is on one line.

```json
{
  "format": "bge-rooms",
  "version": 1,
  "unitsPerMetre": 32,
  "textures": {"plate": "textures/plate.png", "pipes": "textures/pipes.png", "glass": "textures/glass.png"},
  "defaults": {"wallTileHeight": 2.8, "floorTexture": "plate", "wallTextureFit": {"verticalAnchor": "bottom"}},
  "properties": {"title": "Reactor", "objective": "Clear the core"},
  "rooms": [
    {"id": 12, "name": "hall", "outline": [[0, 0], [4, 0], [4, -4], [0, -4]], "floor": 0, "ceiling": 3, "wallTexture": "pipes", "edges": [{"index": 1, "openingBottom": 1, "openingTop": 2.2, "wallTexture": "glass"}], "properties": {"space": false}},
    {"id": 13, "name": "yard", "outline": [[4, 0], [8, 0], [8, -4], [4, -4]], "floor": 0, "ceiling": 4, "sky": true, "wallTextureFit": {"horizontalAnchor": "start"}},
    {"name": "store", "outline": [{"x": 0, "z": -4}, {"x": 4, "z": -4}, {"x": 4, "z": -6}, {"x": 0, "z": -6}], "floor": 0.5, "ceiling": 3, "ceilingTexture": ""}
  ],
  "objects": [
    {"id": 40, "type": "spawn", "name": "start", "x": 1, "y": 0, "z": -1, "heading": 0},
    {"id": 41, "type": "light", "x": 2, "y": 2.5, "z": -2, "properties": {"color": "FFC080", "range": 6, "intensity": 0.9}},
    {"type": "exit", "room": "yard", "properties": {"scene": "next"}},
    {"id": 43, "type": "drone", "x": 6, "y": 1.6, "z": -2, "room": 13}
  ],
  "editor": {"groups": [{"kind": "area", "name": "hall", "rooms": [12], "blocks": []}], "storeys": [{"name": "deck 1", "floor": 0}], "grid": 0.1},
  "x-custom": {"kept": true}
}
```

The `bad/` files and `expected.json` each have exactly one problem. Create each file with the
content in the table. "Rooms" means `"rooms": [...]` with the room shown, and `R` is the room
`{"name": "a", "outline": [[0, 0], [4, 0], [4, -4], [0, -4]], "floor": 0, "ceiling": 3}` plus the
fields listed.

| File (`bad/…`) | Content | Expected error |
| --- | --- | --- |
| `not-object.rooms.json` | `[]` | `room data isn't a JSON object` |
| `wrong-format.rooms.json` | `{"format": "tiled", "rooms": [R]}` | `format must be "bge-rooms"` |
| `newer-version.rooms.json` | `{"format": "bge-rooms", "version": 2, "rooms": [R]}` | `version 2 is newer than this engine reads (1)` |
| `texture-no-path.rooms.json` | `{"textures": {"a": ""}, "rooms": [R]}` | `texture a: needs an image path` |
| `no-rooms-array.rooms.json` | `{"rooms": 3}` | `room data needs a rooms array` |
| `no-rooms.rooms.json` | `{"rooms": []}` | `room data has no rooms` |
| `bad-units.rooms.json` | `{"unitsPerMetre": 0, "rooms": [R]}` | `room data's unitsPerMetre must be a number above 0` |
| `room-not-object.rooms.json` | `{"rooms": [5]}` | `room 0: not an object` |
| `no-outline.rooms.json` | `{"rooms": [{"name": "a", "floor": 0, "ceiling": 3}]}` | `room "a": needs an outline array` |
| `bad-point.rooms.json` | R with `"outline": [[0, 0], [4, "x"], [4, -4]]` | `room "a": outline points must be [x, z] or {x, z} numbers` |
| `two-points.rooms.json` | R with `"outline": [[0, 0], [4, 0], [0, 0]]` | `room "a": outline needs at least 3 points` |
| `concave.rooms.json` | R with `"outline": [[0, 0], [4, 0], [4, -4], [2, -1], [0, -4]]` | `room "a": outline is not convex` |
| `no-floor.rooms.json` | R without `floor` | `room "a": needs numeric floor and ceiling` |
| `low-ceiling.rooms.json` | R with `"ceiling": 0` | `room "a": ceiling must be above floor` |
| `bad-id.rooms.json` | R with `"id": 1.5` | `room "a": id must be a whole number, 0 or more` |
| `duplicate-room-id.rooms.json` | two rooms: R with `"id": 3`, and R with `"name": "b", "id": 3` (its outline moved to x 4..8) | `room "b": id 3 is used by another room` |
| `room-properties.rooms.json` | R with `"properties": [1]` | `room "a": properties must be an object` |
| `unknown-texture.rooms.json` | `{"textures": {"plate": "p.png"}, "rooms": [R with "wallTexture": "brick"]}` | `room "a": unknown wallTexture "brick"` |
| `texture-not-name.rooms.json` | R with `"floorTexture": 5` | `room "a": floorTexture must be a texture name` |
| `bad-fit.rooms.json` | R with `"wallTextureFit": {"verticalAnchor": "middle"}` | `room "a": unknown wallTextureFit.verticalAnchor "middle"` |
| `fit-field.rooms.json` | R with `"wallTextureFit": {"anchor": "top"}` | `room "a": unknown wallTextureFit field "anchor"` |
| `edge-outside.rooms.json` | R with `"edges": [{"index": 9}]` | `room "a": edge index 9 is outside the outline` |
| `edge-no-index.rooms.json` | R with `"edges": [{"solid": true}]` | `room "a": each edge needs a numeric index` |
| `edge-texture.rooms.json` | `{"textures": {"plate": "p.png"}, "rooms": [R with "edges": [{"index": 0, "wallTexture": "brick"}]]}` | `room "a" edge 0: unknown wallTexture "brick"` |
| `objects-not-array.rooms.json` | `{"rooms": [R], "objects": {}}` | `objects must be an array` |
| `object-not-object.rooms.json` | `{"rooms": [R], "objects": [7]}` | `object 0: not an object` |
| `object-no-type.rooms.json` | `{"rooms": [R], "objects": [{"x": 1}]}` | `object 0: needs a type` |
| `object-no-room.rooms.json` | `{"rooms": [R], "objects": [{"type": "door", "name": "door", "room": "attic"}]}` | `object 0 (door): no room "attic"` |
| `object-bad-axis.rooms.json` | `{"rooms": [R], "objects": [{"type": "box", "y": "up"}]}` | `object 0: y must be a number` |
| `object-heading.rooms.json` | `{"rooms": [R], "objects": [{"type": "box", "heading": "north"}]}` | `object 0: heading must be a number` |
| `duplicate-object-id.rooms.json` | `{"rooms": [R], "objects": [{"id": 4, "type": "a"}, {"id": 4, "type": "b"}]}` | `object 1: id 4 is used by another object` |

`tools/rooms/test/fixtures/expected.json`:

```json
{
  "good": ["good/minimal.rooms.json", "good/full.rooms.json"],
  "bad": [
    {"file": "bad/not-object.rooms.json", "errors": ["room data isn't a JSON object"]},
    {"file": "bad/wrong-format.rooms.json", "errors": ["format must be \"bge-rooms\""]}
  ]
}
```

Continue the `bad` list with one entry per row of the table, in table order: the file
`bad/<name>` and `errors` holding the expected message.

- [ ] **Step 2: Write the failing node tests**

`tools/rooms/test/validate.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLevel, isConvex, textureNamesUsed } from '../validate.mjs';
import { parseLevel } from '../format.mjs';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const expected = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'));
const load = (name) => parseLevel(fs.readFileSync(path.join(FIXTURES, name), 'utf8'), name);

test('every good fixture passes', () => {
  for (const name of expected.good) {
    assert.deepEqual(validateLevel(load(name)).errors, [], name);
  }
});

test('every bad fixture gives exactly its expected errors', () => {
  for (const { file, errors } of expected.bad) {
    assert.deepEqual(validateLevel(load(file)).errors, errors, file);
  }
});

test('every bad fixture file is listed', () => {
  const listed = new Set(expected.bad.map((b) => b.file));
  for (const name of fs.readdirSync(path.join(FIXTURES, 'bad'))) {
    assert.ok(listed.has('bad/' + name), name + ' is not in expected.json');
  }
});

test('extra known texture names count', () => {
  const data = { rooms: [{ outline: [[0, 0], [1, 0], [1, -1]], floor: 0, ceiling: 1, wallTexture: 'stone' }], textures: { plate: 'p.png' } };
  assert.equal(validateLevel(data).errors.length, 1);
  assert.deepEqual(validateLevel(data, { textures: ['stone'] }).errors, []);
});

test('any texture name is accepted when the file has no textures', () => {
  const data = { rooms: [{ outline: [[0, 0], [1, 0], [1, -1]], floor: 0, ceiling: 1, wallTexture: 'stone' }] };
  assert.deepEqual(validateLevel(data).errors, []);
});

test('isConvex matches the engine on straight-on points, doubling back and stars', () => {
  assert.ok(isConvex([[0, 0], [2, 0], [4, 0], [4, -4], [0, -4]]));
  assert.ok(!isConvex([[0, 0], [4, 0], [2, 0], [4, -4]]));
  assert.ok(!isConvex([[0, 0], [2, 4], [4, 0], [0, 3], [4, 3]]));
  assert.ok(isConvex([[0, 0], [0, -4], [4, -4], [4, 0]]));
});

test('textureNamesUsed lists room, default-free and edge textures', () => {
  const used = textureNamesUsed(load('good/full.rooms.json'));
  assert.deepEqual([...used].sort(), ['glass', 'pipes']);
});
```

`tools/rooms/test/format.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLevel, formatLevel } from '../format.mjs';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('a file the writer wrote round-trips to identical text', () => {
  const text = fs.readFileSync(path.join(FIXTURES, 'good/full.rooms.json'), 'utf8');
  assert.equal(formatLevel(parseLevel(text)), text);
});

test('unknown fields and editor state survive, in key order', () => {
  const data = parseLevel('{"rooms": [{"outline": [[0,0],[1,0],[1,-1]], "floor": 0, "ceiling": 1, "x-mine": [1, {"a": 2}]}], "editor": {"grid": 0.5}, "zzz": null}');
  const again = parseLevel(formatLevel(data));
  assert.deepEqual(again, data);
  assert.deepEqual(Object.keys(again), ['rooms', 'editor', 'zzz']);
});

test('arrays hold one entry per line; empty arrays stay on one line', () => {
  const text = formatLevel({ rooms: [{ a: 1 }, { b: 2 }], objects: [] });
  assert.equal(text, '{\n  "rooms": [\n    {"a":1},\n    {"b":2}\n  ],\n  "objects": []\n}\n');
});

test('bad JSON names the source', () => {
  assert.throws(() => parseLevel('{', 'deck.rooms.json'), /^Error: deck\.rooms\.json: isn't valid JSON/);
});
```

The writer uses `JSON.stringify(item)` with no spaces for each entry and each value. The
fixture's `full.rooms.json` above has spaces after `:` and `,`, so write that file with
`formatLevel` once it exists (see Step 5) rather than by hand. The round-trip test then
compares against the writer's own output.

- [ ] **Step 3: Run them to see them fail**

Run: `node --test "tools/rooms/test/*.test.mjs"`
Expected: FAIL, with `Cannot find module '../validate.mjs'`.

- [ ] **Step 4: Write `validate.mjs`**

`tools/rooms/validate.mjs`:

```js
// Checks a parsed *.rooms.json the way the engine's loader does (BGE.RoomLevels.fromData,
// BGE.roomsFromData, BGE.RoomLevelData.objectsFromData): the same rules, in the same order,
// stopping at the same stages, with the same messages, so a file that passes here loads.
// tools/rooms/test/fixtures/ holds files a Rooibos spec checks too. No Node APIs: an editor can
// run this in a browser.

export const FORMAT = 'bge-rooms';
export const VERSION = 1;

const FIT_VALUES = {
  verticalFit: ['stretch', 'repeat'],
  verticalAnchor: ['bottom', 'top', 'world'],
  horizontalFit: ['stretch', 'repeat'],
  horizontalAnchor: ['start', 'finish', 'world']
};

export const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
export const isString = (v) => typeof v === 'string';
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isSet = (v) => v !== undefined && v !== null;

// Whether the outline is convex: every turn goes the same way (straight-on points allowed,
// doubling back not), it encloses some area, and it goes round once (not a star).
export function isConvex(points) {
  const n = points.length;
  let positive = false;
  let negative = false;
  let signChanges = 0;
  let firstSign = 0;
  let lastSign = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const c = points[(i + 2) % n];
    const dx1 = b[0] - a[0];
    const dz1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dz2 = c[1] - b[1];
    const len1 = dx1 * dx1 + dz1 * dz1;
    const len2 = dx2 * dx2 + dz2 * dz2;
    if (len1 > 0 && len2 > 0) {
      const cross = dx1 * dz2 - dz1 * dx2;
      if (cross * cross <= 1e-10 * len1 * len2) {
        if (dx1 * dx2 + dz1 * dz2 < 0) {
          return false;
        }
      } else if (cross > 0) {
        positive = true;
      } else {
        negative = true;
      }
    }
    if (dx1 * dx1 > 1e-10 * len1) {
      const sign = dx1 < 0 ? -1 : 1;
      if (firstSign === 0) {
        firstSign = sign;
      } else if (sign !== lastSign) {
        signChanges++;
      }
      lastSign = sign;
    }
  }
  if (lastSign !== firstSign) {
    signChanges++;
  }
  return positive !== negative && signChanges <= 2;
}

// The problems in a parsed level file, as the engine would report them.
// options.textures: more texture names a room may use (the engine's options.textures).
export function validateLevel(data, options = {}) {
  const errors = [];
  if (isObject(data)) {
    checkHeader(data, errors);
    checkTextureNames(data, errors);
  }
  if (errors.length) {
    return { errors };
  }
  // the file's names and the caller's together; none given accepts any name
  let known = null;
  if (isObject(data) && isObject(data.textures)) {
    known = new Set(Object.keys(data.textures));
  }
  if (options.textures) {
    known = known || new Set();
    for (const name of options.textures) {
      known.add(name);
    }
  }
  const rooms = roomsFromData(data, errors, known);
  if (errors.length) {
    return { errors };
  }
  objectsFromData(data, rooms, errors);
  return { errors };
}

// Every texture name a room or edge of the file uses (not the defaults').
export function textureNamesUsed(data) {
  const used = new Set();
  for (const room of (isObject(data) && Array.isArray(data.rooms) ? data.rooms : [])) {
    if (!isObject(room)) {
      continue;
    }
    for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
      if (isString(room[field]) && room[field] !== '') {
        used.add(room[field]);
      }
    }
    for (const edge of (Array.isArray(room.edges) ? room.edges : [])) {
      if (isObject(edge) && isString(edge.wallTexture) && edge.wallTexture !== '') {
        used.add(edge.wallTexture);
      }
    }
  }
  return used;
}

function checkHeader(data, errors) {
  if (has(data, 'format') && !(isString(data.format) && data.format === FORMAT)) {
    errors.push(`format must be "${FORMAT}"`);
  }
  if (has(data, 'version')) {
    if (!isNumber(data.version)) {
      errors.push('version must be a number');
    } else if (data.version > VERSION) {
      errors.push(`version ${JSON.stringify(data.version)} is newer than this engine reads (${VERSION})`);
    }
  }
}

function checkTextureNames(data, errors) {
  if (!isSet(data.textures)) {
    return;
  }
  if (!isObject(data.textures)) {
    errors.push('textures must be an object of name to image path');
    return;
  }
  for (const name of Object.keys(data.textures)) {
    const file = data.textures[name];
    if (!(isString(file) && file !== '')) {
      errors.push(`texture ${name}: needs an image path`);
    }
  }
}

function roomsFromData(data, errors, known) {
  if (!isObject(data)) {
    errors.push("room data isn't a JSON object");
    return [];
  }
  if (!Array.isArray(data.rooms)) {
    errors.push('room data needs a rooms array');
    return [];
  }
  if (data.rooms.length === 0) {
    errors.push('room data has no rooms');
    return [];
  }
  if (has(data, 'unitsPerMetre') && !(isNumber(data.unitsPerMetre) && data.unitsPerMetre > 0)) {
    errors.push("room data's unitsPerMetre must be a number above 0");
    return [];
  }
  const defaults = isObject(data.defaults) ? data.defaults : {};
  const start = errors.length;
  let defaultFit = null;
  if (isSet(defaults.wallTextureFit)) {
    // on errors the rooms are still checked, so one run reports every problem
    defaultFit = readFit(defaults.wallTextureFit, {}, "room data's defaults", errors);
  }
  const rooms = [];
  data.rooms.forEach((src, index) => {
    const room = buildRoom(src, index, defaults, defaultFit, known, errors);
    if (room) {
      rooms.push(room);
    }
  });
  assignRoomIds(rooms, errors);
  return errors.length > start ? [] : rooms;
}

function readPoint(src) {
  let x;
  let z;
  if (Array.isArray(src) && src.length >= 2) {
    x = src[0];
    z = src[1];
  } else if (isObject(src)) {
    x = src.x;
    z = src.z;
  }
  return isNumber(x) && isNumber(z) ? [x, z] : null;
}

function pick(src, defaults, field) {
  if (has(src, field)) {
    return src[field];
  }
  if (has(defaults, field)) {
    return defaults[field];
  }
  return undefined;
}

function checkTexture(name, field, known, label, errors) {
  if (!isString(name)) {
    errors.push(`${label}: ${field} must be a texture name`);
  } else if (known && !known.has(name)) {
    errors.push(`${label}: unknown ${field} "${name}"`);
  }
}

function readFit(src, base, label, errors) {
  const fit = { ...base };
  if (!isObject(src)) {
    errors.push(`${label}: wallTextureFit must be an object`);
    return fit;
  }
  for (const key of Object.keys(src)) {
    const value = src[key];
    const allowed = has(FIT_VALUES, key) ? FIT_VALUES[key] : null;
    if (!allowed) {
      errors.push(`${label}: unknown wallTextureFit field "${key}"`);
    } else if (value === null) {
      delete fit[key];
    } else if (!isString(value)) {
      errors.push(`${label}: wallTextureFit.${key} must be a string`);
    } else if (allowed.includes(value)) {
      fit[key] = value;
    } else {
      errors.push(`${label}: unknown wallTextureFit.${key} "${value}"`);
    }
  }
  return fit;
}

function buildRoom(src, index, defaults, defaultFit, known, errors) {
  let label = `room ${index}`;
  if (!isObject(src)) {
    errors.push(`${label}: not an object`);
    return null;
  }
  if (isString(src.name)) {
    label = `room "${src.name}"`;
  }
  const start = errors.length;
  let points = [];
  if (!Array.isArray(src.outline)) {
    errors.push(`${label}: needs an outline array`);
  } else {
    for (const p of src.outline) {
      const point = readPoint(p);
      if (!point) {
        errors.push(`${label}: outline points must be [x, z] or {x, z} numbers`);
        points = [];
        break;
      }
      points.push(point);
    }
    // a repeated first point closing the loop isn't a vertex
    if (points.length > 1) {
      const first = points[0];
      const last = points[points.length - 1];
      if (first[0] === last[0] && first[1] === last[1]) {
        points.pop();
      }
    }
    if (errors.length === start) {
      if (points.length < 3) {
        errors.push(`${label}: outline needs at least 3 points`);
      } else if (!isConvex(points)) {
        errors.push(`${label}: outline is not convex`);
      }
    }
  }
  if (!isNumber(src.floor) || !isNumber(src.ceiling)) {
    errors.push(`${label}: needs numeric floor and ceiling`);
  } else if (src.ceiling <= src.floor) {
    errors.push(`${label}: ceiling must be above floor`);
  }
  if (errors.length > start) {
    return null;
  }
  const room = { name: isString(src.name) ? src.name : undefined, id: undefined };
  if (has(src, 'id')) {
    if (isNumber(src.id) && src.id === Math.trunc(src.id) && src.id >= 0) {
      room.id = src.id;
    } else {
      errors.push(`${label}: id must be a whole number, 0 or more`);
    }
  }
  if (has(src, 'properties') && !isObject(src.properties)) {
    errors.push(`${label}: properties must be an object`);
  }
  for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
    let value = pick(src, defaults, field);
    // "" means no texture, like null, even over a default
    if (value === '') {
      value = undefined;
    }
    if (isSet(value)) {
      checkTexture(value, field, known, label, errors);
    }
  }
  if (has(src, 'wallTextureFit') && src.wallTextureFit !== null) {
    readFit(src.wallTextureFit, defaultFit || {}, label, errors);
  }
  if (Array.isArray(src.edges)) {
    for (const edge of src.edges) {
      if (!(isObject(edge) && isNumber(edge.index))) {
        errors.push(`${label}: each edge needs a numeric index`);
        continue;
      }
      // `${-0}` is "0", as the engine's fix() gives
      const i = Math.trunc(edge.index);
      if (i < 0 || i >= points.length) {
        errors.push(`${label}: edge index ${i} is outside the outline`);
        continue;
      }
      const edgeLabel = `${label} edge ${i}`;
      if (isSet(edge.wallTexture)) {
        if (!isString(edge.wallTexture)) {
          errors.push(`${edgeLabel}: wallTexture must be a texture name`);
        } else if (known && !known.has(edge.wallTexture)) {
          errors.push(`${edgeLabel}: unknown wallTexture "${edge.wallTexture}"`);
        }
      }
      if (isSet(edge.wallTextureFit)) {
        readFit(edge.wallTextureFit, {}, edgeLabel, errors);
      }
    }
  }
  return errors.length > start ? null : room;
}

// Reports ids used twice (labelled by index among the rooms that built), then numbers the rest.
function assignRoomIds(rooms, errors) {
  const seen = new Set();
  let nextId = 0;
  rooms.forEach((room, i) => {
    if (room.id !== undefined) {
      if (seen.has(room.id)) {
        const label = room.name !== undefined ? `room "${room.name}"` : `room ${i}`;
        errors.push(`${label}: id ${room.id} is used by another room`);
      }
      seen.add(room.id);
      if (room.id >= nextId) {
        nextId = room.id + 1;
      }
    }
  });
  for (const room of rooms) {
    if (room.id === undefined) {
      room.id = nextId++;
    }
  }
}

function objectsFromData(data, rooms, errors) {
  if (!isObject(data) || !has(data, 'objects')) {
    return;
  }
  if (!Array.isArray(data.objects)) {
    errors.push('objects must be an array');
    return;
  }
  const seen = new Set();
  data.objects.forEach((src, index) => {
    let label = `object ${index}`;
    if (!isObject(src)) {
      errors.push(`${label}: not an object`);
      return;
    }
    if (isString(src.name)) {
      label += ` (${src.name})`;
    }
    const id = buildObject(src, rooms, label, errors);
    if (id !== null && id >= 0) {
      if (seen.has(id)) {
        errors.push(`${label}: id ${id} is used by another object`);
      }
      seen.add(id);
    }
  });
}

// The object's id (-1 if it has none yet), or null when it has problems.
function buildObject(src, rooms, label, errors) {
  const start = errors.length;
  if (!(isString(src.type) && src.type !== '')) {
    errors.push(`${label}: needs a type`);
  }
  let id = -1;
  if (has(src, 'id')) {
    if (isNumber(src.id) && src.id === Math.trunc(src.id) && src.id >= 0) {
      id = src.id;
    } else {
      errors.push(`${label}: id must be a whole number, 0 or more`);
    }
  }
  for (const axis of ['x', 'y', 'z']) {
    if (has(src, axis) && !isNumber(src[axis])) {
      errors.push(`${label}: ${axis} must be a number`);
    }
  }
  if (has(src, 'heading') && !isNumber(src.heading)) {
    errors.push(`${label}: heading must be a number`);
  }
  if (has(src, 'properties') && !isObject(src.properties)) {
    errors.push(`${label}: properties must be an object`);
  }
  if (has(src, 'room') && findRoomRef(src.room, rooms) < 0) {
    errors.push(`${label}: no room ${JSON.stringify(src.room)}`);
  }
  return errors.length > start ? null : id;
}

// The index of the room a reference names: a string matches a name, a number an id.
function findRoomRef(ref, rooms) {
  for (let i = 0; i < rooms.length; i++) {
    if (isString(ref) && rooms[i].name === ref) {
      return i;
    }
    if (isNumber(ref) && rooms[i].id === ref) {
      return i;
    }
  }
  return -1;
}
```

- [ ] **Step 5: Write `format.mjs`, then the canonical fixture**

`tools/rooms/format.mjs`:

```js
// Reads and writes *.rooms.json. Lossless: every field is kept in key order, known or not
// (editor state too), and writing a file this wrote gives the same text. Arrays are written
// one entry per line so diffs stay readable; everything else is one line. No Node APIs.
// Object keys that look like whole numbers come first in JS objects, so a file using such keys
// (e.g. a texture named "12") keeps its data but not that key order.

export function parseLevel(text, source = 'level') {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${source}: isn't valid JSON (${e.message})`);
  }
}

export function formatLevel(data) {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  let text = '{\n';
  keys.forEach((key, i) => {
    const comma = i < keys.length - 1 ? ',' : '';
    const value = data[key];
    if (Array.isArray(value) && value.length > 0) {
      text += `  ${JSON.stringify(key)}: [\n`;
      text += value.map((item) => '    ' + JSON.stringify(item)).join(',\n');
      text += `\n  ]${comma}\n`;
    } else {
      text += `  ${JSON.stringify(key)}: ${JSON.stringify(value)}${comma}\n`;
    }
  });
  return text + '}\n';
}
```

Then rewrite `good/full.rooms.json` in canonical form. Build the content from Step 1's JSON
and write it with the writer, so the round-trip test compares the writer with itself:

```bash
node -e 'import("./tools/rooms/format.mjs").then(({parseLevel, formatLevel}) => { const fs = require("fs"); const f = "tools/rooms/test/fixtures/good/full.rooms.json"; fs.writeFileSync(f, formatLevel(parseLevel(fs.readFileSync(f, "utf8")))); })'
```

- [ ] **Step 6: Run the node tests**

Run: `node --test "tools/rooms/test/*.test.mjs"`
Expected: PASS, all tests.

- [ ] **Step 7: The Rooibos side of the fixtures**

In `bsconfig.test.json`, add a second object entry to `files`, after the manifest entry. Test
shards inherit every entry after the first (`scripts/run-tests-sharded.js`
`writeShardConfig`):

```json
        {
            "src": "../tools/rooms/test/fixtures/**/*",
            "dest": "source/testing/roomFixtures"
        }
```

Check where the files land. Run `TEST_SHARDS=renderer-parts npm run test:ci` once, then
`ls test-build-shards/renderer-parts/source/testing/roomFixtures`. Expected:
`expected.json good bad`. If bsc flattens or nests the glob differently, adjust `dest` or `src`
until that listing is what you get, and record what worked in the report.

`src/source/engine/renderer/rooms/RoomLevelFixtures.spec.bs`:

```brighterscript
import "RoomLevels.bs"

namespace tests

  ' The build tool's fixtures (tools/rooms/test/fixtures/, copied in by bsconfig.test.json):
  ' the engine must accept the good files and give exactly the expected errors for the bad
  ' ones, as tools/rooms/validate.mjs does.
  @suite("BGE.RoomLevels shared fixtures")
  class RoomLevelFixturesTests extends rooibos.BaseTestSuite

    private function load(name as string) as dynamic
      return ParseJson(ReadAsciiFile("pkg:/source/testing/roomFixtures/" + name))
    end function

    @describe("files the build tool checks too")

    @it("finds the fixtures")
    function _()
      expected = m.load("expected.json")
      m.assertNotInvalid(expected)
      m.assertTrue(expected.good.count() > 0)
      m.assertTrue(expected.bad.count() > 0)
    end function

    @it("loads every good fixture with no errors")
    function _()
      expected = m.load("expected.json")
      for each name in expected.good
        errors = [] as string[]
        level = BGE.RoomLevels.fromData(m.load(name), {}, errors)
        m.assertEqual(errors.count(), 0, name + ": " + errors.join(" | "))
        m.assertNotInvalid(level, name)
      end for
    end function

    @it("rejects every bad fixture with exactly its expected errors")
    function _()
      expected = m.load("expected.json")
      for each entry in expected.bad
        errors = [] as string[]
        level = BGE.RoomLevels.fromData(m.load(entry.file), {}, errors)
        m.assertInvalid(level, entry.file)
        m.assertEqual(errors.join(" | "), entry.errors.join(" | "), entry.file)
      end for
    end function

  end class

end namespace
```

Run: `TEST_SHARDS=renderer-parts npm run test:ci`
Expected: PASS. If a bad fixture's engine message differs from `expected.json`, one of the two
validators has drifted from the other. Fix `validate.mjs` to match the engine, which is the
reference; don't change the engine. If the engine's message is right but the table above is
wrong, fix `expected.json` and say so in the report.

- [ ] **Step 8: Wire up `test:tools` and CI**

`package.json` scripts: add `"test:tools": "node --test \"tools/rooms/test/*.test.mjs\""`, and
change `check` to `"npm run lint && npm run validate:build && npm run test:tools && npm run test:ci"`.

`.github/workflows/validate.yml`, `engine` job, after the "Lint (bslint)" step:

```yaml
      - name: Build tool tests
        run: npm run test:tools
```

Run: `npm run test:tools && npm run lint`
Expected: PASS; lint clean.

- [ ] **Step 9: Commit**

```bash
git add tools/rooms src/source/engine/renderer/rooms/RoomLevelFixtures.spec.bs bsconfig.test.json package.json .github/workflows/validate.yml
git commit -m "bge-rooms: validator, reader and writer, fixtures shared with the engine (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Splitting outlines into convex rooms

**Files:**
- Create: `tools/rooms/split.mjs`
- Test: `tools/rooms/test/split.test.mjs`

**Interfaces:**
- Consumes: `isConvex(points)` from `validate.mjs`.
- Produces, in `split.mjs`:
  - `signedArea(points) → number`: the shoelace sum `(Σ ax·bz − bx·az) / 2`.
  - `splitOutline(outline, holes = []) → points[][]`: convex pieces, each with negative signed
    area (clockwise as rooms are written, x right and z down). The union of the pieces is the
    outline minus the holes. Axis-aligned outlines (and holes) give rectangles. Throws
    `Error('outline could not be split (does it cross itself?)')` when ear clipping finds no ear.
  - `greedyRectangles(xs, zs, isFree) → {x0, z0, x1, z1}[]`: over the grid of sorted `xs` and
    `zs`, the biggest rectangle of free cells first, until every free cell is in one.
    `isFree(i, j)` asks about cell `[xs[i], xs[i+1]] x [zs[j], zs[j+1]]`.

- [ ] **Step 1: Write the failing tests**

`tools/rooms/test/split.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitOutline, signedArea, greedyRectangles } from '../split.mjs';
import { isConvex } from '../validate.mjs';

const area = (pieces) => pieces.reduce((sum, p) => sum + Math.abs(signedArea(p)), 0);
const close = (a, b) => Math.abs(a - b) < 1e-9;
const inside = ([x, z], poly) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      hit = !hit;
    }
  }
  return hit;
};
const centroid = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

function assertGoodSplit(pieces, expectedArea) {
  for (const p of pieces) {
    assert.ok(isConvex(p), 'piece not convex: ' + JSON.stringify(p));
    assert.ok(signedArea(p) < 0, 'piece not clockwise: ' + JSON.stringify(p));
  }
  assert.ok(close(area(pieces), expectedArea), `area ${area(pieces)} != ${expectedArea}`);
}

test('a convex outline comes back as one piece, made clockwise', () => {
  const pieces = splitOutline([[0, 0], [0, -4], [4, -4], [4, 0]]);
  assert.equal(pieces.length, 1);
  assertGoodSplit(pieces, 16);
});

test('an L is two rectangles', () => {
  const L = [[0, 0], [4, 0], [4, -2], [2, -2], [2, -4], [0, -4]];
  const pieces = splitOutline(L);
  assert.equal(pieces.length, 2);
  assertGoodSplit(pieces, 12);
  for (const p of pieces) {
    assert.equal(p.length, 4);
  }
});

test('a concave outline that is not axis-aligned splits into few convex pieces', () => {
  const chevron = [[0, 0], [3, 2], [6, 0], [6, 3], [3, 5], [0, 3]];
  const pieces = splitOutline(chevron);
  assertGoodSplit(pieces, Math.abs(signedArea(chevron)));
  assert.ok(pieces.length <= 3, `${pieces.length} pieces`);
});

test('a square with a square hole is four rectangles round it', () => {
  const pieces = splitOutline([[0, 0], [6, 0], [6, -6], [0, -6]], [[[2, -2], [4, -2], [4, -4], [2, -4]]]);
  assertGoodSplit(pieces, 32);
  assert.equal(pieces.length, 4);
  for (const p of pieces) {
    assert.ok(!inside(centroid(p), [[2, -2], [4, -2], [4, -4], [2, -4]]));
  }
});

test('a hole in an outline that is not axis-aligned', () => {
  const hexagon = [[2, 0], [6, 0], [8, 3], [6, 6], [2, 6], [0, 3]];
  const hole = [[3, 2], [5, 2], [4, 4]];
  const pieces = splitOutline(hexagon, [hole]);
  assertGoodSplit(pieces, Math.abs(signedArea(hexagon)) - Math.abs(signedArea(hole)));
  for (const p of pieces) {
    assert.ok(!inside(centroid(p), hole), 'a piece lies in the hole');
  }
});

test('either winding of outline and hole works', () => {
  const outer = [[0, 0], [0, -6], [6, -6], [6, 0]];
  const hole = [[2, -2], [2, -4], [4, -4], [4, -2]];
  assertGoodSplit(splitOutline(outer, [hole]), 32);
  assertGoodSplit(splitOutline([...outer].reverse(), [[...hole].reverse()]), 32);
});

test('a self-crossing outline is an error', () => {
  assert.throws(() => splitOutline([[0, 0], [4, -4], [4, 0], [0, -4], [2, 1]]), /could not be split/);
});

test('greedyRectangles takes the biggest free rectangle first', () => {
  // 3 x 2 cells, the middle top cell taken
  const rects = greedyRectangles([0, 1, 2, 3], [0, 1, 2], (i, j) => !(i === 1 && j === 1));
  const total = rects.reduce((s, r) => s + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
  assert.equal(total, 5);
  assert.deepEqual(rects[0], { x0: 0, z0: 0, x1: 3, z1: 1 });
  assert.equal(rects.length, 3);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test "tools/rooms/test/split.test.mjs"`
Expected: FAIL, with `Cannot find module '../split.mjs'`.

- [ ] **Step 3: Write `split.mjs`**

`tools/rooms/split.mjs`:

```js
// Splits a floor outline (maybe concave, maybe with holes) into convex rooms. Axis-aligned
// outlines become rectangles (the biggest first); any other shape is ear-clipped into
// triangles (holes bridged in first), which are then merged back into as few convex pieces as
// a greedy Hertel-Mehlhorn pass finds. Points are [x, z]. No Node APIs.

import { isConvex } from './validate.mjs';

const EPS = 1e-9;

export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[(i + 1) % points.length];
    sum += ax * bz - bx * az;
  }
  return sum / 2;
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const same = (a, b) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
const clockwise = (p) => (signedArea(p) < 0 ? p.slice() : p.slice().reverse());
const counterClockwise = (p) => (signedArea(p) > 0 ? p.slice() : p.slice().reverse());

// Drops repeated points and points straight on between their neighbours.
function simplify(points) {
  let out = points.filter((p, i) => !same(p, points[(i + 1) % points.length]));
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[i];
      const c = out[(i + 1) % out.length];
      if (Math.abs(cross(a, b, c)) < EPS && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) >= 0) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

const axisAligned = (p) => p.every((a, i) => {
  const b = p[(i + 1) % p.length];
  return Math.abs(a[0] - b[0]) < EPS || Math.abs(a[1] - b[1]) < EPS;
});

function pointInPolygon([x, z], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      hit = !hit;
    }
  }
  return hit;
}

export function greedyRectangles(xs, zs, isFree) {
  const ni = xs.length - 1;
  const nj = zs.length - 1;
  const taken = [];
  for (let i = 0; i < ni; i++) {
    taken.push([]);
    for (let j = 0; j < nj; j++) {
      taken[i].push(!isFree(i, j));
    }
  }
  const out = [];
  for (;;) {
    let best = null;
    for (let i0 = 0; i0 < ni; i0++) {
      for (let j0 = 0; j0 < nj; j0++) {
        if (taken[i0][j0]) {
          continue;
        }
        let jMax = nj;
        for (let i1 = i0; i1 < ni && !taken[i1][j0]; i1++) {
          let j1 = j0;
          while (j1 + 1 < jMax && !taken[i1][j1 + 1]) {
            j1++;
          }
          jMax = j1 + 1;
          const size = (xs[i1 + 1] - xs[i0]) * (zs[jMax] - zs[j0]);
          if (!best || size > best.size + EPS) {
            best = { size, i0, i1, j0, j1: jMax - 1 };
          }
        }
      }
    }
    if (!best) {
      return out;
    }
    for (let i = best.i0; i <= best.i1; i++) {
      for (let j = best.j0; j <= best.j1; j++) {
        taken[i][j] = true;
      }
    }
    out.push({ x0: xs[best.i0], z0: zs[best.j0], x1: xs[best.i1 + 1], z1: zs[best.j1 + 1] });
  }
}

function rectangles(outline, holes) {
  const xs = [...new Set([outline, ...holes].flat().map((p) => p[0]))].sort((a, b) => a - b);
  const zs = [...new Set([outline, ...holes].flat().map((p) => p[1]))].sort((a, b) => a - b);
  const free = (i, j) => {
    const c = [(xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2];
    return pointInPolygon(c, outline) && !holes.some((h) => pointInPolygon(c, h));
  };
  return greedyRectangles(xs, zs, free).map((r) => [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z0]]);
}

// Whether segments ab and cd cross at a point inside both (touching at ends doesn't count).
function properlyCross(a, b, c, d) {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

// Joins each hole to the outline by a two-way cut from its rightmost point to the nearest
// outline point that can see it, so ear clipping sees one polygon. The cut's two ends appear
// twice, as the same array objects.
function bridgeHoles(outer, holes) {
  let poly = counterClockwise(outer);
  const sorted = holes.map((h) => clockwise(h)).sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  sorted.forEach((hole, index) => {
    let mi = 0;
    for (let i = 1; i < hole.length; i++) {
      if (hole[i][0] > hole[mi][0]) {
        mi = i;
      }
    }
    const M = hole[mi];
    const rest = sorted.slice(index + 1);
    const edges = [];
    for (const ring of [poly, hole, ...rest]) {
      for (let i = 0; i < ring.length; i++) {
        edges.push([ring[i], ring[(i + 1) % ring.length]]);
      }
    }
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const V = poly[i];
      const dist = (V[0] - M[0]) ** 2 + (V[1] - M[1]) ** 2;
      if (dist >= bestDist) {
        continue;
      }
      const mid = [(V[0] + M[0]) / 2, (V[1] + M[1]) / 2];
      if (!pointInPolygon(mid, poly) || pointInPolygon(mid, hole) || rest.some((h) => pointInPolygon(mid, h))) {
        continue;
      }
      if (edges.some(([a, b]) => properlyCross(M, V, a, b))) {
        continue;
      }
      best = i;
      bestDist = dist;
    }
    if (best < 0) {
      throw new Error('outline could not be split (does a hole cross it?)');
    }
    const V = poly[best];
    const loop = [];
    for (let k = 0; k <= hole.length; k++) {
      loop.push(hole[(mi + k) % hole.length]);
    }
    poly = [...poly.slice(0, best + 1), ...loop, V, ...poly.slice(best + 1)];
  });
  return poly;
}

function pointInTriangle(p, a, b, c) {
  return cross(a, b, p) >= -EPS && cross(b, c, p) >= -EPS && cross(c, a, p) >= -EPS;
}

// Ear clipping of a counter-clockwise polygon (positive signed area).
function earClip(poly) {
  const v = poly.slice();
  const triangles = [];
  while (v.length > 3) {
    let clipped = false;
    for (let i = 0; i < v.length; i++) {
      const a = v[(i + v.length - 1) % v.length];
      const b = v[i];
      const c = v[(i + 1) % v.length];
      if (cross(a, b, c) <= EPS) {
        continue;
      }
      const blocked = v.some((p) => !same(p, a) && !same(p, b) && !same(p, c) && pointInTriangle(p, a, b, c));
      if (blocked) {
        continue;
      }
      triangles.push([a, b, c]);
      v.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      throw new Error('outline could not be split (does it cross itself?)');
    }
  }
  if (Math.abs(cross(v[0], v[1], v[2])) > EPS) {
    triangles.push(v);
  }
  return triangles;
}

// p and q joined along an edge they share (in opposite directions), or null.
function joinAlongSharedEdge(p, q) {
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    for (let j = 0; j < q.length; j++) {
      if (same(a, q[(j + 1) % q.length]) && same(b, q[j])) {
        const out = [];
        for (let k = 0; k < p.length; k++) {
          out.push(p[(i + 1 + k) % p.length]);
        }
        for (let k = 1; k < q.length - 1; k++) {
          out.push(q[(j + 1 + k) % q.length]);
        }
        return simplify(out);
      }
    }
  }
  return null;
}

// Greedy Hertel-Mehlhorn: keeps removing a shared edge while the joined piece stays convex.
function mergeConvex(pieces) {
  const out = pieces.slice();
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length && !merged; j++) {
        const joined = joinAlongSharedEdge(out[i], out[j]);
        if (joined && joined.length >= 3 && isConvex(joined)) {
          out[i] = joined;
          out.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return out;
}

export function splitOutline(outline, holes = []) {
  const outer = simplify(outline);
  const cutouts = holes.map(simplify);
  if (cutouts.length === 0 && isConvex(outer)) {
    return [clockwise(outer)];
  }
  if (axisAligned(outer) && cutouts.every(axisAligned)) {
    return rectangles(outer, cutouts).map(clockwise);
  }
  const poly = cutouts.length ? bridgeHoles(outer, cutouts) : counterClockwise(outer);
  return mergeConvex(earClip(poly)).map(clockwise);
}
```

- [ ] **Step 4: Run the tests**

Run: `node --test "tools/rooms/test/split.test.mjs"`
Expected: PASS. If a test fails, fix the algorithm, not the test's geometry. A wrong area
means pieces overlap or leave gaps. A non-convex piece means the merge check is wrong. Only
the hexagon test's piece-count bound is loose by design. Report any deviation from the code
above.

- [ ] **Step 5: Commit**

```bash
git add tools/rooms/split.mjs tools/rooms/test/split.test.mjs
git commit -m "bge-rooms: split concave outlines and holes into convex rooms (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Level-script helpers and the builder

**Files:**
- Create: `tools/rooms/helpers.mjs`
- Create: `tools/rooms/build.mjs`
- Create: `tools/rooms/test/helpers.test.mjs`
- Create: `tools/rooms/test/fixtures/scripts/sample-level.js` (CommonJS) and `sample-level.mjs` (ES module)

**Interfaces:**
- Consumes:
  - `splitOutline`, `greedyRectangles`, `signedArea` from `split.mjs`.
  - `isConvex`, `validateLevel`, `textureNamesUsed`, `FORMAT`, `VERSION` from `validate.mjs`.
- Produces:
  - `helpers.mjs` exports `makeLib() → lib`, where `lib` has:
    - `room`, `area`, `stairs`, `poly`, `deco`, `sides`, `object`, `properties`;
    - internals for `build.mjs`: `buildRooms(defaults)`, `objects`, `groups`, `levelProperties`.
  - `build.mjs` exports:
    - `buildFromFunction(levelFn) → { data, warnings }` (throws on problems);
    - `async buildFromScript(file) → { data, warnings }`;
    - `LEVEL_KEYS` (`['unitsPerMetre', 'textures', 'defaults', 'properties']`).

The helpers are firstPerson's (`examples/firstPerson/tools/build-levels.js`), with these
changes:
- every room gets `id` (0, 1, 2… in the order made);
- `opts.properties` becomes the room's `properties`, and `opts.space` sets `properties.space`;
- `area` and `stairs` record `editor.groups`;
- `poly` splits a concave outline (or one with `opts.holes`) and records a `split` group;
- `deco(side, from, to, opts)` and `sides(map)` build the option values, which can also be
  written out by hand as before;
- `object(type, fields)` adds a level object;
- `properties(fields)` merges into the level's properties.

A level script exports `(lib) => ({unitsPerMetre?, textures, defaults?, properties?})`, as
`module.exports = ...` or `export default ...`.

- [ ] **Step 1: Write the sample level scripts**

`tools/rooms/test/fixtures/scripts/sample-level.js`:

```js
// A small level for the helper tests: a corridor with a window, a room with a crate, stairs,
// a concave courtyard, a spawn and an exit.
module.exports = ({ room, area, stairs, poly, deco, sides, object, properties }) => {
  room('corridor', [0, 0, 2, -8], {
    floor: 0, ceiling: 3, wall: 'pipes', floorTex: 'plate',
    deco: [deco('e', -6, -4, { tex: 'panel', h: 3 })],
    sides: sides({ w: { openingBottom: 1, openingTop: 2 } })
  });
  area('store', [2, -2, 6, -6], {
    floor: 0, ceiling: 3, wall: 'pipes',
    blocks: [{ name: 'crate', rect: [4, -5, 5, -6], top: 1, wall: 'panel' }]
  });
  stairs('steps', [0, -8, 2, -10], 'n', 0, 2, { rise: 0.25, wall: 'pipes' });
  poly('yard', [[6, 0], [12, 0], [12, -6], [9, -3], [6, -6]], { floor: 0, ceiling: 5, sky: true, space: true });
  object('spawn', { name: 'start', x: 1, y: 0, z: -1, heading: 0 });
  object('exit', { room: 'yard', properties: { scene: 'next' } });
  properties({ title: 'Sample' });
  return {
    unitsPerMetre: 32,
    textures: { pipes: 'textures/pipes.png', plate: 'textures/plate.png', panel: 'textures/panel.png', unused: 'textures/unused.png' },
    defaults: { wallTileHeight: 2.5 }
  };
};
```

`tools/rooms/test/fixtures/scripts/sample-level.mjs`:

```js
export default ({ room, object }) => {
  room('hall', [0, 0, 4, -4], { floor: 0, ceiling: 3 });
  object('spawn', { x: 1, y: 0, z: -1 });
  return { textures: {} };
};
```

- [ ] **Step 2: Write the failing tests**

`tools/rooms/test/helpers.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFromFunction, buildFromScript } from '../build.mjs';
import { validateLevel, isConvex } from '../validate.mjs';
import { signedArea } from '../split.mjs';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'scripts');
const byName = (data, name) => data.rooms.find((r) => r.name === name);

test('builds a valid level with a header, ids and the level data', async () => {
  const { data, warnings } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  assert.equal(data.format, 'bge-rooms');
  assert.equal(data.version, 1);
  assert.equal(data.unitsPerMetre, 32);
  assert.deepEqual(data.properties, { title: 'Sample' });
  assert.deepEqual(data.defaults, { wallTileHeight: 2.5 });
  assert.deepEqual(validateLevel(data).errors, []);
  data.rooms.forEach((r, i) => assert.equal(r.id, i));
  assert.deepEqual(warnings, ['texture unused is never used']);
});

test('room() writes a clockwise outline, heights, textures, deco and sides as edges', async () => {
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  const corridor = byName(data, 'corridor');
  assert.ok(signedArea(corridor.outline) < 0);
  assert.equal(corridor.floor, 0);
  assert.equal(corridor.ceiling, 3);
  assert.equal(corridor.wallTexture, 'pipes');
  assert.equal(corridor.floorTexture, 'plate');
  const panel = corridor.edges.find((e) => e.wallTexture === 'panel');
  assert.ok(panel, 'the deco stretch is an edge with its texture');
  assert.equal(panel.wallTileHeight, 3);
  const windows = corridor.edges.filter((e) => e.openingBottom === 1 && e.openingTop === 2);
  assert.ok(windows.length >= 1, 'the west side has the window options');
});

test('area() cuts round a block, makes the block a room, and records the group', async () => {
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  const crate = byName(data, 'crate');
  assert.equal(crate.floor, 1);
  const group = data.editor.groups.find((g) => g.kind === 'area');
  assert.equal(group.name, 'store');
  assert.ok(group.rooms.includes(crate.id));
  assert.equal(group.blocks.length, 1);
  assert.deepEqual(group.blocks[0].rect, [4, -6, 5, -5]);
  const pieces = group.rooms.map((id) => data.rooms[id]);
  const area = pieces.filter((r) => r.id !== crate.id).reduce((s, r) => s + Math.abs(signedArea(r.outline)), 0);
  assert.equal(area, 15);
});

test('stairs() rises step by step and records the group', async () => {
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  assert.equal(byName(data, 'steps step1').floor, 0.25);
  assert.equal(byName(data, 'steps step2').floor, 0.5);
  const group = data.editor.groups.find((g) => g.kind === 'stairs');
  assert.deepEqual(group, { kind: 'stairs', name: 'steps', rooms: [byName(data, 'steps step1').id, byName(data, 'steps step2').id], dir: 'n', steps: 2, rise: 0.25 });
});

test('poly() splits a concave outline into convex rooms, with a split group and properties', async () => {
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  const group = data.editor.groups.find((g) => g.kind === 'split');
  assert.equal(group.name, 'yard');
  assert.ok(group.rooms.length >= 2);
  for (const id of group.rooms) {
    const r = data.rooms[id];
    assert.ok(isConvex(r.outline));
    assert.equal(r.sky, true);
    assert.deepEqual(r.properties, { space: true });
  }
  assert.deepEqual(group.outline, [[6, 0], [12, 0], [12, -6], [9, -3], [6, -6]]);
});

test('object() numbers objects and keeps their fields', async () => {
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  assert.deepEqual(data.objects, [
    { id: 0, type: 'spawn', name: 'start', x: 1, y: 0, z: -1, heading: 0 },
    { id: 1, type: 'exit', room: 'yard', properties: { scene: 'next' } }
  ]);
});

test('an object naming a split room names its first piece', async () => {
  // the yard is split into "yard 1", "yard 2", ...: an object's room "yard" is rewritten
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.js'));
  assert.equal(data.objects[1].room, 'yard');
  assert.ok(byName(data, 'yard'), 'the first piece keeps the plain name');
});

test('ES module level scripts work too', async () => {
  const { data } = await buildFromScript(path.join(SCRIPTS, 'sample-level.mjs'));
  assert.equal(data.rooms.length, 1);
  assert.equal(data.unitsPerMetre, undefined);
});

test('problems are errors: duplicate names, unknown return keys, bad textures', () => {
  assert.throws(() => buildFromFunction(({ room }) => {
    room('a', [0, 0, 1, -1]);
    room('a', [1, 0, 2, -1]);
    return { textures: {} };
  }), /duplicate room name a/);
  assert.throws(() => buildFromFunction(({ room }) => {
    room('a', [0, 0, 1, -1]);
    return { textures: {}, drones: [] };
  }), /returned "drones"/);
  assert.throws(() => buildFromFunction(({ room }) => {
    room('a', [0, 0, 1, -1], { wall: 'brick' });
    return { textures: {} };
  }), /room "a": unknown wallTexture "brick"/);
});
```

So the object test holds, a split poly names its pieces like this:
- the first piece keeps the plain name (`yard`);
- the others are `yard 2`, `yard 3`, …;
- the `split` group lists them all.

`area()` already uses `name`, `name 2`, … in firstPerson. Keep its behaviour: a single piece
keeps the plain name, and several are `name 1`, `name 2`, … as before. Only `poly` uses
first-keeps-the-name, so objects that name a concave room still find it.

- [ ] **Step 3: Run them to see them fail**

Run: `node --test "tools/rooms/test/helpers.test.mjs"`
Expected: FAIL, with `Cannot find module '../build.mjs'`.

- [ ] **Step 4: Write `helpers.mjs`**

Port `makeLib`, `sideEdges` and `buildRoom` from `examples/firstPerson/tools/build-levels.js`
(lines 41-345) into `tools/rooms/helpers.mjs` as ES module code, with no `require` and no
`fs`. Keep the algorithms exactly as they are: the rectangle cut in `area`, the side splitting
in `sideEdges`, the deco/block span rules and the rounding (`round` to 3 decimals). Make these
changes and no others:

1. `makeLib()` also keeps `objects = []`, `groups = []` and `levelProperties = {}`.
   `addRoom(r)` sets `r.id = rooms.length` before pushing. It returns
   `{ room, area, stairs, poly, deco, sides, object, properties, buildRooms, rooms, objects, groups, levelProperties }`,
   where `buildRooms(defaults) = rooms.map((r) => buildRoom(r, defaults))`.
2. `area()`: replace its inline biggest-rectangle loop with
   `greedyRectangles(X, Z, (i, j) => !cellBlock(i, j))` from `split.mjs`. It's the same
   algorithm, moved there in Task 2; `merged` becomes its result. After making the pieces
   and block rooms, push
   `{ kind: 'area', name, rooms: out.map((r) => r.id), blocks: blocks.map(({ index, ...b }) => b) }`
   to `groups`.
3. `stairs()`: after the loop, push
   `{ kind: 'stairs', name, rooms: out.map((r) => r.id), dir, steps, rise }` to `groups`.
   (`rise` is the value used: `opts.rise` or 0.5.)
4. `poly(name, points, opts = {})`. Points are `[x, z]`.
   - If `isConvex(points)` and there are no `opts.holes`, add one `kind: 'poly'` room as
     before.
   - Otherwise, `const pieces = splitOutline(points, opts.holes || [])`.
     - Throw `Error(\`${name}: edges on a concave poly aren't supported\`)` if `opts.edges` is
       set.
     - Add one `kind: 'poly'` room per piece, named `name` for the first and `` `${name} ${i + 1}` ``
       for the rest, with `opts` minus `holes`.
     - Push `{ kind: 'split', name, rooms: [...ids], outline: points }`, plus `holes` when
       given, to `groups`.
5. `deco(side, from, to, opts = {})` returns `{ side, from, to, ...opts }`. `sides(map)`
   returns `map`.
6. `object(type, fields = {})` pushes
   `{ id: objects.length, type, ...fields }` with `fields.id` ignored, and returns it.
7. `properties(fields)` does `Object.assign(levelProperties, fields)`.
8. `buildRoom(r, defaults)` changes:
   - Its output starts `{ id: r.id, name: r.name }`.
   - At the end, build `properties = { ...(o.properties || {}) }`. If `o.space` is set,
     `properties.space = true`. Write `json.properties` when properties isn't empty, instead of
     the old top-level `space`.
   - A deco edge gets `wallTileHeight` only when `e.span.h ?? defaults.wallTileHeight` is a
     number. The engine's defaults then fill the gap; firstPerson always passed one.
9. Don't port `buildLevel` or the file writing. `build.mjs` replaces them.

The top of the file:

```js
// Level-script helpers: rooms, areas with blocks, stairs, polygons (split when concave),
// wall decoration, objects and level properties, building *.rooms.json data. Moved here from
// examples/firstPerson/tools/build-levels.js. All sizes are metres; rectangles are
// [x0, z0, x1, z1] in any corner order, x east and z south. No Node APIs.

import { splitOutline, greedyRectangles } from './split.mjs';
import { isConvex } from './validate.mjs';

const EPS = 1e-6;
const round = (v) => Math.round(v * 1000) / 1000;
const normRect = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
```

Write a doc comment above `makeLib` listing each helper and its options, taken from
build-levels.js's header comment and updated for the changes above.

- [ ] **Step 5: Write `build.mjs`**

`tools/rooms/build.mjs`:

```js
// Builds *.rooms.json data from a level script: a module whose default export (or
// module.exports) is (lib) => ({unitsPerMetre?, textures, defaults?, properties?}), calling
// lib's helpers (helpers.mjs) to make rooms and objects.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeLib } from './helpers.mjs';
import { validateLevel, textureNamesUsed, FORMAT, VERSION } from './validate.mjs';

export const LEVEL_KEYS = ['unitsPerMetre', 'textures', 'defaults', 'properties'];

export function buildFromFunction(levelFn) {
  const lib = makeLib();
  const returned = levelFn(lib) || {};
  for (const key of Object.keys(returned)) {
    if (!LEVEL_KEYS.includes(key)) {
      throw new Error(`the level returned "${key}": return only ${LEVEL_KEYS.join(', ')}, and put game data in properties() or object()`);
    }
  }
  const data = { format: FORMAT, version: VERSION };
  if (returned.unitsPerMetre !== undefined) {
    data.unitsPerMetre = returned.unitsPerMetre;
  }
  data.textures = returned.textures || {};
  if (returned.defaults) {
    data.defaults = returned.defaults;
  }
  const properties = { ...lib.levelProperties, ...(returned.properties || {}) };
  if (Object.keys(properties).length) {
    data.properties = properties;
  }
  data.rooms = lib.buildRooms(returned.defaults || {});
  if (lib.objects.length) {
    data.objects = lib.objects;
  }
  if (lib.groups.length) {
    data.editor = { groups: lib.groups };
  }
  const { errors } = validateLevel(data);
  if (errors.length) {
    throw new Error('the level has problems:\n  ' + errors.join('\n  '));
  }
  const used = textureNamesUsed(data);
  for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
    if (data.defaults && typeof data.defaults[field] === 'string') {
      used.add(data.defaults[field]);
    }
  }
  const warnings = Object.keys(data.textures).filter((t) => !used.has(t)).map((t) => `texture ${t} is never used`);
  return { data, warnings };
}

export async function buildFromScript(file) {
  const mod = await import(pathToFileURL(path.resolve(file)).href);
  const levelFn = typeof mod.default === 'function' ? mod.default : mod;
  if (typeof levelFn !== 'function') {
    throw new Error('a level script exports a function (lib) => level');
  }
  return buildFromFunction(levelFn);
}
```

`validateLevel`'s room errors are `room "a": ...`, so the test regex `/room "a": unknown wallTexture "brick"/`
matches inside the thrown message.

- [ ] **Step 6: Run the tests**

Run: `node --test "tools/rooms/test/*.test.mjs"`
Expected: PASS, every tools test.

- [ ] **Step 7: Commit**

```bash
git add tools/rooms/helpers.mjs tools/rooms/build.mjs tools/rooms/test/helpers.test.mjs tools/rooms/test/fixtures/scripts
git commit -m "bge-rooms: level-script helpers (from firstPerson) and the builder (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The command line, packaging and the guide

**Files:**
- Create: `tools/rooms/main.mjs`, `tools/rooms/cli.mjs`
- Create: `tools/rooms/test/cli.test.mjs`
- Modify: `package.json` (`bin`, `files`)
- Modify: `docs/room-levels.md` (new `## Building levels`)
- Modify: `specs/2026-12-10-room-level-toolkit-plan.md` (Plan 4 status)

**Interfaces:**
- Consumes: `buildFromScript` (build.mjs), `parseLevel`, `formatLevel` (format.mjs),
  `validateLevel` (validate.mjs).
- Produces:
  - `main.mjs` exports `async main(argv, io = console) → exit code`
    (0 ok, 1 problems, 2 usage);
  - `cli.mjs` is the `bge-rooms` bin.

- [ ] **Step 1: Write the failing tests**

`tools/rooms/test/cli.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../main.mjs';
import { validateLevel } from '../validate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');
const CLI = path.join(HERE, '..', 'cli.mjs');

function capture() {
  const lines = { log: [], warn: [], error: [] };
  return {
    lines,
    io: {
      log: (m) => lines.log.push(m),
      warn: (m) => lines.warn.push(m),
      error: (m) => lines.error.push(m)
    }
  };
}

test('build writes a valid level file and warns about unused textures', async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-')), 'deep', 'sample.rooms.json');
  const { io, lines } = capture();
  const code = await main(['build', path.join(FIXTURES, 'scripts', 'sample-level.js'), '-o', out], io);
  assert.equal(code, 0, lines.error.join('\n'));
  const data = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(validateLevel(data).errors, []);
  assert.match(lines.warn.join('\n'), /texture unused is never used/);
  assert.match(lines.log.join('\n'), /rooms/);
});

test('build reports a broken level and exits 1', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
  const script = path.join(dir, 'broken.mjs');
  fs.writeFileSync(script, "export default ({ room }) => { room('a', [0, 0, 1, -1], { wall: 'brick' }); return { textures: {} }; };\n");
  const { io, lines } = capture();
  assert.equal(await main(['build', script, '-o', path.join(dir, 'x.rooms.json')], io), 1);
  assert.match(lines.error.join('\n'), /unknown wallTexture "brick"/);
});

test('build without -o, or with another source type, is a usage error', async () => {
  const { io } = capture();
  assert.equal(await main(['build', 'level.js'], io), 2);
  assert.equal(await main(['build', 'map.tmj', '-o', 'x.rooms.json'], io), 2);
});

test('check passes good files and fails bad ones with the engine messages', async () => {
  const { io, lines } = capture();
  const good = path.join(FIXTURES, 'good', 'full.rooms.json');
  const bad = path.join(FIXTURES, 'bad', 'concave.rooms.json');
  assert.equal(await main(['check', good], io), 0);
  assert.equal(await main(['check', good, bad], io), 1);
  assert.match(lines.error.join('\n'), /concave\.rooms\.json: room "a": outline is not convex/);
});

test('check reports unreadable JSON', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
  const file = path.join(dir, 'broken.rooms.json');
  fs.writeFileSync(file, '{');
  const { io, lines } = capture();
  assert.equal(await main(['check', file], io), 1);
  assert.match(lines.error.join('\n'), /isn't valid JSON/);
});

test('no command prints usage', async () => {
  const { io, lines } = capture();
  assert.equal(await main([], io), 0);
  assert.match(lines.error.join('\n'), /bge-rooms build/);
  assert.equal(await main(['frobnicate'], io), 2);
});

test('the bin runs as a program', () => {
  const result = spawnSync(process.execPath, [CLI, 'check', path.join(FIXTURES, 'good', 'minimal.rooms.json')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /minimal\.rooms\.json: ok/);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test "tools/rooms/test/cli.test.mjs"`
Expected: FAIL, with `Cannot find module '../main.mjs'`.

- [ ] **Step 3: Write `main.mjs` and `cli.mjs`**

`tools/rooms/main.mjs`:

```js
// bge-rooms: builds and checks room level files (*.rooms.json). See docs/room-levels.md.

import fs from 'node:fs';
import path from 'node:path';
import { buildFromScript } from './build.mjs';
import { parseLevel, formatLevel } from './format.mjs';
import { validateLevel } from './validate.mjs';

const USAGE = [
  'Usage:',
  '  bge-rooms build <level.js|level.mjs> -o <out.rooms.json>',
  '  bge-rooms check <file.rooms.json>...'
].join('\n');

const SCRIPT_TYPES = ['.js', '.mjs', '.cjs'];

export async function main(argv, io = console) {
  const [command, ...rest] = argv;
  if (command === 'build') {
    return build(rest, io);
  }
  if (command === 'check') {
    return check(rest, io);
  }
  io.error(USAGE);
  return command === undefined || command === '--help' || command === '-h' ? 0 : 2;
}

async function build(args, io) {
  const o = args.indexOf('-o');
  const output = o >= 0 ? args[o + 1] : undefined;
  const inputs = args.filter((_, i) => i !== o && i !== o + 1);
  if (inputs.length !== 1 || !output) {
    io.error(USAGE);
    return 2;
  }
  const input = inputs[0];
  if (!SCRIPT_TYPES.includes(path.extname(input).toLowerCase())) {
    io.error(`${input}: build takes a level script (${SCRIPT_TYPES.join(', ')})`);
    return 2;
  }
  try {
    const { data, warnings } = await buildFromScript(input);
    for (const warning of warnings) {
      io.warn(`${input}: ${warning}`);
    }
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, formatLevel(data));
    io.log(`${input}: ${data.rooms.length} rooms, ${(data.objects || []).length} objects -> ${output}`);
    return 0;
  } catch (e) {
    io.error(`${input}: ${e.message}`);
    return 1;
  }
}

function check(files, io) {
  if (files.length === 0) {
    io.error(USAGE);
    return 2;
  }
  let failed = 0;
  for (const file of files) {
    let errors;
    try {
      errors = validateLevel(parseLevel(fs.readFileSync(file, 'utf8'), file)).errors;
    } catch (e) {
      errors = [e.message];
    }
    if (errors.length) {
      failed++;
      for (const error of errors) {
        io.error(`${file}: ${error}`);
      }
    } else {
      io.log(`${file}: ok`);
    }
  }
  return failed ? 1 : 0;
}
```

`tools/rooms/cli.mjs`:

```js
#!/usr/bin/env node
// The bge-rooms command (package.json bin). The work is in main.mjs, so tests can call it.
import { main } from './main.mjs';

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
```

The `parseLevel` error for unreadable JSON starts with the file name (`<file>: isn't valid JSON`),
so `check` prints it as `<file>: <file>: isn't valid JSON (...)`. Avoid the doubled name: in
`check`, call `parseLevel(text, 'file')` and strip the leading `file: ` from the message, or
call `JSON.parse` directly and write `isn't valid JSON (${e.message})`. Pick one, and make the
test's `/isn't valid JSON/` still match.

- [ ] **Step 4: Run the tests**

Run: `npm run test:tools`
Expected: PASS, every tools test.

- [ ] **Step 5: Packaging**

`package.json`:
- `"bin": { "bge-rooms": "tools/rooms/cli.mjs" }`.
- Add these to `files` after `"LICENSE-THIRD-PARTY.md"`:
  - `"tools/rooms/**/*.mjs"`
  - `"!tools/rooms/test/**"`

Check what ships with `npm pack --dry-run 2>&1 | grep tools/rooms`. Expected: `cli.mjs`,
`main.mjs`, `build.mjs`, `helpers.mjs`, `split.mjs`, `validate.mjs`, `format.mjs`, and nothing
from `test/`.

Check the bin works as an installed package would:

```bash
node tools/rooms/cli.mjs check tools/rooms/test/fixtures/good/minimal.rooms.json
```

Expected: `tools/rooms/test/fixtures/good/minimal.rooms.json: ok`, exit 0.

If the lockfile changes, it shouldn't: `bin` and `files` don't touch it. If it does, rewrite
any resolved URL to `registry.npmjs.org` before committing.

- [ ] **Step 6: The guide**

Add `## Building levels` to `docs/room-levels.md`. Put it after `## The level file` and its
subsections, and before `## Loading a level`:

````markdown
## Building levels

Write level files by hand, build them from a level script, or (later) import them from Tiled
or a Doom-format map. The `bge-rooms` tool ships with the engine:

```sh
npx bge-rooms build levels/reactor.js -o src/levels/reactor.rooms.json
npx bge-rooms check src/levels/reactor.rooms.json
```

`check` reports what the engine's loader would, with the same messages: run it in your build
or CI so a broken level never reaches a Roku. `build` checks what it writes.

### Level scripts

A level script exports a function that gets the helpers and returns the level's textures and
settings. Sizes are metres; rectangles are `[x0, z0, x1, z1]` in any corner order, x east and
z south (heading 0 faces north, -z).

```js
module.exports = ({ room, area, stairs, poly, deco, sides, object, properties }) => {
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
| `area(name, rect, opts)` | A room with blocks in it, cut into as few rectangles as the blocks allow. A block with `top` is a room of its own (a crate's top is its floor); without, it's solid (a pillar) |
| `stairs(name, rect, dir, floor0, steps, opts)` | A flight of rooms rising `rise` (default 0.5) each towards `dir` (`'n'`, `'s'`, `'e'`, `'w'`) |
| `poly(name, points, opts)` | A room from `[x, z]` points. A concave outline, or one with `opts.holes`, is split into convex rooms: `name`, `name 2`, … |
| `deco(side, from, to, opts)` | A stretch of a side with its own texture (`tex`, `w`, `h`) and edge options (`openingBottom`, `openingTop`, `solid`) |
| `sides(map)` | Edge options for whole sides: `{n: {openingBottom, openingTop, solid}, ...}` |
| `object(type, fields)` | A level object: `name`, `x`, `y`, `z`, `heading`, `room`, `properties` |
| `properties(fields)` | The level's own data |

Rooms get ids in the order they're made. `area`, `stairs` and split polygons record what they
made in `editor.groups`, so an editor can treat them as one thing.
````

- [ ] **Step 7: Roadmap**

In `specs/2026-12-10-room-level-toolkit-plan.md`, set row 4's status to
`` written: `...-plan-4-build-tool.md` ``.

- [ ] **Step 8: Full check**

Run: `npm run check`
Expected: lint, validate, `test:tools` and every test shard pass.

- [ ] **Step 9: Commit**

```bash
git add tools/rooms package.json docs/room-levels.md specs/2026-12-10-room-level-toolkit-plan.md
git commit -m "bge-rooms: build and check from the command line, shipped as the package's bin (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the tasks (controller)

- `npm run check` and a final whole-branch review.
- Try it from a consumer's side: `npm pack`, install the tarball into a temp dir, and run
  `npx bge-rooms check` on a fixture.
- Plan 6 note in the roadmap: firstPerson's level scripts return game keys (`title`, `player`,
  `drones`, `lights`, `tour`, …). The builder rejects those, so Plan 6 moves them to
  `properties()` and `object()`.
