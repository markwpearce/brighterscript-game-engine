// Copy and paste: the selected rooms (each with the rest of its area or stairs group) or
// objects, as plain JSON, so they paste into another level too (bringing the textures they name).

import { takeId, groupOf, shiftRect } from './ops.mjs';
import { outlineOf, boundsOf, roomBelow } from './geometry.mjs';
import { roomsOf, objectsOf, selectionOf } from './selection.mjs';
import { rebaseTexturePath, sameTexturePath } from './paths.mjs';

export const CLIP_FORMAT = 'bge-rooms-clipboard';
const TEXTURE_FIELDS = ['wallTexture', 'floorTexture', 'ceilingTexture'];
const EDGE_TEXTURE_FIELDS = ['wallTexture', 'glassTexture'];
const round = (v) => Math.round(v * 1000) / 1000;
const copyOf = (value) => JSON.parse(JSON.stringify(value));
const floorOf = (room) => (typeof room.floor === 'number' ? room.floor : 0);

// The clip for a selection, or null when there's nothing to copy (edges aren't copied).
// `levelDir`: the level file's folder on disk, so a paste into a level elsewhere can move the
// textures' paths (which are relative to the level file).
export function copySelection(data, selection, levelDir = null) {
  const clip = clipOf(data, selection);
  if (clip && typeof levelDir === 'string' && levelDir) {
    clip.levelDir = levelDir;
  }
  return clip;
}

function clipOf(data, selection) {
  const roomIndexes = roomsOf(selection).filter((i) => data.rooms?.[i]);
  if (roomIndexes.length) {
    const groups = [];
    const ids = new Set();
    for (const i of roomIndexes) {
      const g = groupOf(data, data.rooms[i].id);
      if (g >= 0 && !groups.includes(data.editor.groups[g])) {
        groups.push(data.editor.groups[g]);
        data.editor.groups[g].rooms.forEach((id) => ids.add(id));
      }
      ids.add(data.rooms[i].id);
    }
    // in level order
    const rooms = data.rooms.filter((r) => ids.has(r.id));
    return withTextures(data, { format: CLIP_FORMAT, rooms: copyOf(rooms), groups: copyOf(groups), objects: [] });
  }
  const objectIndexes = objectsOf(selection).filter((i) => data.objects?.[i]);
  if (objectIndexes.length) {
    const all = (data.rooms || []).map((_, i) => i);
    // the floor each stood on, so a paste onto another floor keeps its height over the floor
    const objectFloors = objectIndexes.map((i) => {
      const o = data.objects[i];
      const under = roomBelow(data, o.x, typeof o.y === 'number' ? o.y : 0, o.z, all);
      return under >= 0 ? floorOf(data.rooms[under]) : null;
    });
    return withTextures(data, { format: CLIP_FORMAT, rooms: [], groups: [], objects: copyOf(objectIndexes.map((i) => data.objects[i])), objectFloors });
  }
  return null;
}

function withTextures(data, clip) {
  const names = new Set();
  for (const room of clip.rooms) {
    for (const field of TEXTURE_FIELDS) {
      if (typeof room[field] === 'string') {
        names.add(room[field]);
      }
    }
    for (const edge of room.edges || []) {
      for (const field of EDGE_TEXTURE_FIELDS) {
        if (edge && typeof edge[field] === 'string') {
          names.add(edge[field]);
        }
      }
    }
  }
  // texture names ignore case, as the loader's do: a room's "Wall" is the level's "wall"
  const byName = new Map(Object.keys(data.textures || {}).map((n) => [n.toLowerCase(), n]));
  clip.textures = {};
  for (const name of names) {
    const key = byName.get(name.toLowerCase());
    if (key !== undefined && typeof data.textures[key] === 'string') {
      clip.textures[key] = data.textures[key];
    }
  }
  return clip;
}

// The clip in some text (from the clipboard), or null when it isn't one
export function parseClip(text) {
  try {
    const clip = JSON.parse(text);
    return clip && clip.format === CLIP_FORMAT && Array.isArray(clip.rooms) && Array.isArray(clip.objects) && Array.isArray(clip.groups) ? clip : null;
  } catch (e) {
    return null;
  }
}

// What a clip holds, for messages: 'room "hall"', 'stairs "stairs 1" (6 rooms)', '3 objects'
export function describeClip(clip) {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (clip.groups.length === 1 && clip.groups[0].rooms.length === clip.rooms.length) {
    return `${clip.groups[0].kind} "${clip.groups[0].name}" (${plural(clip.rooms.length, 'room')})`;
  }
  if (clip.rooms.length === 1) {
    return `room "${clip.rooms[0].name ?? clip.rooms[0].id}"`;
  }
  if (clip.rooms.length) {
    return plural(clip.rooms.length, 'room');
  }
  if (clip.objects.length === 1) {
    const object = clip.objects[0];
    return object.name ? `${object.type} "${object.name}"` : String(object.type);
  }
  return plural(clip.objects.length, 'object');
}

// The middle of what a clip holds (x, z)
export function clipCentre(clip) {
  const points = clip.rooms.flatMap(outlineOf).concat(clip.objects.map((o) => [o.x, o.z]));
  const b = boundsOf(points);
  return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
}

// Adds a clip's contents to the level, moved by `offset` ([dx, dz] metres), with new ids and
// names. options: floor (the storey shown: rooms move up or down so the lowest floor is on it),
// among (room indexes a pasted object may land in), levelDir (this level file's folder on disk:
// texture paths move from the clip's level's folder to it). Returns the selection for what was
// pasted.
export function pasteClip(data, clip, offset, options = {}) {
  const [dx, dz] = offset;
  const renames = addTextures(data, clip, options.levelDir);
  if (renames.size) {
    clip = renameTextures(copyOf(clip), renames);
  }
  if (clip.rooms.length) {
    return pasteRooms(data, clip, dx, dz, options);
  }
  return pasteObjects(data, clip, dx, dz, options);
}

// Adds the clip's textures, their paths made relative to this level. A name this level already
// has for another image goes in as a fresh one ("wall 2"), or as the name this level already has
// for that image. Returns the clip's names to rename, lowercased (texture names ignore case, as
// the loader's do).
function addTextures(data, clip, levelDir) {
  data.textures = data.textures || {};
  const renames = new Map();
  for (const [name, source] of Object.entries(clip.textures || {})) {
    const path = typeof source === 'string' ? rebaseTexturePath(source, clip.levelDir, levelDir) : source;
    const names = Object.keys(data.textures);
    const existing = names.find((n) => n.toLowerCase() === name.toLowerCase());
    if (existing === undefined) {
      data.textures[name] = path;
      continue;
    }
    let to = existing;
    if (!sameTexturePath(data.textures[existing], path)) {
      to = names.find((n) => sameTexturePath(data.textures[n], path)) ?? nextTextureName(names, name);
      if (!(to in data.textures)) {
        data.textures[to] = path;
      }
    }
    if (to !== name) {
      renames.set(name.toLowerCase(), to);
    }
  }
  return renames;
}

// "wall" -> "wall 2", "wall 3" -> "wall 4": the first name the level doesn't have (ignoring case)
function nextTextureName(names, name) {
  const taken = new Set(names.map((n) => n.toLowerCase()));
  const match = / (\d+)$/.exec(name);
  const base = match ? name.slice(0, match.index) : name;
  let n = match ? Number(match[1]) + 1 : 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) {
    n++;
  }
  return `${base} ${n}`;
}

// Renames textures in the clip's rooms, their edges, and its groups' options and blocks (which an
// area rebuilds its rooms from)
function renameTextures(clip, renames) {
  const swap = (obj, fields) => {
    for (const field of fields) {
      const to = obj && typeof obj[field] === 'string' ? renames.get(obj[field].toLowerCase()) : undefined;
      if (to !== undefined) {
        obj[field] = to;
      }
    }
  };
  for (const room of clip.rooms) {
    swap(room, TEXTURE_FIELDS);
    for (const edge of room.edges || []) {
      swap(edge, EDGE_TEXTURE_FIELDS);
    }
  }
  for (const group of clip.groups) {
    const options = group.options;
    if (options && typeof options === 'object') {
      swap(options, ['wall', 'floorTex', 'ceilingTex']);
      for (const deco of Array.isArray(options.deco) ? options.deco : []) {
        swap(deco, ['tex', 'glassTexture']);
      }
      for (const side of Object.values(options.sides && typeof options.sides === 'object' ? options.sides : {})) {
        swap(side, ['glassTexture']);
      }
    }
    for (const block of Array.isArray(group.blocks) ? group.blocks : []) {
      swap(block, ['wall', 'topTex']);
    }
  }
  return clip;
}

function pasteRooms(data, clip, dx, dz, options) {
  const base = Math.min(...clip.rooms.map(floorOf));
  const dy = typeof options.floor === 'number' ? options.floor - base : 0;
  // each group's new name, before any room takes one
  const taken = clip.groups.map((g) => g.name);
  const renames = clip.groups.map((group) => {
    const to = typeof group.name === 'string' ? nextName(data, group.name, taken) : group.name;
    taken.push(to);
    return { group, from: group.name, to };
  });
  data.rooms = data.rooms || [];
  const first = data.rooms.length;
  const idMap = new Map();
  for (const source of clip.rooms) {
    const room = copyOf(source);
    room.id = takeId(data, 'room');
    idMap.set(source.id, room.id);
    if (typeof room.name === 'string') {
      // a group's rooms are named from the group's name ("stairs 1 step2"): keep that pattern
      const rename = renames.find((r) => r.group.rooms.includes(source.id) && typeof r.from === 'string' && room.name.startsWith(r.from));
      room.name = rename ? rename.to + room.name.slice(rename.from.length) : nextName(data, room.name);
    }
    room.outline = outlineOf(room).map(([x, z]) => [round(x + dx), round(z + dz)]);
    room.floor = round(floorOf(room) + dy);
    if (typeof room.ceiling === 'number') {
      room.ceiling = round(room.ceiling + dy);
    }
    // edge heights are absolute, so they move with the room
    for (const edge of Array.isArray(room.edges) ? room.edges : []) {
      for (const key of ['openingBottom', 'openingTop', 'wallTop']) {
        if (edge && typeof edge[key] === 'number') {
          edge[key] = round(edge[key] + dy);
        }
      }
    }
    data.rooms.push(room);
  }
  for (const { group: source, to } of renames) {
    const group = { ...copyOf(source), name: to, rooms: source.rooms.map((id) => idMap.get(id)).filter((id) => id !== undefined) };
    if (Array.isArray(group.rect)) {
      group.rect = shiftRect(group.rect, dx, dz);
    }
    if (Array.isArray(group.blocks)) {
      group.blocks = group.blocks.map((b) => (Array.isArray(b.rect) ? { ...b, rect: shiftRect(b.rect, dx, dz) } : b));
    }
    if (group.options && typeof group.options === 'object') {
      for (const key of ['floor', 'ceiling']) {
        if (typeof group.options[key] === 'number') {
          group.options[key] = round(group.options[key] + dy);
        }
      }
    }
    data.editor = data.editor || {};
    data.editor.groups = data.editor.groups || [];
    data.editor.groups.push(group);
  }
  return selectionOf(clip.rooms.map((_, i) => ({ kind: 'room', room: first + i })));
}

function pasteObjects(data, clip, dx, dz, options) {
  const among = options.among || (data.rooms || []).map((_, i) => i);
  data.objects = data.objects || [];
  const first = data.objects.length;
  clip.objects.forEach((source, i) => {
    const object = copyOf(source);
    const sourceFloor = clip.objectFloors?.[i];
    object.id = takeId(data, 'object');
    object.x = round(object.x + dx);
    object.z = round(object.z + dz);
    const under = roomBelow(data, object.x, typeof object.y === 'number' ? object.y : 0, object.z, among);
    if (under >= 0 && typeof sourceFloor === 'number' && typeof object.y === 'number') {
      object.y = round(object.y + floorOf(data.rooms[under]) - sourceFloor);
    }
    if (object.room !== undefined) {
      // name the room it landed in, the same way the original named its own
      const room = under >= 0 ? data.rooms[under] : null;
      if (!room) {
        delete object.room;
      } else {
        object.room = typeof object.room === 'string' && typeof room.name === 'string' ? room.name : room.id;
      }
    }
    data.objects.push(object);
  });
  return selectionOf(clip.objects.map((_, i) => ({ kind: 'object', object: first + i })));
}

// "hall" -> "hall 2", "room 3" -> "room 4": the first free name, clear of names made from it
// ("stairs 2 step1") and of group names
function nextName(data, name, alsoTaken = []) {
  const taken = (data.rooms || []).map((r) => (r && typeof r.name === 'string' ? r.name : '')).concat((data.editor?.groups || []).map((g) => g.name), alsoTaken);
  const match = / (\d+)$/.exec(name);
  const base = match ? name.slice(0, match.index) : name;
  let n = match ? Number(match[1]) + 1 : 2;
  while (taken.some((t) => t === `${base} ${n}` || t.startsWith(`${base} ${n} `))) {
    n++;
  }
  return `${base} ${n}`;
}
