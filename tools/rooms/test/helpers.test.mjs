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
