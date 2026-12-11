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
