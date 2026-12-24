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
// Field-name case follows how the engine reads each field of a ParseJson associative array
// (measured on a device; brs-cli agrees): doesExist() and aa[name] match case exactly, so a
// field only present under another case counts as absent there (hasExact, then o[name]); dot
// access (aa.name) ignores case, and with keys differing only in case a device gives the last
// one (brs-cli gives the first; the device wins) (get). Fit keys and values
// are compared exactly, as the engine's readFit does.
function keyOf(o, k) {
  const lower = k.toLowerCase();
  return Object.keys(o).findLast((key) => key.toLowerCase() === lower);
}
const get = (o, k) => {
  const key = keyOf(o, k);
  return key === undefined ? undefined : o[key];
};
const hasExact = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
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

// The problems in a parsed level file, as the engine would report them (errors), and things
// that load but likely aren't meant (warnings: a glassTexture on an edge with no opening, a
// wallTop the engine ignores, a slope steeper than 45 degrees).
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
  if (isObject(data) && isObject(get(data, 'textures'))) {
    known = new Set(Object.keys(get(data, 'textures')).map(fold));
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
    return { errors, warnings: [] };
  }
  objectsFromData(data, rooms, errors);
  return { errors, warnings: errors.length ? [] : [...wallTopWarnings(data), ...slopeWarnings(data), ...partialOpeningWarnings(data), ...glassWarnings(data)] };
}

// Edges whose wallTop the engine ignores (not a number, or in a room without sky), or that
// leave no wall (at or under the floor: likely meant as a size).
function wallTopWarnings(data) {
  const warnings = [];
  get(data, 'rooms').forEach((src, r) => {
    const edges = get(src, 'edges');
    for (const edge of Array.isArray(edges) ? edges : []) {
      const wallTop = get(edge, 'wallTop');
      if (!isSet(wallTop)) {
        continue;
      }
      const name = get(src, 'name');
      const label = `${isString(name) ? `room "${name}"` : `room ${r}`} edge ${Math.trunc(get(edge, 'index'))}`;
      if (!isNumber(wallTop)) {
        warnings.push(`${label}: wallTop must be a number`);
      } else if (get(src, 'sky') !== true) {
        warnings.push(`${label}: wallTop does nothing in a room without sky`);
      } else if (isNumber(get(src, 'floor')) && wallTop <= get(src, 'floor')) {
        warnings.push(`${label}: wallTop ${wallTop} isn't above the floor (${get(src, 'floor')}), so that edge has no wall (it's a height, not a size)`);
      }
    }
  });
  return warnings;
}

// How far the room reaches from its low edge `edge`, square to it: the farthest outline point's
// distance from the edge's line. Points are [x, z]; 0 for a zero-length edge.
function slopeRun(points, edge) {
  const a = points[edge];
  const b = points[(edge + 1) % points.length];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length === 0) {
    return 0;
  }
  const dx = -(b[1] - a[1]) / length;
  const dz = (b[0] - a[0]) / length;
  // convex, so every point is on the room's side of the edge
  return Math.max(...points.map((p) => Math.abs((p[0] - a[0]) * dx + (p[1] - a[1]) * dz)));
}

// Slopes rising more than 45 degrees (rise over run above 1): they load, but are likely a
// height typed where a rise was meant.
function slopeWarnings(data) {
  const warnings = [];
  get(data, 'rooms').forEach((src, r) => {
    if (!hasExact(src, 'slopeEdge') || !isNumber(get(src, 'slopeEdge'))) {
      return;
    }
    const points = get(src, 'outline').map(readPoint);
    const first = points[0];
    const last = points[points.length - 1];
    if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) {
      points.pop();
    }
    const run = slopeRun(points, get(src, 'slopeEdge'));
    const label = isString(get(src, 'name')) ? `room "${get(src, 'name')}"` : `room ${r}`;
    for (const [which, base] of [['floor', get(src, 'floor')], ['ceiling', get(src, 'ceiling')]]) {
      const to = get(src, which + 'To');
      if (hasExact(src, which + 'To') && isNumber(to) && Math.abs(to - base) > run) {
        warnings.push(`${label}: its ${which} rises more than 45 degrees`);
      }
    }
  });
  return warnings;
}

const signedAreaOf = (points) => points.reduce((sum, p, i) => {
  const q = points[(i + 1) % points.length];
  return sum + p[0] * q[1] - q[0] * p[1];
}, 0);

// The room's floor and ceiling heights at (x, z): the plane the engine builds from slopeEdge
// (see RoomLevelData.buildRoom). A sky room's ceiling is its flat wall height. `slope` is null for
// a level room, else the unit direction the planes run in (away from the low edge), and how far.
// `room`: {points: [[x, z], ...] without a repeated closing point, src: the file's room}, checked.
export function planeAt(room) {
  const { points, src } = room;
  const flat = (v) => () => v;
  const floor = get(src, 'floor');
  const ceiling = get(src, 'ceiling');
  const sky = get(src, 'sky') === true;
  if (!hasExact(src, 'slopeEdge')) {
    return { floorAt: flat(floor), ceilingAt: flat(ceiling), sky, slope: null };
  }
  const e = get(src, 'slopeEdge');
  const a = points[e];
  const b = points[(e + 1) % points.length];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let dx = -(b[1] - a[1]) / length;
  let dz = (b[0] - a[0]) / length;
  const centre = [points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length];
  if ((centre[0] - a[0]) * dx + (centre[1] - a[1]) * dz < 0) {
    dx = -dx;
    dz = -dz;
  }
  const run = slopeRun(points, e);
  const plane = (base, to) => {
    const g = hasExact(src, to) ? (get(src, to) - get(src, base)) / run : 0;
    const h0 = get(src, base) - g * (a[0] * dx + a[1] * dz);
    return (x, z) => h0 + g * (dx * x + dz * z);
  };
  return { floorAt: plane('floor', 'floorTo'), ceilingAt: sky ? flat(ceiling) : plane('ceiling', 'ceilingTo'), sky, slope: { direction: [dx, dz], run } };
}

// Edges whose join with another room is open at one end of the stretch they share and closed at
// the other: the engine builds those as a wall (RoomLevel.buildEdge, joinOpenAt). Both rooms'
// edges are listed. Mirrors the engine: edges facing each other, not solid, narrowed by both
// edges' openingBottom/openingTop; a sky room's ceiling counts for overlap, but not as a lintel.
function partialOpeningWarnings(data) {
  const unitsPerMetre = isNumber(get(data, 'unitsPerMetre')) ? get(data, 'unitsPerMetre') : 1;
  const tolerance = 0.5 / unitsPerMetre;
  const rooms = get(data, 'rooms').map((src) => {
    const points = get(src, 'outline').map(readPoint);
    const first = points[0];
    const last = points[points.length - 1];
    if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) {
      points.pop();
    }
    const room = { src, points };
    const edges = new Map();
    const list = get(src, 'edges');
    for (const edge of Array.isArray(list) ? list : []) {
      edges.set(Math.trunc(get(edge, 'index')), edge);
    }
    // outward normals point the same way round whatever the winding
    const sign = signedAreaOf(points) > 0 ? 1 : -1;
    return { ...room, ...planeAt(room), edges, sign };
  });
  const option = (edge, key, fallback) => (edge && isNumber(get(edge, key)) ? get(edge, key) : fallback);
  const found = new Set();
  rooms.forEach((room, r) => {
    room.points.forEach((a, i) => {
      const b = room.points[(i + 1) % room.points.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mine = room.edges.get(i);
      rooms.forEach((other, q) => {
        if (q === r) {
          return;
        }
        other.points.forEach((c, j) => {
          const d = other.points[(j + 1) % other.points.length];
          const facing = room.sign * other.sign * ((b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1])) < 0;
          if (!facing || !liesAlong(a, b, c, d, tolerance)) {
            return;
          }
          const theirs = other.edges.get(j);
          if ((mine && get(mine, 'solid') === true) || (theirs && get(theirs, 'solid') === true)) {
            return;
          }
          const limitBottom = Math.max(option(mine, 'openingBottom', -Infinity), option(theirs, 'openingBottom', -Infinity));
          const limitTop = Math.min(option(mine, 'openingTop', Infinity), option(theirs, 'openingTop', Infinity));
          const ux = (b[0] - a[0]) / length;
          const uz = (b[1] - a[1]) / length;
          const along = (p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz;
          const t0 = Math.max(0, Math.min(along(c), along(d)));
          const t1 = Math.min(length, Math.max(along(c), along(d)));
          const opens = [t0, t1].map((t) => {
            const x = a[0] + ux * t;
            const z = a[1] + uz * t;
            const floor = Math.max(room.floorAt(x, z), other.floorAt(x, z));
            if (Math.min(room.ceilingAt(x, z), other.ceilingAt(x, z)) <= floor) {
              return false;
            }
            const lintel = Math.min(room.sky ? Infinity : room.ceilingAt(x, z), other.sky ? Infinity : other.ceilingAt(x, z), limitTop);
            return lintel > Math.max(floor, limitBottom);
          });
          if (opens[0] !== opens[1]) {
            found.add(`${r}:${i}`);
          }
        });
      });
    });
  });
  return [...found].map((key) => key.split(':').map(Number)).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(([r, i]) => {
    const name = get(rooms[r].src, 'name');
    return `${isString(name) ? `room "${name}"` : `room ${r}`} edge ${i}: its opening closes partway along, so it's built as a wall`;
  });
}

// Edges with a glassTexture and no opening: no other room's edge lies along them (within
// the engine's join tolerance, scaled to metres) where their heights overlap. Narrowing by
// openingBottom/openingTop isn't checked.
function glassWarnings(data) {
  const warnings = [];
  const unitsPerMetre = isNumber(get(data, 'unitsPerMetre')) ? get(data, 'unitsPerMetre') : 1;
  const tolerance = 0.5 / unitsPerMetre;
  const rooms = get(data, 'rooms').map((src) => {
    const points = get(src, 'outline').map(readPoint);
    const first = points[0];
    const last = points[points.length - 1];
    if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) {
      points.pop();
    }
    return { src, points, floor: get(src, 'floor'), ceiling: get(src, 'ceiling') };
  });
  rooms.forEach((room, r) => {
    const edges = get(room.src, 'edges');
    for (const edge of Array.isArray(edges) ? edges : []) {
      const glass = get(edge, 'glassTexture');
      if (!isString(glass) || glass === '') {
        continue;
      }
      const i = Math.trunc(get(edge, 'index'));
      const a = room.points[i];
      const b = room.points[(i + 1) % room.points.length];
      const opens = rooms.some((other, q) => q !== r && other.floor < room.ceiling && room.floor < other.ceiling &&
        other.points.some((c, j) => liesAlong(a, b, c, other.points[(j + 1) % other.points.length], tolerance)));
      if (!opens) {
        const name = get(room.src, 'name');
        const label = isString(name) ? `room "${name}"` : `room ${r}`;
        warnings.push(`${label} edge ${i}: glassTexture on an edge with no opening`);
      }
    }
  });
  return warnings;
}

// Whether edge c..d lies along a..b, overlapping it by more than tolerance. Either way along it:
// the engine puts outlines in one winding before joining rooms, so the source's needn't match.
function liesAlong(a, b, c, d, tolerance) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len === 0) {
    return false;
  }
  const ux = (b[0] - a[0]) / len;
  const uz = (b[1] - a[1]) / len;
  const off = (p) => Math.abs((p[0] - a[0]) * uz - (p[1] - a[1]) * ux);
  if (off(c) > tolerance || off(d) > tolerance) {
    return false;
  }
  const along = (p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz;
  const tc = along(c);
  const td = along(d);
  return Math.min(len, Math.max(tc, td)) - Math.max(0, Math.min(tc, td)) > tolerance;
}

const fold = (name) => name.toLowerCase();
const isKnown = (known, name) => known === null || known.has(fold(name));

// Every texture name a room or edge of the file uses (not the defaults').
export function textureNamesUsed(data) {
  const used = new Set();
  for (const room of (isObject(data) && Array.isArray(get(data, 'rooms')) ? get(data, 'rooms') : [])) {
    if (!isObject(room)) {
      continue;
    }
    for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
      const name = pick(room, {}, field);
      if (isString(name) && name !== '') {
        used.add(name);
      }
    }
    const edges = get(room, 'edges');
    for (const edge of (Array.isArray(edges) ? edges : [])) {
      for (const field of ['wallTexture', 'glassTexture']) {
        const name = isObject(edge) ? get(edge, field) : undefined;
        if (isString(name) && name !== '') {
          used.add(name);
        }
      }
    }
  }
  return used;
}

function checkHeader(data, errors) {
  if (hasExact(data, 'format') && !(isString(get(data, 'format')) && get(data, 'format') === FORMAT)) {
    errors.push(`format must be "${FORMAT}"`);
  }
  if (hasExact(data, 'version')) {
    if (!isNumber(get(data, 'version'))) {
      errors.push('version must be a number');
    } else if (get(data, 'version') > VERSION) {
      errors.push(`version ${JSON.stringify(get(data, 'version'))} is newer than this engine reads (${VERSION})`);
    }
  }
}

function checkTextureNames(data, errors) {
  if (!isSet(get(data, 'textures'))) {
    return;
  }
  if (!isObject(get(data, 'textures'))) {
    errors.push('textures must be an object of name to image path');
    return;
  }
  const textures = get(data, 'textures');
  for (const name of Object.keys(textures)) {
    const file = textures[name];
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
  if (!Array.isArray(get(data, 'rooms'))) {
    errors.push('room data needs a rooms array');
    return [];
  }
  if (get(data, 'rooms').length === 0) {
    errors.push('room data has no rooms');
    return [];
  }
  if (hasExact(data, 'unitsPerMetre') && !(isNumber(get(data, 'unitsPerMetre')) && get(data, 'unitsPerMetre') > 0)) {
    errors.push("room data's unitsPerMetre must be a number above 0");
    return [];
  }
  const defaults = isObject(get(data, 'defaults')) ? get(data, 'defaults') : {};
  const start = errors.length;
  let defaultFit = null;
  if (isSet(get(defaults, 'wallTextureFit'))) {
    // on errors the rooms are still checked, so one run reports every problem
    defaultFit = readFit(get(defaults, 'wallTextureFit'), {}, "room data's defaults", errors);
  }
  const rooms = [];
  get(data, 'rooms').forEach((src, index) => {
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
    x = get(src, 'x');
    z = get(src, 'z');
  }
  return isNumber(x) && isNumber(z) ? [x, z] : null;
}

function pick(src, defaults, field) {
  if (hasExact(src, field)) {
    return src[field];
  }
  if (hasExact(defaults, field)) {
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
    const allowed = hasExact(FIT_VALUES, key) ? FIT_VALUES[key] : null;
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

// A room's slopeEdge, floorTo and ceilingTo (see RoomLevelData.buildRoom).
function checkSlope(src, label, points, start, errors) {
  let hasEdge = hasExact(src, 'slopeEdge');
  if (hasEdge) {
    const e = get(src, 'slopeEdge');
    if (!(isNumber(e) && e === Math.trunc(e) && e >= 0 && e < points.length)) {
      errors.push(`${label}: slopeEdge must be an edge index (0 to ${points.length - 1})`);
      hasEdge = false;
    } else {
      const a = points[e];
      const b = points[(e + 1) % points.length];
      // the slope runs square to it: a repeated point has no direction
      if (a[0] === b[0] && a[1] === b[1]) {
        errors.push(`${label}: slopeEdge names an edge with no length`);
        hasEdge = false;
      }
    }
  } else if (hasExact(src, 'floorTo') || hasExact(src, 'ceilingTo')) {
    errors.push(`${label}: floorTo and ceilingTo need a slopeEdge`);
  }
  for (const field of ['floorTo', 'ceilingTo']) {
    if (hasExact(src, field) && !isNumber(get(src, field))) {
      errors.push(`${label}: ${field} must be a number`);
      hasEdge = false;
    }
  }
  if (hasEdge && get(src, 'sky') === true && hasExact(src, 'ceilingTo')) {
    errors.push(`${label}: a sky room's ceiling can't slope (ceilingTo)`);
  } else if (hasEdge && errors.length === start) {
    const floorTo = hasExact(src, 'floorTo') ? get(src, 'floorTo') : get(src, 'floor');
    const ceilingTo = hasExact(src, 'ceilingTo') ? get(src, 'ceilingTo') : get(src, 'ceiling');
    if (!(get(src, 'ceiling') > get(src, 'floor') && ceilingTo > floorTo)) {
      errors.push(`${label}: its ceiling must be above its floor everywhere (floorTo, ceilingTo)`);
    }
  }
}

function buildRoom(src, index, defaults, defaultFit, known, errors) {
  let label = `room ${index}`;
  if (!isObject(src)) {
    errors.push(`${label}: not an object`);
    return null;
  }
  if (isString(get(src, 'name'))) {
    label = `room "${get(src, 'name')}"`;
  }
  const start = errors.length;
  let points = [];
  if (!Array.isArray(get(src, 'outline'))) {
    errors.push(`${label}: needs an outline array`);
  } else {
    for (const p of get(src, 'outline')) {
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
  if (!isNumber(get(src, 'floor')) || !isNumber(get(src, 'ceiling'))) {
    errors.push(`${label}: needs numeric floor and ceiling`);
  } else if (get(src, 'ceiling') <= get(src, 'floor')) {
    errors.push(`${label}: ceiling must be above floor`);
  }
  checkSlope(src, label, points, start, errors);
  if (errors.length > start) {
    return null;
  }
  const room = { name: isString(get(src, 'name')) ? get(src, 'name') : undefined, id: undefined };
  if (hasExact(src, 'id')) {
    const id = get(src, 'id');
    if (isNumber(id) && id === Math.trunc(id) && id >= 0) {
      room.id = id;
    } else {
      errors.push(`${label}: id must be a whole number, 0 or more`);
    }
  }
  if (hasExact(src, 'properties') && !isObject(get(src, 'properties'))) {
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
  if (hasExact(src, 'wallTextureFit') && get(src, 'wallTextureFit') !== null) {
    readFit(get(src, 'wallTextureFit'), defaultFit || {}, label, errors);
  }
  if (Array.isArray(get(src, 'edges'))) {
    for (const edge of get(src, 'edges')) {
      if (!(isObject(edge) && isNumber(get(edge, 'index')))) {
        errors.push(`${label}: each edge needs a numeric index`);
        continue;
      }
      // `${-0}` is "0", as the engine's fix() gives
      const i = Math.trunc(get(edge, 'index'));
      if (i < 0 || i >= points.length) {
        errors.push(`${label}: edge index ${i} is outside the outline`);
        continue;
      }
      const edgeLabel = `${label} edge ${i}`;
      for (const field of ['wallTexture', 'glassTexture']) {
        const name = get(edge, field);
        if (isSet(name)) {
          if (!isString(name)) {
            errors.push(`${edgeLabel}: ${field} must be a texture name`);
          } else if (!isKnown(known, name)) {
            errors.push(`${edgeLabel}: unknown ${field} "${name}"`);
          }
        }
      }
      if (isSet(get(edge, 'wallTextureFit'))) {
        readFit(get(edge, 'wallTextureFit'), {}, edgeLabel, errors);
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
  if (!isObject(data) || !hasExact(data, 'objects')) {
    return;
  }
  if (!Array.isArray(get(data, 'objects'))) {
    errors.push('objects must be an array');
    return;
  }
  const seen = new Set();
  get(data, 'objects').forEach((src, index) => {
    let label = `object ${index}`;
    if (!isObject(src)) {
      errors.push(`${label}: not an object`);
      return;
    }
    if (isString(get(src, 'name'))) {
      label += ` (${get(src, 'name')})`;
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
  if (!(isString(get(src, 'type')) && get(src, 'type') !== '')) {
    errors.push(`${label}: needs a type`);
  }
  let id = -1;
  if (hasExact(src, 'id')) {
    const value = get(src, 'id');
    if (isNumber(value) && value === Math.trunc(value) && value >= 0) {
      id = value;
    } else {
      errors.push(`${label}: id must be a whole number, 0 or more`);
    }
  }
  for (const axis of ['x', 'y', 'z']) {
    if (hasExact(src, axis) && !isNumber(src[axis])) {
      errors.push(`${label}: ${axis} must be a number`);
    }
  }
  if (hasExact(src, 'heading') && !isNumber(get(src, 'heading'))) {
    errors.push(`${label}: heading must be a number`);
  }
  if (hasExact(src, 'properties') && !isObject(get(src, 'properties'))) {
    errors.push(`${label}: properties must be an object`);
  }
  if (hasExact(src, 'room') && findRoomRef(get(src, 'room'), rooms) < 0) {
    errors.push(`${label}: no room ${JSON.stringify(get(src, 'room'))}`);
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
