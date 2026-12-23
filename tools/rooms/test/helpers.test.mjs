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

const edgeEnds = (room, index) => [room.outline[index], room.outline[(index + 1) % room.outline.length]].map((p) => p.join(',')).sort();

test('poly() edges name the same wall whichever way the points wind', () => {
  const square = [[0, 0], [4, 0], [4, -4], [0, -4]];
  const solidWall = (points, index) => {
    const { data } = buildFromFunction(({ poly }) => {
      poly('p', points, { edges: [{ index, solid: true }] });
      return { textures: {} };
    });
    const room = data.rooms[0];
    assert.ok(signedArea(room.outline) < 0);
    const ends = edgeEnds(room, room.edges[0].index);
    // edge `index` of the points as written runs from points[index] to the next point
    assert.deepEqual(ends, [points[index], points[(index + 1) % points.length]].map((p) => p.join(',')).sort());
    return ends;
  };
  for (let i = 0; i < 4; i++) {
    // the same wall in the counter-clockwise list [p3, p2, p1, p0] is edge 2 - i
    assert.deepEqual(solidWall([...square].reverse(), (2 - i + 4) % 4), solidWall(square, i));
  }
  // the review's probe: edge 0 of these counter-clockwise points is the west wall
  assert.deepEqual(solidWall([[0, 0], [0, -4], [4, -4], [4, 0]], 0), ['0,-4', '0,0']);
  // a repeated closing point isn't a vertex, so it doesn't shift the indices
  assert.deepEqual(solidWall([[0, 0], [0, -4], [4, -4], [4, 0], [0, 0]], 0), ['0,-4', '0,0']);
});

test('poly() with holes splits round them and records them', () => {
  const outer = [[0, 0], [6, 0], [6, -6], [0, -6]];
  const hole = [[2, -2], [4, -2], [4, -4], [2, -4]];
  const { data } = buildFromFunction(({ poly }) => {
    poly('hall', outer, { holes: [hole], floor: 0, ceiling: 3 });
    return { textures: {} };
  });
  assert.deepEqual(validateLevel(data).errors, []);
  const group = data.editor.groups.find((g) => g.kind === 'split');
  assert.deepEqual(group.holes, [hole]);
  assert.equal(group.rooms.length, 4);
  const area = group.rooms.reduce((s, id) => s + Math.abs(signedArea(data.rooms[id].outline)), 0);
  assert.equal(area, 32);
  for (const id of group.rooms) {
    assert.ok(isConvex(data.rooms[id].outline));
  }
});

test('poly() edges on a concave or holed poly are an error', () => {
  assert.throws(() => buildFromFunction(({ poly }) => {
    poly('p', [[0, 0], [4, 0], [4, -4], [0, -4]], { holes: [[[1, -1], [2, -1], [2, -2], [1, -2]]], edges: [{ index: 0, solid: true }] });
    return { textures: {} };
  }), /p: edges on a concave or holed poly aren't supported/);
  assert.throws(() => buildFromFunction(({ poly }) => {
    poly('p', [[6, 0], [12, 0], [12, -6], [9, -3], [6, -6]], { edges: [{ index: 0, solid: true }] });
    return { textures: {} };
  }), /edges on a concave or holed poly/);
});

test('poly() copies its points and holes', () => {
  const points = [[0, 0], [4, 0], [4, -4], [0, -4]];
  const holes = [[[1, -1], [2, -1], [2, -2], [1, -2]]];
  const { data } = buildFromFunction(({ poly }) => {
    poly('a', points.map((p) => [p[0] + 10, p[1]]));
    poly('b', points, { holes });
    points[0][0] = 99;
    holes[0][0][0] = 99;
    return { textures: {} };
  });
  const group = data.editor.groups.find((g) => g.kind === 'split');
  assert.deepEqual(group.outline[0], [0, 0]);
  assert.deepEqual(group.holes[0][0], [1, -1]);
  assert.ok(data.rooms.every((r) => r.outline.every((p) => p[0] !== 99)));
});

test('poly() with fewer than 3 points or no area is an error', () => {
  for (const points of [[[0, 0], [1, 0]], [[0, 0], [1, 0], [2, 0]]]) {
    assert.throws(() => buildFromFunction(({ poly }) => {
      poly('flat', points);
      return { textures: {} };
    }), /^Error: flat: a poly needs at least 3 points enclosing some area$/);
  }
});

test('the unused-texture warning ignores case, as validation does', () => {
  const { warnings } = buildFromFunction(({ room }) => {
    room('a', [0, 0, 1, -1], { wall: 'plate' });
    return { textures: { Plate: 'p.png' } };
  });
  assert.deepEqual(warnings, []);
});

test('area() sides apply to its outer sides only, not between its pieces', () => {
  const { data } = buildFromFunction(({ area }) => {
    area('store', [0, 0, 4, -4], { sides: { n: { solid: true } }, blocks: [{ name: 'crate', rect: [1, -1, 2, -2], top: 1 }] });
    return { textures: {} };
  });
  for (const room of data.rooms) {
    for (const edge of room.edges || []) {
      const [a, b] = [room.outline[edge.index], room.outline[(edge.index + 1) % room.outline.length]];
      assert.ok(a[1] === -4 && b[1] === -4, `${room.name} edge ${edge.index} is solid off the north side`);
    }
  }
  assert.ok(data.rooms.some((r) => (r.edges || []).length > 0), 'the north side is solid');
});

test('area() block rooms keep the area\'s ceiling', () => {
  const { data } = buildFromFunction(({ area }) => {
    area('store', [0, 0, 4, -4], { blocks: [{ name: 'crate', rect: [1, -1, 2, -2], top: 1 }] });
    return { textures: {} };
  });
  assert.equal(byName(data, 'crate').floor, 1);
  assert.ok(data.rooms.every((r) => r.ceiling === 3));
});

test('area() block rooms merge their own properties over the area\'s', () => {
  const { data } = buildFromFunction(({ area }) => {
    area('store', [0, 0, 4, -4], {
      properties: { zone: 'a', tint: 1 },
      blocks: [{ name: 'crate', rect: [1, -1, 2, -2], top: 1, properties: { solid: true, tint: 2 } }, { name: 'box', rect: [3, -3, 4, -4], top: 1 }]
    });
    return { textures: {} };
  });
  assert.deepEqual(byName(data, 'crate').properties, { zone: 'a', tint: 2, solid: true });
  assert.deepEqual(byName(data, 'box').properties, { zone: 'a', tint: 1 });
});

test('a deco stretch\'s edge options win over its side\'s', () => {
  const { data } = buildFromFunction(({ room, deco }) => {
    room('r', [0, 0, 2, -8], { sides: { e: { openingBottom: 0, openingTop: 3 } }, deco: [deco('e', -6, -4, { openingBottom: 1, openingTop: 2 })] });
    return { textures: {} };
  });
  const windows = data.rooms[0].edges.filter((e) => e.openingBottom === 1 && e.openingTop === 2);
  assert.equal(windows.length, 1);
});

test('stairs() with an unknown direction is an error', () => {
  assert.throws(() => buildFromFunction(({ stairs }) => {
    stairs('steps', [0, 0, 2, -2], 'N', 0, 2);
    return { textures: {} };
  }), /^Error: steps: dir must be 'n', 's', 'e' or 'w'$/);
});

test('an async level function is an error that says so', () => {
  assert.throws(() => buildFromFunction(async ({ room }) => {
    room('a', [0, 0, 1, -1]);
    return { textures: {} };
  }), /returns its level, not a promise/);
});

test('poly() snaps its points before checking convexity', () => {
  // convex as written; rounded to millimetres the point at x 1 is a notch
  const points = [[0, 0], [2, 0], [2, -1.0016], [1, -1.0012], [0, -1.0006]];
  const { data } = buildFromFunction(({ poly }) => {
    poly('p', points);
    return { textures: {} };
  });
  assert.deepEqual(validateLevel(data).errors, []);
  assert.ok(data.rooms.every((r) => isConvex(r.outline)));
});

test('deco, sides and poly edges carry wallTop', () => {
  const { data } = buildFromFunction(({ room, poly, deco, sides }) => {
    room('a', [0, 0, 2, -8], { sky: true, deco: [deco('e', -6, -4, { wallTop: 6 })] });
    room('b', [2, 0, 4, -8], { sky: true, sides: sides({ e: { wallTop: 7 } }) });
    poly('c', [[4, 0], [6, 0], [6, -8], [4, -8]], { sky: true, edges: [{ index: 3, wallTop: 8 }] });
    return { textures: {} };
  });
  assert.deepEqual(validateLevel(data), { errors: [], warnings: [] });
  const tops = (name) => byName(data, name).edges.filter((e) => e.wallTop !== undefined).map((e) => e.wallTop);
  assert.deepEqual(tops('a'), [6]);
  assert.deepEqual(tops('b'), [7]);
  assert.deepEqual(tops('c'), [8]);
});

test('deco, sides and poly edges carry glassTexture', () => {
  const { data, warnings } = buildFromFunction(({ room, poly, deco, sides }) => {
    room('a', [0, 0, 2, -8], { deco: [deco('e', -6, -4, { openingBottom: 1, openingTop: 2, glassTexture: 'glass' })] });
    room('b', [2, 0, 4, -8], { sides: sides({ e: { glassTexture: 'glass' } }) });
    poly('c', [[4, 0], [6, 0], [6, -8], [4, -8]], { edges: [{ index: 3, glassTexture: 'glass' }] });
    return { textures: { glass: 'glass.png' } };
  });
  assert.deepEqual(validateLevel(data).errors, []);
  assert.deepEqual(warnings, []);
  const glazed = (name) => byName(data, name).edges.filter((e) => e.glassTexture === 'glass');
  assert.equal(glazed('a').length, 1);
  assert.equal(glazed('a')[0].openingBottom, 1);
  assert.equal(glazed('b').length, 1);
  assert.equal(glazed('c').length, 1);
});

test('ramp() slopes a room up toward dir from the opposite edge', () => {
  const { data } = buildFromFunction(({ ramp }) => {
    ramp('up', [0, 0, 4, 10], 'n', 0, 2, { headroom: 3 });
    ramp('east', [10, 0, 14, 10], 'e', 1, 3, { ceiling: 6, ceilingTo: 8 });
    return { textures: {} };
  });
  const r = byName(data, 'up');
  assert.equal(r.floor, 0);
  assert.equal(r.floorTo, 2);
  assert.equal(r.ceiling, 3);
  assert.equal(r.ceilingTo, 5);
  // rising north (to z 0), the low edge is the south one: both its points are at z 10
  const [a, b] = [r.outline[r.slopeEdge], r.outline[(r.slopeEdge + 1) % r.outline.length]];
  assert.deepEqual([a[1], b[1]], [10, 10]);
  const e = byName(data, 'east');
  assert.deepEqual([e.ceiling, e.ceilingTo], [6, 8]);
  // rising east, the low edge is the west one: x 10
  assert.deepEqual([e.outline[e.slopeEdge][0], e.outline[(e.slopeEdge + 1) % 4][0]], [10, 10]);
  assert.deepEqual(validateLevel(data).errors, []);
});

test('ramp() keeps a sky ramp\'s ceiling flat', () => {
  const { data } = buildFromFunction(({ ramp }) => {
    ramp('yard', [0, 0, 4, 10], 'n', 0, 2, { sky: true });
    return { textures: {} };
  });
  const r = byName(data, 'yard');
  assert.equal(r.sky, true);
  assert.equal(r.floorTo, 2);
  assert.equal(r.ceiling, 5);
  assert.equal(r.ceilingTo, undefined);
  assert.deepEqual(validateLevel(data).errors, []);
});

test('ramp() with an unknown direction is an error', () => {
  assert.throws(() => buildFromFunction(({ ramp }) => {
    ramp('r', [0, 0, 2, -2], 'N', 0, 1);
    return { textures: {} };
  }), /^Error: r: dir must be 'n', 's', 'e' or 'w'$/);
});

test('room() and poly() pass slopeEdge, floorTo and ceilingTo through', () => {
  const { data } = buildFromFunction(({ room, poly }) => {
    room('a', [0, 0, 4, -4], { floor: 0, floorTo: 1, ceiling: 3, ceilingTo: 4, slopeEdge: 0 });
    poly('b', [[10, 0], [14, 0], [14, -4], [10, -4]], { floor: 0, floorTo: 1, slopeEdge: 0 });
    return { textures: {} };
  });
  assert.deepEqual([byName(data, 'a').slopeEdge, byName(data, 'a').floorTo, byName(data, 'a').ceilingTo], [0, 1, 4]);
  assert.deepEqual([byName(data, 'b').slopeEdge, byName(data, 'b').floorTo, byName(data, 'b').ceilingTo], [0, 1, undefined]);
});

test('ramp() ignores a slopeEdge in its options', () => {
  const { data } = buildFromFunction(({ ramp }) => {
    ramp('r', [0, 0, 4, 10], 'n', 0, 2, { slopeEdge: 0 });
    return { textures: {} };
  });
  const r = byName(data, 'r');
  assert.equal(r.outline[r.slopeEdge][1], 10);
});

test('poly() keeps slopeEdge on its edge when it reverses anticlockwise points', () => {
  const { data } = buildFromFunction(({ poly }) => {
    // anticlockwise from above (positive signed area); edge 0 runs along z 0
    poly('r', [[0, 0], [4, 0], [4, 4], [0, 4]], { floor: 0, floorTo: 1, slopeEdge: 0 });
    return { textures: {} };
  });
  const r = byName(data, 'r');
  const [a, b] = [r.outline[r.slopeEdge], r.outline[(r.slopeEdge + 1) % 4]];
  assert.deepEqual([a[1], b[1]], [0, 0]);
});

test('poly() refuses slope fields on a concave or holed outline', () => {
  const L = [[0, 0], [4, 0], [4, -2], [2, -2], [2, -4], [0, -4]];
  for (const opts of [{ slopeEdge: 0 }, { slopeEdge: 0, floorTo: 1 }, { ceilingTo: 4 }]) {
    assert.throws(() => buildFromFunction(({ poly }) => {
      poly('L', L, opts);
      return { textures: {} };
    }), /^Error: L: slopes on a concave or holed poly aren't supported$/);
  }
});

test('ramp() gives a sky ramp walls over its highest floor', () => {
  const { data } = buildFromFunction(({ ramp }) => {
    ramp('yard', [0, 0, 4, 8], 'n', 0, 4, { sky: true });
    return { textures: {} };
  });
  assert.equal(byName(data, 'yard').ceiling, 7);
  assert.deepEqual(validateLevel(data).errors, []);
});
