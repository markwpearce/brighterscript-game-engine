import test from 'node:test';
import assert from 'node:assert/strict';
import { Doc } from '../app/doc.mjs';
import * as ops from '../app/ops.mjs';
import { roomAt, edgeAt, vertexAt, insideConvex, storeyRooms, snapValue } from '../app/geometry.mjs';
import { buildPieces, wallPieces } from '../app/walls.mjs';
import { validateLevel } from '../../rooms/validate.mjs';
import { formatLevel } from '../../rooms/format.mjs';

const ok = (data) => assert.deepEqual(validateLevel(data).errors, []);

test('Doc: an edit is one undo step, undo and redo restore it', () => {
  const doc = new Doc(ops.newLevel());
  assert.equal(doc.apply('add', (d) => ops.addRoom(d, [4, 0, 8, -4])), true);
  assert.equal(doc.data.rooms.length, 2);
  assert.equal(doc.undoLabel, 'add');
  doc.undo();
  assert.equal(doc.data.rooms.length, 1);
  doc.redo();
  assert.equal(doc.data.rooms.length, 2);
  assert.equal(doc.dirty, true);
});

test('Doc: an edit that changes nothing keeps no step; one that throws rolls back', () => {
  const doc = new Doc(ops.newLevel());
  assert.equal(doc.apply('nothing', () => {}), false);
  assert.equal(doc.undoStack.length, 0);
  assert.throws(() => doc.apply('bad', (d) => {
    d.rooms.push({});
    throw new Error('no');
  }));
  assert.equal(doc.data.rooms.length, 1);
});

test('Doc: validation names the rooms and objects at fault', () => {
  const data = ops.newLevel();
  data.rooms[0].ceiling = -1;
  const doc = new Doc(data);
  assert.ok(doc.errors.length > 0);
  assert.ok(doc.errorRooms.has(0));
});

test('ids are never reused, even after a delete', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [4, 0, 8, -4]);
  const id = data.rooms[1].id;
  ops.deleteRoom(data, 1);
  ops.addRoom(data, [4, 0, 8, -4]);
  assert.notEqual(data.rooms[1].id, id);
  ok(data);
});

test('new rooms get unique names and join their neighbours', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [4, 0, 8, -4]);
  ops.addRoom(data, [8, 0, 12, -4]);
  const names = data.rooms.map((r) => r.name);
  assert.equal(new Set(names).size, names.length);
  ok(data);
});

test('area, stairs and poly keep their groups', () => {
  const data = ops.newLevel();
  ops.addArea(data, [4, 0, 10, -6], { floor: 0, ceiling: 3 }, [{ rect: [6, -2, 7, -3], top: 1 }]);
  ops.addStairs(data, [10, 0, 12, -6], 'n', { floor: 0, steps: 4, rise: 0.25 });
  ops.addPoly(data, [[0, 2], [6, 2], [6, 6], [3, 4], [0, 6]], { floor: 0, ceiling: 3 });
  const kinds = data.editor.groups.map((g) => g.kind);
  assert.deepEqual(kinds, ['area', 'stairs', 'split']);
  for (const group of data.editor.groups) {
    for (const id of group.rooms) {
      assert.ok(data.rooms.some((r) => r.id === id), `${group.kind} room ${id}`);
    }
  }
  assert.deepEqual(data.editor.groups[0].rect, [4, -6, 10, 0]);
  ok(data);
});

test('adding a block rebuilds an area in place', () => {
  const data = ops.newLevel();
  ops.addArea(data, [4, 0, 10, -6], { floor: 0, ceiling: 3 });
  assert.equal(data.editor.groups[0].rooms.length, 1);
  ops.addAreaBlock(data, 0, { rect: [6, -2, 7, -3] });
  const group = data.editor.groups[0];
  assert.equal(group.blocks.length, 1);
  assert.ok(group.rooms.length > 1);
  // the pillar is solid: no room inside it
  assert.equal(roomAt(data, 6.5, -2.5, data.rooms.map((_, i) => i)), -1);
  ok(data);
});

test('deleting a group room removes it from the group and from objects', () => {
  const data = ops.newLevel();
  ops.addStairs(data, [4, 0, 6, -4], 'n', { steps: 2 });
  const id = data.rooms[1].id;
  ops.addObject(data, 'exit', 5, 0, -1, { room: id });
  ops.deleteRoom(data, 1);
  assert.equal(data.editor.groups[0].rooms.includes(id), false);
  assert.equal(data.objects[0].room, undefined);
  ops.deleteRoom(data, 1);
  assert.equal(data.editor.groups.length, 0);
});

test('moving a shared vertex moves it in every room', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [4, 0, 8, -4]);
  assert.equal(ops.moveVertex(data, [4, 0], [4, 1]), 2);
  assert.deepEqual(data.rooms[0].outline.find((p) => p[0] === 4 && p[1] === 1), [4, 1]);
});

test('a vertex drag moves the corners joined where it started, not ones it passes over', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [4, 0, 8, -4]);
  ops.addRoom(data, [10, 0, 14, -4]);
  const joined = ops.verticesAt(data, [4, 0]);
  assert.equal(joined.length, 2);
  // over room 3's corner, then on past it
  ops.placeVertices(data, joined, [10, 0]);
  ops.placeVertices(data, joined, [9, 1]);
  assert.deepEqual(data.rooms[2].outline, [[10, 0], [14, 0], [14, -4], [10, -4]]);
  assert.ok(data.rooms[0].outline.some((p) => p[0] === 9 && p[1] === 1));
  assert.ok(data.rooms[1].outline.some((p) => p[0] === 9 && p[1] === 1));
});

test('moving a whole area moves its rect and blocks, so blocks still add to it', () => {
  const data = ops.newLevel();
  ops.addArea(data, [4, 0, 10, -6], { floor: 0, ceiling: 3 }, [{ rect: [6, -2, 7, -3] }]);
  const rooms = data.editor.groups[0].rooms.map((id) => data.rooms.findIndex((r) => r.id === id));
  ops.moveRooms(data, rooms, 10, 1);
  ops.moveRooms(data, rooms, 0.5, 0);
  const group = data.editor.groups[0];
  assert.deepEqual(group.rect, [14.5, -5, 20.5, 1]);
  assert.deepEqual(group.blocks[0].rect, [16.5, -2, 17.5, -1]);
  assert.equal(ops.areaIntact(data, 0), true);
  ops.addAreaBlock(data, 0, { rect: [19, -4, 20, -3] });
  // nothing left where it was
  assert.equal(roomAt(data, 5, -1, data.rooms.map((_, i) => i)), -1);
  ok(data);
});

test('an area edited room by room is no longer rebuilt from its rect', () => {
  const moved = ops.newLevel();
  ops.addArea(moved, [4, 0, 10, -6], { floor: 0, ceiling: 3 }, [{ rect: [6, -2, 7, -3] }]);
  assert.equal(ops.areaIntact(moved, 0), true);
  ops.moveRooms(moved, [1], 1, 0);
  assert.equal(ops.areaIntact(moved, 0), false);

  const raised = ops.newLevel();
  ops.addArea(raised, [4, 0, 10, -6], { floor: 0, ceiling: 3 });
  raised.rooms[1].ceiling = 4;
  assert.equal(ops.areaIntact(raised, 0), false);

  const cut = ops.newLevel();
  ops.addArea(cut, [4, 0, 10, -6], { floor: 0, ceiling: 3 }, [{ rect: [6, -2, 7, -3] }]);
  ops.deleteRoom(cut, 1);
  assert.equal(ops.areaIntact(cut, 0), false);
});

test('splitting an edge shifts later edge indexes and copies the edge options', () => {
  const data = ops.newLevel();
  ops.setEdge(data, 0, 1, { openingBottom: 1, openingTop: 2 });
  ops.setEdge(data, 0, 2, { solid: true });
  ops.splitEdge(data, 0, 1, [4, -2]);
  assert.equal(data.rooms[0].outline.length, 5);
  const byIndex = Object.fromEntries(data.rooms[0].edges.map((e) => [e.index, e]));
  assert.equal(byIndex[1].openingBottom, 1);
  assert.equal(byIndex[2].openingBottom, 1);
  assert.equal(byIndex[3].solid, true);
  ok(data);
});

test('setEdge drops empty entries', () => {
  const data = ops.newLevel();
  ops.setEdge(data, 0, 0, { solid: true });
  ops.setEdge(data, 0, 0, { solid: false });
  assert.equal(data.rooms[0].edges, undefined);
});

test('objects get fresh ids', () => {
  const data = ops.newLevel();
  ops.addObject(data, 'spawn', 1, 0, -1, { name: 'start' });
  ops.addObject(data, 'light', 2, 2, -2);
  assert.deepEqual(data.objects.map((o) => o.id), [0, 1]);
  ok(data);
});

test('geometry: rooms, edges and vertices under a point', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [0, 0, 2, -2], { floor: 1, ceiling: 3 });
  const all = data.rooms.map((_, i) => i);
  // the higher floor wins where rooms overlap
  assert.equal(roomAt(data, 1, -1, all), 1);
  assert.equal(roomAt(data, 3, -3, all), 0);
  assert.equal(edgeAt(data.rooms[0], 4.05, -2, 0.1).edge, 1);
  assert.equal(vertexAt(data, 4.02, -4.01, [0], 0.1).index, 2);
  assert.ok(insideConvex([[0, 0], [1, 0], [1, 1]], 0.5, 0.2));
  assert.equal(snapValue(1.234, 0.1), 1.2);
});

test('geometry: a storey shows rooms from its floor up to the next', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [0, 0, 2, -2], { floor: 3, ceiling: 6 });
  data.editor.storeys = [{ name: 'deck 1', floor: 0 }, { name: 'deck 2', floor: 3 }];
  assert.deepEqual(storeyRooms(data, 0), [0]);
  assert.deepEqual(storeyRooms(data, 1), [1]);
  assert.deepEqual(storeyRooms(data, -1), [0, 1]);
});

const wallArea = (data) => {
  let area = 0;
  for (const mesh of buildPieces(data).meshes) {
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 9) {
      if (mesh.normals[i + 1] === 0) {
        const ux = p[i + 3] - p[i];
        const uy = p[i + 4] - p[i + 1];
        const uz = p[i + 5] - p[i + 2];
        const vx = p[i + 6] - p[i];
        const vy = p[i + 7] - p[i + 1];
        const vz = p[i + 8] - p[i + 2];
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      }
    }
  }
  return area;
};

test('walls: two rooms open into each other along their shared edge', () => {
  const data = ops.newLevel();
  // 4 x 4 x 3 room alone: 4 walls of 12 m2
  assert.ok(Math.abs(wallArea(data) - 48) < 1e-6);
  ops.addRoom(data, [4, 0, 8, -4]);
  // two rooms, the shared edge open from both sides: 6 walls each side counted once
  assert.ok(Math.abs(wallArea(data) - 72) < 1e-6);
});

test('walls: a window leaves a sill and a lintel; solid closes the edge', () => {
  const data = ops.newLevel();
  ops.addRoom(data, [4, 0, 8, -4]);
  ops.setEdge(data, 0, 1, { openingBottom: 1, openingTop: 2 });
  // room 0's side: sill 1 m and lintel 1 m over 4 m; room 1's side is open 1..2 too
  assert.ok(Math.abs(wallArea(data) - (72 + 8 + 8)) < 1e-6);
  ops.setEdge(data, 0, 1, { openingBottom: null, openingTop: null, solid: true });
  // not joined at all: a wall each side
  assert.ok(Math.abs(wallArea(data) - (72 + 24)) < 1e-6);
});

test('walls: a step leaves a riser under the opening', () => {
  const pieces = wallPieces([{ from: 0, to: 4, bottom: 0.5, top: 3 }], 4, 0, 3);
  assert.deepEqual(pieces, [{ from: 0, to: 4, bottom: 0, top: 0.5 }]);
});

test('walls: a sky room edge\'s wallTop sets that wall\'s height, and does nothing indoors', () => {
  const data = ops.newLevel();
  ops.setEdge(data, 0, 1, { wallTop: 10 });
  assert.ok(Math.abs(wallArea(data) - 48) < 1e-6);
  data.rooms[0].sky = true;
  // one 4 m wall 10 m high instead of 3
  assert.ok(Math.abs(wallArea(data) - (48 + 28)) < 1e-6);
  // over an opening into a 3 m room the face rises from that room's ceiling
  ops.addRoom(data, [4, 0, 8, -4]);
  assert.ok(Math.abs(wallArea(data) - (72 + 28)) < 1e-6);
});

test('walls: under and between openings the wall goes up to them, past a lowered wallTop, as the engine builds it', () => {
  // a riser up to a 0.5 step with the wall's top at 0.3
  assert.deepEqual(wallPieces([{ from: 0, to: 4, bottom: 0.5, top: 3 }], 4, 0, 0.3), [{ from: 0, to: 4, bottom: 0, top: 0.5 }]);
  // stacked openings 0-3 and 4-7 with the wall's top at 2: the band between them stays
  assert.deepEqual(wallPieces([{ from: 0, to: 4, bottom: 0, top: 3 }, { from: 0, to: 4, bottom: 4, top: 7 }], 4, 0, 2), [{ from: 0, to: 4, bottom: 3, top: 4 }]);
});

test('walls: a sky room has no ceiling and two sky rooms open all the way up', () => {
  const data = ops.newLevel();
  data.rooms[0].sky = true;
  ops.addRoom(data, [4, 0, 8, -4], { sky: true });
  const ceilings = buildPieces(data).meshes.some((m) => m.normals.some((n, i) => i % 3 === 1 && n === -1));
  assert.equal(ceilings, false);
  assert.ok(Math.abs(wallArea(data) - 72) < 1e-6);
});

test('a sloped room keeps slopeEdge, floorTo and ceilingTo through the doc and a save', () => {
  const data = ops.newLevel();
  Object.assign(data.rooms[0], { slopeEdge: 0, floorTo: 1, ceilingTo: 4 });
  ok(data);
  const doc = new Doc(data);
  // an edit elsewhere, an undo and a redo
  doc.apply('add', (d) => ops.addRoom(d, [40, 0, 44, -4]));
  doc.undo();
  doc.redo();
  const saved = JSON.parse(formatLevel(doc.data));
  const { slopeEdge, floorTo, ceilingTo } = saved.rooms[0];
  assert.deepEqual({ slopeEdge, floorTo, ceilingTo }, { slopeEdge: 0, floorTo: 1, ceilingTo: 4 });
  assert.deepEqual(doc.errors, []);
});
