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
