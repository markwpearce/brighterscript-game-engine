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
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'a', outline: square, room }, { name: 'a', outline: square, room }] }), /^Error: a: duplicate room name \(split pieces are named "<name> 2", "<name> 3", \.\.\.\)$/);
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  assert.throws(() => buildFromShapes({ shapes: [{ name: 'L 2', outline: square, room }, { name: 'L', outline: L, room }] }), /^Error: L 2: duplicate room name/);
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

const rounded9 = (v) => Math.round(v * 1e9) / 1e9;

test('points cut into a diagonal edge round to 1e-9 m; corners stay millimetre-snapped', () => {
  const { data } = buildFromShapes({
    textures: { brick: 'b.png' },
    shapes: [{ name: 't', outline: [[0, 0], [3, 1], [0, 3]], room, edges: [{ a: [1, 1 / 3], b: [2, 2 / 3], options: { wallTexture: 'brick' } }] }]
  });
  const pts = data.rooms[0].outline;
  assert.equal(pts.length, 5);
  for (const p of pts) {
    assert.deepEqual(p, p.map(rounded9));
  }
  for (const c of [[0, 0], [3, 1], [0, 3]]) {
    assert.ok(pts.some((p) => p[0] === c[0] && p[1] === c[1]));
  }
  assert.deepEqual(validateLevel(data).errors, []);
  assert.equal(data.rooms[0].edges.length, 1);
  const r = data.rooms[0];
  assert.ok(Math.abs(length(r, r.edges[0]) - Math.hypot(1, 1 / 3)) < 2e-3);
});

test('stretches starting 2.1-2.5 mm from a corner of a diagonal edge validate', () => {
  for (let i = 0; i < 50; i++) {
    const ang = 0.1 + i * 0.03;
    const L = 3 + (i % 7);
    const e = [snap(L * Math.cos(ang)), snap(L * Math.sin(ang))];
    const len = Math.hypot(e[0], e[1]);
    const d = 0.0021 + (i % 5) * 0.0001;
    const at = (t) => [e[0] * t / len, e[1] * t / len];
    const edges = [
      { a: at(d), b: at(d + 0.0023), options: { wallTexture: 'w' } },
      { a: at(d + 0.0023), b: at(1), options: { wallTexture: 'v' } }
    ];
    const outline = [[0, 0], e, [snap(e[0] / 2 - e[1] / 2), snap(e[1] / 2 + e[0] / 2)]];
    const { data } = buildFromShapes({ textures: { w: 'w.png', v: 'v.png' }, shapes: [{ name: 's', outline, room, edges }] });
    assert.deepEqual(validateLevel(data).errors, [], `i=${i}`);
    for (const p of data.rooms[0].outline) {
      assert.deepEqual(p, p.map(rounded9), `i=${i}`);
    }
  }
});

test('stretches in the middle of room-scale diagonal edges validate and carry no float noise', () => {
  for (let i = 0; i < 24; i++) {
    const ang = 0.05 + i * 0.065;
    const L = 1 + i * 0.83;
    const e = [L * Math.cos(ang), L * Math.sin(ang)];
    const outline = [[0, 0], e.map(snap), [e[0] + 0.4, e[1] - L * 0.6 - 0.5], [-0.5, -L * 0.5 - 0.3]];
    for (const n of [1, 2, 3]) {
      const edges = [];
      for (let k = 0; k < n; k++) {
        const t0 = 0.1 + k * (0.8 / n);
        const t1 = t0 + 0.5 / n;
        edges.push({ a: [e[0] * t0, e[1] * t0], b: [e[0] * t1, e[1] * t1], options: { wallTexture: k % 2 ? 'w' : 'v' } });
      }
      const { data } = buildFromShapes({ textures: { w: 'w.png', v: 'v.png' }, shapes: [{ name: 's', outline, room, edges }] });
      assert.deepEqual(validateLevel(data).errors, [], `i=${i} n=${n}`);
      for (const r of data.rooms) {
        for (const p of r.outline) {
          assert.deepEqual(p, p.map(rounded9), `i=${i} n=${n}`);
        }
      }
    }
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

test('floors and ceilings snap to the millimetre', () => {
  const { data } = buildFromShapes({ shapes: [{ name: 'a', outline: square, room: { floor: 0.12345, ceiling: 3.00049 } }] });
  assert.equal(data.rooms[0].floor, 0.123);
  assert.equal(data.rooms[0].ceiling, 3);
});

test('a shape\'s slopeEdge must be an edge of its outline', () => {
  const room = { floor: 0, ceiling: 3, floorTo: 1 };
  for (const slopeEdge of [4, -1, 1.5, '1']) {
    assert.throws(() => buildFromShapes({ shapes: [{ name: 'r', outline: square, room: { ...room, slopeEdge } }] }), /^Error: r: slopeEdge must be an edge index \(0 to 3\)$/);
  }
  assert.doesNotThrow(() => buildFromShapes({ shapes: [{ name: 'r', outline: square, room: { ...room, slopeEdge: 3 } }] }));
});

test('a shape\'s slopeEdge follows its edge when a stretch cuts an earlier edge', () => {
  // the stretch cuts the z 0 edge into 3; the x 0 edge comes after it once clockwise
  // edge 3 runs along x 0 in both windings
  for (const outline of [square, [...square].reverse()]) {
    const slopeEdge = 3;
    const { data } = buildFromShapes({ shapes: [{ name: 'r', outline, room: { floor: 0, ceiling: 3, floorTo: 1, slopeEdge }, edges: [{ a: [1, 0], b: [3, 0], options: { wallTop: 2 } }] }] });
    const r = data.rooms[0];
    assert.equal(r.outline.length, 6);
    const [a, b] = [r.outline[r.slopeEdge], r.outline[(r.slopeEdge + 1) % r.outline.length]];
    assert.deepEqual([a[0], b[0]], [0, 0]);
  }
});
