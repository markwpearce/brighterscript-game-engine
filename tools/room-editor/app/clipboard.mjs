// Copy and paste: a room (with the rest of its area or stairs group) or an object, as plain
// JSON, so it pastes into another level too (bringing the textures it names).

import { takeId, groupOf } from './ops.mjs';
import { outlineOf, boundsOf, roomAt } from './geometry.mjs';

export const CLIP_FORMAT = 'bge-rooms-clipboard';
const TEXTURE_FIELDS = ['wallTexture', 'floorTexture', 'ceilingTexture'];
const round = (v) => Math.round(v * 1000) / 1000;
const copyOf = (value) => JSON.parse(JSON.stringify(value));
const floorOf = (room) => (typeof room.floor === 'number' ? room.floor : 0);

// The clip for a selection ({kind: 'room' | 'object', ...}), or null when there's nothing to copy
export function copySelection(data, selection) {
  if (selection?.kind === 'room' && data.rooms?.[selection.room]) {
    const room = data.rooms[selection.room];
    const g = groupOf(data, room.id);
    const group = g >= 0 ? data.editor.groups[g] : null;
    const rooms = group ? data.rooms.filter((r) => group.rooms.includes(r.id)) : [room];
    return withTextures(data, { format: CLIP_FORMAT, rooms: copyOf(rooms), group: group ? copyOf(group) : null, objects: [] });
  }
  if (selection?.kind === 'object' && data.objects?.[selection.object]) {
    const object = data.objects[selection.object];
    // the floor it stood on, so a paste onto another floor keeps its height over the floor
    const under = roomAt(data, object.x, object.z, (data.rooms || []).map((_, i) => i));
    const clip = { format: CLIP_FORMAT, rooms: [], group: null, objects: [copyOf(object)], objectFloors: [under >= 0 ? floorOf(data.rooms[under]) : null] };
    return withTextures(data, clip);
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
      if (edge && typeof edge.wallTexture === 'string') {
        names.add(edge.wallTexture);
      }
    }
  }
  clip.textures = {};
  for (const name of names) {
    if (typeof data.textures?.[name] === 'string') {
      clip.textures[name] = data.textures[name];
    }
  }
  return clip;
}

// The clip in some text (from the clipboard), or null when it isn't one
export function parseClip(text) {
  try {
    const clip = JSON.parse(text);
    return clip && clip.format === CLIP_FORMAT && Array.isArray(clip.rooms) && Array.isArray(clip.objects) ? clip : null;
  } catch (e) {
    return null;
  }
}

// What a clip holds, for messages: 'room "hall"', 'stairs "stairs 1" (6 rooms)', 'spawn "start"'
export function describeClip(clip) {
  if (clip.group) {
    return `${clip.group.kind} "${clip.group.name}" (${clip.rooms.length} room${clip.rooms.length === 1 ? '' : 's'})`;
  }
  if (clip.rooms.length) {
    return `room "${clip.rooms[0].name ?? clip.rooms[0].id}"`;
  }
  const object = clip.objects[0];
  return object.name ? `${object.type} "${object.name}"` : String(object.type);
}

// The middle of what a clip holds (x, z)
export function clipCentre(clip) {
  const points = clip.rooms.flatMap(outlineOf).concat(clip.objects.map((o) => [o.x, o.z]));
  const b = boundsOf(points);
  return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
}

// Adds a clip's contents to the level, moved by `offset` ([dx, dz] metres), with new ids and
// names. options: floor (the storey shown: rooms move up or down so the lowest floor is on it),
// among (room indexes a pasted object may land in). Returns the selection for what was pasted.
export function pasteClip(data, clip, offset, options = {}) {
  const [dx, dz] = offset;
  data.textures = data.textures || {};
  for (const [name, path] of Object.entries(clip.textures || {})) {
    if (!(name in data.textures)) {
      data.textures[name] = path;
    }
  }
  if (clip.rooms.length) {
    return pasteRooms(data, clip, dx, dz, options);
  }
  return pasteObject(data, clip, dx, dz, options);
}

function pasteRooms(data, clip, dx, dz, options) {
  const base = Math.min(...clip.rooms.map(floorOf));
  const dy = typeof options.floor === 'number' ? options.floor - base : 0;
  const oldGroupName = clip.group?.name;
  const groupName = typeof oldGroupName === 'string' ? nextName(data, oldGroupName) : null;
  data.rooms = data.rooms || [];
  const first = data.rooms.length;
  const ids = [];
  for (const source of clip.rooms) {
    const room = copyOf(source);
    room.id = takeId(data, 'room');
    ids.push(room.id);
    if (typeof room.name === 'string') {
      // a group's rooms are named from the group's name ("stairs 1 step2"): keep that pattern
      room.name = groupName && room.name.startsWith(oldGroupName) ? groupName + room.name.slice(oldGroupName.length) : nextName(data, room.name);
    }
    room.outline = outlineOf(room).map(([x, z]) => [round(x + dx), round(z + dz)]);
    room.floor = round(floorOf(room) + dy);
    if (typeof room.ceiling === 'number') {
      room.ceiling = round(room.ceiling + dy);
    }
    data.rooms.push(room);
  }
  if (clip.group) {
    const group = { ...copyOf(clip.group), name: groupName ?? clip.group.name, rooms: ids };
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
  return { kind: 'room', room: first };
}

function pasteObject(data, clip, dx, dz, options) {
  const object = copyOf(clip.objects[0]);
  const sourceFloor = clip.objectFloors?.[0];
  object.id = takeId(data, 'object');
  object.x = round(object.x + dx);
  object.z = round(object.z + dz);
  const among = options.among || (data.rooms || []).map((_, i) => i);
  const under = roomAt(data, object.x, object.z, among);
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
  data.objects = data.objects || [];
  data.objects.push(object);
  return { kind: 'object', object: data.objects.length - 1 };
}

const shiftRect = ([a, b, c, d], dx, dz) => [round(a + dx), round(b + dz), round(c + dx), round(d + dz)];

// "hall" -> "hall 2", "room 3" -> "room 4": the first free name, clear of names made from it
// ("stairs 2 step1") and of group names
function nextName(data, name) {
  const taken = (data.rooms || []).map((r) => (r && typeof r.name === 'string' ? r.name : '')).concat((data.editor?.groups || []).map((g) => g.name));
  const match = / (\d+)$/.exec(name);
  const base = match ? name.slice(0, match.index) : name;
  let n = match ? Number(match[1]) + 1 : 2;
  while (taken.some((t) => t === `${base} ${n}` || t.startsWith(`${base} ${n} `))) {
    n++;
  }
  return `${base} ${n}`;
}
