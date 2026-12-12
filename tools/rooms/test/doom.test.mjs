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

const HEX = [[1038, 415], [978, 229], [918, 43], [696, 8], [474, -27], [244, 334], [410, 661], [753, 722]];
const hexMap = (textures = []) => ({
  vertices: HEX.map(([x, y]) => ({ x, y })),
  linedefs: HEX.map((_, i) => ({ v1: i, v2: (i + 1) % HEX.length, front: i, back: -1, blocking: true, special: 0, tag: 0 })),
  sidedefs: HEX.map((_, i) => ({ sector: 0, upper: '-', middle: textures[i] || 'A', lower: '-' })),
  sectors: [{ floor: 0, ceiling: 128, floorFlat: 'F', ceilingFlat: 'C', light: 160, special: 0, tag: 0 }],
  things: []
});
const HEX_MAPPING = { textures: { a: 'a.png', b: 'b.png' }, walls: { A: 'a', B: 'b' } };

test('a convex sector with a vertex on a diagonal edge stays one room', () => {
  const { data } = build(hexMap(), HEX_MAPPING);
  assert.equal(data.rooms.length, 1);
  assert.equal(data.editor?.groups, undefined);
});

test('a texture change at a dropped collinear vertex still lands on the right part of the edge', () => {
  const textures = HEX.map(() => 'A');
  textures[1] = 'B';
  const { data } = build(hexMap(textures), HEX_MAPPING);
  assert.equal(data.rooms.length, 1);
  const room = data.rooms[0];
  assert.equal(room.wallTexture, 'a');
  const bEdges = room.edges.filter((e) => e.wallTexture === 'b');
  assert.equal(bEdges.length, 1);
  const [p, q] = ends(room, bEdges[0]);
  // the cut lies on the exact line, within a millimetre of the snapped vertex
  const near = (point, [x, y]) => Math.hypot(point[0] - x / 32, point[1] + y / 32) < 1e-3;
  assert.ok((near(p, HEX[1]) && near(q, HEX[2])) || (near(q, HEX[1]) && near(p, HEX[2])));
  assert.ok(room.edges.every((e) => e.wallTexture === 'b' || e.wallTexture === undefined));
});

test('mapping names ignore case', () => {
  const m = mapping();
  m.walls = { startan3: 'brick' };
  m.textures = { brick: 'textures/brick.png' };
  const { level } = importDoom(TWO_ROOMS, m);
  assert.equal(level.shapes.find((sh) => sh.name === 'sector 0').room.wallTexture, 'brick');
});

test('a sector in two disjoint pieces is "sector N" and "sector N part 2"', () => {
  const map = {
    vertices: [[0, 0], [0, 64], [64, 64], [64, 0], [128, 0], [128, 64], [192, 64], [192, 0]].map(([x, y]) => ({ x, y })),
    linedefs: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4]].map(([v1, v2], i) => ({ v1, v2, front: i, back: -1, blocking: true, special: 0, tag: 0 })),
    sidedefs: Array.from({ length: 8 }, () => ({ sector: 0, upper: '-', middle: '-', lower: '-' })),
    sectors: [{ floor: 0, ceiling: 128, floorFlat: 'F', ceilingFlat: 'C', light: 160, special: 0, tag: 0 }],
    things: []
  };
  const { level } = importDoom(map, {});
  assert.deepEqual(level.shapes.map((s) => s.name), ['sector 0', 'sector 0 part 2']);
});

test('a thing in a closed sector is left out, with a warning', () => {
  const map = copy(TWO_ROOMS);
  map.sectors[1].ceiling = 16;
  const { level, warnings } = importDoom(map, mapping());
  assert.ok(warnings.includes('thing 1 (type 3004) is in closed sector 1: left out'));
  assert.equal(level.objects.some((o) => o.type === 'drone'), false);
});

test('a malformed mapping is an error', () => {
  for (const bad of [null, [], 'x']) {
    assert.throws(() => importDoom(TWO_ROOMS, bad), /^Error: the mapping isn't a JSON object$/);
  }
  assert.throws(() => importDoom(TWO_ROOMS, { sky: 'F_SKY1' }), /^Error: the mapping's sky must be a list of flat names$/);
  assert.throws(() => importDoom(TWO_ROOMS, { sky: [1] }), /sky must be a list of flat names/);
  assert.throws(() => importDoom(TWO_ROOMS, { things: { 7: 5 } }), /^Error: the mapping's thing 7 needs a type$/);
  assert.throws(() => importDoom(TWO_ROOMS, { things: { 7: { name: 'x' } } }), /thing 7 needs a type/);
  for (const field of ['textures', 'walls', 'flats']) {
    assert.throws(() => importDoom(TWO_ROOMS, { [field]: [] }), new RegExp(`^Error: the mapping's ${field} must be an object$`));
  }
});

test('an unmapped wall gets the mapping\'s default wall texture, not its room\'s', () => {
  const map = copy(TWO_ROOMS);
  map.sidedefs[11].middle = 'ODD';
  const m = mapping();
  m.textures.metal = 'textures/metal.png';
  m.defaults = { wallTexture: 'metal' };
  const { data, warnings } = build(map, m);
  assert.ok(warnings.includes("wall texture ODD isn't in the mapping: the level's defaults are used"));
  const room = data.rooms.find((r) => r.name === 'sector 1');
  assert.equal(room.wallTexture, 'brick');
  assert.deepEqual(room.edges.map((e) => e.wallTexture), ['metal']);
});

test('a closed sector whose lines don\'t form a loop is left out, not an error', () => {
  const map = copy(TWO_ROOMS);
  map.sectors[1].ceiling = 16;
  map.linedefs.splice(11, 1);
  const { data, warnings } = build(map);
  assert.ok(warnings.includes('sector 1 is closed (its ceiling is at its floor): left out, so its sides are walls'));
  assert.equal(data.rooms.find((r) => r.name === 'sector 1'), undefined);
});

test('a vertex on a straight run with fractional coordinates is dropped too', () => {
  const map = {
    vertices: [[0, 0], [0, 64.1], [12.3, 64.2], [24.6, 64.3], [24.6, 0]].map(([x, y]) => ({ x, y })),
    linedefs: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]].map(([v1, v2], i) => ({ v1, v2, front: i, back: -1, blocking: true, special: 0, tag: 0 })),
    sidedefs: Array.from({ length: 5 }, () => ({ sector: 0, upper: '-', middle: '-', lower: '-' })),
    sectors: [{ floor: 0, ceiling: 128, floorFlat: 'F', ceilingFlat: 'C', light: 160, special: 0, tag: 0 }],
    things: []
  };
  const { level } = importDoom(map, {});
  assert.equal(level.shapes[0].outline.length, 4);
});

test('a mapping\'s texture files and thing properties are checked', () => {
  assert.throws(() => importDoom(TWO_ROOMS, { textures: { brick: 5 } }), /^Error: the mapping's texture brick must be a file path$/);
  assert.throws(() => importDoom(TWO_ROOMS, { things: { 7: { type: 'drone', properties: 'wake' } } }), /^Error: the mapping's thing 7: properties must be an object$/);
  assert.throws(() => importDoom(TWO_ROOMS, { defaults: 'x' }), /^Error: the mapping's defaults must be an object$/);
});
