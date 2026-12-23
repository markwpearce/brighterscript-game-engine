// Edits to level data for the room editor. Each takes the data and changes it in place (run
// them inside Doc.apply()). Rooms come from the build tool's helpers, so a room, area, stairs
// or poly made here is what a level script would make. No DOM.

import { makeLib } from '../../rooms/helpers.mjs';
import { FORMAT, VERSION } from '../../rooms/validate.mjs';
import { outlineOf, openOutline, pointOf, boundsOf, planesOf, roomBelow, edgeLength, centreOf, insideConvex, snapValue } from './geometry.mjs';

const SAME = 1e-6;

export function newLevel() {
  return {
    format: FORMAT,
    version: VERSION,
    unitsPerMetre: 32,
    textures: {},
    rooms: [{ id: 0, name: 'room 1', outline: [[0, 0], [4, 0], [4, -4], [0, -4]], floor: 0, ceiling: 3 }],
    editor: { grid: 0.1, nextIds: { room: 1, object: 0 } }
  };
}

function editorOf(data) {
  if (!data.editor || typeof data.editor !== 'object') {
    data.editor = {};
  }
  return data.editor;
}

// A fresh id for a room or object: past every id in the file and every id handed out before
// (editor.nextIds), so a deleted id is never reused.
export function takeId(data, kind) {
  const list = kind === 'room' ? data.rooms || [] : data.objects || [];
  const editor = editorOf(data);
  const nextIds = editor.nextIds && typeof editor.nextIds === 'object' ? editor.nextIds : (editor.nextIds = {});
  let id = typeof nextIds[kind] === 'number' ? nextIds[kind] : 0;
  for (const item of list) {
    if (item && typeof item.id === 'number' && item.id >= id) {
      id = item.id + 1;
    }
  }
  nextIds[kind] = id + 1;
  return id;
}

export function uniqueName(data, base) {
  const names = new Set((data.rooms || []).map((r) => r && r.name));
  if (!names.has(base)) {
    return base;
  }
  let n = 2;
  while (names.has(`${base} ${n}`)) {
    n++;
  }
  return `${base} ${n}`;
}

// A base name nobody uses, nor any name the helpers would make from it ("base 2", "base step1")
function freshBase(data, prefix) {
  const names = (data.rooms || []).map((r) => (r && typeof r.name === 'string' ? r.name : ''));
  let n = 1;
  while (names.some((name) => name === `${prefix} ${n}` || name.startsWith(`${prefix} ${n} `))) {
    n++;
  }
  return `${prefix} ${n}`;
}

// Runs make(lib) and adds the rooms it made (new ids) and its groups, with `extra` merged
// into the first group. Returns the new rooms' indexes.
function addFromLib(data, make, extra = {}) {
  const lib = makeLib();
  make(lib);
  const built = lib.buildRooms(data.defaults || {});
  data.rooms = data.rooms || [];
  const idMap = new Map();
  const added = [];
  for (const room of built) {
    const id = takeId(data, 'room');
    idMap.set(room.id, id);
    room.id = id;
    added.push(data.rooms.length);
    data.rooms.push(room);
  }
  lib.groups.forEach((group, i) => {
    const copy = { ...group, rooms: group.rooms.map((id) => idMap.get(id)), ...(i === 0 ? extra : {}) };
    const editor = editorOf(data);
    editor.groups = editor.groups || [];
    editor.groups.push(copy);
  });
  return added;
}

const roomOptions = (opts) => {
  const out = { floor: opts.floor ?? 0, ceiling: opts.ceiling ?? (opts.floor ?? 0) + 3 };
  for (const key of ['wall', 'floorTex', 'ceilingTex', 'sky']) {
    if (opts[key] !== undefined) {
      out[key] = opts[key];
    }
  }
  return out;
};

export function addRoom(data, rect, opts = {}) {
  const name = uniqueName(data, opts.name || freshBase(data, 'room'));
  return addFromLib(data, (lib) => lib.room(name, rect, roomOptions(opts)));
}

// An area: one room, or rooms round its blocks. Its group keeps rect and options so blocks can
// be added later (addAreaBlock()).
export function addArea(data, rect, opts = {}, blocks = []) {
  const name = opts.name || freshBase(data, 'area');
  const options = roomOptions(opts);
  return addFromLib(data, (lib) => lib.area(name, rect, { ...options, blocks }), { rect: normRect(rect), options });
}

export function addStairs(data, rect, dir, opts = {}) {
  const name = opts.name || freshBase(data, 'stairs');
  const steps = Math.max(1, Math.round(opts.steps ?? 6));
  const rise = opts.rise ?? 0.25;
  const floor0 = opts.floor ?? 0;
  return addFromLib(data, (lib) => lib.stairs(name, rect, dir, floor0, steps, { rise, headroom: opts.headroom ?? 3 }));
}

// One room whose floor and ceiling slope up by `rise` toward dir ('n', 's', 'e' or 'w')
export function addRamp(data, rect, dir, opts = {}) {
  const name = opts.name || freshBase(data, 'ramp');
  const floor = opts.floor ?? 0;
  return addFromLib(data, (lib) => lib.ramp(name, rect, dir, floor, floor + (opts.rise ?? 1), { headroom: opts.headroom ?? 3 }));
}

export function addPoly(data, points, opts = {}) {
  const name = opts.name || freshBase(data, 'poly');
  return addFromLib(data, (lib) => lib.poly(name, points, roomOptions(opts)));
}

const normRect = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];

// The group (index into editor.groups) a room id belongs to, or -1
export function groupOf(data, roomId) {
  const groups = data.editor?.groups || [];
  return groups.findIndex((g) => Array.isArray(g.rooms) && g.rooms.includes(roomId));
}

// Adds a block ({rect, top?, name?, wall?}) to an area group and rebuilds its rooms
export function addAreaBlock(data, groupIndex, block) {
  const group = data.editor.groups[groupIndex];
  if (!group || group.kind !== 'area') {
    throw new Error('not an area');
  }
  rebuildArea(data, groupIndex, [...(group.blocks || []), block]);
}

// Replaces an area group's rooms with ones made from its rect, options and `blocks`, keeping
// the group's place in the list and the rooms' place in the level (where the first was)
export function rebuildArea(data, groupIndex, blocks) {
  const groups = data.editor.groups;
  const group = groups[groupIndex];
  const oldRooms = (data.rooms || []).filter((r) => group.rooms.includes(r.id));
  const rect = group.rect || rectAround(oldRooms);
  const options = group.options || (oldRooms[0] ? { floor: oldRooms[0].floor, ceiling: oldRooms[0].ceiling } : {});
  const at = data.rooms.findIndex((r) => group.rooms.includes(r.id));
  data.rooms = data.rooms.filter((r) => !group.rooms.includes(r.id));
  groups.splice(groupIndex, 1);
  const lib = makeLib();
  lib.area(group.name, rect, { ...options, blocks });
  const built = lib.buildRooms(data.defaults || {});
  const ids = built.map(() => takeId(data, 'room'));
  built.forEach((room, i) => {
    room.id = ids[i];
  });
  data.rooms.splice(at < 0 ? data.rooms.length : at, 0, ...built);
  const rebuilt = { ...group, rooms: ids, blocks: lib.groups[0].blocks, rect, options };
  groups.splice(groupIndex, 0, rebuilt);
}

function rectAround(rooms) {
  const b = boundsOf(rooms.flatMap(outlineOf));
  return [b.minX, b.minZ, b.maxX, b.maxZ];
}

// Removes a room (by index): from its group (the group goes when empty) and from objects that
// named it
export function deleteRoom(data, index) {
  const room = data.rooms[index];
  if (!room) {
    return;
  }
  data.rooms.splice(index, 1);
  const groups = data.editor?.groups;
  if (Array.isArray(groups)) {
    for (const group of groups) {
      if (Array.isArray(group.rooms)) {
        group.rooms = group.rooms.filter((id) => id !== room.id);
      }
    }
    data.editor.groups = groups.filter((g) => !Array.isArray(g.rooms) || g.rooms.length > 0);
  }
  for (const object of data.objects || []) {
    if (object && object.room !== undefined && (object.room === room.id || object.room === room.name)) {
      delete object.room;
    }
  }
}

// Moves every room's vertex at `from` to `to`, so rooms joined there stay joined. Returns how
// many moved.
export function moveVertex(data, from, to, among = null) {
  let moved = 0;
  (data.rooms || []).forEach((room, i) => {
    if (among && !among.includes(i)) {
      return;
    }
    const outline = outlineOf(room);
    let changed = false;
    outline.forEach((p, k) => {
      if (Math.abs(p[0] - from[0]) < SAME && Math.abs(p[1] - from[1]) < SAME) {
        outline[k] = [to[0], to[1]];
        changed = true;
        moved++;
      }
    });
    if (changed) {
      room.outline = outline;
    }
  });
  return moved;
}

// Every room's vertex at `point`, as [room index, vertex index] pairs
export function verticesAt(data, point) {
  const refs = [];
  (data.rooms || []).forEach((room, i) => {
    outlineOf(room).forEach((p, k) => {
      if (Math.abs(p[0] - point[0]) < SAME && Math.abs(p[1] - point[1]) < SAME) {
        refs.push([i, k]);
      }
    });
  });
  return refs;
}

// Puts the vertices verticesAt() found at `to`. A drag keeps that list, so it never picks up
// another room's corner it passes over.
export function placeVertices(data, refs, to) {
  for (const [i, k] of refs) {
    const outline = outlineOf(data.rooms[i]);
    outline[k] = [to[0], to[1]];
    data.rooms[i].outline = outline;
  }
}

export function moveRoom(data, index, dx, dz) {
  const room = data.rooms[index];
  room.outline = outlineOf(room).map(([x, z]) => [round(x + dx), round(z + dz)]);
}

// The groups whose rooms are all among `indexes`
function groupsWithin(data, indexes) {
  const ids = new Set(indexes.map((i) => data.rooms[i].id));
  return (data.editor?.groups || []).filter((g) => Array.isArray(g.rooms) && g.rooms.every((id) => ids.has(id)));
}

// Moves every height a room has up by dy: its floor, ceiling and slope, and its edges' openings
// and wall tops (which are absolute)
export function shiftHeights(room, dy) {
  room.floor = round((typeof room.floor === 'number' ? room.floor : 0) + dy);
  const shift = (target, keys) => {
    for (const key of keys) {
      if (target && typeof target[key] === 'number') {
        target[key] = round(target[key] + dy);
      }
    }
  };
  shift(room, ['ceiling', 'floorTo', 'ceilingTo']);
  for (const edge of Array.isArray(room.edges) ? room.edges : []) {
    shift(edge, ['openingBottom', 'openingTop', 'wallTop']);
  }
}

// Moves an area group's own floor and ceiling (what its rooms are rebuilt from) up by dy
export function shiftGroupHeights(group, dy) {
  if (group.options && typeof group.options === 'object') {
    for (const key of ['floor', 'ceiling']) {
      if (typeof group.options[key] === 'number') {
        group.options[key] = round(group.options[key] + dy);
      }
    }
  }
}

// Raises rooms (by index) by dy metres, with an area group whose rooms all go
export function raiseRooms(data, indexes, dy) {
  for (const i of indexes) {
    shiftHeights(data.rooms[i], dy);
  }
  for (const group of groupsWithin(data, indexes)) {
    shiftGroupHeights(group, dy);
  }
}

// Makes `edge` the low edge room `index` slopes up from, or the room level again (null). A
// level room starts with a gentle rise, its ceiling keeping its height over the floor (a sky
// room's stays: it's the wall height); a sloped one keeps its heights.
export function setSlopeEdge(data, index, edge) {
  const room = data.rooms[index];
  if (edge === null) {
    delete room.slopeEdge;
    delete room.floorTo;
    delete room.ceilingTo;
    return;
  }
  const outline = openOutline(room);
  if (!(edge < outline.length && edgeLength(outline, edge) > 0)) {
    throw new Error('that edge has no length to slope from');
  }
  const wasLevel = room.slopeEdge === undefined && room.floorTo === undefined && room.ceilingTo === undefined;
  room.slopeEdge = edge;
  if (!wasLevel || typeof room.floor !== 'number' || typeof room.ceiling !== 'number') {
    return;
  }
  const { slope } = planesOf(room);
  if (!slope) {
    throw new Error('the room has no area to slope over');
  }
  let rise = Math.min(1, slope.run / 2);
  if (room.sky) {
    rise = Math.min(rise, (room.ceiling - room.floor) / 2);
  }
  room.floorTo = round(room.floor + rise);
  if (!room.sky) {
    room.ceilingTo = round(room.ceiling + rise);
  }
}

// Turns a room's sky on or off. A sky room's ceiling is its flat wall height, so it can't slope
export function setSky(room, sky) {
  if (sky) {
    room.sky = true;
    delete room.ceilingTo;
  } else {
    delete room.sky;
  }
}

// Moves rooms (by index); an area group whose rooms all move takes its rect and blocks along
export function moveRooms(data, indexes, dx, dz) {
  for (const i of indexes) {
    moveRoom(data, i, dx, dz);
  }
  for (const group of groupsWithin(data, indexes)) {
    if (Array.isArray(group.rect)) {
      group.rect = shiftRect(group.rect, dx, dz);
    }
    if (Array.isArray(group.blocks)) {
      group.blocks = group.blocks.map((b) => (Array.isArray(b.rect) ? { ...b, rect: shiftRect(b.rect, dx, dz) } : b));
    }
  }
}

// Turns rooms and objects (by index) a quarter turn clockwise on the plan, about the middle of
// their points (on the grid, so points on it stay on it). An area or stairs whose rooms all turn
// goes with them.
export function rotateItems(data, indexes, objectIndexes, grid = 0.1) {
  const objects = objectIndexes.map((i) => data.objects[i]);
  const b = boundsOf(indexes.flatMap((i) => outlineOf(data.rooms[i])).concat(objects.map((o) => [o.x ?? 0, o.z ?? 0])));
  const cx = snapValue((b.minX + b.maxX) / 2, grid);
  const cz = snapValue((b.minZ + b.maxZ) / 2, grid);
  const turn = ([x, z]) => [round(cx - (z - cz)), round(cz + (x - cx))];
  const turnRect = ([x0, z0, x1, z1]) => normRect([...turn([x0, z0]), ...turn([x1, z1])]);
  // the points keep their order and winding, so edge indexes (slopeEdge too) stay right
  for (const i of indexes) {
    data.rooms[i].outline = outlineOf(data.rooms[i]).map(turn);
  }
  for (const object of objects) {
    [object.x, object.z] = turn([object.x ?? 0, object.z ?? 0]);
    // positive headings turn toward -x: anticlockwise on the plan
    // In whole thousandths of a degree, so four turns come back to the same heading.
    const degrees = Math.round(((object.heading || 0) * 180000) / Math.PI) / 1000 - 90;
    object.heading = Math.round((((degrees <= -180 ? degrees + 360 : degrees) * Math.PI) / 180) * 1e6) / 1e6;
  }
  for (const group of groupsWithin(data, indexes)) {
    if (Array.isArray(group.rect)) {
      group.rect = turnRect(group.rect);
    }
    if (Array.isArray(group.blocks)) {
      group.blocks = group.blocks.map((block) => (Array.isArray(block.rect) ? { ...block, rect: turnRect(block.rect) } : block));
    }
    if (typeof group.dir === 'string') {
      group.dir = { n: 'e', e: 's', s: 'w', w: 'n' }[group.dir] ?? group.dir;
    }
  }
}

const LOOKS = ['wallTexture', 'floorTexture', 'ceilingTexture', 'wallTileWidth', 'wallTileHeight', 'floorTileSize', 'ceilingTileSize', 'wallTextureFit'];

// Adds a room `depth` metres deep on the far side of edge `edge` of room `index`, open to it all
// along: its floor and ceiling meet the room's there (off a ramp's side it slopes the same way)
// and it looks the same. Returns the new room's index.
export function addRoomBeyond(data, index, edge, depth) {
  const room = data.rooms[index];
  const outline = openOutline(room);
  const a = outline[edge];
  const b = outline[(edge + 1) % outline.length];
  const length = edge < outline.length ? edgeLength(outline, edge) : 0;
  if (!(length > 0) || !(depth > 0)) {
    throw new Error('the new room needs a length and a depth above 0');
  }
  let nx = -(b[1] - a[1]) / length;
  let nz = (b[0] - a[0]) / length;
  const [cx, cz] = centreOf(outline);
  if ((cx - a[0]) * nx + (cz - a[1]) * nz > 0) {
    nx = -nx;
    nz = -nz;
  }
  const planes = planesOf(room);
  const heights = (p) => [round(planes.floorAt(...p)), round(planes.ceilingAt(...p))];
  const [floorA, ceilingA] = heights(a);
  const [floorB, ceilingB] = heights(b);
  const beyond = [(a[0] + b[0]) / 2 + nx * 0.02, (a[1] + b[1]) / 2 + nz * 0.02];
  const taken = data.rooms.some((other, i) => {
    if (i === index || !insideConvex(outlineOf(other), ...beyond)) {
      return false;
    }
    const there = planesOf(other);
    return there.floorAt(...beyond) < planes.ceilingAt(...beyond) && there.ceilingAt(...beyond) > planes.floorAt(...beyond);
  });
  if (taken) {
    throw new Error('there\'s already a room beyond that edge');
  }
  const out = ([x, z]) => [round(x + nx * depth), round(z + nz * depth)];
  // the shared edge the other way round, so both outlines wind alike
  const added = { id: takeId(data, 'room'), name: freshBase(data, 'room'), outline: [b, a, out(a), out(b)] };
  const fromA = floorA < floorB || (floorA === floorB && ceilingA <= ceilingB);
  added.floor = fromA ? floorA : floorB;
  added.ceiling = fromA ? ceilingA : ceilingB;
  const [floorTo, ceilingTo] = fromA ? [floorB, ceilingB] : [floorA, ceilingA];
  if (floorTo !== added.floor || ceilingTo !== added.ceiling) {
    added.slopeEdge = fromA ? 1 : 3;
    added.floorTo = floorTo;
    if (!room.sky) {
      added.ceilingTo = ceilingTo;
    }
  }
  if (room.sky) {
    added.sky = true;
  }
  for (const key of LOOKS) {
    if (room[key] !== undefined) {
      added[key] = JSON.parse(JSON.stringify(room[key]));
    }
  }
  data.rooms.push(added);
  return data.rooms.length - 1;
}

export const shiftRect = ([a, b, c, d], dx, dz) => [round(a + dx), round(b + dz), round(c + dx), round(d + dz)];

// Whether an area group's rooms are still what its rect, options and blocks make, so blocks
// can be added or removed (a rebuild would undo rooms moved, reshaped or deleted one by one)
export function areaIntact(data, groupIndex) {
  const group = data.editor?.groups?.[groupIndex];
  if (!group || group.kind !== 'area' || !Array.isArray(group.rooms)) {
    return false;
  }
  const rooms = (data.rooms || []).filter((r) => group.rooms.includes(r.id));
  if (rooms.length !== group.rooms.length || !rooms.length) {
    return false;
  }
  const lib = makeLib();
  const options = group.options || { floor: rooms[0].floor, ceiling: rooms[0].ceiling };
  try {
    lib.area(group.name, group.rect || rectAround(rooms), { ...options, blocks: group.blocks || [] });
  } catch (e) {
    return false;
  }
  const built = lib.buildRooms(data.defaults || {});
  const key = (room) => JSON.stringify([outlineOf(room).map(([x, z]) => [round(x), round(z)]).sort(), room.floor ?? 0, room.ceiling ?? null, room.slopeEdge ?? null, room.floorTo ?? null, room.ceilingTo ?? null]);
  const have = rooms.map(key).sort();
  const want = built.map(key).sort();
  return have.length === want.length && have.every((k, i) => k === want[i]);
}

const round = (v) => Math.round(v * 1000) / 1000;

// Puts a straight-on vertex on edge `edge` of room `index` at `point`: the new edge after it
// takes the old edge's options (so a window or texture covers both halves until changed)
export function splitEdge(data, index, edge, point) {
  const room = data.rooms[index];
  const outline = outlineOf(room);
  outline.splice(edge + 1, 0, [round(point[0]), round(point[1])]);
  room.outline = outline;
  // split, the low edge's first half still names the same line
  if (typeof room.slopeEdge === 'number' && room.slopeEdge > edge) {
    room.slopeEdge += 1;
  }
  if (Array.isArray(room.edges)) {
    const copies = [];
    for (const entry of room.edges) {
      if (entry && typeof entry.index === 'number') {
        if (entry.index > edge) {
          entry.index += 1;
        } else if (entry.index === edge) {
          copies.push({ ...entry, index: edge + 1 });
        }
      }
    }
    room.edges.push(...copies);
    room.edges.sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0));
  }
}

// Takes vertex `vertex` out of room `index` (that room only), joining the edges either side of it.
// The joined edge has the longer one's options, and is the slope's low edge if either was.
// Returns the joined edge's index.
export function deleteVertex(data, index, vertex) {
  const room = data.rooms[index];
  const outline = openOutline(room);
  const n = outline.length;
  if (n <= 3) {
    throw new Error('a room needs at least 3 corners');
  }
  const before = (vertex - 1 + n) % n;
  const dropped = edgeLength(outline, vertex) > edgeLength(outline, before) ? before : vertex;
  const newIndex = (e) => {
    const kept = e === vertex ? before : e;
    return kept > vertex ? kept - 1 : kept;
  };
  outline.splice(vertex, 1);
  room.outline = outline;
  if (Array.isArray(room.edges)) {
    room.edges = room.edges.filter((e) => e?.index !== dropped);
    for (const entry of room.edges) {
      if (entry && typeof entry.index === 'number') {
        entry.index = newIndex(entry.index);
      }
    }
    room.edges.sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0));
    if (!room.edges.length) {
      delete room.edges;
    }
  }
  if (typeof room.slopeEdge === 'number') {
    room.slopeEdge = newIndex(room.slopeEdge);
  }
  return newIndex(before);
}

// Sets edge options (undefined, null or '' removes one); an entry left with only its index goes
export function setEdge(data, index, edge, fields) {
  const room = data.rooms[index];
  room.edges = Array.isArray(room.edges) ? room.edges : [];
  let entry = room.edges.find((e) => e && e.index === edge);
  if (!entry) {
    entry = { index: edge };
    room.edges.push(entry);
    room.edges.sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0));
  }
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '' || value === false) {
      delete entry[key];
    } else {
      entry[key] = value;
    }
  }
  if (Object.keys(entry).length === 1) {
    room.edges.splice(room.edges.indexOf(entry), 1);
  }
  if (room.edges.length === 0) {
    delete room.edges;
  }
}

// Paints a surface of rooms (by index): surface 'floor', 'ceiling' or 'walls' ('' for the default).
// Painting the walls takes the textures off the rooms' edges, so every wall changes.
export function paintRooms(data, indexes, surface, texture) {
  const field = { floor: 'floorTexture', ceiling: 'ceilingTexture', walls: 'wallTexture' }[surface];
  for (const i of indexes) {
    setFields(data.rooms[i], { [field]: texture });
    if (surface === 'walls') {
      for (const edge of [...(data.rooms[i].edges || [])]) {
        if (edge && typeof edge.index === 'number' && edge.wallTexture !== undefined) {
          setEdge(data, i, edge.index, { wallTexture: undefined });
        }
      }
    }
  }
}

// Sets room or object fields (undefined, null or '' removes one)
export function setFields(target, fields) {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') {
      delete target[key];
    } else {
      target[key] = value;
    }
  }
}

export function addObject(data, type, x, y, z, fields = {}) {
  data.objects = data.objects || [];
  const object = { id: takeId(data, 'object'), type, x: round(x), y: round(y), z: round(z), ...fields };
  data.objects.push(object);
  return data.objects.length - 1;
}

export function deleteObject(data, index) {
  data.objects.splice(index, 1);
  if (data.objects.length === 0) {
    delete data.objects;
  }
}

export function moveObject(data, index, x, z) {
  const object = data.objects[index];
  object.x = round(x);
  object.z = round(z);
}

// Stands an object on the floor under it (the highest at or below it, else the highest there).
// Returns false when it's over no room.
export function dropObject(data, index, among) {
  const object = data.objects[index];
  const [x, z] = [object.x ?? 0, object.z ?? 0];
  const under = roomBelow(data, x, typeof object.y === 'number' ? object.y : 0, z, among);
  if (under < 0) {
    return false;
  }
  object.y = round(planesOf(data.rooms[under]).floorAt(x, z));
  return true;
}

export function addStorey(data, name, floor) {
  const editor = editorOf(data);
  editor.storeys = editor.storeys || [];
  editor.storeys.push({ name, floor });
  editor.storeys.sort((a, b) => a.floor - b.floor);
  return editor.storeys.findIndex((s) => s.name === name && s.floor === floor);
}

// The rooms' points, for fitting the view
export function allPoints(data) {
  return (data.rooms || []).flatMap(outlineOf).concat((data.objects || []).map((o) => [o.x ?? 0, o.z ?? 0]));
}

export { pointOf };
