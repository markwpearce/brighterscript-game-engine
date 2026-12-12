import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFromShapes, liesAlong, snap, snapPoint } from '../shapes.mjs';
import { isConvex, validateLevel } from '../validate.mjs';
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

test('a stretch over a split shape spans both pieces along the bottom', () => {
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  const { data } = buildFromShapes({
    textures: { brick: 'b.png' },
    shapes: [{ name: 'L', outline: L, room, edges: [{ a: [0, 0], b: [4, 0], options: { wallTexture: 'brick' } }] }]
  });
  let total = 0;
  let carrying = 0;
  for (const r of data.rooms) {
    const mine = (r.edges || []).filter((e) => e.wallTexture === 'brick');
    carrying += mine.length ? 1 : 0;
    for (const edge of mine) {
      total += length(r, edge);
    }
  }
  assert.ok(carrying >= 2);
  assert.equal(total, 4);
});

test('points cut into a diagonal edge are snapped, and the level validates', () => {
  const { data } = buildFromShapes({
    textures: { brick: 'b.png' },
    shapes: [{ name: 't', outline: [[0, 0], [3, 1], [0, 3]], room, edges: [{ a: [1, 1 / 3], b: [2, 2 / 3], options: { wallTexture: 'brick' } }] }]
  });
  for (const r of data.rooms) {
    for (const p of r.outline) {
      assert.deepEqual(p, snapPoint(p));
    }
  }
  assert.deepEqual(validateLevel(data).errors, []);
  const carriers = data.rooms.flatMap((r) => (r.edges || []).map((e) => [r, e]));
  assert.equal(carriers.length, 1);
  const [r, e] = carriers[0];
  assert.ok(Math.abs(length(r, e) - Math.hypot(1, 1 / 3)) < 0.002);
});

test('cut points that would make a nearly straight edge reflex stay exact, and the level validates', () => {
  // two cuts on a nearly straight edge can't both snap to the grid and stay convex
  const h = 0.005 / 1.006;
  const { data } = buildFromShapes({
    textures: { w: 'w.png' },
    shapes: [{ name: 's', outline: [[0, 0], [1.006, 0.005], [2, 0], [1, -1.128]], room, edges: [{ a: [0.3, 0.3 * h], b: [0.8, 0.8 * h], options: { wallTexture: 'w' } }] }]
  });
  assert.deepEqual(validateLevel(data).errors, []);
  assert.equal(data.rooms[0].outline.length, 6);
  assert.equal(data.rooms[0].edges.length, 1);
});

test('snapped cut points keep long thin rooms convex', () => {
  // long, almost-straight corner: rounding the projected cut can push it past the line
  for (let k = 1; k < 400; k++) {
    const apex = 1000 + k * 0.00013;
    const outline = [[0, 0], [apex, 0.0007 * k], [2000, 0], [1000, -500]];
    const t = 0.1234567 + k * 0.0011;
    const a = [apex * t, 0.0007 * k * t];
    const b = [apex * (t + 0.3), 0.0007 * k * (t + 0.3)];
    const { data } = buildFromShapes({ textures: { w: 'w.png' }, shapes: [{ name: 's', outline, room, edges: [{ a, b, options: { wallTexture: 'w' } }] }] });
    assert.deepEqual(validateLevel(data).errors, [], 'k=' + k);
  }
});

test('overlapping stretches: the later one wins', () => {
  const { data } = buildFromShapes({
    textures: { a: 'a.png', b: 'b.png' },
    shapes: [{ name: 'r', outline: square, room, edges: [
      { a: [0, 0], b: [4, 0], options: { wallTexture: 'a' } },
      { a: [0, 0], b: [4, 0], options: { wallTexture: 'b' } }
    ] }]
  });
  assert.deepEqual(data.rooms[0].edges.map((e) => e.wallTexture), ['b']);
});

test('computed room keys win over the shape\'s room fields', () => {
  const { data } = buildFromShapes({ shapes: [{ name: 'r', outline: square, room: { ...room, id: 7, name: 'x', outline: [[0, 0]], edges: [{ index: 0, wallTexture: 'q' }] } }] });
  const r = data.rooms[0];
  assert.equal(r.id, 0);
  assert.equal(r.name, 'r');
  assert.equal(r.outline.length, 4);
  assert.equal(r.edges, undefined);
});

test('a shape without an outline array is named in the error', () => {
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'oops', room }] }), /oops: needs an outline array/);
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'oops', outline: 'x', room }] }), /oops: needs an outline array/);
});
