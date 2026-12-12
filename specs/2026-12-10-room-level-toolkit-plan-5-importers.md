# Room Level Toolkit Plan 5: Importers (#977)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `bge-rooms build` also takes Tiled maps (`.tmj`) and Doom-format WADs (UDMF and
classic binary maps), writing `*.rooms.json` level files.

**Architecture:** Every importer turns its source into one intermediate shape: named shapes
(outlines in metres, any winding, maybe concave, maybe with holes), each with its room fields
and edge options along stretches of its outline, plus objects. One back end, `shapes.mjs`,
makes that into level data:
1. Snap every point to the millimetre.
2. Split concave or holed shapes into convex rooms, recording `split` groups.
3. Carry each stretch's options onto the room edges along it, cutting edges where options change.
4. Number rooms and objects.
5. Validate.

The modules:
- `import-tiled.mjs`: parsed `.tmj` to shapes.
- `wad.mjs`: reads WAD files and maps, from UDMF `TEXTMAP` or classic lumps, into one normalized
  map.
- `import-doom.mjs`: normalized map plus a mapping to shapes.
- `main.mjs`: picks the importer by file type.

All of these are browser-safe except `main.mjs`.

**Tech Stack:** Node 24 (CI), `node:test`, ES modules, `DataView` / `TextDecoder` for binary
WADs.

Spec: `specs/2026-12-10-room-level-toolkit-design.md` §5 (build tool: sources, snap and
validate). Roadmap: `specs/2026-12-10-room-level-toolkit-plan.md` (Plan 5). Plan 4
(`...-plan-4-build-tool.md`) built `tools/rooms/`: read `validate.mjs`, `split.mjs`,
`helpers.mjs`, `build.mjs`, `main.mjs` before starting.

## Global Constraints

- `tools/rooms/` is plain Node: no npm dependencies, `node:` built-ins only. It must run on
  Windows: build paths with `path.join` / `path.resolve`, and always write `\n`.
- Core modules touch no `fs`, no `process`, no `path` and no `Buffer`, so a browser can load
  them. They are `validate.mjs`, `format.mjs`, `split.mjs`, `helpers.mjs`, `shapes.mjs`,
  `import-tiled.mjs`, `wad.mjs` and `import-doom.mjs`. Binary input is a `Uint8Array`. Only
  `build.mjs`, `main.mjs` and `cli.mjs` use Node APIs.
- File format: `"format": "bge-rooms"`, `"version": 1`. Rooms and objects are in metres.
  Outlines are `[[x, z], ...]`, x east, z south, written clockwise from above (signed area < 0).
- Headings are radians: 0 faces -z, and increasing turns clockwise seen from above (forward is
  `(sin h, -cos h)`).
- Snapping: points, object positions, floors and ceilings round to 0.001 m
  (`Math.round(v * 1000) / 1000`); headings round to 0.0001 rad.
  Exception: a point cut into the middle of a diagonal edge (where a stretch's options start or
  end, not a stretch's own end) rounds to 1e-9 m instead, so it stays on the edge's line: the
  validator's convexity check allows almost no turn there, and a millimetre's offset fails it.
- Errors are thrown `Error`s whose message names the thing at fault. `main.mjs` prints
  `<input>: <message>`. Warnings are strings returned beside the data.
- `npm run test:tools` runs `node --test "tools/rooms/test/*.test.mjs"`. Helper modules under
  `test/` must not end in `.test.mjs`. `test/` isn't packaged (`package.json` `files` already has
  `!tools/rooms/test/**`).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and reference
  `(#977)` in the subject.

---

### Task 1: The shapes back end

**Files:**
- Create: `tools/rooms/shapes.mjs`
- Modify: `tools/rooms/build.mjs`: move the validation and unused-texture tail into
  `finishLevel` in `shapes.mjs`.
- Modify: `tools/rooms/helpers.mjs`: `poly()` snaps its points before its convexity check (the
  deferred Plan 4 fix).
- Test: `tools/rooms/test/shapes.test.mjs` (new), `tools/rooms/test/helpers.test.mjs` (one test
  added).

**Interfaces:**
- Consumes:
  - `splitOutline(outline, holes)` and `signedArea(points)` from `split.mjs`.
  - From `validate.mjs`: `validateLevel(data)`, `textureNamesUsed(data)`, `isConvex(points)`,
    `isNumber(v)`, `FORMAT` and `VERSION`.
- Produces:
  - `TOLERANCE` (0.002).
  - `snap(v) -> number`.
  - `snapPoint([x, z]) -> [x, z]`.
  - `liesAlong(a, b, outline) -> boolean`: whether the stretch a..b lies along an edge of the
    outline.
  - `finishLevel(data) -> {data, warnings}`: validates, throwing
    `the level has problems:\n  ...`, and warns `texture <name> is never used`.
  - `buildFromShapes(level) -> {data, warnings}`. `level` is
    `{unitsPerMetre?, textures?, defaults?, properties?, shapes, objects?, editor?}`.
    - Each shape is `{name, outline: [[x, z]...], holes?: [[[x, z]...]], room: {floor, ceiling, ...room fields, properties?}, edges?: [{a: [x, z], b: [x, z], options: {...edge fields}}]}`.
    - Each object is `{type, name?, x?, y?, z?, heading?, room?, properties?}`.

- [ ] **Step 1: Write the failing tests**

Create `tools/rooms/test/shapes.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFromShapes, liesAlong, snap, snapPoint } from '../shapes.mjs';
import { isConvex } from '../validate.mjs';
import { signedArea } from '../split.mjs';

const room = { floor: 0, ceiling: 3 };
const square = [[0, 0], [4, 0], [4, 4], [0, 4]];
const ends = (r, edge) => [r.outline[edge.index], r.outline[(edge.index + 1) % r.outline.length]].map((p) => p.join(',')).sort();
const length = (r, edge) => {
  const [a, b] = [r.outline[edge.index], r.outline[(edge.index + 1) % r.outline.length]];
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

test('snap rounds to the millimetre', () => {
  assert.equal(snap(1.23456), 1.235);
  assert.deepEqual(snapPoint([0.0004, -2.0006]), [0, -2.001]);
});

test('a convex shape is one room, clockwise, numbered, its fields kept and properties last', () => {
  const { data, warnings } = buildFromShapes({
    textures: { plate: 'p.png' },
    shapes: [{ name: 'hall', outline: square, room: { floor: 0, ceiling: 3, properties: { lit: true }, floorTexture: 'plate' } }]
  });
  assert.deepEqual(warnings, []);
  assert.equal(data.format, 'bge-rooms');
  assert.equal(data.version, 1);
  const hall = data.rooms[0];
  assert.deepEqual(Object.keys(hall), ['id', 'name', 'outline', 'floor', 'ceiling', 'floorTexture', 'properties']);
  assert.equal(hall.id, 0);
  assert.ok(signedArea(hall.outline) < 0);
  assert.deepEqual(hall.properties, { lit: true });
});

test('points snap before the convexity check, and repeats go', () => {
  const { data } = buildFromShapes({ shapes: [{ name: 'r', outline: [[0.0001, 0], [2, 0], [2, 2], [2, 2.0002], [0, 2], [0.0001, 0]], room }] });
  assert.equal(data.rooms[0].outline.length, 4);
  assert.ok(data.rooms[0].outline.every((p) => p.every((v) => v === snap(v))));
});

test('a concave shape is split into convex rooms, with a split group', () => {
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  const { data } = buildFromShapes({ shapes: [{ name: 'L', outline: L, room }] });
  assert.deepEqual(data.rooms.map((r) => r.name), ['L', 'L 2']);
  assert.ok(data.rooms.every((r) => isConvex(r.outline)));
  assert.deepEqual(data.editor.groups, [{ kind: 'split', name: 'L', rooms: [0, 1], outline: L }]);
});

test('a shape with holes records them', () => {
  const hole = [[1, 1], [3, 1], [3, 3], [1, 3]];
  const { data } = buildFromShapes({ shapes: [{ name: 'ring', outline: square, holes: [hole], room }] });
  const area = data.rooms.reduce((s, r) => s + Math.abs(signedArea(r.outline)), 0);
  assert.equal(area, 12);
  assert.deepEqual(data.editor.groups[0].holes, [hole]);
});

test('a stretch along part of an edge cuts the edge there and gives that part its options', () => {
  const { data } = buildFromShapes({ shapes: [{ name: 'r', outline: square, room, edges: [{ a: [4, 1], b: [4, 3], options: { openingBottom: 1, openingTop: 2 } }] }] });
  const r = data.rooms[0];
  assert.equal(r.outline.length, 6);
  assert.equal(r.edges.length, 1);
  assert.deepEqual(r.edges[0], { index: r.edges[0].index, openingBottom: 1, openingTop: 2 });
  assert.deepEqual(ends(r, r.edges[0]), ['4,1', '4,3']);
});

test('neighbouring stretches with the same options leave the edge whole', () => {
  const { data } = buildFromShapes({ shapes: [{ name: 'r', outline: square, room, edges: [
    { a: [4, 0], b: [4, 2], options: { solid: true } },
    { a: [4, 4], b: [4, 2], options: { solid: true } }
  ] }] });
  const r = data.rooms[0];
  assert.equal(r.outline.length, 4);
  assert.equal(r.edges.length, 1);
  assert.equal(r.edges[0].solid, true);
  assert.deepEqual(ends(r, r.edges[0]), ['4,0', '4,4']);
});

test('a stretch over a split shape reaches every piece along it', () => {
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  const { data } = buildFromShapes({
    textures: { brick: 'b.png' },
    shapes: [{ name: 'L', outline: L, room, edges: [{ a: [0, 4], b: [0, 0], options: { wallTexture: 'brick' } }] }]
  });
  let total = 0;
  for (const r of data.rooms) {
    for (const edge of r.edges || []) {
      assert.equal(edge.wallTexture, 'brick');
      assert.ok(ends(r, edge).every((p) => p.startsWith('0,')));
      total += length(r, edge);
    }
  }
  assert.equal(total, 4);
});

test('objects are numbered and snapped; headings round to 0.0001', () => {
  const { data } = buildFromShapes({ shapes: [{ name: 'r', outline: square, room }], objects: [
    { id: 9, type: 'spawn', name: 'start', x: 1.00049, y: 0, z: 2.0004, heading: Math.PI / 2 },
    { type: 'light', x: 2, y: 2.5, z: 2, properties: { range: 6 } }
  ] });
  assert.deepEqual(data.objects, [
    { id: 0, type: 'spawn', name: 'start', x: 1, y: 0, z: 2, heading: 1.5708 },
    { id: 1, type: 'light', x: 2, y: 2.5, z: 2, properties: { range: 6 } }
  ]);
});

test('editor state passes through; groups are added and empty lists dropped', () => {
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  const { data } = buildFromShapes({ editor: { storeys: [{ name: 'deck', floor: 0 }], grid: 0.1 }, shapes: [{ name: 'L', outline: L, room }] });
  assert.deepEqual(Object.keys(data.editor), ['storeys', 'grid', 'groups']);
  const { data: plain } = buildFromShapes({ editor: { storeys: [] }, shapes: [{ name: 'r', outline: square, room }] });
  assert.equal(plain.editor, undefined);
});

test('header fields: unitsPerMetre, textures, defaults and properties when given', () => {
  const { data } = buildFromShapes({ unitsPerMetre: 32, textures: { a: 'a.png' }, defaults: { wallTexture: 'a' }, properties: { title: 'T' }, shapes: [{ name: 'r', outline: square, room }] });
  assert.deepEqual(Object.keys(data), ['format', 'version', 'unitsPerMetre', 'textures', 'defaults', 'properties', 'rooms']);
  const { data: bare } = buildFromShapes({ defaults: {}, properties: {}, shapes: [{ name: 'r', outline: square, room }] });
  assert.deepEqual(Object.keys(bare), ['format', 'version', 'textures', 'rooms']);
});

test('problems are errors: names, degenerate outlines, a level that fails validation', () => {
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'a', outline: square, room }, { name: 'a', outline: square, room }] }), /^Error: duplicate room name a$/);
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'L 2', outline: square, room }, { name: 'L', outline: L, room }] }), /duplicate room name L 2/);
  assert.throws(() => buildFromShapes({ shapes: [{ name: '', outline: square, room }] }), /every shape needs a name/);
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'flat', outline: [[0, 0], [1, 0], [2, 0]], room }] }), /^Error: flat: an outline needs at least 3 points enclosing some area$/);
  assert.throws(() => buildFromShapes({ textures: {}, shapes: [{ name: 'r', outline: square, room: { ...room, wallTexture: 'brick' } }] }), /the level has problems:\n {2}room "r": unknown wallTexture "brick"/);
});

test('liesAlong: on an edge\'s line and overlapping it', () => {
  assert.equal(liesAlong([4, 1], [4, 3], square), true);
  assert.equal(liesAlong([4.001, 1], [4.001, 3], square), true);
  assert.equal(liesAlong([4, 4], [4, 6], square), false);
  assert.equal(liesAlong([3, 1], [3, 3], square), false);
});
```

Add to `tools/rooms/test/helpers.test.mjs`, at the end:

```js
test('poly() snaps its points before checking convexity', () => {
  // convex as written; rounded to millimetres the point at x 1 is a notch
  const points = [[0, 0], [2, 0], [2, -1.0016], [1, -1.0012], [0, -1.0006]];
  const { data } = buildFromFunction(({ poly }) => {
    poly('p', points);
    return { textures: {} };
  });
  assert.deepEqual(validateLevel(data).errors, []);
  assert.ok(data.rooms.every((r) => isConvex(r.outline)));
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm run test:tools`
Expected: `shapes.test.mjs` fails with `Cannot find module '.../shapes.mjs'`. The new
helpers test fails with `the level has problems:` and `outline is not convex`.

- [ ] **Step 3: Write `tools/rooms/shapes.mjs`**

```js
// The importers' back end. An importer gives named shapes (outlines in metres, any winding,
// maybe concave, maybe with holes) with their room fields and edge options along stretches of
// their outline, plus objects. buildFromShapes() snaps every point to the millimetre, splits
// shapes into convex rooms (recording a split group, as poly() does), carries each stretch's
// options onto the room edges along it, numbers rooms and objects, and validates.
// No Node APIs.

import { splitOutline, signedArea } from './split.mjs';
import { validateLevel, textureNamesUsed, isConvex, isNumber, FORMAT, VERSION } from './validate.mjs';

// Room edges within this distance (metres) of a stretch's line, overlapping it by more than
// this, take the stretch's options.
export const TOLERANCE = 0.002;

export function snap(v) {
  return Math.round(v * 1000) / 1000;
}

export const snapPoint = ([x, z]) => [snap(x), snap(z)];

// The points without repeats (a repeated first point closing the loop included).
function dropRepeats(points) {
  return points.filter((p, i) => {
    const q = points[(i + 1) % points.length];
    return points.length < 2 || p[0] !== q[0] || p[1] !== q[1];
  });
}

const clockwise = (p) => (signedArea(p) < 0 ? p : p.slice().reverse());

// Where the stretch a..b lies along the edge p..q: its span t0..t1 (metres from p) and the
// edge's length and direction, or null when it's off the edge's line or doesn't overlap it.
function overlap(p, q, a, b) {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (len < TOLERANCE) {
    return null;
  }
  const ux = (q[0] - p[0]) / len;
  const uz = (q[1] - p[1]) / len;
  const off = (s) => Math.abs((s[0] - p[0]) * uz - (s[1] - p[1]) * ux);
  if (off(a) > TOLERANCE || off(b) > TOLERANCE) {
    return null;
  }
  const along = (s) => (s[0] - p[0]) * ux + (s[1] - p[1]) * uz;
  const t0 = Math.max(0, Math.min(along(a), along(b)));
  const t1 = Math.min(len, Math.max(along(a), along(b)));
  return t1 - t0 > TOLERANCE ? { t0, t1, len, ux, uz } : null;
}

export function liesAlong(a, b, outline) {
  return outline.some((p, i) => overlap(p, outline[(i + 1) % outline.length], a, b) !== null);
}

const optionsKey = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));

// The edge p..q cut where the stretches along it start and end: each part's first point and
// the options of the stretches over it (later stretches win). Neighbouring parts with the same
// options are one part.
function cutEdge(p, q, stretches) {
  const hits = [];
  for (const s of stretches) {
    const o = overlap(p, q, s.a, s.b);
    if (o) {
      hits.push({ ...o, stretch: s });
    }
  }
  if (hits.length === 0) {
    return [{ from: p, options: {} }];
  }
  const { len, ux, uz } = hits[0];
  const cuts = [0, len];
  for (const h of hits) {
    for (const t of [h.t0, h.t1]) {
      if (t > TOLERANCE && t < len - TOLERANCE && cuts.every((c) => Math.abs(c - t) > TOLERANCE)) {
        cuts.push(t);
      }
    }
  }
  cuts.sort((x, y) => x - y);
  const along = (s) => (s[0] - p[0]) * ux + (s[1] - p[1]) * uz;
  const off = (s) => Math.abs((s[0] - p[0]) * uz - (s[1] - p[1]) * ux);
  const pointAt = (t) => {
    if (t === 0) {
      return p;
    }
    // a stretch's own end where it's exactly on the edge, so straight walls stay straight
    for (const h of hits) {
      for (const e of [h.stretch.a, h.stretch.b]) {
        if (Math.abs(along(e) - t) < 1e-9 && off(e) < 1e-9) {
          return e;
        }
      }
    }
    return [p[0] + ux * t, p[1] + uz * t];
  };
  const parts = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const mid = (cuts[i] + cuts[i + 1]) / 2;
    const options = Object.assign({}, ...hits.filter((h) => mid > h.t0 && mid < h.t1).map((h) => h.stretch.options));
    if (parts.length && optionsKey(parts[parts.length - 1].options) === optionsKey(options)) {
      continue;
    }
    parts.push({ from: pointAt(cuts[i]), options });
  }
  return parts;
}

// A convex piece's outline with its edges cut where stretches' options change, and the edges
// that have options.
function carryEdges(piece, stretches) {
  const outline = [];
  const edges = [];
  piece.forEach((p, i) => {
    for (const part of cutEdge(p, piece[(i + 1) % piece.length], stretches)) {
      if (Object.keys(part.options).length) {
        edges.push({ index: outline.length, ...part.options });
      }
      outline.push(part.from);
    }
  });
  return { outline, edges };
}

// Validates built level data, throwing every problem, and warns about textures never used.
export function finishLevel(data) {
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
  // names ignore case, as validation (and the engine) treat them
  const usedFolded = new Set([...used].map((t) => t.toLowerCase()));
  const warnings = Object.keys(data.textures).filter((t) => !usedFolded.has(t.toLowerCase())).map((t) => `texture ${t} is never used`);
  return { data, warnings };
}

export function buildFromShapes(level) {
  const rooms = [];
  const names = new Set();
  const groups = [];
  const addRoom = (name, outline, edges, fields) => {
    if (names.has(name)) {
      throw new Error('duplicate room name ' + name);
    }
    names.add(name);
    const { properties, ...rest } = fields;
    const room = { id: rooms.length, name, outline, ...rest };
    if (edges.length) {
      room.edges = edges;
    }
    if (properties && Object.keys(properties).length) {
      room.properties = { ...properties };
    }
    rooms.push(room);
    return room.id;
  };
  for (const shape of level.shapes || []) {
    const name = shape.name;
    if (typeof name !== 'string' || name === '') {
      throw new Error('every shape needs a name');
    }
    const outline = dropRepeats(shape.outline.map(snapPoint));
    const holes = (shape.holes || []).map((h) => dropRepeats(h.map(snapPoint)));
    if (outline.length < 3 || Math.abs(signedArea(outline)) < 1e-6) {
      throw new Error(`${name}: an outline needs at least 3 points enclosing some area`);
    }
    const stretches = (shape.edges || []).map((e) => ({ a: snapPoint(e.a), b: snapPoint(e.b), options: e.options }));
    const fields = shape.room || {};
    if (holes.length === 0 && isConvex(outline)) {
      const carried = carryEdges(clockwise(outline), stretches);
      addRoom(name, carried.outline, carried.edges, fields);
      continue;
    }
    let pieces;
    try {
      pieces = splitOutline(outline, holes);
    } catch (e) {
      throw new Error(`${name}: ${e.message}`);
    }
    const ids = pieces.map((piece, i) => {
      const carried = carryEdges(piece, stretches);
      return addRoom(i === 0 ? name : `${name} ${i + 1}`, carried.outline, carried.edges, fields);
    });
    const group = { kind: 'split', name, rooms: ids, outline };
    if (holes.length) {
      group.holes = holes;
    }
    groups.push(group);
  }
  const objects = (level.objects || []).map((src, i) => {
    const { id, ...fields } = src;
    const obj = { id: i, ...fields };
    for (const axis of ['x', 'y', 'z']) {
      if (isNumber(obj[axis])) {
        obj[axis] = snap(obj[axis]);
      }
    }
    if (isNumber(obj.heading)) {
      obj.heading = Math.round(obj.heading * 10000) / 10000;
    }
    return obj;
  });
  const data = { format: FORMAT, version: VERSION };
  if (level.unitsPerMetre !== undefined) {
    data.unitsPerMetre = level.unitsPerMetre;
  }
  data.textures = level.textures || {};
  for (const key of ['defaults', 'properties']) {
    if (level[key] && Object.keys(level[key]).length) {
      data[key] = level[key];
    }
  }
  data.rooms = rooms;
  if (objects.length) {
    data.objects = objects;
  }
  const editor = { ...(level.editor || {}) };
  if (groups.length) {
    editor.groups = [...(editor.groups || []), ...groups];
  }
  for (const key of Object.keys(editor)) {
    if (Array.isArray(editor[key]) && editor[key].length === 0) {
      delete editor[key];
    }
  }
  if (Object.keys(editor).length) {
    data.editor = editor;
  }
  return finishLevel(data);
}
```

- [ ] **Step 4: Use `finishLevel` in `build.mjs`**

In `tools/rooms/build.mjs`, change the imports to:

```js
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeLib } from './helpers.mjs';
import { FORMAT, VERSION } from './validate.mjs';
import { finishLevel } from './shapes.mjs';
```

Replace everything in `buildFromFunction` from `const { errors } = validateLevel(data);` to the
end of the function with:

```js
  return finishLevel(data);
}
```

- [ ] **Step 5: Snap in `poly()`**

In `tools/rooms/helpers.mjs`, import the snapping:

```js
import { snapPoint } from './shapes.mjs';
```

In `poly()`, change the two copying lines to snap as they copy:

```js
  // copies, so a caller reusing its arrays can't change the level afterwards; snapped to the
  // millimetre first, so the convexity check sees the points the file will hold
  const pts = points.map(snapPoint);
```

```js
  const holes = opts.holes ? opts.holes.map((h) => h.map(snapPoint)) : null;
```

The `deepEqual` checks in `helpers.test.mjs` on `group.outline` and `group.holes` still hold:
those points are whole metres.

- [ ] **Step 6: Run the tests**

Run: `npm run test:tools`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add tools/rooms/shapes.mjs tools/rooms/build.mjs tools/rooms/helpers.mjs tools/rooms/test/shapes.test.mjs tools/rooms/test/helpers.test.mjs
git commit -m "bge-rooms: shapes back end for importers: snap, split, carry edge options (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The Tiled importer

**Files:**
- Create: `tools/rooms/import-tiled.mjs`
- Create: `tools/rooms/test/fixtures/tiled/deck.tmj`
- Test: `tools/rooms/test/tiled.test.mjs`

**Interfaces:**
- Consumes: `liesAlong(a, b, outline)` from `shapes.mjs`; `isObject`, `isNumber` from
  `validate.mjs`; `buildFromShapes(level)` (in tests).
- Produces: `importTiled(map, {texturePath?}) -> {level, warnings}`. `map` is the parsed
  `.tmj` JSON. `texturePath(p) -> p'` rewrites a `texture:` property's file path (default:
  unchanged). `level` is Task 1's `buildFromShapes` input.

How Tiled maps to rooms:
- **Units.** Pixels divided by `pixelsPerMetre` give metres. `pixelsPerMetre` is a map property;
  the map's tile width is the default. Tiled's y runs down the map, which is our z: no flip.
- **Layers.**
  - Each object layer is a storey, recorded in `editor.storeys` as `{name, floor}`.
  - Its properties that are room fields are defaults for its rooms. Room fields are `floor`,
    `ceiling`, `wallTexture`, `floorTexture`, `ceilingTexture`, `sky`, `wallTileWidth`,
    `wallTileHeight` and `wallTextureFit`.
  - Its other properties go into each of its rooms' `properties`.
  - A group layer's offset and properties pass down to the layers in it. A layer's own
    properties win over its groups'.
  - Tile and image layers are ignored.
- **Rooms.**
  - Rectangles (rotation allowed) and polygons are rooms.
  - A room's name is the object's name, or `room <id>` if it has none.
  - Custom properties that are room fields set those fields; the rest are room properties.
  - `floor` defaults to 0 and `ceiling` to floor + 3.
- **Polylines.**
  - Each segment must lie along an edge of at least one room in the same layer, otherwise it's
    an error.
  - Its custom properties set those edges' options: `openingBottom`, `openingTop`, `solid`,
    `wallTexture`, `wallTileWidth`, `wallTileHeight` and `wallTextureFit`.
  - Any other property is a warning.
- **Points.**
  - Points are objects, with Tiled's Class as `type` (JSON `type`, or `class` from Tiled 1.9 on).
    A point without one is an error.
  - Its `name` is the object's name.
  - Position is x and z from the point. y is the `y` property (metres), otherwise the layer's
    floor.
  - Heading is the `heading` property (radians), otherwise the rotation in radians if it's
    non-zero. Tiled turns clockwise on screen, and so does our heading.
  - The `room` property passes through. Other properties become the object's `properties`.
- **Skipped objects.** Ellipses, text and tile objects are left out with a warning.
- **Map properties.**
  - `unitsPerMetre` passes through.
  - `pixelsPerMetre` is used for units.
  - `texture:<name>` (a file property) adds a texture.
  - `wallTexture`, `floorTexture`, `ceilingTexture`, `wallTileWidth` and `wallTileHeight` go to
    the level's `defaults`.
  - Everything else goes to the level's `properties`.
- **Maps it rejects.** Anything that isn't a map (`type` isn't `"map"`) is an error, and so are
  non-orthogonal maps.

- [ ] **Step 1: Write the fixture map**

Create `tools/rooms/test/fixtures/tiled/deck.tmj`:

```json
{
  "type": "map",
  "version": "1.10",
  "tiledversion": "1.10.2",
  "orientation": "orthogonal",
  "renderorder": "right-down",
  "width": 16,
  "height": 16,
  "tilewidth": 32,
  "tileheight": 32,
  "infinite": false,
  "nextlayerid": 5,
  "nextobjectid": 9,
  "properties": [
    { "name": "texture:panel", "type": "file", "value": "textures/panel.png" },
    { "name": "texture:pipes", "type": "file", "value": "textures/pipes.png" },
    { "name": "texture:plate", "type": "file", "value": "textures/plate.png" },
    { "name": "title", "type": "string", "value": "Deck" },
    { "name": "unitsPerMetre", "type": "int", "value": 32 },
    { "name": "wallTexture", "type": "string", "value": "pipes" }
  ],
  "tilesets": [],
  "layers": [
    { "id": 1, "name": "floor", "type": "tilelayer", "width": 16, "height": 16, "data": [], "x": 0, "y": 0, "opacity": 1, "visible": true },
    {
      "id": 2, "name": "deck 1", "type": "objectgroup", "draworder": "topdown", "x": 0, "y": 0, "opacity": 1, "visible": true,
      "properties": [
        { "name": "ceiling", "type": "float", "value": 3 },
        { "name": "floor", "type": "float", "value": 0 },
        { "name": "floorTexture", "type": "string", "value": "plate" },
        { "name": "space", "type": "bool", "value": false }
      ],
      "objects": [
        { "id": 1, "name": "hall", "type": "", "x": 0, "y": 0, "width": 128, "height": 96, "rotation": 0, "visible": true },
        {
          "id": 2, "name": "nook", "type": "", "x": 128, "y": 0, "width": 0, "height": 0, "rotation": 0, "visible": true,
          "polygon": [{ "x": 0, "y": 0 }, { "x": 64, "y": 0 }, { "x": 64, "y": 96 }, { "x": 32, "y": 48 }, { "x": 0, "y": 96 }],
          "properties": [{ "name": "ceiling", "type": "float", "value": 2.5 }]
        },
        {
          "id": 3, "name": "", "type": "", "x": 128, "y": 32, "width": 0, "height": 0, "rotation": 0, "visible": true,
          "polyline": [{ "x": 0, "y": 0 }, { "x": 0, "y": 32 }],
          "properties": [
            { "name": "openingBottom", "type": "float", "value": 0.5 },
            { "name": "openingTop", "type": "float", "value": 2 },
            { "name": "wallTexture", "type": "string", "value": "panel" }
          ]
        },
        { "id": 4, "name": "start", "type": "spawn", "x": 32, "y": 32, "width": 0, "height": 0, "rotation": 90, "visible": true, "point": true },
        { "id": 5, "name": "", "type": "", "x": 0, "y": 128, "width": 32, "height": 32, "rotation": 0, "visible": true, "ellipse": true },
        { "id": 6, "name": "ramp", "type": "", "x": 0, "y": 160, "width": 64, "height": 32, "rotation": 90, "visible": true }
      ]
    },
    {
      "id": 3, "name": "upper", "type": "group", "x": 0, "y": 0, "offsetx": 320, "offsety": 0, "opacity": 1, "visible": true,
      "properties": [{ "name": "floor", "type": "float", "value": 3 }],
      "layers": [
        {
          "id": 4, "name": "deck 2", "type": "objectgroup", "draworder": "topdown", "x": 0, "y": 0, "opacity": 1, "visible": true,
          "properties": [{ "name": "ceiling", "type": "float", "value": 6 }],
          "objects": [
            {
              "id": 7, "name": "loft", "type": "", "x": 0, "y": 0, "width": 64, "height": 64, "rotation": 0, "visible": true,
              "properties": [{ "name": "lit", "type": "bool", "value": true }]
            },
            {
              "id": 8, "name": "", "type": "light", "x": 32, "y": 32, "width": 0, "height": 0, "rotation": 0, "visible": true, "point": true,
              "properties": [
                { "name": "color", "type": "color", "value": "#ffffc080" },
                { "name": "y", "type": "float", "value": 5.5 }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

- [ ] **Step 2: Write the failing tests**

Create `tools/rooms/test/tiled.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importTiled } from '../import-tiled.mjs';
import { buildFromShapes } from '../shapes.mjs';
import { isConvex } from '../validate.mjs';

const DECK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'tiled', 'deck.tmj');
const loadDeck = () => JSON.parse(fs.readFileSync(DECK, 'utf8'));
const byName = (data, name) => data.rooms.find((r) => r.name === name);
const ends = (r, edge) => [r.outline[edge.index], r.outline[(edge.index + 1) % r.outline.length]].map((p) => p.join(',')).sort();
const pointSet = (outline) => outline.map((p) => p.join(',')).sort();
const tiny = (objects, properties = []) => ({ type: 'map', orientation: 'orthogonal', tilewidth: 32, properties, layers: [{ type: 'objectgroup', name: 'l', objects }] });
const prop = (name, value, type = 'string') => ({ name, type, value });

function buildDeck(options) {
  const { level, warnings } = importTiled(loadDeck(), options);
  const built = buildFromShapes(level);
  return { data: built.data, warnings: [...warnings, ...built.warnings] };
}

test('map properties: unitsPerMetre, textures, defaults and level properties', () => {
  const { data, warnings } = buildDeck();
  assert.deepEqual(warnings, ["object 5: ellipses aren't imported"]);
  assert.equal(data.unitsPerMetre, 32);
  assert.deepEqual(data.textures, { panel: 'textures/panel.png', pipes: 'textures/pipes.png', plate: 'textures/plate.png' });
  assert.deepEqual(data.defaults, { wallTexture: 'pipes' });
  assert.deepEqual(data.properties, { title: 'Deck' });
});

test('a rectangle is a room with its layer\'s fields and properties', () => {
  const { data } = buildDeck();
  const hall = byName(data, 'hall');
  assert.deepEqual(pointSet(hall.outline).filter((p) => !p.startsWith('4,1') && !p.startsWith('4,2')), ['0,0', '0,3', '4,0', '4,3']);
  assert.equal(hall.floor, 0);
  assert.equal(hall.ceiling, 3);
  assert.equal(hall.floorTexture, 'plate');
  assert.deepEqual(hall.properties, { space: false });
});

test('a polyline along rooms\' edges sets those edges\' options in each room', () => {
  const { data } = buildDeck();
  const hall = byName(data, 'hall');
  assert.equal(hall.edges.length, 1);
  assert.deepEqual(ends(hall, hall.edges[0]), ['4,1', '4,2']);
  assert.equal(hall.edges[0].openingBottom, 0.5);
  assert.equal(hall.edges[0].openingTop, 2);
  assert.equal(hall.edges[0].wallTexture, 'panel');
  const nookEdges = data.rooms.filter((r) => r.name.startsWith('nook')).flatMap((r) => (r.edges || []).map((e) => ends(r, e)));
  assert.deepEqual(nookEdges, [['4,1', '4,2']]);
});

test('a concave polygon is split, keeping its own fields', () => {
  const { data } = buildDeck();
  const group = data.editor.groups.find((g) => g.name === 'nook');
  assert.equal(group.kind, 'split');
  assert.ok(group.rooms.length >= 2);
  for (const id of group.rooms) {
    assert.ok(isConvex(data.rooms[id].outline));
    assert.equal(data.rooms[id].ceiling, 2.5);
  }
});

test('a rotated rectangle turns about its top-left corner', () => {
  const { data } = buildDeck();
  assert.deepEqual(pointSet(byName(data, 'ramp').outline), ['-1,5', '-1,7', '0,5', '0,7']);
});

test('group layers pass down their offset and properties; storeys are recorded', () => {
  const { data } = buildDeck();
  const loft = byName(data, 'loft');
  assert.deepEqual(pointSet(loft.outline), ['10,0', '10,2', '12,0', '12,2']);
  assert.equal(loft.floor, 3);
  assert.equal(loft.ceiling, 6);
  assert.deepEqual(loft.properties, { lit: true });
  assert.deepEqual(data.editor.storeys, [{ name: 'deck 1', floor: 0 }, { name: 'deck 2', floor: 3 }]);
});

test('points are objects: Class as type, y from a property or the floor, heading from rotation', () => {
  const { data } = buildDeck();
  assert.deepEqual(data.objects, [
    { id: 0, type: 'spawn', name: 'start', x: 1, y: 0, z: 1, heading: 1.5708 },
    { id: 1, type: 'light', x: 11, y: 5.5, z: 1, properties: { color: '#ffffc080' } }
  ]);
});

test('texturePath rewrites texture files', () => {
  const { data } = buildDeck({ texturePath: (p) => '../maps/' + p });
  assert.equal(data.textures.plate, '../maps/textures/plate.png');
});

test('pixelsPerMetre overrides the tile width; heading and room properties pass to points', () => {
  const { level } = importTiled(tiny([
    { id: 1, name: 'r', x: 0, y: 0, width: 64, height: 64 },
    { id: 2, name: '', type: 'exit', x: 32, y: 32, point: true, properties: [prop('heading', 1, 'float'), prop('room', 'r')] }
  ], [prop('pixelsPerMetre', 64, 'int')]));
  assert.deepEqual(level.shapes[0].outline, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.deepEqual(level.objects, [{ type: 'exit', x: 0.5, y: 0, z: 0.5, heading: 1, room: 'r' }]);
  assert.equal(level.shapes[0].name, 'r');
});

test('an unnamed room is named by its id; Tiled 1.9\'s class names a point\'s type', () => {
  const { level } = importTiled(tiny([
    { id: 4, name: '', x: 0, y: 0, width: 32, height: 32 },
    { id: 5, name: '', class: 'spawn', x: 16, y: 16, point: true }
  ]));
  assert.equal(level.shapes[0].name, 'room 4');
  assert.equal(level.objects[0].type, 'spawn');
});

test('a polyline\'s other properties are warnings', () => {
  const { warnings } = importTiled(tiny([
    { id: 1, name: 'r', x: 0, y: 0, width: 64, height: 64 },
    { id: 2, name: '', x: 0, y: 0, polyline: [{ x: 0, y: 0 }, { x: 0, y: 64 }], properties: [prop('solid', true, 'bool'), prop('colour', 'red')] }
  ]));
  assert.deepEqual(warnings, ["object 2: colour isn't an edge option"]);
});

test('problems are errors', () => {
  assert.throws(() => importTiled({ type: 'tileset' }), /isn't a Tiled map/);
  assert.throws(() => importTiled({ ...tiny([]), orientation: 'isometric' }), /is isometric: only orthogonal maps are imported/);
  assert.throws(() => importTiled({ ...tiny([]), tilewidth: 0 }), /pixelsPerMetre \(or the tile width\) must be a number above 0/);
  assert.throws(() => importTiled(tiny([{ id: 3, name: 'p', x: 0, y: 0, point: true }])), /^Error: object 3 \(p\): a point needs a Class \(its object type\)$/);
  assert.throws(() => importTiled(tiny([
    { id: 1, name: 'r', x: 0, y: 0, width: 64, height: 64 },
    { id: 2, name: '', x: 32, y: 0, polyline: [{ x: 0, y: 0 }, { x: 0, y: 64 }] }
  ])), /^Error: object 2: segment 0 doesn't lie along a room's edge in its layer$/);
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npm run test:tools`
Expected: `tiled.test.mjs` fails with `Cannot find module '.../import-tiled.mjs'`.

- [ ] **Step 4: Write `tools/rooms/import-tiled.mjs`**

```js
// Tiled maps (.tmj, orthogonal) to the shapes buildFromShapes() takes. Each object layer is a
// storey: its properties that are room fields are defaults for its rooms, and the rest go into
// each room's properties; a group layer's offset and properties pass to the layers in it.
// Rectangles (rotated too) and polygons are rooms, named by the object's name, their custom
// properties room fields or room properties. A polyline lying along rooms' edges in its layer
// sets those edges' options. Points are objects: Class as type, y (metres) and room from custom
// properties, heading from the rotation. Map properties: unitsPerMetre, pixelsPerMetre (default
// the tile width), texture:<name> (the texture's image file), the level's defaults, and the rest
// as level properties. Metres are pixels / pixelsPerMetre; Tiled's y down the map is z.
// No Node APIs.

import { isObject, isNumber } from './validate.mjs';
import { liesAlong } from './shapes.mjs';

const ROOM_FIELDS = ['floor', 'ceiling', 'wallTexture', 'floorTexture', 'ceilingTexture', 'sky', 'wallTileWidth', 'wallTileHeight', 'wallTextureFit'];
const DEFAULT_FIELDS = ['wallTexture', 'floorTexture', 'ceilingTexture', 'wallTileWidth', 'wallTileHeight'];
const EDGE_FIELDS = ['openingBottom', 'openingTop', 'solid', 'wallTexture', 'wallTileWidth', 'wallTileHeight', 'wallTextureFit'];
const HEADROOM = 3;
const TEXTURE_PREFIX = 'texture:';

const propertyMap = (list) => Object.fromEntries((Array.isArray(list) ? list : []).map((p) => [p.name, p.value]));

// The properties named in `fields`, and the rest.
function divide(properties, fields) {
  const named = {};
  const rest = {};
  for (const [key, value] of Object.entries(properties)) {
    (fields.includes(key) ? named : rest)[key] = value;
  }
  return [named, rest];
}

// The object layers, depth first, each with its offset and its properties over its groups'.
function* objectLayers(layers, ox, oy, inherited) {
  for (const layer of layers) {
    const x = ox + (layer.offsetx || 0);
    const y = oy + (layer.offsety || 0);
    const properties = { ...inherited, ...propertyMap(layer.properties) };
    if (layer.type === 'group') {
      yield* objectLayers(layer.layers || [], x, y, properties);
    } else if (layer.type === 'objectgroup') {
      yield { name: layer.name, objects: layer.objects || [], ox: x, oy: y, properties };
    }
  }
}

function pointObject(obj, properties, [x, z], floor, angle, label) {
  const type = obj.type || obj.class;
  if (!type) {
    throw new Error(`${label}: a point needs a Class (its object type)`);
  }
  const { y, heading, room, ...rest } = properties;
  const out = { type };
  if (obj.name) {
    out.name = obj.name;
  }
  out.x = x;
  out.y = y ?? floor;
  out.z = z;
  if (heading !== undefined) {
    out.heading = heading;
  } else if (angle !== 0) {
    out.heading = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }
  if (room !== undefined) {
    out.room = room;
  }
  if (Object.keys(rest).length) {
    out.properties = rest;
  }
  return out;
}

export function importTiled(map, options = {}) {
  const texturePath = options.texturePath || ((p) => p);
  if (!isObject(map) || map.type !== 'map') {
    throw new Error("isn't a Tiled map (.tmj)");
  }
  if ((map.orientation || 'orthogonal') !== 'orthogonal') {
    throw new Error(`is ${map.orientation}: only orthogonal maps are imported`);
  }
  const mapProperties = propertyMap(map.properties);
  const ppm = mapProperties.pixelsPerMetre ?? map.tilewidth;
  if (!(isNumber(ppm) && ppm > 0)) {
    throw new Error('pixelsPerMetre (or the tile width) must be a number above 0');
  }
  const warnings = [];
  const level = { textures: {}, defaults: {}, properties: {}, shapes: [], objects: [], editor: { storeys: [] } };
  for (const [name, value] of Object.entries(mapProperties)) {
    if (name === 'unitsPerMetre') {
      level.unitsPerMetre = value;
    } else if (name.startsWith(TEXTURE_PREFIX)) {
      level.textures[name.slice(TEXTURE_PREFIX.length)] = texturePath(value);
    } else if (DEFAULT_FIELDS.includes(name)) {
      level.defaults[name] = value;
    } else if (name !== 'pixelsPerMetre') {
      level.properties[name] = value;
    }
  }
  const lines = [];
  for (const layer of objectLayers(map.layers || [], 0, 0, {})) {
    const [layerFields, layerProperties] = divide(layer.properties, ROOM_FIELDS);
    const layerFloor = layerFields.floor ?? 0;
    level.editor.storeys.push({ name: layer.name, floor: layerFloor });
    const layerShapes = [];
    for (const obj of layer.objects) {
      const label = `object ${obj.id}${obj.name ? ` (${obj.name})` : ''}`;
      const kind = obj.ellipse ? 'ellipses' : obj.text ? 'text objects' : obj.gid !== undefined ? 'tile objects' : null;
      if (kind) {
        warnings.push(`${label}: ${kind} aren't imported`);
        continue;
      }
      const angle = ((obj.rotation || 0) * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Tiled turns an object clockwise (y down) about its x, y
      const toMetres = (dx, dy) => [(layer.ox + obj.x + dx * cos - dy * sin) / ppm, (layer.oy + obj.y + dx * sin + dy * cos) / ppm];
      const properties = propertyMap(obj.properties);
      if (obj.point) {
        level.objects.push(pointObject(obj, properties, toMetres(0, 0), layerFloor, angle, label));
        continue;
      }
      if (obj.polyline) {
        lines.push({ label, layerShapes, points: obj.polyline.map((p) => toMetres(p.x, p.y)), properties });
        continue;
      }
      const points = obj.polygon
        ? obj.polygon.map((p) => toMetres(p.x, p.y))
        : [[0, 0], [obj.width, 0], [obj.width, obj.height], [0, obj.height]].map(([dx, dy]) => toMetres(dx, dy));
      const [fields, roomProperties] = divide(properties, ROOM_FIELDS);
      const { floor: ownFloor, ceiling, ...rest } = { ...layerFields, ...fields };
      const floor = ownFloor ?? 0;
      const room = { floor, ceiling: ceiling ?? floor + HEADROOM, ...rest };
      const allProperties = { ...layerProperties, ...roomProperties };
      if (Object.keys(allProperties).length) {
        room.properties = allProperties;
      }
      const shape = { name: obj.name || `room ${obj.id}`, outline: points, room, edges: [] };
      level.shapes.push(shape);
      layerShapes.push(shape);
    }
  }
  for (const line of lines) {
    const [edgeOptions, others] = divide(line.properties, EDGE_FIELDS);
    for (const name of Object.keys(others)) {
      warnings.push(`${line.label}: ${name} isn't an edge option`);
    }
    for (let i = 0; i < line.points.length - 1; i++) {
      const a = line.points[i];
      const b = line.points[i + 1];
      const along = line.layerShapes.filter((s) => liesAlong(a, b, s.outline));
      if (along.length === 0) {
        throw new Error(`${line.label}: segment ${i} doesn't lie along a room's edge in its layer`);
      }
      for (const s of along) {
        s.edges.push({ a, b, options: edgeOptions });
      }
    }
  }
  return { level, warnings };
}
```

- [ ] **Step 5: Run the tests**

Run: `npm run test:tools`
Expected: all pass. If the hall's outline assertion fails only because the cut points are
`4,1` / `4,2` written differently (for example `4,1.0000000001`), the cut point came from
interpolation rather than the stretch's own end. Fix `pointAt` in `shapes.mjs`, not the test.

- [ ] **Step 6: Commit**

```bash
git add tools/rooms/import-tiled.mjs tools/rooms/test/tiled.test.mjs tools/rooms/test/fixtures/tiled/deck.tmj
git commit -m "bge-rooms: Tiled map importer (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Reading WADs

**Files:**
- Create: `tools/rooms/wad.mjs`
- Create: `tools/rooms/test/doom-fixture.mjs`: the two-room test map as a normalized map, plus
  writers for classic lumps, UDMF text and WAD files.
- Test: `tools/rooms/test/wad.test.mjs`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  - `readWad(bytes: Uint8Array) -> {lumps: [{name, data: Uint8Array}], maps: [name]}`. A map is
    a marker lump followed by `THINGS` (classic) or `TEXTMAP` (UDMF). Names are upper case.
  - `readMap(wad, name) -> map`. The name ignores case. `map` is
    `{vertices, linedefs, sidedefs, sectors, things}`, where:
    - vertices: `[{x, y}]`
    - linedefs: `[{v1, v2, front, back, blocking, special, tag}]` (`back` is -1 for one-sided)
    - sidedefs: `[{sector, upper, middle, lower}]` (`'-'` for no texture)
    - sectors: `[{floor, ceiling, floorFlat, ceilingFlat, light, special, tag}]`
    - things: `[{x, y, height, angle, type, multiplayerOnly}]`
    - All in map units, y up (north).
  - `parseUdmf(text) -> map`, the same shape.
  - Test helpers in `test/doom-fixture.mjs`: `TWO_ROOMS`, `writeWad(lumps)`,
    `classicMapLumps(name, map)`, `udmfMapLumps(name, map)`, `udmfText(map)`.

Classic formats, all little-endian:
- **Header** (12 bytes): `IWAD` or `PWAD`, int32 lump count, int32 directory offset.
- **Directory entry** (16 bytes): int32 offset, int32 size, 8-byte name padded with NULs.
- **VERTEXES** (4 bytes): int16 x, int16 y.
- **LINEDEFS** (14 bytes): uint16 v1, v2, flags, special, tag, front sidedef, back sidedef.
  0xFFFF is none. Flag 0x0001 is impassable, which we call blocking.
- **SIDEDEFS** (30 bytes): int16 x offset and y offset, 8-byte upper, lower and middle texture
  names at 4, 12 and 20, then uint16 sector at 28.
- **SECTORS** (26 bytes): int16 floor and ceiling, 8-byte floor and ceiling flats at 4 and 12,
  int16 light at 20, uint16 special at 22 and tag at 24.
- **THINGS** (10 bytes): int16 x, y and angle, uint16 type and flags. Flag 0x0010 is
  multiplayer only. Height is 0.
- **Hexen-format maps** (a `BEHAVIOR` lump) are an error: save them as UDMF instead.

UDMF (`TEXTMAP`): `key = value;` assignments and `block { key = value; ... }`. Block and key
names ignore case. Values are integers (decimal or hex), floats, quoted strings with `\`
escapes, `true` or `false`. `//` and `/* */` are comments. The fields read are:
- **vertex:** x, y.
- **linedef:** v1, v2, sidefront (required), sideback (default -1), blocking, special, id
  (the tag).
- **sidedef:** sector, textureupper, texturemiddle, texturelower (default `-`).
- **sector:** heightfloor, heightceiling (default 0), texturefloor, textureceiling (required),
  lightlevel (default 160), special, id (the tag).
- **thing:** x, y, height, angle, type. It's multiplayer only when `single` isn't true but
  `coop` or `dm` is.

- [ ] **Step 1: Write the test fixture module**

Create `tools/rooms/test/doom-fixture.mjs`:

```js
// A two-room Doom-format test map, and writers for WAD files, classic map lumps and UDMF text,
// so tests build their WADs here rather than keeping binary fixtures.
//
// Sector 0: 256 x 256 map units, floor 0, ceiling 128, with a square pillar (a hole) in the
// middle. Sector 1: a room east of it, floor 16, sky ceiling, tag 7, joined to sector 0 by a
// two-sided line on x = 256 from y 64 to 192 (sector 0's side shows its lower texture, STEP6).

const vertices = [[0, 0], [0, 256], [256, 256], [256, 192], [256, 64], [256, 0], [96, 96], [160, 96], [160, 160], [96, 160], [384, 192], [384, 64]].map(([x, y]) => ({ x, y }));
const lines = [
  [0, 1, 0, -1], [1, 2, 1, -1], [2, 3, 2, -1], [3, 4, 3, 4], [4, 5, 5, -1], [5, 0, 6, -1],
  [6, 7, 7, -1], [7, 8, 8, -1], [8, 9, 9, -1], [9, 6, 10, -1],
  [3, 10, 11, -1], [10, 11, 12, -1], [11, 4, 13, -1]
];
const side = (sector, middle, lower = '-') => ({ sector, upper: '-', middle, lower });

export const TWO_ROOMS = {
  vertices,
  // one-sided lines are marked impassable, as editors do
  linedefs: lines.map(([v1, v2, front, back]) => ({ v1, v2, front, back, blocking: back < 0, special: 0, tag: 0 })),
  sidedefs: [
    side(0, 'STARTAN3'), side(0, 'STARTAN3'), side(0, 'STARTAN3'), side(0, '-', 'STEP6'), side(1, '-'),
    side(0, 'STARTAN3'), side(0, 'STARTAN3'),
    side(0, 'SUPPORT2'), side(0, 'SUPPORT2'), side(0, 'SUPPORT2'), side(0, 'SUPPORT2'),
    side(1, 'BROWN1'), side(1, 'BROWN1'), side(1, 'BROWN1')
  ],
  sectors: [
    { floor: 0, ceiling: 128, floorFlat: 'FLOOR4_8', ceilingFlat: 'CEIL3_5', light: 160, special: 0, tag: 0 },
    { floor: 16, ceiling: 112, floorFlat: 'FLAT5', ceilingFlat: 'F_SKY1', light: 255, special: 0, tag: 7 }
  ],
  things: [
    { x: 32, y: 32, height: 0, angle: 90, type: 1, multiplayerOnly: false },
    { x: 320, y: 128, height: 0, angle: 180, type: 3004, multiplayerOnly: false },
    { x: 200, y: 200, height: 0, angle: 0, type: 2014, multiplayerOnly: false },
    { x: 64, y: 200, height: 0, angle: 0, type: 5, multiplayerOnly: true }
  ]
};

const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

export function writeWad(lumps, magic = 'PWAD') {
  const dirAt = 12 + lumps.reduce((n, l) => n + l.data.length, 0);
  const bytes = new Uint8Array(dirAt + lumps.length * 16);
  const view = new DataView(bytes.buffer);
  bytes.set(ascii(magic), 0);
  view.setInt32(4, lumps.length, true);
  view.setInt32(8, dirAt, true);
  let at = 12;
  lumps.forEach((lump, i) => {
    bytes.set(lump.data, at);
    const entry = dirAt + i * 16;
    view.setInt32(entry, at, true);
    view.setInt32(entry + 4, lump.data.length, true);
    bytes.set(ascii(lump.name).subarray(0, 8), entry + 8);
    at += lump.data.length;
  });
  return bytes;
}

function pack(records, size, write) {
  const data = new Uint8Array(records.length * size);
  const view = new DataView(data.buffer);
  records.forEach((r, i) => write(view, i * size, r, data));
  return data;
}

const name8 = (data, at, s) => data.set(ascii(s).subarray(0, 8), at);
const empty = (name) => ({ name, data: new Uint8Array(0) });

export function classicMapLumps(name, map) {
  return [
    empty(name),
    { name: 'THINGS', data: pack(map.things, 10, (v, at, t) => {
      v.setInt16(at, t.x, true);
      v.setInt16(at + 2, t.y, true);
      v.setInt16(at + 4, t.angle, true);
      v.setUint16(at + 6, t.type, true);
      v.setUint16(at + 8, 7 | (t.multiplayerOnly ? 16 : 0), true);
    }) },
    { name: 'LINEDEFS', data: pack(map.linedefs, 14, (v, at, l) => {
      v.setUint16(at, l.v1, true);
      v.setUint16(at + 2, l.v2, true);
      v.setUint16(at + 4, (l.blocking ? 1 : 0) | (l.back >= 0 ? 4 : 0), true);
      v.setUint16(at + 6, l.special, true);
      v.setUint16(at + 8, l.tag, true);
      v.setUint16(at + 10, l.front, true);
      v.setUint16(at + 12, l.back < 0 ? 0xffff : l.back, true);
    }) },
    { name: 'SIDEDEFS', data: pack(map.sidedefs, 30, (v, at, s, data) => {
      name8(data, at + 4, s.upper);
      name8(data, at + 12, s.lower);
      name8(data, at + 20, s.middle);
      v.setUint16(at + 28, s.sector, true);
    }) },
    { name: 'VERTEXES', data: pack(map.vertices, 4, (v, at, p) => {
      v.setInt16(at, p.x, true);
      v.setInt16(at + 2, p.y, true);
    }) },
    empty('SEGS'), empty('SSECTORS'), empty('NODES'),
    { name: 'SECTORS', data: pack(map.sectors, 26, (v, at, s, data) => {
      v.setInt16(at, s.floor, true);
      v.setInt16(at + 2, s.ceiling, true);
      name8(data, at + 4, s.floorFlat);
      name8(data, at + 12, s.ceilingFlat);
      v.setInt16(at + 20, s.light, true);
      v.setUint16(at + 22, s.special, true);
      v.setUint16(at + 24, s.tag, true);
    }) },
    empty('REJECT'), empty('BLOCKMAP')
  ];
}

export function udmfText(map) {
  const block = (kind, fields) => {
    const lines = Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => `${k} = ${typeof v === 'string' ? JSON.stringify(v) : v};`);
    return `${kind}\n{\n${lines.join('\n')}\n}\n`;
  };
  const texture = (t) => (t === '-' ? undefined : t);
  return [
    'namespace = "doom";\n',
    ...map.vertices.map((v) => block('vertex', { x: v.x, y: v.y })),
    ...map.linedefs.map((l) => block('linedef', { v1: l.v1, v2: l.v2, sidefront: l.front, sideback: l.back >= 0 ? l.back : undefined, blocking: l.blocking || undefined, twosided: l.back >= 0 || undefined, special: l.special || undefined, id: l.tag || undefined })),
    ...map.sidedefs.map((s) => block('sidedef', { sector: s.sector, textureupper: texture(s.upper), texturemiddle: texture(s.middle), texturelower: texture(s.lower) })),
    ...map.sectors.map((s) => block('sector', { heightfloor: s.floor, heightceiling: s.ceiling, texturefloor: s.floorFlat, textureceiling: s.ceilingFlat, lightlevel: s.light, special: s.special || undefined, id: s.tag || undefined })),
    ...map.things.map((t) => block('thing', { x: t.x, y: t.y, height: t.height || undefined, angle: t.angle, type: t.type, skill1: true, skill2: true, skill3: true, skill4: true, skill5: true, single: t.multiplayerOnly ? undefined : true, coop: true, dm: true }))
  ].join('\n');
}

export function udmfMapLumps(name, map) {
  return [empty(name), { name: 'TEXTMAP', data: ascii(udmfText(map)) }, empty('ENDMAP')];
}
```

- [ ] **Step 2: Write the failing tests**

Create `tools/rooms/test/wad.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readWad, readMap, parseUdmf } from '../wad.mjs';
import { TWO_ROOMS, writeWad, classicMapLumps, udmfMapLumps, udmfText } from './doom-fixture.mjs';

test('readWad lists lumps and the maps in them', () => {
  const wad = readWad(writeWad([...classicMapLumps('E1M1', TWO_ROOMS), ...udmfMapLumps('MAP02', TWO_ROOMS), { name: 'DEMO1', data: new Uint8Array(3) }]));
  assert.deepEqual(wad.maps, ['E1M1', 'MAP02']);
  assert.equal(wad.lumps.length, 11 + 3 + 1);
  assert.equal(wad.lumps[1].name, 'THINGS');
  assert.equal(wad.lumps[1].data.length, TWO_ROOMS.things.length * 10);
});

test('IWADs read too', () => {
  assert.deepEqual(readWad(writeWad(classicMapLumps('MAP01', TWO_ROOMS), 'IWAD')).maps, ['MAP01']);
});

test('a classic map reads into the normalized map', () => {
  const wad = readWad(writeWad(classicMapLumps('E1M1', TWO_ROOMS)));
  assert.deepEqual(readMap(wad, 'e1m1'), TWO_ROOMS);
});

test('a UDMF map reads into the same normalized map', () => {
  const wad = readWad(writeWad(udmfMapLumps('MAP01', TWO_ROOMS)));
  assert.deepEqual(readMap(wad, 'MAP01'), TWO_ROOMS);
  assert.deepEqual(parseUdmf(udmfText(TWO_ROOMS)), TWO_ROOMS);
});

test('UDMF: comments, hex, signs, floats, escapes, any case, unknown blocks and fields', () => {
  const map = parseUdmf(`
    // a comment
    namespace = "zdoom"; /* a
    block comment */
    VERTEX { X = -16.5; y = 0x20; }
    vertex { x = +8; y = 1e1; }
    vertex { x = 0; y = 0; }
    linedef { v1 = 0; v2 = 1; sidefront = 0; Blocking = true; arg0 = 3; }
    sidedef { sector = 0; texturemiddle = "WALL\\"1"; }
    sector { texturefloor = "F"; textureceiling = "C"; heightceiling = 64; }
    thing { x = 1; y = 2; type = 3001; height = 8; single = false; dm = true; }
    vertexcolor { r = 1; }
  `);
  assert.deepEqual(map.vertices, [{ x: -16.5, y: 32 }, { x: 8, y: 10 }, { x: 0, y: 0 }]);
  assert.deepEqual(map.linedefs, [{ v1: 0, v2: 1, front: 0, back: -1, blocking: true, special: 0, tag: 0 }]);
  assert.deepEqual(map.sidedefs, [{ sector: 0, upper: '-', middle: 'WALL"1', lower: '-' }]);
  assert.deepEqual(map.sectors, [{ floor: 0, ceiling: 64, floorFlat: 'F', ceilingFlat: 'C', light: 160, special: 0, tag: 0 }]);
  assert.deepEqual(map.things, [{ x: 1, y: 2, height: 8, angle: 0, type: 3001, multiplayerOnly: true }]);
});

test('UDMF problems name the line or the block', () => {
  assert.throws(() => parseUdmf('namespace = "doom";\nvertex { x = 1; y = @; }'), /^Error: TEXTMAP line 2: unexpected "@"$/);
  assert.throws(() => parseUdmf('vertex { x = 1; }'), /^Error: TEXTMAP: vertex 0 has no y$/);
  assert.throws(() => parseUdmf('vertex { x = 1 y = 2; }'), /^Error: TEXTMAP line 1: expected ;$/);
  assert.throws(() => parseUdmf('vertex x = 1;'), /TEXTMAP line 1: expected/);
});

test('WAD problems', () => {
  assert.throws(() => readWad(new Uint8Array(4)), /^Error: isn't a WAD file$/);
  assert.throws(() => readWad(Uint8Array.from('JUNKxxxxxxxxxxxx', (c) => c.charCodeAt(0))), /^Error: isn't a WAD file$/);
  const truncated = writeWad(classicMapLumps('E1M1', TWO_ROOMS)).subarray(0, 40);
  assert.throws(() => readWad(truncated), /^Error: the WAD's directory is outside the file$/);
  const wad = readWad(writeWad(classicMapLumps('E1M1', TWO_ROOMS)));
  assert.throws(() => readMap(wad, 'E1M2'), /^Error: there's no map E1M2 \(maps: E1M1\)$/);
  const hexen = readWad(writeWad([...classicMapLumps('MAP01', TWO_ROOMS), { name: 'BEHAVIOR', data: new Uint8Array(4) }]));
  assert.throws(() => readMap(hexen, 'MAP01'), /^Error: MAP01 is a Hexen-format map: save it as UDMF$/);
  const lumps = classicMapLumps('E1M1', TWO_ROOMS).filter((l) => l.name !== 'SECTORS');
  assert.throws(() => readMap(readWad(writeWad(lumps)), 'E1M1'), /^Error: E1M1 has no SECTORS lump$/);
  const odd = classicMapLumps('E1M1', TWO_ROOMS).map((l) => (l.name === 'VERTEXES' ? { name: l.name, data: l.data.subarray(0, 6) } : l));
  assert.throws(() => readMap(readWad(writeWad(odd)), 'E1M1'), /^Error: E1M1's VERTEXES isn't a whole number of 4-byte records$/);
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npm run test:tools`
Expected: `wad.test.mjs` fails with `Cannot find module '.../wad.mjs'`.

- [ ] **Step 4: Write `tools/rooms/wad.mjs`**

```js
// Reads Doom-format WAD files: the lump directory, the maps in it, and a map's vertices,
// linedefs, sidedefs, sectors and things, from UDMF (TEXTMAP) or classic binary lumps, into one
// normalized shape (map units, y up). Hexen-format binary maps aren't read: save them as UDMF.
// No Node APIs: takes a Uint8Array.

const latin1 = new TextDecoder('latin1');
const CLASSIC_LUMPS = ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SEGS', 'SSECTORS', 'NODES', 'SECTORS', 'REJECT', 'BLOCKMAP', 'BEHAVIOR', 'SCRIPTS'];
const NONE = 0xffff;

// An 8-byte name, up to its first NUL, upper case.
function name8(bytes, at) {
  const raw = bytes.subarray(at, at + 8);
  const end = raw.indexOf(0);
  return latin1.decode(end < 0 ? raw : raw.subarray(0, end)).toUpperCase();
}

export function readWad(bytes) {
  const magic = bytes.length >= 12 ? latin1.decode(bytes.subarray(0, 4)) : '';
  if (magic !== 'IWAD' && magic !== 'PWAD') {
    throw new Error("isn't a WAD file");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getInt32(4, true);
  const dirAt = view.getInt32(8, true);
  if (count < 0 || dirAt < 0 || dirAt + count * 16 > bytes.length) {
    throw new Error("the WAD's directory is outside the file");
  }
  const lumps = [];
  for (let i = 0; i < count; i++) {
    const entry = dirAt + i * 16;
    const at = view.getInt32(entry, true);
    const size = view.getInt32(entry + 4, true);
    const name = name8(bytes, entry + 8);
    if (at < 0 || size < 0 || at + size > bytes.length) {
      throw new Error(`lump ${name} is outside the file`);
    }
    lumps.push({ name, data: bytes.subarray(at, at + size) });
  }
  const maps = lumps.filter((l, i) => i + 1 < lumps.length && ['THINGS', 'TEXTMAP'].includes(lumps[i + 1].name)).map((l) => l.name);
  return { lumps, maps };
}

export function readMap(wad, name) {
  const wanted = name.toUpperCase();
  const at = wad.lumps.findIndex((l, i) => l.name === wanted && i + 1 < wad.lumps.length && ['THINGS', 'TEXTMAP'].includes(wad.lumps[i + 1].name));
  if (at < 0) {
    throw new Error(`there's no map ${name} (maps: ${wad.maps.join(', ') || 'none'})`);
  }
  if (wad.lumps[at + 1].name === 'TEXTMAP') {
    return parseUdmf(latin1.decode(wad.lumps[at + 1].data));
  }
  const found = {};
  for (let i = at + 1; i < wad.lumps.length && CLASSIC_LUMPS.includes(wad.lumps[i].name); i++) {
    found[wad.lumps[i].name] = wad.lumps[i].data;
  }
  if (found.BEHAVIOR) {
    throw new Error(`${wanted} is a Hexen-format map: save it as UDMF`);
  }
  for (const lump of ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SECTORS']) {
    if (!found[lump]) {
      throw new Error(`${wanted} has no ${lump} lump`);
    }
  }
  const records = (lump, size, read) => {
    const data = found[lump];
    if (data.length % size !== 0) {
      throw new Error(`${wanted}'s ${lump} isn't a whole number of ${size}-byte records`);
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out = [];
    for (let i = 0; i < data.length; i += size) {
      out.push(read(view, i, data));
    }
    return out;
  };
  return {
    vertices: records('VERTEXES', 4, (v, i) => ({ x: v.getInt16(i, true), y: v.getInt16(i + 2, true) })),
    linedefs: records('LINEDEFS', 14, (v, i) => {
      const side = (offset) => {
        const s = v.getUint16(i + offset, true);
        return s === NONE ? -1 : s;
      };
      return { v1: v.getUint16(i, true), v2: v.getUint16(i + 2, true), front: side(10), back: side(12), blocking: (v.getUint16(i + 4, true) & 1) !== 0, special: v.getUint16(i + 6, true), tag: v.getUint16(i + 8, true) };
    }),
    sidedefs: records('SIDEDEFS', 30, (v, i, d) => ({ sector: v.getUint16(i + 28, true), upper: name8(d, i + 4), middle: name8(d, i + 20), lower: name8(d, i + 12) })),
    sectors: records('SECTORS', 26, (v, i, d) => ({ floor: v.getInt16(i, true), ceiling: v.getInt16(i + 2, true), floorFlat: name8(d, i + 4), ceilingFlat: name8(d, i + 12), light: v.getInt16(i + 20, true), special: v.getUint16(i + 22, true), tag: v.getUint16(i + 24, true) })),
    things: records('THINGS', 10, (v, i) => ({ x: v.getInt16(i, true), y: v.getInt16(i + 2, true), height: 0, angle: v.getInt16(i + 4, true), type: v.getUint16(i + 6, true), multiplayerOnly: (v.getUint16(i + 8, true) & 16) !== 0 }))
  };
}

const TOKEN = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"((?:[^"\\]|\\.)*)"|([+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))|([A-Za-z_][A-Za-z0-9_]*)|([{}=;])/y;

function toNumber(text) {
  const negative = text[0] === '-';
  const body = text.replace(/^[+-]/, '');
  const n = /^0x/i.test(body) ? parseInt(body, 16) : Number(body);
  return negative ? -n : n;
}

function tokenize(text) {
  const tokens = [];
  let line = 1;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) {
      throw new Error(`TEXTMAP line ${line}: unexpected ${JSON.stringify(text[at])}`);
    }
    if (m[1] !== undefined) {
      tokens.push({ kind: 'string', value: m[1].replace(/\\(.)/g, '$1'), line });
    } else if (m[2] !== undefined) {
      tokens.push({ kind: 'number', value: toNumber(m[2]), line });
    } else if (m[3] !== undefined) {
      tokens.push({ kind: 'name', value: m[3], line });
    } else if (m[4] !== undefined) {
      tokens.push({ kind: 'punct', value: m[4], line });
    }
    line += (m[0].match(/\n/g) || []).length;
  }
  return tokens;
}

export function parseUdmf(text) {
  const tokens = tokenize(text);
  const blocks = { vertex: [], linedef: [], sidedef: [], sector: [], thing: [] };
  let i = 0;
  const lineOf = (t) => (t ? t.line : tokens.length ? tokens[tokens.length - 1].line : 1);
  const isPunct = (t, value) => t && t.kind === 'punct' && t.value === value;
  const expect = (value) => {
    const t = tokens[i++];
    if (!isPunct(t, value)) {
      throw new Error(`TEXTMAP line ${lineOf(t)}: expected ${value}`);
    }
  };
  const value = () => {
    const t = tokens[i++];
    if (!t || t.kind === 'punct') {
      throw new Error(`TEXTMAP line ${lineOf(t)}: expected a value`);
    }
    if (t.kind === 'name') {
      const lower = t.value.toLowerCase();
      return lower === 'true' ? true : lower === 'false' ? false : t.value;
    }
    return t.value;
  };
  while (i < tokens.length) {
    const name = tokens[i++];
    if (name.kind !== 'name') {
      throw new Error(`TEXTMAP line ${name.line}: expected a name`);
    }
    if (isPunct(tokens[i], '=')) {
      i++;
      value();
      expect(';');
      continue;
    }
    expect('{');
    const fields = {};
    while (i < tokens.length && !isPunct(tokens[i], '}')) {
      const key = tokens[i++];
      if (key.kind !== 'name') {
        throw new Error(`TEXTMAP line ${key.line}: expected a name`);
      }
      expect('=');
      fields[key.value.toLowerCase()] = value();
      expect(';');
    }
    expect('}');
    const list = blocks[name.value.toLowerCase()];
    if (list) {
      list.push(fields);
    }
  }
  const need = (kind, index, o, field) => {
    if (o[field] === undefined) {
      throw new Error(`TEXTMAP: ${kind} ${index} has no ${field}`);
    }
    return o[field];
  };
  return {
    vertices: blocks.vertex.map((v, n) => ({ x: need('vertex', n, v, 'x'), y: need('vertex', n, v, 'y') })),
    linedefs: blocks.linedef.map((l, n) => ({ v1: need('linedef', n, l, 'v1'), v2: need('linedef', n, l, 'v2'), front: need('linedef', n, l, 'sidefront'), back: l.sideback ?? -1, blocking: l.blocking === true, special: l.special ?? 0, tag: l.id > 0 ? l.id : 0 })),
    sidedefs: blocks.sidedef.map((s, n) => ({ sector: need('sidedef', n, s, 'sector'), upper: s.textureupper ?? '-', middle: s.texturemiddle ?? '-', lower: s.texturelower ?? '-' })),
    sectors: blocks.sector.map((s, n) => ({ floor: s.heightfloor ?? 0, ceiling: s.heightceiling ?? 0, floorFlat: need('sector', n, s, 'texturefloor'), ceilingFlat: need('sector', n, s, 'textureceiling'), light: s.lightlevel ?? 160, special: s.special ?? 0, tag: s.id > 0 ? s.id : 0 })),
    things: blocks.thing.map((t, n) => ({ x: need('thing', n, t, 'x'), y: need('thing', n, t, 'y'), height: t.height ?? 0, angle: t.angle ?? 0, type: need('thing', n, t, 'type'), multiplayerOnly: t.single !== true && (t.coop === true || t.dm === true) }))
  };
}
```

- [ ] **Step 5: Run the tests**

Run: `npm run test:tools`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add tools/rooms/wad.mjs tools/rooms/test/wad.test.mjs tools/rooms/test/doom-fixture.mjs
git commit -m "bge-rooms: read WADs: UDMF and classic Doom maps (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The Doom-format importer

**Files:**
- Create: `tools/rooms/import-doom.mjs`
- Create: `tools/rooms/test/fixtures/doom/two-rooms.doom.json` (the test mapping)
- Test: `tools/rooms/test/doom.test.mjs`

**Interfaces:**
- Consumes:
  - `snap(v)` from `shapes.mjs`, `signedArea(points)` from `split.mjs`, `isNumber` from
    `validate.mjs`.
  - Task 3's normalized map (`TWO_ROOMS` in tests).
  - `buildFromShapes(level)` (in tests).
- Produces: `importDoom(map, mapping = {}, {texturePath?}) -> {level, warnings}`.

The mapping file (`<map>.doom.json`) has these fields, all optional:

```jsonc
{
  "unitsPerMetre": 32,                        // map units a metre; also the level's unitsPerMetre
  "textures": { "brick": "textures/brick.png" },  // the level's textures (paths relative to this file)
  "walls": { "STARTAN3": "brick", "*": "brick" }, // wall texture names to level textures ("*": the rest)
  "flats": { "FLOOR4_8": "plate" },           // flat names to level textures
  "sky": ["F_SKY1"],                          // ceiling flats meaning open sky (the default)
  "things": { "1": "spawn", "3004": { "type": "drone", "name": "guard", "properties": { "wake": 2 } } },
  "defaults": { "wallTileHeight": 4 },        // the level's defaults
  "properties": { "title": "Hangar" }         // the level's properties
}
```

How names are looked up:
- Wall texture and flat names ignore case.
- A name is looked up in `walls` or `flats` first. If it's not there, a level texture with the
  same name is used (`textures: {startan3: ...}` maps `STARTAN3` without a `walls` entry). If
  that fails too, `*` is used.
- If none of those match, the warning `wall texture X isn't in the mapping: the level's defaults
  are used` (or `flat X ...`) is given once per name.
- `-` means no texture, with no warning.

How the map becomes rooms:
- **Coordinates.**
  - x = map x / unitsPerMetre.
  - z = -(map y) / unitsPerMetre, because the map's y runs north.
  - Floor and ceiling are sector heights / unitsPerMetre.
- **Sectors.**
  - Each sector's sides are traced into closed loops, using sides whose sector is on their right
    in the map's y-up frame:
    - the front side runs v1 to v2;
    - the back side runs v2 to v1.
  - A line with the same sector on both sides is skipped: it's inside the sector.
  - Where several sides leave a vertex, the loop takes the one turning furthest right.
  - A loop inside an even number of the sector's other loops is an outline. One inside an odd
    number is a hole in the smallest outline around it.
  - Each outline is a shape: `sector <n>`, then `sector <n> part 2`, and so on.
  - An unclosed sector is an error.
  - A sector whose ceiling is at or below its floor is left out with a warning, so its sides are
    walls. In Doom that's a closed door.
- **Room fields.**
  - floor and ceiling, from the sector heights.
  - wallTexture: the most common edge texture in the sector.
  - floorTexture: from the floor flat.
  - ceilingTexture: from the ceiling flat. If the ceiling flat is in `sky`, the room gets
    `sky: true` instead.
  - properties: `{tag, special}`, each only if it isn't zero.
- **Edges.**
  - Each side's texture: a two-sided line's upper texture if set, else its lower, else its
    middle; a one-sided line's middle.
  - A side whose texture differs from the room's wallTexture gets `wallTexture` on its edge.
  - A blocking (impassable) two-sided line gets `solid: true`.
- **Things.**
  - Multiplayer-only things are skipped.
  - `things[type]` gives the object's type, as a string or as `{type, name?, properties?}`. A
    type that isn't mapped is left out, with one warning per type.
  - x and z come from the thing's position. y is the containing sector's floor plus the thing's
    height.
  - heading is (90° - angle) in radians, from 0 to 2π. Doom's angle 90 faces north, which is
    -z.
  - A thing outside every sector is left out with a warning.

- [ ] **Step 1: Write the mapping fixture**

Create `tools/rooms/test/fixtures/doom/two-rooms.doom.json`:

```json
{
  "unitsPerMetre": 32,
  "textures": {
    "brick": "textures/brick.png",
    "step": "textures/step.png",
    "support2": "textures/support2.png",
    "plate": "textures/plate.png",
    "grate": "textures/grate.png"
  },
  "walls": { "STARTAN3": "brick", "BROWN1": "brick", "STEP6": "step" },
  "flats": { "FLOOR4_8": "plate", "CEIL3_5": "plate", "FLAT5": "grate" },
  "things": { "1": "spawn", "3004": { "type": "drone", "properties": { "wake": 2 } } },
  "properties": { "title": "Two rooms" }
}
```

- [ ] **Step 2: Write the failing tests**

Create `tools/rooms/test/doom.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importDoom } from '../import-doom.mjs';
import { buildFromShapes } from '../shapes.mjs';
import { isConvex } from '../validate.mjs';
import { signedArea } from '../split.mjs';
import { TWO_ROOMS } from './doom-fixture.mjs';

const MAPPING = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'doom', 'two-rooms.doom.json');
const mapping = () => JSON.parse(fs.readFileSync(MAPPING, 'utf8'));
const copy = (o) => JSON.parse(JSON.stringify(o));
const ends = (r, edge) => [r.outline[edge.index], r.outline[(edge.index + 1) % r.outline.length]];
const edgeLength = (r, edge) => {
  const [a, b] = ends(r, edge);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

function build(map = TWO_ROOMS, m = mapping(), options) {
  const { level, warnings } = importDoom(map, m, options);
  const built = buildFromShapes(level);
  return { data: built.data, warnings: [...warnings, ...built.warnings] };
}

test('the level: units, textures and properties from the mapping', () => {
  const { data, warnings } = build();
  assert.deepEqual(warnings, ["thing type 2014 isn't in the mapping: left out"]);
  assert.equal(data.unitsPerMetre, 32);
  assert.deepEqual(Object.keys(data.textures), ['brick', 'step', 'support2', 'plate', 'grate']);
  assert.deepEqual(data.properties, { title: 'Two rooms' });
});

test('a sector with a hole is split round it, with its heights and textures', () => {
  const { data } = build();
  const group = data.editor.groups.find((g) => g.name === 'sector 0');
  assert.equal(group.kind, 'split');
  assert.equal(group.holes.length, 1);
  const pieces = group.rooms.map((id) => data.rooms[id]);
  assert.equal(pieces[0].name, 'sector 0');
  const area = pieces.reduce((s, r) => s + Math.abs(signedArea(r.outline)), 0);
  assert.equal(area, 60);
  for (const r of pieces) {
    assert.ok(isConvex(r.outline));
    assert.equal(r.floor, 0);
    assert.equal(r.ceiling, 4);
    assert.equal(r.wallTexture, 'brick');
    assert.equal(r.floorTexture, 'plate');
    assert.equal(r.ceilingTexture, 'plate');
    assert.equal(r.properties, undefined);
  }
});

test('edges whose texture differs from the room\'s get their own: the pillar and the step', () => {
  const { data } = build();
  const pieces = data.rooms.filter((r) => r.name.startsWith('sector 0'));
  let pillar = 0;
  let step = 0;
  for (const r of pieces) {
    for (const edge of r.edges || []) {
      if (edge.wallTexture === 'support2') {
        pillar += edgeLength(r, edge);
      } else {
        assert.equal(edge.wallTexture, 'step');
        for (const [x, z] of ends(r, edge)) {
          assert.equal(x, 8);
          assert.ok(z >= -6 && z <= -2);
        }
        step += edgeLength(r, edge);
      }
      assert.equal(edge.solid, undefined);
    }
  }
  assert.equal(pillar, 8);
  assert.equal(step, 4);
});

test('a sky sector: sky instead of a ceiling texture, its tag a property', () => {
  const { data } = build();
  const east = data.rooms.find((r) => r.name === 'sector 1');
  assert.deepEqual(east.outline.map((p) => p.join(',')).sort(), ['12,-2', '12,-6', '8,-2', '8,-6']);
  assert.equal(east.floor, 0.5);
  assert.equal(east.ceiling, 3.5);
  assert.equal(east.sky, true);
  assert.equal(east.ceilingTexture, undefined);
  assert.equal(east.floorTexture, 'grate');
  assert.equal(east.wallTexture, 'brick');
  assert.deepEqual(east.properties, { tag: 7 });
  assert.equal(east.edges, undefined);
});

test('things are objects, standing on their sector\'s floor, facing their angle', () => {
  const { data } = build();
  assert.deepEqual(data.objects, [
    { id: 0, type: 'spawn', x: 1, y: 0, z: -1, heading: 0 },
    { id: 1, type: 'drone', x: 10, y: 0.5, z: -4, heading: 4.7124, properties: { wake: 2 } }
  ]);
});

test('a blocking two-sided line is a solid edge on both sides', () => {
  const map = copy(TWO_ROOMS);
  map.linedefs[3].blocking = true;
  const { data } = build(map);
  const solid = data.rooms.flatMap((r) => (r.edges || []).filter((e) => e.solid).map(() => r.name));
  assert.ok(solid.includes('sector 1'));
  assert.ok(solid.some((name) => name.startsWith('sector 0')));
});

test('a closed sector is left out, with a warning', () => {
  const map = copy(TWO_ROOMS);
  map.sectors[1].ceiling = 16;
  const { data, warnings } = build(map);
  assert.ok(warnings.includes('sector 1 is closed (its ceiling is at its floor): left out, so its sides are walls'));
  assert.equal(data.rooms.find((r) => r.name === 'sector 1'), undefined);
});

test('unmapped names fall back to a level texture of the same name, then "*", then a warning', () => {
  const m = mapping();
  delete m.walls.BROWN1;
  m.flats = {};
  const { data, warnings } = build(TWO_ROOMS, m);
  assert.ok(warnings.includes("wall texture BROWN1 isn't in the mapping: the level's defaults are used"));
  assert.ok(warnings.includes("flat FLOOR4_8 isn't in the mapping: the level's defaults are used"));
  assert.equal(warnings.filter((w) => w.startsWith('flat FLOOR4_8')).length, 1);
  assert.equal(data.rooms.find((r) => r.name === 'sector 1').wallTexture, undefined);
  m.walls['*'] = 'brick';
  const star = build(TWO_ROOMS, m);
  assert.equal(star.data.rooms.find((r) => r.name === 'sector 1').wallTexture, 'brick');
});

test('no mapping: unitsPerMetre 32, no textures, things left out', () => {
  const { level, warnings } = importDoom(TWO_ROOMS);
  assert.equal(level.unitsPerMetre, 32);
  assert.deepEqual(level.textures, {});
  assert.deepEqual(level.objects, []);
  assert.ok(warnings.includes("thing type 1 isn't in the mapping: left out"));
});

test('texturePath rewrites the mapping\'s texture files', () => {
  const { level } = importDoom(TWO_ROOMS, mapping(), { texturePath: (p) => 'maps/' + p });
  assert.equal(level.textures.brick, 'maps/textures/brick.png');
});

test('a thing outside every sector is left out, with a warning', () => {
  const map = copy(TWO_ROOMS);
  map.things[0].x = -500;
  const { warnings } = importDoom(map, mapping());
  assert.ok(warnings.includes("thing 0 (type 1) isn't in any sector: left out"));
});

test('problems are errors', () => {
  const open = copy(TWO_ROOMS);
  open.linedefs.splice(11, 1);
  assert.throws(() => importDoom(open, mapping()), /^Error: sector 1 isn't closed: nothing carries on from linedef 10$/);
  const badVertex = copy(TWO_ROOMS);
  badVertex.linedefs[0].v2 = 99;
  assert.throws(() => importDoom(badVertex), /^Error: linedef 0: vertex 99 doesn't exist$/);
  const badSide = copy(TWO_ROOMS);
  badSide.linedefs[0].front = -1;
  assert.throws(() => importDoom(badSide), /^Error: linedef 0: front sidedef -1 doesn't exist$/);
  const badSector = copy(TWO_ROOMS);
  badSector.sidedefs[0].sector = 5;
  assert.throws(() => importDoom(badSector), /^Error: sidedef 0: sector 5 doesn't exist$/);
  assert.throws(() => importDoom(TWO_ROOMS, { unitsPerMetre: 0 }), /unitsPerMetre must be a number above 0/);
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npm run test:tools`
Expected: `doom.test.mjs` fails with `Cannot find module '.../import-doom.mjs'`.

- [ ] **Step 4: Write `tools/rooms/import-doom.mjs`**

```js
// Doom-format maps (wad.mjs's readMap()) to the shapes buildFromShapes() takes. Each sector is
// a room (split where concave, holes included; a sector in several pieces is a shape a piece:
// "sector 4", "sector 4 part 2"); rooms either side of a two-sided line join there, as the
// engine joins touching edges; things are objects. A mapping (<map>.doom.json) names the level's
// textures, maps wall texture and flat names to them and thing types to object types, and sets
// unitsPerMetre (default 32: map units a metre, and the level's world units a metre). Limits: no
// rooms over rooms; one wall texture an edge (a two-sided line's upper texture, else its lower,
// else its middle; a one-sided line's middle); texture offsets, light levels and line specials
// are dropped. A sector with its ceiling at its floor (a closed door) is left out: its sides are
// walls. No Node APIs.

import { isNumber } from './validate.mjs';
import { snap } from './shapes.mjs';
import { signedArea } from './split.mjs';

function checkReferences(map) {
  map.linedefs.forEach((line, i) => {
    for (const v of [line.v1, line.v2]) {
      if (!(v >= 0 && v < map.vertices.length)) {
        throw new Error(`linedef ${i}: vertex ${v} doesn't exist`);
      }
    }
    if (!(line.front >= 0 && line.front < map.sidedefs.length)) {
      throw new Error(`linedef ${i}: front sidedef ${line.front} doesn't exist`);
    }
    if (line.back >= map.sidedefs.length) {
      throw new Error(`linedef ${i}: back sidedef ${line.back} doesn't exist`);
    }
  });
  map.sidedefs.forEach((side, i) => {
    if (!(side.sector >= 0 && side.sector < map.sectors.length)) {
      throw new Error(`sidedef ${i}: sector ${side.sector} doesn't exist`);
    }
  });
}

// A sector's sides joined into closed loops. Where several sides leave one vertex, the loop
// takes the one turning furthest right, keeping to the sector's edge (it's on their right).
function traceLoops(sides, vertices, label) {
  const unused = new Set(sides.keys());
  const leaving = new Map();
  sides.forEach((side, i) => {
    if (!leaving.has(side.from)) {
      leaving.set(side.from, []);
    }
    leaving.get(side.from).push(i);
  });
  const direction = (side) => [vertices[side.to].x - vertices[side.from].x, vertices[side.to].y - vertices[side.from].y];
  const loops = [];
  for (const start of sides.keys()) {
    if (!unused.has(start)) {
      continue;
    }
    const loop = [];
    let current = start;
    for (;;) {
      unused.delete(current);
      loop.push(sides[current]);
      if (sides[current].to === sides[start].from) {
        break;
      }
      const next = (leaving.get(sides[current].to) || []).filter((i) => unused.has(i));
      if (next.length === 0) {
        throw new Error(`${label} isn't closed: nothing carries on from linedef ${sides[current].line}`);
      }
      const [ix, iy] = direction(sides[current]);
      // the turn from the way in, -pi..pi, left positive: the smallest turns furthest right
      const turn = (i) => {
        const [ox, oy] = direction(sides[i]);
        return Math.atan2(ix * oy - iy * ox, ix * ox + iy * oy);
      };
      current = next.reduce((best, i) => (turn(i) < turn(best) ? i : best));
    }
    loops.push(loop);
  }
  return loops;
}

function pointInRing([x, z], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

const insideRings = (point, rings) => rings.filter((ring) => pointInRing(point, ring)).length % 2 === 1;

// Loops as outlines with holes: a loop inside an even number of the others is an outline, one
// inside an odd number a hole in the smallest outline around it.
function nest(rings) {
  const probe = (ring) => [(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2];
  const inside = (ring, other) => pointInRing(probe(ring), other);
  const depth = rings.map((ring, i) => rings.filter((other, j) => j !== i && inside(ring, other)).length);
  const outers = rings.map((ring, i) => ({ outline: ring, holes: [], depth: depth[i] })).filter((o) => o.depth % 2 === 0);
  rings.forEach((ring, i) => {
    if (depth[i] % 2 === 1) {
      const around = outers.filter((o) => o.depth === depth[i] - 1 && inside(ring, o.outline));
      around.sort((a, b) => Math.abs(signedArea(a.outline)) - Math.abs(signedArea(b.outline)));
      if (around.length) {
        around[0].holes.push(ring);
      }
    }
  });
  return outers.map(({ outline, holes }) => ({ outline, holes }));
}

export function importDoom(map, mapping = {}, options = {}) {
  const texturePath = options.texturePath || ((p) => p);
  const unitsPerMetre = mapping.unitsPerMetre ?? 32;
  if (!(isNumber(unitsPerMetre) && unitsPerMetre > 0)) {
    throw new Error("the mapping's unitsPerMetre must be a number above 0");
  }
  checkReferences(map);
  const warnings = [];
  const warned = new Set();
  const warnOnce = (message) => {
    if (!warned.has(message)) {
      warned.add(message);
      warnings.push(message);
    }
  };
  const ownTextures = mapping.textures || {};
  const textureName = (table, name, kind) => {
    if (!name || name === '-') {
      return undefined;
    }
    const upper = String(name).toUpperCase();
    const find = (o) => Object.keys(o || {}).find((k) => k.toUpperCase() === upper);
    const mapped = find(table);
    if (mapped !== undefined) {
      return table[mapped];
    }
    const own = find(ownTextures);
    if (own !== undefined) {
      return own;
    }
    if (table && table['*'] !== undefined) {
      return table['*'];
    }
    warnOnce(`${kind} ${name} isn't in the mapping: the level's defaults are used`);
    return undefined;
  };
  const sky = (mapping.sky || ['F_SKY1']).map((s) => s.toUpperCase());
  const point = (v) => [map.vertices[v].x / unitsPerMetre, -map.vertices[v].y / unitsPerMetre];

  // each sector's sides, running with the sector on their right (in the map's y-up frame)
  const sides = map.sectors.map(() => []);
  map.linedefs.forEach((line, i) => {
    const front = map.sidedefs[line.front];
    const back = line.back >= 0 ? map.sidedefs[line.back] : null;
    if (back && back.sector === front.sector) {
      return;
    }
    sides[front.sector].push({ from: line.v1, to: line.v2, line: i, blocking: line.blocking, side: front, twoSided: back !== null });
    if (back) {
      sides[back.sector].push({ from: line.v2, to: line.v1, line: i, blocking: line.blocking, side: back, twoSided: true });
    }
  });
  const loops = sides.map((list, s) => (list.length ? traceLoops(list, map.vertices, `sector ${s}`) : []));
  const rings = loops.map((sectorLoops) => sectorLoops.map((loop) => loop.map((e) => point(e.from))));

  const edgeTexture = (e) => {
    const { upper, middle, lower } = e.side;
    const name = e.twoSided ? [upper, lower, middle].find((t) => t && t !== '-') : middle;
    return textureName(mapping.walls, name, 'wall texture');
  };
  const shapes = [];
  map.sectors.forEach((sector, s) => {
    if (loops[s].length === 0) {
      return;
    }
    if (sector.ceiling <= sector.floor) {
      warnings.push(`sector ${s} is closed (its ceiling is at its floor): left out, so its sides are walls`);
      return;
    }
    const sectorSides = loops[s].flat();
    const counts = new Map();
    for (const e of sectorSides) {
      const t = edgeTexture(e);
      if (t !== undefined) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    let wallTexture;
    let most = 0;
    for (const [t, n] of counts) {
      if (n > most) {
        wallTexture = t;
        most = n;
      }
    }
    const room = { floor: snap(sector.floor / unitsPerMetre), ceiling: snap(sector.ceiling / unitsPerMetre) };
    if (wallTexture !== undefined) {
      room.wallTexture = wallTexture;
    }
    const floorTexture = textureName(mapping.flats, sector.floorFlat, 'flat');
    if (floorTexture !== undefined) {
      room.floorTexture = floorTexture;
    }
    if (sky.includes(String(sector.ceilingFlat).toUpperCase())) {
      room.sky = true;
    } else {
      const ceilingTexture = textureName(mapping.flats, sector.ceilingFlat, 'flat');
      if (ceilingTexture !== undefined) {
        room.ceilingTexture = ceilingTexture;
      }
    }
    const properties = {};
    if (sector.tag) {
      properties.tag = sector.tag;
    }
    if (sector.special) {
      properties.special = sector.special;
    }
    if (Object.keys(properties).length) {
      room.properties = properties;
    }
    const edges = [];
    for (const e of sectorSides) {
      const options = {};
      const t = edgeTexture(e);
      if (t !== undefined && t !== wallTexture) {
        options.wallTexture = t;
      }
      if (e.twoSided && e.blocking) {
        options.solid = true;
      }
      if (Object.keys(options).length) {
        edges.push({ a: point(e.from), b: point(e.to), options });
      }
    }
    nest(rings[s]).forEach((o, k) => {
      shapes.push({ name: k === 0 ? `sector ${s}` : `sector ${s} part ${k + 1}`, outline: o.outline, holes: o.holes, room, edges });
    });
  });

  const objects = [];
  map.things.forEach((thing, i) => {
    if (thing.multiplayerOnly) {
      return;
    }
    const entry = (mapping.things || {})[String(thing.type)];
    if (entry === undefined) {
      warnOnce(`thing type ${thing.type} isn't in the mapping: left out`);
      return;
    }
    const at = [thing.x / unitsPerMetre, -thing.y / unitsPerMetre];
    const s = rings.findIndex((sectorRings) => sectorRings.length > 0 && insideRings(at, sectorRings));
    if (s < 0) {
      warnings.push(`thing ${i} (type ${thing.type}) isn't in any sector: left out`);
      return;
    }
    const { type, name, properties } = typeof entry === 'string' ? { type: entry } : entry;
    const obj = { type };
    if (name !== undefined) {
      obj.name = name;
    }
    obj.x = at[0];
    obj.y = (map.sectors[s].floor + thing.height) / unitsPerMetre;
    obj.z = at[1];
    obj.heading = (((((90 - thing.angle) % 360) + 360) % 360) * Math.PI) / 180;
    if (properties !== undefined) {
      obj.properties = { ...properties };
    }
    objects.push(obj);
  });

  const textures = Object.fromEntries(Object.entries(ownTextures).map(([k, v]) => [k, texturePath(v)]));
  const level = { unitsPerMetre, textures, shapes, objects };
  if (mapping.defaults) {
    level.defaults = mapping.defaults;
  }
  if (mapping.properties) {
    level.properties = mapping.properties;
  }
  return { level, warnings };
}
```

- [ ] **Step 5: Run the tests**

Run: `npm run test:tools`
Expected: all pass.

`-0` can show up: for example `-(0) / 32` gives `-0` for the vertex at y 0. If it does,
`assert.deepEqual` fails on `-0` vs `0`, because strict `deepEqual` uses `Object.is`. Fix it in
`point()` with `|| 0` on the z (`-y / unitsPerMetre || 0`), and do the same for the thing's z.
Don't change the test.

- [ ] **Step 6: Commit**

```bash
git add tools/rooms/import-doom.mjs tools/rooms/test/doom.test.mjs tools/rooms/test/fixtures/doom/two-rooms.doom.json
git commit -m "bge-rooms: Doom-format map importer with a mapping file (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The CLI, docs and roadmap

**Files:**
- Modify: `tools/rooms/main.mjs`
- Modify: `docs/room-levels.md` ("Building levels")
- Modify: `specs/2026-12-10-room-level-toolkit-plan.md`
- Test: `tools/rooms/test/cli.test.mjs` (tests added)

**Interfaces:**
- Consumes:
  - `buildFromShapes` from `shapes.mjs`.
  - `importTiled` from `import-tiled.mjs`.
  - `readWad` and `readMap` from `wad.mjs`.
  - `importDoom` from `import-doom.mjs`.
  - In tests, `TWO_ROOMS`, `writeWad` and `classicMapLumps` from `test/doom-fixture.mjs`.
- Produces: `bge-rooms build <level.js|level.mjs|map.tmj|maps.wad> -o <out> [--map <name>] [--mapping <file>]`.

How `build` behaves:
- **By file type.**
  - `.js`, `.mjs`, `.cjs`: as before.
  - `.tmj`: parse the JSON, then `importTiled`.
  - `.wad`: `readWad`, then `readMap`, then `importDoom`.
- **Texture paths.** They're rewritten relative to the output file's folder:
  - a Tiled map's texture paths start relative to the map;
  - a mapping's texture paths start relative to the mapping file.
  - Paths with a scheme (`pkg:/`, `https:`, a Windows drive) or starting with `/` are left as
    given.
- **`--map`.** Picks the WAD's map, ignoring case. Without it, a WAD with exactly one map uses
  that map. With several maps it's an error: `has maps E1M1, E1M2: pick one with --map`.
- **`--mapping`.** Names the mapping file. Without it, `build` looks next to the WAD for:
  1. `<MAP>.doom.json`, the map name as given, lower case and upper case;
  2. then `<wad name>.doom.json`.
  If none is found, there's no mapping and the warning
  `no mapping file (<MAP>.doom.json next to the WAD, or --mapping): no textures or objects` is
  given.
- **Misused flags.** `--map` or `--mapping` with a file that isn't a WAD exits 2 with
  `<input>: --map and --mapping are for WAD files`. An unknown flag, or a flag with no value,
  prints the usage and exits 2.
- **Errors.**
  - Import errors print as `<input>: <message>` and exit 1.
  - A `.tmj` that isn't JSON gives `<input>: isn't valid JSON (...)`.
  - A mapping that isn't JSON gives `<input>: mapping <file>: isn't valid JSON (...)`.
  - A missing `--mapping` file gives `<input>: mapping <file> doesn't exist`.
- **Warnings** print as `<input>: <warning>`: the importer's first, then the back end's.

- [ ] **Step 1: Write the failing tests**

Add to `tools/rooms/test/cli.test.mjs`. Add these imports at the top:

```js
import { parseLevel, formatLevel } from '../format.mjs';
import { TWO_ROOMS, writeWad, classicMapLumps, udmfMapLumps } from './doom-fixture.mjs';
```

Then add these tests at the end:

```js
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
const readOut = (file) => parseLevel(fs.readFileSync(file, 'utf8'), file);

test('build imports a Tiled map, rebasing its texture paths onto the output', async () => {
  const input = path.join(FIXTURES, 'tiled', 'deck.tmj');
  const out = path.join(tmp(), 'levels', 'deck.rooms.json');
  const { io, lines } = capture();
  assert.equal(await main(['build', input, '-o', out], io), 0);
  assert.deepEqual(lines.warn, [`${input}: object 5: ellipses aren't imported`]);
  const data = readOut(out);
  assert.equal(path.resolve(path.dirname(out), data.textures.plate), path.join(FIXTURES, 'tiled', 'textures', 'plate.png'));
  assert.ok(!data.textures.plate.includes('\\'));
  const text = fs.readFileSync(out, 'utf8');
  assert.equal(formatLevel(parseLevel(text)), text);
  const checked = capture();
  assert.equal(await main(['check', out], checked.io), 0);
});

test('build imports a WAD map with the mapping beside it', async () => {
  const dir = tmp();
  const wad = path.join(dir, 'maps', 'two.wad');
  fs.mkdirSync(path.dirname(wad));
  fs.writeFileSync(wad, writeWad(classicMapLumps('E1M1', TWO_ROOMS)));
  fs.copyFileSync(path.join(FIXTURES, 'doom', 'two-rooms.doom.json'), path.join(dir, 'maps', 'E1M1.doom.json'));
  const out = path.join(dir, 'e1m1.rooms.json');
  const { io, lines } = capture();
  assert.equal(await main(['build', wad, '-o', out], io), 0);
  assert.deepEqual(lines.warn, [`${wad}: thing type 2014 isn't in the mapping: left out`]);
  const data = readOut(out);
  assert.equal(data.textures.brick, 'maps/textures/brick.png');
  assert.ok(data.rooms.some((r) => r.name === 'sector 1'));
  assert.equal(data.objects.length, 2);
  assert.match(lines.log[0], /rooms, 2 objects -> /);
});

test('build: --map picks among several maps; --mapping names the mapping file', async () => {
  const dir = tmp();
  const wad = path.join(dir, 'pack.wad');
  fs.writeFileSync(wad, writeWad([...classicMapLumps('E1M1', TWO_ROOMS), ...udmfMapLumps('E1M2', TWO_ROOMS)]));
  const out = path.join(dir, 'out.rooms.json');
  const several = capture();
  assert.equal(await main(['build', wad, '-o', out], several.io), 1);
  assert.deepEqual(several.lines.error, [`${wad}: has maps E1M1, E1M2: pick one with --map`]);
  const mappingFile = path.join(FIXTURES, 'doom', 'two-rooms.doom.json');
  const picked = capture();
  assert.equal(await main(['build', wad, '--map', 'e1m2', '--mapping', mappingFile, '-o', out], picked.io), 0);
  const data = readOut(out);
  assert.equal(path.resolve(dir, data.textures.brick), path.join(FIXTURES, 'doom', 'textures', 'brick.png'));
});

test('build: a WAD without a mapping warns and builds untextured, without objects', async () => {
  const dir = tmp();
  const wad = path.join(dir, 'bare.wad');
  fs.writeFileSync(wad, writeWad(classicMapLumps('MAP01', TWO_ROOMS)));
  const { io, lines } = capture();
  assert.equal(await main(['build', wad, '-o', path.join(dir, 'bare.rooms.json')], io), 0);
  assert.equal(lines.warn[0], `${wad}: no mapping file (MAP01.doom.json next to the WAD, or --mapping): no textures or objects`);
});

test('build: misused flags and broken inputs', async () => {
  const dir = tmp();
  const script = path.join(FIXTURES, 'scripts', 'sample-level.js');
  const out = path.join(dir, 'x.rooms.json');
  const mapFlag = capture();
  assert.equal(await main(['build', script, '--map', 'E1M1', '-o', out], mapFlag.io), 2);
  assert.deepEqual(mapFlag.lines.error, [`${script}: --map and --mapping are for WAD files`]);
  const unknown = capture();
  assert.equal(await main(['build', script, '--fast', '-o', out], unknown.io), 2);
  const noValue = capture();
  assert.equal(await main(['build', script, '-o'], noValue.io), 2);
  const badJson = path.join(dir, 'bad.tmj');
  fs.writeFileSync(badJson, '{ nope');
  const json = capture();
  assert.equal(await main(['build', badJson, '-o', out], json.io), 1);
  assert.match(json.lines.error[0], new RegExp(`^${badJson.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}: isn't valid JSON \\(`));
  const wad = path.join(dir, 'w.wad');
  fs.writeFileSync(wad, writeWad(classicMapLumps('E1M1', TWO_ROOMS)));
  const missing = capture();
  assert.equal(await main(['build', wad, '--mapping', path.join(dir, 'none.json'), '-o', out], missing.io), 1);
  assert.deepEqual(missing.lines.error, [`${wad}: mapping ${path.join(dir, 'none.json')} doesn't exist`]);
  const junk = path.join(dir, 'junk.wad');
  fs.writeFileSync(junk, 'not a wad at all');
  const notWad = capture();
  assert.equal(await main(['build', junk, '-o', out], notWad.io), 1);
  assert.deepEqual(notWad.lines.error, [`${junk}: isn't a WAD file`]);
});
```

If the existing build-type test in `cli.test.mjs` (a `.txt` or similar input exiting 2)
asserts the old message, update the expectation to the new message from Step 3.

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm run test:tools`
Expected: the new CLI tests fail. A `.tmj` or `.wad` input exits 2 with
`build takes a level script`.

- [ ] **Step 3: Rewrite `build` in `tools/rooms/main.mjs`**

Replace the imports, `USAGE`, `SCRIPT_TYPES` and the `build` function with:

```js
import fs from 'node:fs';
import path from 'node:path';
import { buildFromScript } from './build.mjs';
import { parseLevel, formatLevel } from './format.mjs';
import { validateLevel, isObject } from './validate.mjs';
import { buildFromShapes } from './shapes.mjs';
import { importTiled } from './import-tiled.mjs';
import { readWad, readMap } from './wad.mjs';
import { importDoom } from './import-doom.mjs';

const USAGE = [
  'Usage:',
  '  bge-rooms build <level.js|level.mjs|map.tmj|maps.wad> -o <out.rooms.json> [--map <name>] [--mapping <file.doom.json>]',
  '  bge-rooms check <file.rooms.json>...'
].join('\n');

const SCRIPT_TYPES = ['.js', '.mjs', '.cjs'];
const VALUE_FLAGS = ['-o', '--map', '--mapping'];

// The flags with their values and the other arguments, or null for an unknown flag or a flag
// missing its value.
function parseArgs(args) {
  const flags = {};
  const inputs = [];
  for (let i = 0; i < args.length; i++) {
    if (VALUE_FLAGS.includes(args[i])) {
      if (i + 1 >= args.length) {
        return null;
      }
      flags[args[i]] = args[++i];
    } else if (args[i].startsWith('-')) {
      return null;
    } else {
      inputs.push(args[i]);
    }
  }
  return { flags, inputs };
}

function parseJsonText(text) {
  try {
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) {
    throw new Error(`isn't valid JSON (${e.message})`);
  }
}

// <MAP>.doom.json (as given, lower or upper case), then <wad name>.doom.json, next to the WAD.
function findMapping(wadFile, mapName) {
  const dir = path.dirname(wadFile);
  const names = [mapName, mapName.toLowerCase(), mapName.toUpperCase(), path.basename(wadFile, path.extname(wadFile))];
  return names.map((n) => path.join(dir, `${n}.doom.json`)).find((f) => fs.existsSync(f)) ?? null;
}

function importWad(input, flags, texturePathFrom) {
  const notes = [];
  const wad = readWad(new Uint8Array(fs.readFileSync(input)));
  const name = flags['--map'] ?? (wad.maps.length === 1 ? wad.maps[0] : null);
  if (!name) {
    throw new Error(wad.maps.length ? `has maps ${wad.maps.join(', ')}: pick one with --map` : 'has no maps');
  }
  const map = readMap(wad, name);
  const mappingFile = flags['--mapping'] ?? findMapping(input, name);
  let mapping = {};
  if (mappingFile) {
    if (!fs.existsSync(mappingFile)) {
      throw new Error(`mapping ${mappingFile} doesn't exist`);
    }
    try {
      mapping = parseJsonText(fs.readFileSync(mappingFile, 'utf8'));
    } catch (e) {
      throw new Error(`mapping ${mappingFile}: ${e.message}`);
    }
  } else {
    notes.push(`no mapping file (${name.toUpperCase()}.doom.json next to the WAD, or --mapping): no textures or objects`);
  }
  const { level, warnings } = importDoom(map, mapping, { texturePath: texturePathFrom(path.dirname(mappingFile || input)) });
  return { level, warnings: [...notes, ...warnings] };
}

async function build(args, io) {
  const parsed = parseArgs(args);
  if (!parsed || parsed.inputs.length !== 1 || !parsed.flags['-o']) {
    io.error(USAGE);
    return 2;
  }
  const { flags } = parsed;
  const input = parsed.inputs[0];
  const output = flags['-o'];
  const ext = path.extname(input).toLowerCase();
  if (ext !== '.wad' && (flags['--map'] !== undefined || flags['--mapping'] !== undefined)) {
    io.error(`${input}: --map and --mapping are for WAD files`);
    return 2;
  }
  if (!SCRIPT_TYPES.includes(ext) && ext !== '.tmj' && ext !== '.wad') {
    io.error(`${input}: build takes a level script (${SCRIPT_TYPES.join(', ')}), a Tiled map (.tmj) or a WAD (.wad)`);
    return 2;
  }
  // a texture path relative to fromDir, made relative to the output's folder (paths with a
  // scheme, pkg:/ or https:, or a drive, and absolute ones, are left as given)
  const texturePathFrom = (fromDir) => (p) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('/')) {
      return p;
    }
    return path.relative(path.dirname(path.resolve(output)), path.resolve(fromDir, p)).split(path.sep).join('/');
  };
  try {
    let result;
    const notes = [];
    if (SCRIPT_TYPES.includes(ext)) {
      result = await buildFromScript(input);
    } else {
      const imported = ext === '.tmj'
        ? importTiled(parseJsonText(fs.readFileSync(input, 'utf8')), { texturePath: texturePathFrom(path.dirname(input)) })
        : importWad(input, flags, texturePathFrom);
      notes.push(...imported.warnings);
      result = buildFromShapes(imported.level);
    }
    for (const warning of [...notes, ...result.warnings]) {
      io.warn(`${input}: ${warning}`);
    }
    const { data } = result;
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, formatLevel(data));
    io.log(`${input}: ${data.rooms.length} rooms, ${(data.objects || []).length} objects -> ${output}`);
    return 0;
  } catch (e) {
    io.error(`${input}: ${e.message}`);
    return 1;
  }
}
```

Leave `main`, `readLevelFile` and `check` as they are. `parseLevel` is still used by
`readLevelFile`.

- [ ] **Step 4: Run the tests**

Run: `npm run test:tools`
Expected: all pass.

- [ ] **Step 5: Docs**

In `docs/room-levels.md`, "Building levels":

1. Replace the intro sentence and command block with:

````markdown
Write level files by hand, build them from a level script, or import them from a Tiled map or a
Doom-format map. The `bge-rooms` tool ships with the engine:

```sh
npx bge-rooms build levels/reactor.js -o src/levels/reactor.rooms.json
npx bge-rooms build maps/deck2.tmj -o src/levels/deck2.rooms.json
npx bge-rooms build maps/e1.wad --map E1M1 -o src/levels/e1m1.rooms.json
npx bge-rooms check src/levels/reactor.rooms.json
```
````

2. After the "Level scripts" section (after the paragraph ending "so an editor can treat them as
   one thing."), add:

````markdown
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
| A rectangle or polygon | A room named by the object's name (`room <id>` without one); custom properties are room fields (`floor`, `ceiling`, `wallTexture`, `floorTexture`, `ceilingTexture`, `sky`, `wallTileWidth`, `wallTileHeight`, `wallTextureFit`) or go into its `properties` |
| A polyline along rooms' edges | Its `openingBottom`, `openingTop`, `solid`, `wallTexture` and tile sizes set the options of the edges it lies along, in rooms on its layer |
| A point | An object: Class is `type`; `y` (metres, default the layer's floor), `heading` (radians, default the rotation) and `room` from custom properties, the rest its `properties` |

A room's floor defaults to 0 and its ceiling to 3 m over its floor. Concave polygons are split,
as `poly` splits them. Ellipses, text and tile objects are skipped with a warning. Texture paths
are rewritten relative to the output file.

### Doom-format maps

`build` reads WAD files from Doom-format editors (SLADE, Ultimate Doom Builder, Eureka): UDMF
maps and classic binary maps. Hexen-format binary maps aren't read: save them as UDMF. Name the
map with `--map` (not needed when the WAD has one map).

Each sector becomes a room: holes and concave sectors are split. Rooms either side of a
two-sided line join there. Things become objects, standing on their sector's floor. A sector's
tag and special go into the room's `properties`. A line marked impassable between two sectors
is a `solid` edge. A sector closed at the floor (a shut door) is left out, so its sides are walls.

A mapping file says what the map's names mean. `build` looks for `<MAP>.doom.json` beside the
WAD, then `<wad name>.doom.json`, or takes `--mapping <file>`:

```jsonc
{
  "unitsPerMetre": 32,                            // map units a metre (default 32)
  "textures": { "brick": "textures/brick.png" },  // the level's textures, relative to this file
  "walls": { "STARTAN3": "brick", "*": "brick" }, // wall textures to level textures; "*" for the rest
  "flats": { "FLOOR4_8": "plate" },               // flats to level textures
  "sky": ["F_SKY1"],                              // ceiling flats that are open sky (the default)
  "things": { "1": "spawn", "3004": { "type": "drone", "properties": { "wake": 2 } } },
  "defaults": { "wallTileHeight": 4 },            // the level's defaults
  "properties": { "title": "Hangar" }             // the level's properties
}
```

Names ignore case. A wall texture or flat missing from `walls` or `flats` uses the level texture
of the same name if there is one, then `"*"`, and is otherwise left to the level's defaults (with
a warning). Things whose type isn't mapped are skipped with a warning, as are multiplayer-only
things.

The limits:
- There are no rooms over rooms.
- Each edge gets one wall texture: a two-sided line's upper texture, else its lower, else its
  middle; a one-sided line's middle texture.
- Texture offsets, light levels and line specials are dropped.
````

- [ ] **Step 6: Roadmap**

In `specs/2026-12-10-room-level-toolkit-plan.md`:
- Change the Plan 5 row's status cell from `outline below` to
  `written: \`...-plan-5-importers.md\``.
- Delete the last bullet of the Plan 6 section ("Plan 4 deferred: `poly` rounds points to
  millimetres after its convexity check; the design's "snap" step ..."). Task 1 fixed the
  rounding and `shapes.mjs` snaps, so nothing is left deferred.

- [ ] **Step 7: Run everything**

Run: `npm run test:tools && npm run lint`
Expected: all tests pass and lint is clean. (The engine's code is unchanged, so the
BrightScript test shards don't need a run.)

Then check the packed file list:

Run: `npm pack --dry-run 2>&1 | grep tools/rooms`
Expected: the 11 `.mjs` files (`build`, `cli`, `format`, `helpers`, `import-doom`,
`import-tiled`, `main`, `shapes`, `split`, `validate`, `wad`) and nothing from
`tools/rooms/test/`.

- [ ] **Step 8: Commit**

```bash
git add tools/rooms/main.mjs tools/rooms/test/cli.test.mjs docs/room-levels.md specs/2026-12-10-room-level-toolkit-plan.md
git commit -m "bge-rooms build: Tiled maps and WADs; docs for both (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
