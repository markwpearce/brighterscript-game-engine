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

test('field names ignore case, as the engine\'s associative arrays do', () => {
  const room = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3 };
  const cases = [
    [{ rooms: [room], Objects: 5 }, 'objects must be an array'],
    [{ rooms: [room], Version: 2 }, 'version 2 is newer than this engine reads (1)'],
    [{ rooms: [room], Format: 'x' }, 'format must be "bge-rooms"'],
    [{ rooms: [room], UnitsPerMetre: 0 }, "room data's unitsPerMetre must be a number above 0"],
    [{ rooms: [{ ...room, ID: 1.5 }] }, 'room "a": id must be a whole number, 0 or more'],
    [{ rooms: [{ ...room, Properties: 1 }] }, 'room "a": properties must be an object'],
    [{ rooms: [room], objects: [{ type: 't', X: 'a' }] }, 'object 0: x must be a number'],
    [{ rooms: [room], objects: [{ type: 't', Room: 'nope' }] }, 'object 0: no room "nope"'],
    [{ rooms: [{ ...room, WallTexture: 'b' }], textures: { a: 'a.png' } }, 'room "a": unknown wallTexture "b"'],
    [{ rooms: [room], Defaults: { wallTexture: 'b' }, textures: { a: 'a.png' } }, 'room "a": unknown wallTexture "b"']
  ];
  for (const [data, error] of cases) {
    assert.deepEqual(validateLevel(data).errors, [error], JSON.stringify(data));
  }
  const upper = { Rooms: [{ Name: 'a', Outline: [{ X: 0, Z: 0 }, [4, 0], [4, -4]], Floor: 0, Ceiling: 3 }] };
  assert.deepEqual(validateLevel(upper).errors, []);
});

test('wallTextureFit keys and values match case exactly, as the engine checks them', () => {
  const room = { name: 'a', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3 };
  assert.deepEqual(validateLevel({ rooms: [{ ...room, WallTextureFit: { VerticalFit: 'repeat' } }] }).errors,
    ['room "a": unknown wallTextureFit field "VerticalFit"']);
  assert.deepEqual(validateLevel({ rooms: [{ ...room, wallTextureFit: { verticalFit: 'Repeat' } }] }).errors,
    ['room "a": unknown wallTextureFit.verticalFit "Repeat"']);
});
