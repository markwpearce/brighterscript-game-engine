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

test('a floor or ceiling that isn\'t a number is an error naming the object', () => {
  const rect = (properties) => tiny([{ id: 3, name: 'hall', x: 0, y: 0, width: 32, height: 32, properties }]);
  assert.throws(() => importTiled(rect([prop('floor', 'low')])), /^Error: object 3 \(hall\): floor must be a number$/);
  assert.throws(() => importTiled(rect([prop('ceiling', 'high')])), /^Error: object 3 \(hall\): ceiling must be a number$/);
  const layered = rect([]);
  layered.layers[0].properties = [prop('floor', 'x')];
  assert.throws(() => importTiled(layered), /floor must be a number/);
});

test('a texture map property must be a file path', () => {
  assert.throws(() => importTiled(tiny([], [prop('texture:brick', 5, 'int')])), /^Error: map property texture:brick must be a file path$/);
});

test('a polyline\'s repeated point is skipped', () => {
  const { level } = importTiled(tiny([
    { id: 1, name: 'r', x: 0, y: 0, width: 128, height: 128 },
    { id: 2, name: '', x: 0, y: 0, polyline: [{ x: 0, y: 0 }, { x: 64, y: 0 }, { x: 64, y: 0 }], properties: [prop('solid', true, 'bool')] }
  ]));
  assert.equal(level.shapes[0].edges.length, 1);
});

test('a layer without rooms isn\'t a storey; template objects are skipped with a warning', () => {
  const map = tiny([{ id: 1, name: 'r', x: 0, y: 0, width: 32, height: 32 }, { id: 2, template: 'room.tx', x: 100, y: 0 }]);
  map.layers.push({ type: 'objectgroup', name: 'things', objects: [{ id: 3, name: '', type: 'spawn', x: 16, y: 16, point: true }] });
  const { level, warnings } = importTiled(map);
  assert.deepEqual(level.editor.storeys, [{ name: 'l', floor: 0 }]);
  assert.deepEqual(warnings, ["object 2: template objects aren't imported"]);
  assert.equal(level.shapes.length, 1);
});

test('a polyline sets wallTop on the edges it lies along', () => {
  const { level, warnings } = importTiled(tiny([
    { id: 1, name: 'a', x: 0, y: 0, width: 64, height: 64, properties: [prop('ceiling', 1, 'float'), prop('sky', true, 'bool')] },
    { id: 3, name: '', x: 64, y: 0, polyline: [{ x: 0, y: 0 }, { x: 0, y: 64 }], properties: [prop('wallTop', 6, 'float')] }
  ]));
  assert.deepEqual(warnings, []);
  const built = buildFromShapes(level);
  assert.deepEqual(built.warnings, []);
  const edges = byName(built.data, 'a').edges;
  assert.equal(edges.length, 1);
  assert.equal(edges[0].wallTop, 6);
});

test('a polyline glazes the openings it lies along', () => {
  const { level, warnings } = importTiled(tiny([
    { id: 1, name: 'a', x: 0, y: 0, width: 64, height: 64, properties: [prop('floor', 0, 'float'), prop('ceiling', 3, 'float')] },
    { id: 2, name: 'b', x: 64, y: 0, width: 64, height: 64, properties: [prop('floor', 0, 'float'), prop('ceiling', 3, 'float')] },
    { id: 3, name: '', x: 64, y: 0, polyline: [{ x: 0, y: 0 }, { x: 0, y: 64 }], properties: [prop('openingBottom', 1, 'float'), prop('glassTexture', 'glass')] }
  ], [prop('texture:glass', 'glass.png')]));
  assert.deepEqual(warnings, []);
  const built = buildFromShapes(level);
  assert.deepEqual(built.warnings, []);
  for (const name of ['a', 'b']) {
    const edges = byName(built.data, name).edges;
    assert.equal(edges.length, 1, name);
    assert.equal(edges[0].glassTexture, 'glass', name);
    assert.equal(edges[0].openingBottom, 1, name);
  }
});

test('slopeEdge, floorTo and ceilingTo import with a polygon, following its winding', () => {
  for (const flip of [false, true]) {
    let polygon = [{ x: 0, y: 0 }, { x: 128, y: 0 }, { x: 128, y: 64 }, { x: 0, y: 64 }];
    if (flip) {
      polygon = polygon.reverse();
    }
    const { level } = importTiled(tiny([{ id: 1, name: 'ramp', x: 0, y: 0, polygon, properties: [prop('slopeEdge', 0, 'int'), prop('floorTo', 1, 'float'), prop('ceilingTo', 4, 'float')] }]));
    const { data } = buildFromShapes(level);
    const r = byName(data, 'ramp');
    assert.equal(r.floorTo, 1);
    assert.equal(r.ceilingTo, 4);
    // edge 0 as written runs along z 0 either way
    const [a, b] = [r.outline[r.slopeEdge], r.outline[(r.slopeEdge + 1) % 4]];
    assert.deepEqual([a[1], b[1]], flip ? [2, 2] : [0, 0]);
  }
});
