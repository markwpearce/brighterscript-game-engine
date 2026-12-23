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

test('texture names ignore case, as the engine\'s associative arrays do', () => {
  const data = { rooms: [{ outline: [[0, 0], [1, 0], [1, -1]], floor: 0, ceiling: 1, wallTexture: 'Stone' }], textures: { stone: 'p.png' } };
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

test('fields the engine checks with doesExist() or aa[name] match case exactly', () => {
  const room = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3 };
  // under another case doesExist() is false, so the engine treats each as absent
  const ignored = [
    { rooms: [room], Objects: 5 },
    { rooms: [room], Version: 2 },
    { rooms: [room], Format: 'x' },
    { rooms: [room], UnitsPerMetre: 0 },
    { rooms: [{ ...room, ID: 1.5 }] },
    { rooms: [{ ...room, Properties: 1 }] },
    { rooms: [{ ...room, WallTexture: 'b' }], textures: { a: 'a.png' } },
    { rooms: [{ ...room, WallTextureFit: { anchor: 'x' } }] },
    { rooms: [room], defaults: { WallTexture: 'b' }, textures: { a: 'a.png' } },
    { rooms: [room], objects: [{ type: 't', X: 'a' }] },
    { rooms: [room], objects: [{ type: 't', ID: 'a' }] },
    { rooms: [room], objects: [{ type: 't', Heading: 'a' }] },
    { rooms: [room], objects: [{ type: 't', Properties: 1 }] },
    { rooms: [room], objects: [{ type: 't', Room: 'nope' }] }
  ];
  for (const data of ignored) {
    assert.deepEqual(validateLevel(data).errors, [], JSON.stringify(data));
  }
});

test('fields the engine reads with dot access ignore case, the last match winning as on a device', () => {
  const room = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3 };
  const cases = [
    [{ rooms: [room], Defaults: { wallTexture: 'b' }, textures: { a: 'a.png' } }, 'room "a": unknown wallTexture "b"'],
    [{ rooms: [room], Textures: { a: '' } }, 'texture a: needs an image path'],
    [{ rooms: [{ ...room, Edges: [{ Index: 9 }] }] }, 'room "a": edge index 9 is outside the outline'],
    [{ rooms: [{ ...room, edges: [{ index: 0, WallTexture: 'b' }] }], textures: { a: 'a.png' } }, 'room "a" edge 0: unknown wallTexture "b"'],
    // the value is read by dot access once doesExist() finds the exact name
    [{ rooms: [{ ...room, id: 1, ID: 'x' }] }, 'room "a": id must be a whole number, 0 or more'],
    [{ rooms: [room], objects: [{ type: 't', heading: 1, Heading: 'x' }] }, 'object 0: heading must be a number'],
    [{ Rooms: [{ Name: 'a', Outline: [[0, 0], [4, 0], [4, -4], [0, -4]], Floor: 3, Ceiling: 1 }] }, 'room "a": ceiling must be above floor']
  ];
  for (const [data, error] of cases) {
    assert.deepEqual(validateLevel(data).errors, [error], JSON.stringify(data));
  }
  assert.deepEqual(validateLevel({ rooms: [{ ...room, ID: 'x', id: 1 }] }).errors, []);
  const upper = { Rooms: [{ Name: 'a', Outline: [{ X: 0, Z: 0 }, [4, 0], [4, -4]], Floor: 0, Ceiling: 3 }] };
  assert.deepEqual(validateLevel(upper).errors, []);
});

test('wallTextureFit keys and values match case exactly, as the engine checks them', () => {
  const room = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3 };
  assert.deepEqual(validateLevel({ rooms: [{ ...room, wallTextureFit: { VerticalFit: 'repeat' } }] }).errors,
    ['room "a": unknown wallTextureFit field "VerticalFit"']);
  assert.deepEqual(validateLevel({ rooms: [{ ...room, wallTextureFit: { verticalFit: 'Repeat' } }] }).errors,
    ['room "a": unknown wallTextureFit.verticalFit "Repeat"']);
});

test('an edge\'s glassTexture is checked like its wallTexture and counts as used', () => {
  const room = (x, edges) => ({ name: `r${x}`, outline: [[x, 0], [x + 4, 0], [x + 4, -4], [x, -4]], floor: 0, ceiling: 3, edges });
  const data = { textures: { glass: 'g.png' }, rooms: [room(0, [{ index: 1, glassTexture: 'nope' }]), room(4, [{ index: 3, glassTexture: 7 }])] };
  assert.deepEqual(validateLevel(data).errors, ['room "r0" edge 1: unknown glassTexture "nope"', 'room "r4" edge 3: glassTexture must be a texture name']);
  data.rooms[0].edges[0].glassTexture = 'glass';
  data.rooms[1].edges = [];
  assert.deepEqual(validateLevel(data).errors, []);
  assert.ok(textureNamesUsed(data).has('glass'));
});

test('wallTop is a warning on an indoor room or when not a number, never an error', () => {
  const room = (x, edges, sky) => ({ name: `r${x}`, outline: [[x, 0], [x + 4, 0], [x + 4, -4], [x, -4]], floor: 0, ceiling: 3, sky, edges });
  const data = { rooms: [room(0, [{ index: 1, wallTop: 10 }], true), room(8, [{ index: 0, wallTop: 10 }, { index: 2, WallTop: 'high' }], true), room(16, [{ index: 3, wallTop: 10 }])] };
  const result = validateLevel(data);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, ['room "r8" edge 2: wallTop must be a number', 'room "r16" edge 3: wallTop does nothing in a room without sky']);
});

test('a wallTop at or under its room\'s floor is a warning: no wall is built there', () => {
  const room = { name: 'roof', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 4, ceiling: 5, sky: true, edges: [{ index: 1, wallTop: 2 }, { index: 2, wallTop: 6 }] };
  const result = validateLevel({ rooms: [room] });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, ['room "roof" edge 1: wallTop 2 isn\'t above the floor (4), so that edge has no wall (it\'s a height, not a size)']);
});

test('glass on an edge with no opening is a warning, not an error', () => {
  const room = (x, edges) => ({ name: `r${x}`, outline: [[x, 0], [x + 4, 0], [x + 4, -4], [x, -4]], floor: 0, ceiling: 3, edges });
  // r0's edge 1 (x 4) meets r4's edge 3; its edge 3 (x 0) is a plain wall
  const data = { unitsPerMetre: 32, rooms: [room(0, [{ index: 1, glassTexture: 'glass' }, { index: 3, glassTexture: 'glass' }]), room(4, [])] };
  const result = validateLevel(data);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, ['room "r0" edge 3: glassTexture on an edge with no opening']);
  // the other room listed the other way round still joins it
  data.rooms[1].outline = [...data.rooms[1].outline].reverse();
  assert.deepEqual(validateLevel(data).warnings, ['room "r0" edge 3: glassTexture on an edge with no opening']);
  // nor across rooms whose heights don't overlap
  data.rooms[1].floor = 5;
  data.rooms[1].ceiling = 8;
  assert.equal(validateLevel(data).warnings.length, 2);
});

test('warns of a slope steeper than 45 degrees, for the floor and the ceiling', () => {
  const room = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3, slopeEdge: 3 };
  const warn = (extra) => validateLevel({ rooms: [{ ...room, ...extra }] }).warnings;
  assert.deepEqual(warn({ floorTo: 4, ceilingTo: 7 }), []);
  assert.deepEqual(warn({ floorTo: 5, ceilingTo: 7 }), ['room "a": its floor rises more than 45 degrees']);
  assert.deepEqual(warn({ floorTo: -5, ceilingTo: 3 }), ['room "a": its floor rises more than 45 degrees']);
  assert.deepEqual(warn({ ceilingTo: 8 }), ['room "a": its ceiling rises more than 45 degrees']);
  assert.deepEqual(warn({ floorTo: 1, ceilingTo: 4 }), []);
});

test('an opening that closes partway along its stretch is a warning: it is built as a wall', () => {
  const ramp = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, floorTo: 1.5, ceiling: 3, ceilingTo: 4.5, slopeEdge: 0 };
  const beside = (ceiling, sky) => ({ name: 'b', outline: [[4, 0], [8, 0], [8, -4], [4, -4]], floor: 0, ceiling, sky });
  // the ramp's floor passes the neighbour's ceiling of 1 at z -4 only
  const result = validateLevel({ rooms: [ramp, beside(1)] });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, ['room "a" edge 1: its opening closes partway along, so it\'s built as a wall', 'room "b" edge 3: its opening closes partway along, so it\'s built as a wall']);
  // open all along
  assert.deepEqual(validateLevel({ rooms: [ramp, beside(2)] }).warnings, []);
  // a sky room's ceiling still decides whether the rooms overlap (it only has no lintel)
  assert.equal(validateLevel({ rooms: [ramp, beside(1, true)] }).warnings.length, 2);
  assert.deepEqual(validateLevel({ rooms: [ramp, beside(2, true)] }).warnings, []);
  // closed at both ends is just a wall
  assert.deepEqual(validateLevel({ rooms: [ramp, { ...beside(6), floor: 5 }] }).warnings, []);
});

test('a solid edge, or one with an openingTop that closes it partway, is judged as the engine does', () => {
  const ramp = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, floorTo: 1.5, ceiling: 3, ceilingTo: 4.5, slopeEdge: 0 };
  const beside = (edges) => ({ name: 'b', outline: [[4, 0], [8, 0], [8, -4], [4, -4]], floor: 0, ceiling: 3, edges });
  assert.deepEqual(validateLevel({ rooms: [ramp, beside([])] }).warnings, []);
  assert.deepEqual(validateLevel({ rooms: [ramp, beside([{ index: 3, solid: true }])] }).warnings, []);
  // an opening topped at 1 is open at the low end (floor 0) and closed at the high one (floor 1.5)
  assert.deepEqual(validateLevel({ rooms: [ramp, beside([{ index: 3, openingTop: 1 }])] }).warnings.length, 2);
  // one a ramp's own edge sets counts too
  const limited = { ...ramp, edges: [{ index: 1, openingBottom: 1 }] };
  assert.deepEqual(validateLevel({ rooms: [limited, beside([])] }).warnings, []);
});

test('the engine walls off the same edges this warns about (shared fixture)', () => {
  for (const { file, edges } of expected.walledOff) {
    const warnings = validateLevel(load(file)).warnings.filter((w) => w.endsWith(': its opening closes partway along, so it\'s built as a wall'));
    assert.deepEqual(warnings, edges.map((e) => `${e}: its opening closes partway along, so it's built as a wall`), file);
  }
});
