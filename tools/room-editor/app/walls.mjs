// Turns a level into triangles for the editor's 3D preview: each room's floor and ceiling (none
// for a sky room) and the walls round its openings, joined as BGE.RoomLevel joins rooms (edges
// of two rooms on one line, running opposite ways, open where their heights overlap; an edge's
// openingBottom/openingTop narrow it, solid closes it, a sky room doesn't cap it, and a sky
// room's wallTop sets that wall's height). Close enough
// to preview: the engine is the authority. Heights are taken at both ends of each stretch, so
// slopes join as RoomLevel.buildEdge joins them. Metres, y up. No DOM.

import { outlineOf, centreOf, planesOf } from './geometry.mjs';

const TOLERANCE = 0.01;
// heights meeting (a ramp's end at a lintel) read as closed, whatever the rounding
const HEIGHT_EPS = 1e-6;
const DEFAULT_TILE = 2;

// {meshes: [{texture, positions, uvs, normals, owners}]}: one mesh per texture name ('' for none).
// owners: each triangle's {room (index in data.rooms), edge (-1 for a floor or ceiling),
// surface ('floor', 'ceiling' or 'wall')}
export function buildPieces(data) {
  const rooms = (Array.isArray(data?.rooms) ? data.rooms : []).filter((r) => r && Array.isArray(r.outline));
  const defaults = data?.defaults && typeof data.defaults === 'object' ? data.defaults : {};
  const meshes = new Map();
  const meshFor = (texture) => {
    const key = typeof texture === 'string' ? texture : '';
    if (!meshes.has(key)) {
      meshes.set(key, { texture: key, positions: [], uvs: [], normals: [], owners: [] });
    }
    return meshes.get(key);
  };
  const indexes = rooms.map((r) => data.rooms.indexOf(r));
  const outlines = rooms.map(outlineOf);
  const planes = rooms.map(planesOf);
  rooms.forEach((room, r) => {
    const outline = outlines[r];
    if (outline.length < 3) {
      return;
    }
    const floor = num(room.floor, 0);
    const ceiling = num(room.ceiling, floor + 3);
    const floorTile = tileSize(data, room, 'floorTileSize');
    const ceilingTile = tileSize(data, room, 'ceilingTileSize');
    flat(meshFor(room.floorTexture ?? defaults.floorTexture), outline, planes[r].floorAt, 1, floorTile, { room: indexes[r], edge: -1, surface: 'floor' });
    if (!room.sky) {
      flat(meshFor(room.ceilingTexture ?? defaults.ceilingTexture), outline, planes[r].ceilingAt, -1, ceilingTile, { room: indexes[r], edge: -1, surface: 'ceiling' });
    }
    const [cx, cz] = centreOf(outline);
    const edges = edgeOptions(room);
    for (let e = 0; e < outline.length; e++) {
      const a = outline[e];
      const b = outline[(e + 1) % outline.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < TOLERANCE) {
        continue;
      }
      const options = edges[e] || {};
      const openings = options.solid ? [] : findOpenings(rooms, outlines, planes, r, a, b, length, options);
      // joining goes by the ceiling; a sky room's edge may set its own wall height
      const wallTop = room.sky && typeof options.wallTop === 'number' && Number.isFinite(options.wallTop) ? options.wallTop : along(planes[r].ceilingAt, a, b, length);
      const pieces = wallPieces(openings, length, along(planes[r].floorAt, a, b, length), wallTop);
      const texture = options.wallTexture ?? room.wallTexture ?? defaults.wallTexture;
      const tileW = num(options.wallTileWidth ?? room.wallTileWidth ?? defaults.wallTileWidth, 0);
      const tileH = num(options.wallTileHeight ?? room.wallTileHeight ?? defaults.wallTileHeight, 0);
      // facing into the room
      let nx = -(b[1] - a[1]) / length;
      let nz = (b[0] - a[0]) / length;
      if ((cx - a[0]) * nx + (cz - a[1]) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      for (const piece of pieces) {
        quad(meshFor(texture), a, b, length, piece, [nx, 0, nz], tileW, tileH, floor, ceiling, { room: indexes[r], edge: e, surface: 'wall' });
      }
    }
  });
  return { meshes: [...meshes.values()] };
}

// How many metres one copy of a room's floor or ceiling texture covers (field: 'floorTileSize' or
// 'ceilingTileSize'). File sizes are metres; the engine's default is 64 world units.
export function tileSize(data, room, field) {
  const engineTile = 64 / (num(data.unitsPerMetre, 0) > 0 ? data.unitsPerMetre : 1);
  return num(room[field] ?? data.defaults?.[field], engineTile) || DEFAULT_TILE;
}

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function edgeOptions(room) {
  const out = [];
  for (const e of Array.isArray(room.edges) ? room.edges : []) {
    if (e && typeof e.index === 'number') {
      out[e.index] = e;
    }
  }
  return out;
}

// A height over the plan, heightAt(x, z), as a height t metres along edge a-b
const along = (heightAt, a, b, length) => (t) => heightAt(a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length);

// The stretches of edge a-b (as distances along it) that open into other rooms, with the heights
// open there as functions of the distance: [{from, to, bottom, top, uncapped, cuts}]. cuts: where
// the heights bend between from and to. A stretch open at one end only isn't one: the engine
// builds it as a wall.
export function findOpenings(rooms, outlines, planes, r, a, b, length, options) {
  const ux = (b[0] - a[0]) / length;
  const uz = (b[1] - a[1]) / length;
  const room = rooms[r];
  const found = [];
  const floor = along(planes[r].floorAt, a, b, length);
  const ceiling = along(planes[r].ceilingAt, a, b, length);
  rooms.forEach((other, s) => {
    if (s === r) {
      return;
    }
    const outline = outlines[s];
    const otherEdges = edgeOptions(other);
    const otherFloor = along(planes[s].floorAt, a, b, length);
    const otherCeiling = along(planes[s].ceilingAt, a, b, length);
    for (let e = 0; e < outline.length; e++) {
      const p = outline[e];
      const q = outline[(e + 1) % outline.length];
      // on the line, running the other way
      const offP = (p[0] - a[0]) * uz - (p[1] - a[1]) * ux;
      const offQ = (q[0] - a[0]) * uz - (q[1] - a[1]) * ux;
      const runs = (q[0] - p[0]) * ux + (q[1] - p[1]) * uz;
      if (Math.abs(offP) > TOLERANCE || Math.abs(offQ) > TOLERANCE || runs >= 0) {
        continue;
      }
      const tp = (p[0] - a[0]) * ux + (p[1] - a[1]) * uz;
      const tq = (q[0] - a[0]) * ux + (q[1] - a[1]) * uz;
      const from = Math.max(0, Math.min(tp, tq));
      const to = Math.min(length, Math.max(tp, tq));
      if (to - from <= TOLERANCE) {
        continue;
      }
      const otherOptions = otherEdges[e] || {};
      if (otherOptions.solid) {
        continue;
      }
      const limitBottom = Math.max(num(options.openingBottom, -Infinity), num(otherOptions.openingBottom, -Infinity));
      const limitTop = Math.min(num(options.openingTop, Infinity), num(otherOptions.openingTop, Infinity));
      const bottom = (t) => Math.max(floor(t), otherFloor(t), limitBottom);
      const top = (t) => Math.min(room.sky ? Infinity : ceiling(t), other.sky ? Infinity : otherCeiling(t), limitTop);
      const openAt = (t) => Math.min(ceiling(t), otherCeiling(t)) - Math.max(floor(t), otherFloor(t)) > HEIGHT_EPS && top(t) - bottom(t) > HEIGHT_EPS;
      if (!openAt(from) || !openAt(to)) {
        continue;
      }
      const cuts = [];
      const level = (height) => () => height;
      for (const [f, g] of [[floor, otherFloor], [ceiling, otherCeiling], [floor, level(limitBottom)], [otherFloor, level(limitBottom)], [ceiling, level(limitTop)], [otherCeiling, level(limitTop)]]) {
        const d0 = f(from) - g(from);
        const d1 = f(to) - g(to);
        if (d0 * d1 < 0 && Number.isFinite(d0) && Number.isFinite(d1)) {
          cuts.push(from + ((to - from) * d0) / (d0 - d1));
        }
      }
      found.push({ from, to, bottom, top, uncapped: !!(room.sky || other.sky), cuts });
    }
  });
  return found;
}

// The wall left round the openings: [{from, to, bottom, top}], with bottomB / topB, the heights
// at `to`, where they differ from those at `from`. As the engine builds it: from the floor up to
// each opening and between them, then on up to wallTop (a sky room's edge may set it under an
// opening). Heights are numbers, or functions of the distance along the edge.
export function wallPieces(openings, length, floor, wallTop) {
  const at = (height, t) => (typeof height === 'function' ? height(t) : height);
  const cuts = new Set([0, length]);
  for (const o of openings) {
    for (const cut of [o.from, o.to, ...(o.cuts || [])]) {
      cuts.add(cut);
    }
  }
  // where wallTop or one opening's heights cross another's (an uncapped top meets the next
  // bottom), each run between cuts having straight heights to draw
  const first = [...cuts].sort((p, q) => p - q);
  for (let i = 0; i + 1 < first.length; i++) {
    const [from, to] = [first[i], first[i + 1]];
    const mid = (from + to) / 2;
    const lines = [wallTop];
    for (const o of openings) {
      if (o.from <= mid && o.to >= mid) {
        lines.push(o.bottom, o.top);
      }
    }
    for (let j = 0; j < lines.length; j++) {
      for (let k = j + 1; k < lines.length; k++) {
        const d0 = at(lines[j], from) - at(lines[k], from);
        const d1 = at(lines[j], to) - at(lines[k], to);
        if (d0 * d1 < 0 && Number.isFinite(d0) && Number.isFinite(d1)) {
          cuts.add(from + ((to - from) * d0) / (d0 - d1));
        }
      }
    }
  }
  const xs = [...cuts].sort((p, q) => p - q);
  const pieces = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const from = xs[i];
    const to = xs[i + 1];
    if (to - from <= TOLERANCE / 2) {
      continue;
    }
    const mid = (from + to) / 2;
    const gaps = openings.filter((o) => o.from <= mid && o.to >= mid)
      .map((o) => ({ bottom: [at(o.bottom, from), at(o.bottom, to)], top: [at(o.top, from), at(o.top, to)], uncapped: o.uncapped }))
      .sort((p, q) => p.bottom[0] + p.bottom[1] - q.bottom[0] - q.bottom[1]);
    // an uncapped opening into a sky room stops where the next one up starts
    for (let k = 0; k + 1 < gaps.length; k++) {
      if (gaps[k].uncapped) {
        gaps[k].top = gaps[k].top.map((y, end) => Math.min(y, gaps[k + 1].bottom[end]));
      }
    }
    let y = [at(floor, from), at(floor, to)];
    // a piece with height at either end is a wall
    const add = (top) => {
      const up = [Math.max(y[0], top[0]), Math.max(y[1], top[1])];
      // (an opening with no top leaves y infinite, and nothing over it)
      if (!(up[0] - y[0] > TOLERANCE / 2 || up[1] - y[1] > TOLERANCE / 2)) {
        return;
      }
      const piece = { from, to, bottom: y[0], top: up[0] };
      if (y[0] !== y[1] || up[0] !== up[1]) {
        piece.bottomB = y[1];
        piece.topB = up[1];
      }
      pieces.push(piece);
    };
    for (const gap of gaps) {
      add(gap.bottom);
      y = [Math.max(y[0], gap.top[0]), Math.max(y[1], gap.top[1])];
    }
    add([at(wallTop, from), at(wallTop, to)]);
  }
  return pieces;
}

// A floor (up 1) or ceiling (up -1) at heightAt(x, z), a plane
function flat(mesh, outline, heightAt, up, tile, owner) {
  const h = heightAt(0, 0);
  const gx = heightAt(1, 0) - h;
  const gz = heightAt(0, 1) - h;
  const length = Math.hypot(gx, 1, gz);
  // + 0: no negative zeroes
  const normal = [(-gx * up) / length + 0, up / length, (-gz * up) / length + 0];
  const [ox, oz] = outline[0];
  for (let i = 1; i + 1 < outline.length; i++) {
    mesh.owners.push(owner);
    for (const [x, z] of [[ox, oz], outline[i], outline[i + 1]]) {
      mesh.positions.push(x, heightAt(x, z), z);
      mesh.uvs.push(x / tile, z / tile);
      mesh.normals.push(...normal);
    }
  }
}

function quad(mesh, a, b, length, piece, normal, tileW, tileH, floor, ceiling, owner) {
  mesh.owners.push(owner, owner);
  const at = (t) => [a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length];
  const [x0, z0] = at(piece.from);
  const [x1, z1] = at(piece.to);
  const u = (t) => (tileW > 0 ? t / tileW : t / length);
  const v = (y) => (tileH > 0 ? (ceiling - y) / tileH : (ceiling - y) / (ceiling - floor || 1));
  const bottomB = piece.bottomB ?? piece.bottom;
  const topB = piece.topB ?? piece.top;
  const corners = [
    [x0, piece.bottom, z0, u(piece.from), v(piece.bottom)],
    [x1, bottomB, z1, u(piece.to), v(bottomB)],
    [x1, topB, z1, u(piece.to), v(topB)],
    [x0, piece.top, z0, u(piece.from), v(piece.top)]
  ];
  for (const k of [0, 1, 2, 0, 2, 3]) {
    const c = corners[k];
    mesh.positions.push(c[0], c[1], c[2]);
    mesh.uvs.push(c[3], c[4]);
    mesh.normals.push(...normal);
  }
}

// The nearest triangle of `meshes` a ray hits from its front, as {room, edge, surface, distance}, or
// null.
// Faces are seen from inside their room only, as the preview draws them.
export function pickPiece(meshes, origin, direction) {
  let best = null;
  const [dx, dy, dz] = direction;
  for (const { positions: p, normals, owners } of meshes) {
    for (let k = 0; k < owners.length; k++) {
      const i = k * 9;
      if (dx * normals[i] + dy * normals[i + 1] + dz * normals[i + 2] >= 0) {
        continue;
      }
      const e1 = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
      const e2 = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
      const h = [dy * e2[2] - dz * e2[1], dz * e2[0] - dx * e2[2], dx * e2[1] - dy * e2[0]];
      const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-12) {
        continue;
      }
      const s = [origin[0] - p[i], origin[1] - p[i + 1], origin[2] - p[i + 2]];
      const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
      const v = (dx * q[0] + dy * q[1] + dz * q[2]) / det;
      const distance = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
      if (u >= 0 && v >= 0 && u + v <= 1 && distance > 0 && (!best || distance < best.distance)) {
        best = { ...owners[k], distance };
      }
    }
  }
  return best;
}
