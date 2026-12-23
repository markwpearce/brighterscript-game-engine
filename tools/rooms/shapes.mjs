// The importers' back end. An importer gives named shapes (outlines in metres, any winding,
// maybe concave, maybe with holes) with their room fields and edge options along stretches of
// their outline, plus objects. buildFromShapes() snaps every point to the millimetre, splits
// shapes into convex rooms (recording a split group, as poly() does), carries each stretch's
// options onto the room edges along it, numbers rooms and objects, and validates.
// No Node APIs.

import { splitOutline, signedArea } from './split.mjs';
import { validateLevel, textureNamesUsed, isConvex, isNumber, FORMAT, VERSION } from './validate.mjs';

// Room edges within this distance (metres) of a stretch's line, overlapping it by more than
// this, take the stretch's options.
export const TOLERANCE = 0.002;

export function snap(v) {
  return Math.round(v * 1000) / 1000;
}

export const snapPoint = ([x, z]) => [snap(x), snap(z)];

// The points without repeats (a repeated first point closing the loop included).
function dropRepeats(points) {
  return points.filter((p, i) => {
    const q = points[(i + 1) % points.length];
    return points.length < 2 || p[0] !== q[0] || p[1] !== q[1];
  });
}

const clockwise = (p) => (signedArea(p) < 0 ? p : p.slice().reverse());

// Where the stretch a..b lies along the edge p..q: its span t0..t1 (metres from p) and the
// edge's length and direction, or null when it's off the edge's line or doesn't overlap it.
function overlap(p, q, a, b) {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (len < TOLERANCE) {
    return null;
  }
  const ux = (q[0] - p[0]) / len;
  const uz = (q[1] - p[1]) / len;
  const off = (s) => Math.abs((s[0] - p[0]) * uz - (s[1] - p[1]) * ux);
  if (off(a) > TOLERANCE || off(b) > TOLERANCE) {
    return null;
  }
  const along = (s) => (s[0] - p[0]) * ux + (s[1] - p[1]) * uz;
  const t0 = Math.max(0, Math.min(along(a), along(b)));
  const t1 = Math.min(len, Math.max(along(a), along(b)));
  return t1 - t0 > TOLERANCE ? { t0, t1, len, ux, uz } : null;
}

export function liesAlong(a, b, outline) {
  return outline.some((p, i) => overlap(p, outline[(i + 1) % outline.length], a, b) !== null);
}

// A cut point's coordinates to 1e-9 m: a turn at a cut as near as TOLERANCE to a corner or
// another cut must stay under the validator's collinear limit (~1e-5 rad).
const roundCut = (v) => Math.round(v * 1e9) / 1e9;

const optionsKey = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));

// The edge p..q cut where the stretches along it start and end: each part's first point and
// the options of the stretches over it (later stretches win). Neighbouring parts with the same
// options are one part.
function cutEdge(p, q, stretches) {
  const hits = [];
  for (const s of stretches) {
    const o = overlap(p, q, s.a, s.b);
    if (o) {
      hits.push({ ...o, stretch: s });
    }
  }
  if (hits.length === 0) {
    return [{ from: p, options: {} }];
  }
  const { len, ux, uz } = hits[0];
  const cuts = [0, len];
  for (const h of hits) {
    for (const t of [h.t0, h.t1]) {
      if (t > TOLERANCE && t < len - TOLERANCE && cuts.every((c) => Math.abs(c - t) > TOLERANCE)) {
        cuts.push(t);
      }
    }
  }
  cuts.sort((x, y) => x - y);
  const along = (s) => (s[0] - p[0]) * ux + (s[1] - p[1]) * uz;
  const off = (s) => Math.abs((s[0] - p[0]) * uz - (s[1] - p[1]) * ux);
  const pointAt = (t) => {
    if (t === 0) {
      return p;
    }
    // a stretch's own end where it's exactly on the edge, so straight walls stay straight
    for (const h of hits) {
      for (const e of [h.stretch.a, h.stretch.b]) {
        if (Math.abs(along(e) - t) < 1e-9 && off(e) < 1e-9) {
          return e;
        }
      }
    }
    return [roundCut(p[0] + ux * t), roundCut(p[1] + uz * t)];
  };
  const parts = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const mid = (cuts[i] + cuts[i + 1]) / 2;
    const options = Object.assign({}, ...hits.filter((h) => mid > h.t0 && mid < h.t1).map((h) => h.stretch.options));
    if (parts.length && optionsKey(parts[parts.length - 1].options) === optionsKey(options)) {
      continue;
    }
    parts.push({ from: pointAt(cuts[i]), options });
  }
  return parts;
}

// A convex piece's outline with its edges cut where stretches' options change, and the edges
// that have options.
function carryEdges(piece, stretches) {
  const outline = [];
  const edges = [];
  // where each of the piece's edges starts in the cut outline
  const starts = [];
  piece.forEach((p, i) => {
    starts.push(outline.length);
    for (const part of cutEdge(p, piece[(i + 1) % piece.length], stretches)) {
      if (Object.keys(part.options).length) {
        edges.push({ index: outline.length, ...part.options });
      }
      outline.push(part.from);
    }
  });
  return { outline, edges, starts };
}

// Validates built level data, throwing every problem, and warns about textures never used.
export function finishLevel(data) {
  const { errors, warnings: glassWarnings } = validateLevel(data);
  if (errors.length) {
    throw new Error('the level has problems:\n  ' + errors.join('\n  '));
  }
  const used = textureNamesUsed(data);
  for (const field of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
    if (data.defaults && typeof data.defaults[field] === 'string') {
      used.add(data.defaults[field]);
    }
  }
  // names ignore case, as validation (and the engine) treat them
  const usedFolded = new Set([...used].map((t) => t.toLowerCase()));
  const warnings = Object.keys(data.textures).filter((t) => !usedFolded.has(t.toLowerCase())).map((t) => `texture ${t} is never used`);
  return { data, warnings: [...glassWarnings, ...warnings] };
}

export function buildFromShapes(level) {
  const rooms = [];
  const names = new Set();
  const groups = [];
  const addRoom = (name, outline, edges, fields) => {
    if (names.has(name)) {
      throw new Error(`${name}: duplicate room name (split pieces are named "<name> 2", "<name> 3", ...)`);
    }
    names.add(name);
    const { properties, id, name: _name, outline: _outline, edges: _edges, ...rest } = fields;
    const room = { id: rooms.length, name, outline, ...rest };
    if (edges.length) {
      room.edges = edges;
    }
    if (properties && Object.keys(properties).length) {
      room.properties = { ...properties };
    }
    rooms.push(room);
    return room.id;
  };
  for (const shape of level.shapes || []) {
    const name = shape.name;
    if (typeof name !== 'string' || name === '') {
      throw new Error('every shape needs a name');
    }
    if (!Array.isArray(shape.outline)) {
      throw new Error(`${name}: needs an outline array`);
    }
    const outline = dropRepeats(shape.outline.map(snapPoint));
    const holes = (shape.holes || []).map((h) => dropRepeats(h.map(snapPoint)));
    if (outline.length < 3 || Math.abs(signedArea(outline)) < 1e-6) {
      throw new Error(`${name}: an outline needs at least 3 points enclosing some area`);
    }
    const stretches = (shape.edges || []).map((e) => ({ a: snapPoint(e.a), b: snapPoint(e.b), options: e.options }));
    const fields = { ...(shape.room || {}) };
    for (const key of ['floor', 'ceiling']) {
      if (isNumber(fields[key])) {
        fields[key] = snap(fields[key]);
      }
    }
    if (holes.length === 0 && isConvex(outline)) {
      const carried = carryEdges(clockwise(outline), stretches);
      const n = outline.length;
      if (fields.slopeEdge !== undefined && !(Number.isInteger(fields.slopeEdge) && fields.slopeEdge >= 0 && fields.slopeEdge < n)) {
        throw new Error(`${name}: slopeEdge must be an edge index (0 to ${n - 1})`);
      }
      // written widdershins, the outline is reversed and edge i runs backwards as edge n - 2 - i
      if (fields.slopeEdge !== undefined && signedArea(outline) >= 0) {
        fields.slopeEdge = (n - 2 - fields.slopeEdge + n) % n;
      }
      // a stretch cutting an earlier edge moves it along: name its first part (all are in line)
      if (fields.slopeEdge !== undefined) {
        fields.slopeEdge = carried.starts[fields.slopeEdge];
      }
      addRoom(name, carried.outline, carried.edges, fields);
      continue;
    }
    if (fields.slopeEdge !== undefined) {
      throw new Error(`${name}: slopeEdge works on a convex shape without holes only`);
    }
    let pieces;
    try {
      pieces = splitOutline(outline, holes);
    } catch (e) {
      throw new Error(`${name}: ${e.message}`);
    }
    const ids = pieces.map((piece, i) => {
      const carried = carryEdges(piece, stretches);
      return addRoom(i === 0 ? name : `${name} ${i + 1}`, carried.outline, carried.edges, fields);
    });
    const group = { kind: 'split', name, rooms: ids, outline };
    if (holes.length) {
      group.holes = holes;
    }
    groups.push(group);
  }
  const objects = (level.objects || []).map((src, i) => {
    const { id, ...fields } = src;
    const obj = { id: i, ...fields };
    for (const axis of ['x', 'y', 'z']) {
      if (isNumber(obj[axis])) {
        obj[axis] = snap(obj[axis]);
      }
    }
    if (isNumber(obj.heading)) {
      obj.heading = Math.round(obj.heading * 10000) / 10000;
    }
    return obj;
  });
  const data = { format: FORMAT, version: VERSION };
  if (level.unitsPerMetre !== undefined) {
    data.unitsPerMetre = level.unitsPerMetre;
  }
  data.textures = level.textures || {};
  for (const key of ['defaults', 'properties']) {
    if (level[key] && Object.keys(level[key]).length) {
      data[key] = level[key];
    }
  }
  data.rooms = rooms;
  if (objects.length) {
    data.objects = objects;
  }
  const editor = { ...(level.editor || {}) };
  if (groups.length) {
    editor.groups = [...(editor.groups || []), ...groups];
  }
  for (const key of Object.keys(editor)) {
    if (Array.isArray(editor[key]) && editor[key].length === 0) {
      delete editor[key];
    }
  }
  if (Object.keys(editor).length) {
    data.editor = editor;
  }
  return finishLevel(data);
}
