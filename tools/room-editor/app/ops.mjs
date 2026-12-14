// Edits to level data for the room editor. Each takes the data and changes it in place (run
// them inside Doc.apply()). Rooms come from the build tool's helpers, so a room, area, stairs
// or poly made here is what a level script would make. No DOM.

import { makeLib } from '../../rooms/helpers.mjs';
import { FORMAT, VERSION } from '../../rooms/validate.mjs';
import { outlineOf, pointOf, boundsOf } from './geometry.mjs';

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

// Moves rooms (by index); an area group whose rooms all move takes its rect and blocks along
export function moveRooms(data, indexes, dx, dz) {
  for (const i of indexes) {
    moveRoom(data, i, dx, dz);
  }
  const ids = new Set(indexes.map((i) => data.rooms[i].id));
  for (const group of data.editor?.groups || []) {
    if (!Array.isArray(group.rooms) || !group.rooms.every((id) => ids.has(id))) {
      continue;
    }
    if (Array.isArray(group.rect)) {
      group.rect = shiftRect(group.rect, dx, dz);
    }
    if (Array.isArray(group.blocks)) {
      group.blocks = group.blocks.map((b) => (Array.isArray(b.rect) ? { ...b, rect: shiftRect(b.rect, dx, dz) } : b));
    }
  }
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
  const key = (room) => JSON.stringify([outlineOf(room).map(([x, z]) => [round(x), round(z)]).sort(), room.floor ?? 0, room.ceiling ?? null]);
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
