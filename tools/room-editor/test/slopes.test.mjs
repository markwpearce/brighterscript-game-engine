import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Doc } from '../app/doc.mjs';
import * as ops from '../app/ops.mjs';
import { planesOf, storeyRooms, roomBelow, edgeSide, lowestFloor } from '../app/geometry.mjs';
import { buildPieces, findOpenings, pickPiece, wallPieces } from '../app/walls.mjs';
import { copySelection, pasteClip } from '../app/clipboard.mjs';
import { validateLevel } from '../../rooms/validate.mjs';

const ok = (data) => assert.deepEqual(validateLevel(data).errors, []);
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what ?? ''} ${a} is not ${b}`);
// room 1 is 4 x 4 m: edge 0 along z = 0 (south), then east, north, west
const sloped = (fields = { slopeEdge: 0, floorTo: 1, ceilingTo: 4 }) => {
  const data = ops.newLevel();
  Object.assign(data.rooms[0], fields);
  return data;
};
const vertices = (data, room, test) => {
  const out = [];
  for (const m of buildPieces(data).meshes) {
    m.owners.forEach((owner, k) => {
      if (owner.room === room && test(owner)) {
        for (let i = k * 9; i < k * 9 + 9; i += 3) {
          out.push({ p: m.positions.slice(i, i + 3), n: m.normals.slice(i, i + 3) });
        }
      }
    });
  }
  return out;
};

test('planes: level at the low edge, floorTo and ceilingTo at the farthest point', () => {
  const planes = planesOf(sloped().rooms[0]);
  near(planes.floorAt(1, 0), 0);
  near(planes.floorAt(3, -2), 0.5);
  near(planes.ceilingAt(0, -4), 4);
  near(planes.slope.run, 4);
  // slopes the checks refuse are taken as level
  assert.equal(planesOf(sloped({ slopeEdge: 9, floorTo: 1 }).rooms[0]).slope, null);
  assert.equal(planesOf(sloped({ slopeEdge: 0.5, floorTo: 1 }).rooms[0]).slope, null);
  near(planesOf(sloped({ slopeEdge: 0, floorTo: 'x' }).rooms[0]).floorAt(0, -4), 0);
});

test('setSlopeEdge gives a level room a gentle slope, keeps a sloped one\'s heights, and takes it away', () => {
  const data = ops.newLevel();
  ops.setSlopeEdge(data, 0, 1);
  assert.equal(data.rooms[0].slopeEdge, 1);
  assert.equal(data.rooms[0].floorTo, 1);
  assert.equal(data.rooms[0].ceilingTo, 4);
  ok(data);
  data.rooms[0].floorTo = 2;
  ops.setSlopeEdge(data, 0, 3);
  assert.equal(data.rooms[0].slopeEdge, 3);
  assert.equal(data.rooms[0].floorTo, 2);
  ops.setSlopeEdge(data, 0, null);
  assert.deepEqual(data, ops.newLevel());
});

test('a sky room slopes its floor only, and turning sky on drops ceilingTo', () => {
  const data = sloped({ sky: true });
  ops.setSlopeEdge(data, 0, 0);
  assert.equal(data.rooms[0].ceilingTo, undefined);
  ok(data);
  const indoors = sloped();
  ops.setSky(indoors.rooms[0], true);
  ok(indoors);
});

test('splitting an edge keeps slopeEdge on the low edge, and the same floor', () => {
  for (const edge of [0, 1, 2, 3]) {
    for (const slopeEdge of [0, 1, 2, 3]) {
      const data = sloped({ slopeEdge, floorTo: 1, ceilingTo: 4 });
      const before = planesOf(data.rooms[0]);
      const [a, b] = [data.rooms[0].outline[edge], data.rooms[0].outline[(edge + 1) % 4]];
      ops.splitEdge(data, 0, edge, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      const after = planesOf(data.rooms[0]);
      for (const p of [[0, 0], [4, 0], [4, -4], [0, -4], [1, -3]]) {
        near(after.floorAt(...p), before.floorAt(...p), `split ${edge}, slope ${slopeEdge}`);
      }
      ok(data);
    }
  }
});

test('deleting an added corner puts the room back, slope and edge options with it', () => {
  for (const edge of [0, 1, 2, 3]) {
    for (const slopeEdge of [0, 1, 2, 3]) {
      const data = sloped({ slopeEdge, floorTo: 1, ceilingTo: 4 });
      ops.setEdge(data, 0, 1, { openingBottom: 1 });
      ops.setEdge(data, 0, 3, { solid: true });
      const before = JSON.stringify(data);
      const [a, b] = [data.rooms[0].outline[edge], data.rooms[0].outline[(edge + 1) % 4]];
      ops.splitEdge(data, 0, edge, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      assert.equal(ops.deleteVertex(data, 0, edge + 1), edge);
      assert.equal(JSON.stringify(data), before, `edge ${edge}, slope ${slopeEdge}`);
    }
  }
});

test('deleting a corner shifts slopeEdge and edges, the first corner too, and stops at a triangle', () => {
  const data = sloped({ slopeEdge: 2, floorTo: 1, ceilingTo: 4 });
  ops.setEdge(data, 0, 2, { solid: true });
  // edges 3 and 0 become one, now the last
  assert.equal(ops.deleteVertex(data, 0, 0), 2);
  assert.deepEqual(data.rooms[0].outline, [[4, 0], [4, -4], [0, -4]]);
  assert.equal(data.rooms[0].slopeEdge, 1);
  assert.deepEqual(data.rooms[0].edges, [{ index: 1, solid: true }]);
  ok(data);
  assert.throws(() => ops.deleteVertex(data, 0, 0), /at least 3/);
});

test('a ramp drawn north rises to the north', () => {
  const data = ops.newLevel();
  const [ramp] = ops.addRamp(data, [0, -4, 4, -8], 'n', { floor: 0, rise: 1.5 });
  const planes = planesOf(data.rooms[ramp]);
  near(planes.floorAt(2, -4), 0);
  near(planes.floorAt(2, -8), 1.5);
  near(planes.ceilingAt(2, -8), 4.5);
  ok(data);
});

test('raising a room moves its slope, openings and area with it', () => {
  const data = sloped();
  ops.setEdge(data, 0, 1, { openingBottom: 1 });
  ops.raiseRooms(data, [0], 2);
  const { floor, ceiling, floorTo, ceilingTo, edges } = data.rooms[0];
  assert.deepEqual([floor, ceiling, floorTo, ceilingTo, edges[0].openingBottom], [2, 5, 3, 6, 3]);
  const area = ops.newLevel();
  ops.addArea(area, [4, 0, 10, -6], { floor: 0, ceiling: 3 });
  ops.raiseRooms(area, [1], 1);
  assert.equal(ops.areaIntact(area, 0), true);
});

test('an area with a sloped room is not rebuilt', () => {
  const data = ops.newLevel();
  ops.addArea(data, [4, 0, 10, -6], { floor: 0, ceiling: 3 });
  ops.setSlopeEdge(data, 1, 0);
  assert.equal(ops.areaIntact(data, 0), false);
});

test('pasting a sloped room onto a storey moves its whole slope', () => {
  const data = sloped();
  pasteClip(data, copySelection(data, { kind: 'room', room: 0 }), [10, 0], { floor: 3 });
  const { floor, ceiling, floorTo, ceilingTo } = data.rooms[1];
  assert.deepEqual([floor, ceiling, floorTo, ceilingTo], [3, 6, 4, 7]);
  ok(data);
});

test('objects stand on a slope; a ramp down belongs to the storey it reaches', () => {
  const data = sloped();
  ops.addObject(data, 'spawn', 2, 5, -2);
  assert.equal(ops.dropObject(data, 0, [0]), true);
  near(data.objects[0].y, 0.5);
  // just under the floor there: not over this room's floor, so the fallback finds it
  assert.equal(roomBelow(data, 2, 0.4, -2, [0]), 0);
  const down = sloped({ floor: 3, ceiling: 6, slopeEdge: 0, floorTo: 0 });
  assert.equal(lowestFloor(down.rooms[0]), 0);
  down.editor.storeys = [{ name: 'a', floor: 0 }, { name: 'b', floor: 3 }];
  assert.deepEqual(storeyRooms(down, 0), [0]);
});

test('rotating four times comes back; one turn takes the slope and heading along', () => {
  const data = sloped();
  ops.addObject(data, 'spawn', 1, 0, -1, { heading: 0 });
  ops.addStairs(data, [4, 0, 6, -4], 'n', { steps: 2 });
  const before = JSON.stringify(data);
  ops.rotateItems(data, [0, 1, 2], [0]);
  ok(data);
  // up to the north turns to up to the east
  const planes = planesOf(data.rooms[0]);
  assert.deepEqual(planes.slope.direction.map((v) => Math.round(v) + 0), [1, 0]);
  near(data.objects[0].heading, -1.570796);
  assert.equal(data.editor.groups[0].dir, 'e');
  for (let i = 0; i < 3; i++) {
    ops.rotateItems(data, [0, 1, 2], [0]);
  }
  assert.equal(JSON.stringify(data), before);
});

test('a room beyond an edge meets it all along, off a ramp\'s ends and sides', () => {
  for (const edge of [0, 1, 2, 3]) {
    const data = sloped();
    const added = ops.addRoomBeyond(data, 0, edge, 3);
    const { warnings } = validateLevel(data);
    ok(data);
    assert.deepEqual(warnings, []);
    const [mine, theirs] = data.rooms.map(planesOf);
    const outline = data.rooms[0].outline;
    for (const p of [outline[edge], outline[(edge + 1) % 4]]) {
      near(theirs.floorAt(...p), mine.floorAt(...p), `edge ${edge} floor`);
      near(theirs.ceilingAt(...p), mine.ceilingAt(...p), `edge ${edge} ceiling`);
    }
    // nothing but the opening between them
    assert.equal(vertices(data, added, (o) => o.edge === 0).length, 0);
    assert.equal(vertices(data, 0, (o) => o.edge === edge).length, 0);
    assert.throws(() => ops.addRoomBeyond(data, 0, edge, 3), /already a room/);
  }
});

test('preview: a sloped floor and ceiling lie on their planes, facing square to them', () => {
  const data = sloped();
  const planes = planesOf(data.rooms[0]);
  for (const { p, n } of vertices(data, 0, (o) => o.surface === 'floor')) {
    near(p[1], planes.floorAt(p[0], p[2]));
    // rising to the north (-z), the floor leans back to the south
    assert.ok(n[1] > 0 && n[2] > 0);
    near(Math.hypot(...n), 1);
  }
  for (const { p, n } of vertices(data, 0, (o) => o.surface === 'ceiling')) {
    near(p[1], planes.ceilingAt(p[0], p[2]));
    assert.ok(n[1] < 0 && n[2] < 0);
  }
  for (const { p } of vertices(data, 0, (o) => o.surface === 'wall')) {
    const [x, y, z] = p;
    assert.ok(Math.abs(y - planes.floorAt(x, z)) < 1e-6 || Math.abs(y - planes.ceilingAt(x, z)) < 1e-6);
  }
});

test('preview: beside a level room a ramp\'s riser grows along it, cut where the ceilings cross', () => {
  const data = sloped();
  ops.addRoom(data, [4, 0, 8, -4], { floor: 0, ceiling: 3.5 });
  // from the level room, the face up to the ramp's floor: nothing at z = 0, 1 m at z = -4
  const edge = data.rooms[1].outline.findIndex((p, i, o) => p[0] === 4 && o[(i + 1) % 4][0] === 4);
  const face = vertices(data, 1, (o) => o.edge === edge).map((v) => v.p);
  near(Math.max(...face.filter((p) => p[2] === -4 && p[1] < 2).map((p) => p[1])), 1);
  near(Math.max(...face.filter((p) => p[2] === 0 && p[1] < 2).map((p) => p[1])), 0);
  // the ramp's ceiling passes 3.5 half way along
  assert.ok(face.some((p) => Math.abs(p[2] + 2) < 1e-6));
});

test('preview: openings are what the checks say: one closing partway is a wall', () => {
  const file = new URL('../../rooms/test/fixtures/good/partial-openings.rooms.json', import.meta.url);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { warnings } = validateLevel(data);
  assert.ok(warnings.length > 0);
  const outlines = data.rooms.map((r) => r.outline);
  const planes = data.rooms.map(planesOf);
  const doc = new Doc(data);
  assert.deepEqual(doc.warnings, warnings);
  data.rooms.forEach((room, r) => room.outline.forEach((a, e) => {
    const b = room.outline[(e + 1) % 4];
    const label = `room ${room.name ? `"${room.name}"` : r} edge ${e}:`;
    if (warnings.some((w) => w.startsWith(label))) {
      const options = (room.edges || []).find((o) => o.index === e) || {};
      assert.deepEqual(findOpenings(data.rooms, outlines, planes, r, a, b, 4, options), [], label);
    }
  }));
});

test('picking takes the nearest face seen from inside its room', () => {
  const data = sloped();
  const { meshes } = buildPieces(data);
  // straight down through the ceiling (seen from behind) onto the floor
  const floor = pickPiece(meshes, [2, 10, -2], [0, -1, 0]);
  assert.equal(floor.surface, 'floor');
  near(floor.distance, 9.5);
  assert.equal(pickPiece(meshes, [2, 1.5, -2], [0, 1, 0]).surface, 'ceiling');
  assert.equal(pickPiece(meshes, [2, 1.5, -2], [1, 0, 0]).edge, 1);
  assert.equal(pickPiece(meshes, [20, 1.5, -2], [1, 0, 0]), null);
});

test('edges are named by the side they are on', () => {
  const outline = ops.newLevel().rooms[0].outline;
  assert.deepEqual([0, 1, 2, 3].map((e) => edgeSide(outline, e)), ['south', 'east', 'north', 'west']);
  assert.deepEqual([0, 1, 2, 3].map((e) => edgeSide([...outline].reverse(), e)), ['north', 'east', 'south', 'west']);
});

test('Doc: quick repeats of a merged edit are one undo step, and undoing to the saved level is clean', () => {
  const doc = new Doc(ops.newLevel());
  for (let i = 0; i < 3; i++) {
    doc.apply('nudge', (d) => ops.moveRooms(d, [0], 1, 0), { merge: 'nudge 0' });
  }
  doc.apply('nudge', (d) => ops.moveRooms(d, [0], 1, 0), { merge: 'nudge 1' });
  assert.equal(doc.undoStack.length, 2);
  assert.equal(doc.dirty, true);
  doc.undo();
  doc.undo();
  assert.deepEqual(doc.data, ops.newLevel());
  assert.equal(doc.dirty, false);
});

test('painting walls takes the edges\' own textures off, keeping their other options', () => {
  const data = ops.newLevel();
  data.textures = { brick: 'a.png', stone: 'b.png' };
  ops.setEdge(data, 0, 0, { wallTexture: 'brick' });
  ops.setEdge(data, 0, 1, { wallTexture: 'brick', solid: true });
  ops.paintRooms(data, [0], 'walls', 'stone');
  assert.equal(data.rooms[0].wallTexture, 'stone');
  assert.deepEqual(data.rooms[0].edges, [{ index: 1, solid: true }]);
  ops.paintRooms(data, [0], 'walls', '');
  assert.equal('wallTexture' in data.rooms[0], false);
  ok(data);
});

test('a slope or a room beyond needs an edge of the open outline, and a room with area', () => {
  // closed with a repeated first point: edge 4 is the zero-length closing edge
  const closed = ops.newLevel();
  closed.rooms[0].outline.push([...closed.rooms[0].outline[0]]);
  assert.throws(() => ops.setSlopeEdge(closed, 0, 4), /no length/);
  assert.throws(() => ops.addRoomBeyond(closed, 0, 4, 3), /length/);
  const flat = ops.newLevel();
  flat.rooms[0].outline = [[0, 0], [2, 0], [4, 0]];
  assert.throws(() => ops.setSlopeEdge(flat, 0, 0), /no area/);
});

test('preview: a sky room\'s wallTop crossing a sloped opening\'s top cuts the wall there', () => {
  // the neighbour's ceiling runs from 4 to 6 along the edge; the wall stops at 5
  const top = (t) => 4 + t / 2;
  const pieces = wallPieces([{ from: 0, to: 4, bottom: 0, top, uncapped: true }], 4, 0, 5);
  assert.deepEqual(pieces, [{ from: 0, to: 2, bottom: 4, top: 5, bottomB: 5, topB: 5 }]);
});
