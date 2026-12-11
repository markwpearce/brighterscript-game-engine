// Checks a parsed *.rooms.json the way the engine's loader does (BGE.RoomLevels.fromData,
// BGE.roomsFromData, BGE.RoomLevelData.objectsFromData): the same rules, in the same order,
// stopping at the same stages, with the same messages, so a file that passes here loads.
// tools/rooms/test/fixtures/ holds files a Rooibos spec checks too. No Node APIs: an editor can
// run this in a browser.

export const FORMAT = 'bge-rooms';
export const VERSION = 1;

const FIT_VALUES = {
  verticalFit: ['stretch', 'repeat'],
  verticalAnchor: ['bottom', 'top', 'world'],
  horizontalFit: ['stretch', 'repeat'],
  horizontalAnchor: ['start', 'finish', 'world']
};

export const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
export const isString = (v) => typeof v === 'string';
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isSet = (v) => v !== undefined && v !== null;

// Whether the outline is convex: every turn goes the same way (straight-on points allowed,
// doubling back not), it encloses some area, and it goes round once (not a star).
export function isConvex(points) {
  const n = points.length;
  let positive = false;
  let negative = false;
  let signChanges = 0;
  let firstSign = 0;
  let lastSign = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const c = points[(i + 2) % n];
    const dx1 = b[0] - a[0];
    const dz1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dz2 = c[1] - b[1];
    const len1 = dx1 * dx1 + dz1 * dz1;
    const len2 = dx2 * dx2 + dz2 * dz2;
    if (len1 > 0 && len2 > 0) {
      const cross = dx1 * dz2 - dz1 * dx2;
      if (cross * cross <= 1e-10 * len1 * len2) {
        if (dx1 * dx2 + dz1 * dz2 < 0) {
          return false;
        }
      } else if (cross > 0) {
        positive = true;
      } else {
        negative = true;
      }
    }
    if (dx1 * dx1 > 1e-10 * len1) {
      const sign = dx1 < 0 ? -1 : 1;
      if (firstSign === 0) {
        firstSign = sign;
      } else if (sign !== lastSign) {
        signChanges++;
      }
      lastSign = sign;
    }
  }
  if (lastSign !== firstSign) {
    signChanges++;
  }
  return positive !== negative && signChanges <= 2;
}

// The problems in a parsed level file, as the engine would report them.
// options.textures: more texture names a room may use (the engine's options.textures).
export function validateLevel(data, options = {}) {
  const errors = [];
  if (isObject(data)) {
    checkHeader(data, errors);
    checkTextureNames(data, errors);
  }
  if (errors.length) {
    return { errors };
  }
  // the file's names and the caller's together; none given accepts any name. The engine keeps
  // them as associative-array keys, which ignore case, so names are folded to lower case.
  let known = null;
  if (isObject(data) && isObject(data.textures)) {
    known = new Set(Object.keys(data.textures).map(fold));
  }
  if (options.textures) {
    known = known || new Set();
    for (const name of options.textures) {
      if (isString(name)) {
        known.add(fold(name));
      }
    }
  }
  const rooms = roomsFromData(data, errors, known);
  if (errors.length) {
    return { errors };
  }
  objectsFromData(data, rooms, errors);
  return { errors };
}

const fold = (name) => name.toLowerCase();
const isKnown = (known, name) => known === null || known.has(fold(name));

// Every texture name a room or edge of the file uses (not the defaults').
export function textureNamesUsed(data) {
  const used = new Set();
  for (const room of (isObject(data) && Array.isArray(data.rooms) ? data.rooms : [])) {
    if (!isObject(room)) {
      continue;
    }
    for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
      if (isString(room[field]) && room[field] !== '') {
        used.add(room[field]);
      }
    }
    for (const edge of (Array.isArray(room.edges) ? room.edges : [])) {
      if (isObject(edge) && isString(edge.wallTexture) && edge.wallTexture !== '') {
        used.add(edge.wallTexture);
      }
    }
  }
  return used;
}

function checkHeader(data, errors) {
  if (has(data, 'format') && !(isString(data.format) && data.format === FORMAT)) {
    errors.push(`format must be "${FORMAT}"`);
  }
  if (has(data, 'version')) {
    if (!isNumber(data.version)) {
      errors.push('version must be a number');
    } else if (data.version > VERSION) {
      errors.push(`version ${JSON.stringify(data.version)} is newer than this engine reads (${VERSION})`);
    }
  }
}

function checkTextureNames(data, errors) {
  if (!isSet(data.textures)) {
    return;
  }
  if (!isObject(data.textures)) {
    errors.push('textures must be an object of name to image path');
    return;
  }
  for (const name of Object.keys(data.textures)) {
    const file = data.textures[name];
    if (!(isString(file) && file !== '')) {
      errors.push(`texture ${name}: needs an image path`);
    }
  }
}

function roomsFromData(data, errors, known) {
  if (!isObject(data)) {
    errors.push("room data isn't a JSON object");
    return [];
  }
  if (!Array.isArray(data.rooms)) {
    errors.push('room data needs a rooms array');
    return [];
  }
  if (data.rooms.length === 0) {
    errors.push('room data has no rooms');
    return [];
  }
  if (has(data, 'unitsPerMetre') && !(isNumber(data.unitsPerMetre) && data.unitsPerMetre > 0)) {
    errors.push("room data's unitsPerMetre must be a number above 0");
    return [];
  }
  const defaults = isObject(data.defaults) ? data.defaults : {};
  const start = errors.length;
  let defaultFit = null;
  if (isSet(defaults.wallTextureFit)) {
    // on errors the rooms are still checked, so one run reports every problem
    defaultFit = readFit(defaults.wallTextureFit, {}, "room data's defaults", errors);
  }
  const rooms = [];
  data.rooms.forEach((src, index) => {
    const room = buildRoom(src, index, defaults, defaultFit, known, errors);
    if (room) {
      rooms.push(room);
    }
  });
  assignRoomIds(rooms, errors);
  return errors.length > start ? [] : rooms;
}

function readPoint(src) {
  let x;
  let z;
  if (Array.isArray(src) && src.length >= 2) {
    x = src[0];
    z = src[1];
  } else if (isObject(src)) {
    x = src.x;
    z = src.z;
  }
  return isNumber(x) && isNumber(z) ? [x, z] : null;
}

function pick(src, defaults, field) {
  if (has(src, field)) {
    return src[field];
  }
  if (has(defaults, field)) {
    return defaults[field];
  }
  return undefined;
}

function checkTexture(name, field, known, label, errors) {
  if (!isString(name)) {
    errors.push(`${label}: ${field} must be a texture name`);
  } else if (!isKnown(known, name)) {
    errors.push(`${label}: unknown ${field} "${name}"`);
  }
}

function readFit(src, base, label, errors) {
  const fit = { ...base };
  if (!isObject(src)) {
    errors.push(`${label}: wallTextureFit must be an object`);
    return fit;
  }
  for (const key of Object.keys(src)) {
    const value = src[key];
    const allowed = has(FIT_VALUES, key) ? FIT_VALUES[key] : null;
    if (!allowed) {
      errors.push(`${label}: unknown wallTextureFit field "${key}"`);
    } else if (value === null) {
      delete fit[key];
    } else if (!isString(value)) {
      errors.push(`${label}: wallTextureFit.${key} must be a string`);
    } else if (allowed.includes(value)) {
      fit[key] = value;
    } else {
      errors.push(`${label}: unknown wallTextureFit.${key} "${value}"`);
    }
  }
  return fit;
}

function buildRoom(src, index, defaults, defaultFit, known, errors) {
  let label = `room ${index}`;
  if (!isObject(src)) {
    errors.push(`${label}: not an object`);
    return null;
  }
  if (isString(src.name)) {
    label = `room "${src.name}"`;
  }
  const start = errors.length;
  let points = [];
  if (!Array.isArray(src.outline)) {
    errors.push(`${label}: needs an outline array`);
  } else {
    for (const p of src.outline) {
      const point = readPoint(p);
      if (!point) {
        errors.push(`${label}: outline points must be [x, z] or {x, z} numbers`);
        points = [];
        break;
      }
      points.push(point);
    }
    // a repeated first point closing the loop isn't a vertex
    if (points.length > 1) {
      const first = points[0];
      const last = points[points.length - 1];
      if (first[0] === last[0] && first[1] === last[1]) {
        points.pop();
      }
    }
    if (errors.length === start) {
      if (points.length < 3) {
        errors.push(`${label}: outline needs at least 3 points`);
      } else if (!isConvex(points)) {
        errors.push(`${label}: outline is not convex`);
      }
    }
  }
  if (!isNumber(src.floor) || !isNumber(src.ceiling)) {
    errors.push(`${label}: needs numeric floor and ceiling`);
  } else if (src.ceiling <= src.floor) {
    errors.push(`${label}: ceiling must be above floor`);
  }
  if (errors.length > start) {
    return null;
  }
  const room = { name: isString(src.name) ? src.name : undefined, id: undefined };
  if (has(src, 'id')) {
    if (isNumber(src.id) && src.id === Math.trunc(src.id) && src.id >= 0) {
      room.id = src.id;
    } else {
      errors.push(`${label}: id must be a whole number, 0 or more`);
    }
  }
  if (has(src, 'properties') && !isObject(src.properties)) {
    errors.push(`${label}: properties must be an object`);
  }
  for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
    let value = pick(src, defaults, field);
    // "" means no texture, like null, even over a default
    if (value === '') {
      value = undefined;
    }
    if (isSet(value)) {
      checkTexture(value, field, known, label, errors);
    }
  }
  if (has(src, 'wallTextureFit') && src.wallTextureFit !== null) {
    readFit(src.wallTextureFit, defaultFit || {}, label, errors);
  }
  if (Array.isArray(src.edges)) {
    for (const edge of src.edges) {
      if (!(isObject(edge) && isNumber(edge.index))) {
        errors.push(`${label}: each edge needs a numeric index`);
        continue;
      }
      // `${-0}` is "0", as the engine's fix() gives
      const i = Math.trunc(edge.index);
      if (i < 0 || i >= points.length) {
        errors.push(`${label}: edge index ${i} is outside the outline`);
        continue;
      }
      const edgeLabel = `${label} edge ${i}`;
      if (isSet(edge.wallTexture)) {
        if (!isString(edge.wallTexture)) {
          errors.push(`${edgeLabel}: wallTexture must be a texture name`);
        } else if (!isKnown(known, edge.wallTexture)) {
          errors.push(`${edgeLabel}: unknown wallTexture "${edge.wallTexture}"`);
        }
      }
      if (isSet(edge.wallTextureFit)) {
        readFit(edge.wallTextureFit, {}, edgeLabel, errors);
      }
    }
  }
  return errors.length > start ? null : room;
}

// Reports ids used twice (labelled by index among the rooms that built), then numbers the rest.
function assignRoomIds(rooms, errors) {
  const seen = new Set();
  let nextId = 0;
  rooms.forEach((room, i) => {
    if (room.id !== undefined) {
      if (seen.has(room.id)) {
        const label = room.name !== undefined ? `room "${room.name}"` : `room ${i}`;
        errors.push(`${label}: id ${room.id} is used by another room`);
      }
      seen.add(room.id);
      if (room.id >= nextId) {
        nextId = room.id + 1;
      }
    }
  });
  for (const room of rooms) {
    if (room.id === undefined) {
      room.id = nextId++;
    }
  }
}

function objectsFromData(data, rooms, errors) {
  if (!isObject(data) || !has(data, 'objects')) {
    return;
  }
  if (!Array.isArray(data.objects)) {
    errors.push('objects must be an array');
    return;
  }
  const seen = new Set();
  data.objects.forEach((src, index) => {
    let label = `object ${index}`;
    if (!isObject(src)) {
      errors.push(`${label}: not an object`);
      return;
    }
    if (isString(src.name)) {
      label += ` (${src.name})`;
    }
    const id = buildObject(src, rooms, label, errors);
    if (id !== null && id >= 0) {
      if (seen.has(id)) {
        errors.push(`${label}: id ${id} is used by another object`);
      }
      seen.add(id);
    }
  });
}

// The object's id (-1 if it has none yet), or null when it has problems.
function buildObject(src, rooms, label, errors) {
  const start = errors.length;
  if (!(isString(src.type) && src.type !== '')) {
    errors.push(`${label}: needs a type`);
  }
  let id = -1;
  if (has(src, 'id')) {
    if (isNumber(src.id) && src.id === Math.trunc(src.id) && src.id >= 0) {
      id = src.id;
    } else {
      errors.push(`${label}: id must be a whole number, 0 or more`);
    }
  }
  for (const axis of ['x', 'y', 'z']) {
    if (has(src, axis) && !isNumber(src[axis])) {
      errors.push(`${label}: ${axis} must be a number`);
    }
  }
  if (has(src, 'heading') && !isNumber(src.heading)) {
    errors.push(`${label}: heading must be a number`);
  }
  if (has(src, 'properties') && !isObject(src.properties)) {
    errors.push(`${label}: properties must be an object`);
  }
  if (has(src, 'room') && findRoomRef(src.room, rooms) < 0) {
    errors.push(`${label}: no room ${JSON.stringify(src.room)}`);
  }
  return errors.length > start ? null : id;
}

// The index of the room a reference names: a string matches a name, a number an id.
function findRoomRef(ref, rooms) {
  for (let i = 0; i < rooms.length; i++) {
    if (isString(ref) && rooms[i].name === ref) {
      return i;
    }
    if (isNumber(ref) && rooms[i].id === ref) {
      return i;
    }
  }
  return -1;
}
