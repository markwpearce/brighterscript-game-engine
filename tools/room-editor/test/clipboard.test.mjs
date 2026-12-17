import test from 'node:test';
import assert from 'node:assert/strict';
import * as ops from '../app/ops.mjs';
import { copySelection, parseClip, pasteClip, describeClip, clipCentre } from '../app/clipboard.mjs';
import { validateLevel } from '../../rooms/validate.mjs';
import { selectionOf, itemsOf } from '../app/selection.mjs';

const ok = (data) => assert.deepEqual(validateLevel(data).errors, []);
// through the clipboard's text, as the app does
const roundTrip = (clip) => parseClip(JSON.stringify(clip));

test('a room pastes moved, with a new id and name, and the level still loads', () => {
  const data = ops.newLevel();
  data.textures = { brick: 'textures/brick.png' };
  data.rooms[0].wallTexture = 'brick';
  data.rooms[0].edges = [{ index: 1, solid: true }];
  const clip = roundTrip(copySelection(data, { kind: 'room', room: 0 }));
  assert.equal(describeClip(clip), 'room "room 1"');
  assert.deepEqual(clipCentre(clip), [2, -2]);
  const selection = pasteClip(data, clip, [10, 0]);
  assert.deepEqual(selection, { kind: 'room', room: 1 });
  const pasted = data.rooms[1];
  assert.equal(pasted.name, 'room 2');
  assert.notEqual(pasted.id, data.rooms[0].id);
  assert.deepEqual(pasted.outline, [[10, 0], [14, 0], [14, -4], [10, -4]]);
  assert.deepEqual(pasted.edges, [{ index: 1, solid: true }]);
  assert.equal(pasted.wallTexture, 'brick');
  ok(data);
});

test('a room in a group copies the whole group, which pastes as a new group', () => {
  const data = ops.newLevel();
  data.rooms = [];
  ops.addStairs(data, [0, 0, 2, -3], 'n', { steps: 3, rise: 0.25 });
  const clip = roundTrip(copySelection(data, { kind: 'room', room: 1 }));
  assert.equal(clip.rooms.length, 3);
  assert.match(describeClip(clip), /^stairs ".*" \(3 rooms\)$/);
  pasteClip(data, clip, [5, 0]);
  assert.equal(data.rooms.length, 6);
  const groups = data.editor.groups;
  assert.equal(groups.length, 2);
  assert.notEqual(groups[1].name, groups[0].name);
  assert.deepEqual(groups[1].rooms, data.rooms.slice(3).map((r) => r.id));
  for (const room of data.rooms.slice(3)) {
    assert.ok(room.name.startsWith(groups[1].name), room.name);
  }
  ok(data);
});

test('an area pastes with its rect and blocks moved, so adding a block still works', () => {
  const data = ops.newLevel();
  data.rooms = [];
  ops.addArea(data, [0, 0, 6, -6], {}, [{ rect: [2, -2, 3, -3], top: 1 }]);
  const clip = roundTrip(copySelection(data, { kind: 'room', room: 0 }));
  pasteClip(data, clip, [10, 0]);
  const group = data.editor.groups[1];
  assert.deepEqual(group.rect, [10, -6, 16, 0]);
  assert.deepEqual(group.blocks[0].rect, [12, -3, 13, -2]);
  ops.addAreaBlock(data, 1, { rect: [14, -4, 15, -5] });
  ok(data);
});

test('pasting onto a storey moves rooms to its floor', () => {
  const data = ops.newLevel();
  const clip = copySelection(data, { kind: 'room', room: 0 });
  pasteClip(data, clip, [0, 0], { floor: 3 });
  assert.equal(data.rooms[1].floor, 3);
  assert.equal(data.rooms[1].ceiling, 6);
});

test("pasting onto a storey moves its edges' opening and wall heights too", () => {
  const data = ops.newLevel();
  data.rooms[0].edges = [
    { index: 0, openingBottom: 1, openingTop: 2.2 },
    { index: 1, wallTop: 7.5 },
    { index: 2, solid: true },
  ];
  const clip = roundTrip(copySelection(data, { kind: 'room', room: 0 }));
  pasteClip(data, clip, [0, 0], { floor: 4 });
  assert.deepEqual(data.rooms[1].edges, [
    { index: 0, openingBottom: 5, openingTop: 6.2 },
    { index: 1, wallTop: 11.5 },
    { index: 2, solid: true },
  ]);
  // the source room keeps its heights
  assert.equal(data.rooms[0].edges[1].wallTop, 7.5);
  ok(data);
});

test('a null edge entry pastes onto a storey without throwing', () => {
  const data = ops.newLevel();
  data.rooms[0].edges = [null, { index: 1, openingBottom: 1 }];
  const clip = roundTrip(copySelection(data, { kind: 'room', room: 0 }));
  pasteClip(data, clip, [0, 0], { floor: 4 });
  assert.deepEqual(data.rooms[1].edges, [null, { index: 1, openingBottom: 5 }]);
});

test('an object pastes with a new id, keeps its height over the floor and names the room it lands in', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [10, 0, 14, -4], { name: 'upper', floor: 2, ceiling: 5 });
  ops.addObject(data, 'spawn', 1, 0.5, -1, { name: 'start', room: 'room 1' });
  const clip = roundTrip(copySelection(data, { kind: 'object', object: 0 }));
  assert.equal(describeClip(clip), 'spawn "start"');
  const selection = pasteClip(data, clip, [10, 0]);
  assert.deepEqual(selection, { kind: 'object', object: 1 });
  const pasted = data.objects[1];
  assert.notEqual(pasted.id, data.objects[0].id);
  assert.equal(pasted.x, 11);
  assert.equal(pasted.y, 2.5);
  assert.equal(pasted.room, 'upper');
  pasteClip(data, clip, [50, 0]);
  assert.equal('room' in data.objects[2], false);
});

test('an object under a room upstairs copies and pastes by the floor it stands on', () => {
  const data = ops.newLevel();
  // an upper room over the ground room, and one room on its own
  ops.addRoom(data, [0, 0, 4, -4], { name: 'upper', floor: 3, ceiling: 6 });
  ops.addRoom(data, [10, 0, 14, -4], { floor: 0, ceiling: 3 });
  ops.addObject(data, 'spawn', 2, 0, -2);
  ops.addObject(data, 'light', 2, 5, -2);
  const ground = roundTrip(copySelection(data, { kind: 'object', object: 0 }));
  pasteClip(data, ground, [10, 0]);
  assert.equal(data.objects[2].y, 0);
  // onto the stacked spot with every storey shown: the ground floor again, not 3 m up
  pasteClip(data, ground, [0, 1]);
  assert.equal(data.objects[3].y, 0);
  const upper = roundTrip(copySelection(data, { kind: 'object', object: 1 }));
  pasteClip(data, upper, [10, 0]);
  assert.equal(data.objects[4].y, 2);
});

test('a paste into another level brings the textures it names, without replacing any', () => {
  const from = ops.newLevel();
  from.textures = { brick: 'textures/brick.png', stone: 'textures/stone.png' };
  from.rooms[0].wallTexture = 'brick';
  from.rooms[0].floorTexture = 'stone';
  const clip = roundTrip(copySelection(from, { kind: 'room', room: 0 }));
  const to = ops.newLevel();
  to.textures = { stone: 'other/stone.png' };
  pasteClip(to, clip, [5, 0]);
  assert.deepEqual(to.textures, { stone: 'other/stone.png', brick: 'textures/brick.png', 'stone 2': 'textures/stone.png' });
  assert.equal(to.rooms[1].wallTexture, 'brick');
  assert.equal(to.rooms[1].floorTexture, 'stone 2');
  ok(to);
});

test('a paste into a level in another folder moves the texture paths to it', () => {
  const from = ops.newLevel();
  from.textures = { brick: 'textures/brick.png', up: '../shared/up.png', pkg: 'pkg:/images/pkg.png', web: 'http://example.com/w.png' };
  from.rooms[0].wallTexture = 'brick';
  from.rooms[0].floorTexture = 'up';
  from.rooms[0].ceilingTexture = 'pkg';
  from.rooms[0].edges = [{ index: 0, wallTexture: 'web' }];
  const clip = roundTrip(copySelection(from, { kind: 'room', room: 0 }, '/game/levels/one'));
  assert.equal(clip.levelDir, '/game/levels/one');
  const to = ops.newLevel();
  pasteClip(to, clip, [5, 0], { levelDir: '/game/other' });
  assert.deepEqual(to.textures, { brick: '../levels/one/textures/brick.png', up: '../levels/shared/up.png', pkg: 'pkg:/images/pkg.png', web: 'http://example.com/w.png' });
  ok(to);
});

test('a pasted texture with a name the level has: the same image reuses it, another is renamed in the rooms, edges and group', () => {
  const from = ops.newLevel();
  from.rooms = [];
  from.textures = { wall: 'textures/brick.png', floor: 'textures/plate.png', glass: 'glass.png' };
  ops.addArea(from, [0, 0, 6, -6], { wall: 'wall', floorTex: 'floor' }, [{ rect: [2, -2, 3, -3], top: 1, wall: 'wall', topTex: 'wall' }]);
  from.rooms[0].edges = (from.rooms[0].edges || []).concat({ index: 0, glassTexture: 'glass', openingBottom: 0, openingTop: 1 });
  const clip = roundTrip(copySelection(from, { kind: 'room', room: 0 }, 'C:\\game\\levels'));
  const to = ops.newLevel();
  // the same file, spelt from this level's folder; another image under "wall"; "Glass" ignores case
  to.textures = { Floor: '../levels/./textures/plate.png', wall: 'textures/wall.png', Glass: 'other.png' };
  pasteClip(to, clip, [10, 0], { levelDir: 'c:/Game/maps' });
  assert.deepEqual(to.textures, { Floor: '../levels/./textures/plate.png', wall: 'textures/wall.png', Glass: 'other.png', 'wall 2': '../levels/textures/brick.png', 'glass 2': '../levels/glass.png' });
  const pasted = to.rooms.slice(1);
  assert.ok(pasted.length > 1);
  for (const room of pasted) {
    assert.equal(room.floorTexture, room.floor === 1 ? 'wall 2' : 'Floor');
    assert.notEqual(room.wallTexture, 'wall');
    for (const edge of room.edges || []) {
      assert.notEqual(edge.wallTexture, 'wall');
    }
  }
  assert.ok(pasted.some((r) => r.wallTexture === 'wall 2'));
  assert.ok(pasted.some((r) => (r.edges || []).some((e) => e.glassTexture === 'glass 2')));
  const group = to.editor.groups[0];
  assert.equal(group.options.wall, 'wall 2');
  assert.equal(group.options.floorTex, 'Floor');
  assert.equal(group.blocks[0].wall, 'wall 2');
  assert.equal(group.blocks[0].topTex, 'wall 2');
  ok(to);
  // pasting again reuses the names the first paste added
  pasteClip(to, clip, [20, 0], { levelDir: 'c:/Game/maps' });
  assert.equal(Object.keys(to.textures).length, 5);
});

test('texture names a room spells in another case still copy and rename', () => {
  const from = ops.newLevel();
  from.textures = { wall: 'textures/brick.png' };
  from.rooms[0].wallTexture = 'Wall';
  from.rooms[0].edges = [{ index: 0, wallTexture: 'WALL' }];
  const clip = roundTrip(copySelection(from, { kind: 'room', room: 0 }));
  assert.deepEqual(clip.textures, { wall: 'textures/brick.png' });
  const to = ops.newLevel();
  to.textures = { wall: 'textures/stone.png' };
  pasteClip(to, clip, [5, 0]);
  assert.equal(to.textures['wall 2'], 'textures/brick.png');
  assert.equal(to.rooms[1].wallTexture, 'wall 2');
  assert.equal(to.rooms[1].edges[0].wallTexture, 'wall 2');
});

test('a paste in the same level (or with no folders) keeps the paths and names as they are', () => {
  const data = ops.newLevel();
  data.textures = { brick: 'textures/brick.png' };
  data.rooms[0].wallTexture = 'brick';
  pasteClip(data, roundTrip(copySelection(data, { kind: 'room', room: 0 }, '/game/levels')), [5, 0], { levelDir: '/game/levels/' });
  pasteClip(data, roundTrip(copySelection(data, { kind: 'room', room: 0 })), [10, 0]);
  assert.deepEqual(data.textures, { brick: 'textures/brick.png' });
  assert.deepEqual(data.rooms.map((r) => r.wallTexture), ['brick', 'brick', 'brick']);
});

test('a paste brings the glass textures its edges name', () => {
  const from = ops.newLevel();
  from.textures = { glass: 'textures/glass.png' };
  from.rooms[0].edges = [{ index: 1, glassTexture: 'glass' }];
  const clip = roundTrip(copySelection(from, { kind: 'room', room: 0 }));
  const to = ops.newLevel();
  pasteClip(to, clip, [5, 0]);
  assert.deepEqual(to.textures, { glass: 'textures/glass.png' });
  ok(to);
});

test('only clips parse; nothing selected copies nothing', () => {
  assert.equal(parseClip('hello'), null);
  assert.equal(parseClip('{"rooms": []}'), null);
  assert.equal(copySelection(ops.newLevel(), null), null);
  assert.equal(copySelection(ops.newLevel(), { kind: 'edge', room: 0, edge: 0 }), null);
});

test('several rooms and groups copy and paste together, each group renamed', () => {
  const data = ops.newLevel();
  ops.addStairs(data, [10, 0, 12, -3], 'n', { steps: 3 });
  ops.addStairs(data, [20, 0, 22, -3], 'n', { steps: 3 });
  const groups = data.editor.groups.map((g) => g.name);
  const sel = selectionOf([{ kind: 'room', room: 0 }, { kind: 'room', room: 1 }, { kind: 'room', room: 4 }]);
  const clip = roundTrip(copySelection(data, sel));
  assert.equal(clip.rooms.length, 7);
  assert.equal(describeClip(clip), '7 rooms');
  const pasted = pasteClip(data, clip, [0, 20]);
  assert.deepEqual(itemsOf(pasted).map((i) => i.room), [7, 8, 9, 10, 11, 12, 13]);
  const names = data.editor.groups.map((g) => g.name);
  assert.equal(new Set(names).size, 4, names.join());
  assert.deepEqual(names.slice(0, 2), groups);
  ok(data);
});

test('several objects copy and paste together', () => {
  const data = ops.newLevel();
  ops.addObject(data, 'light', 1, 2, -1);
  ops.addObject(data, 'spawn', 2, 0, -2, { name: 'start' });
  const clip = roundTrip(copySelection(data, selectionOf([{ kind: 'object', object: 0 }, { kind: 'object', object: 1 }])));
  assert.equal(describeClip(clip), '2 objects');
  const pasted = pasteClip(data, clip, [1, 0]);
  assert.deepEqual(itemsOf(pasted).map((i) => i.object), [2, 3]);
  assert.deepEqual(data.objects.slice(2).map((o) => [o.type, o.x]), [['light', 2], ['spawn', 3]]);
});
