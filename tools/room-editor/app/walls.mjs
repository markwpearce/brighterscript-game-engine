// Turns a level into triangles for the editor's 3D preview: each room's floor and ceiling (none
// for a sky room) and the walls round its openings, joined as BGE.RoomLevel joins rooms (edges
// of two rooms on one line, running opposite ways, open where their heights overlap; an edge's
// openingBottom/openingTop narrow it, solid closes it, a sky room doesn't cap it, and a sky
// room's wallTop sets that wall's height). Close enough
// to preview: the engine is the authority. Metres, y up. No DOM.

import { outlineOf, centreOf } from './geometry.mjs';

const TOLERANCE = 0.01;
const DEFAULT_TILE = 2;

// {meshes: [{texture, positions, uvs, normals}]}: one mesh per texture name ('' for none)
export function buildPieces(data) {
  const rooms = (Array.isArray(data?.rooms) ? data.rooms : []).filter((r) => r && Array.isArray(r.outline));
  const defaults = data?.defaults && typeof data.defaults === 'object' ? data.defaults : {};
  const meshes = new Map();
  const meshFor = (texture) => {
    const key = typeof texture === 'string' ? texture : '';
    if (!meshes.has(key)) {
      meshes.set(key, { texture: key, positions: [], uvs: [], normals: [] });
    }
    return meshes.get(key);
  };
  const outlines = rooms.map(outlineOf);
  rooms.forEach((room, r) => {
    const outline = outlines[r];
    if (outline.length < 3) {
      return;
    }
    const floor = num(room.floor, 0);
    const ceiling = num(room.ceiling, floor + 3);
    // file tile sizes are metres; the engine's default is 64 world units
    const engineTile = 64 / (num(data.unitsPerMetre, 0) > 0 ? data.unitsPerMetre : 1);
    const floorTile = num(room.floorTileSize ?? defaults.floorTileSize, engineTile) || DEFAULT_TILE;
    const ceilingTile = num(room.ceilingTileSize ?? defaults.ceilingTileSize, engineTile) || DEFAULT_TILE;
    flat(meshFor(room.floorTexture ?? defaults.floorTexture), outline, floor, 1, floorTile);
    if (!room.sky) {
      flat(meshFor(room.ceilingTexture ?? defaults.ceilingTexture), outline, ceiling, -1, ceilingTile);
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
      const openings = options.solid ? [] : findOpenings(rooms, outlines, r, a, b, length, floor, ceiling, options);
      // joining goes by the ceiling; a sky room's edge may set its own wall height
      const wallTop = room.sky && typeof options.wallTop === 'number' && Number.isFinite(options.wallTop) ? options.wallTop : ceiling;
      const pieces = wallPieces(openings, length, floor, wallTop);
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
        quad(meshFor(texture), a, b, length, piece, [nx, 0, nz], tileW, tileH, floor, ceiling);
      }
    }
  });
  return { meshes: [...meshes.values()] };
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

// The stretches of edge a-b (as distances along it) that open into other rooms, with the
// heights open: [{from, to, bottom, top}]
export function findOpenings(rooms, outlines, r, a, b, length, floor, ceiling, options) {
  const ux = (b[0] - a[0]) / length;
  const uz = (b[1] - a[1]) / length;
  const room = rooms[r];
  const found = [];
  rooms.forEach((other, s) => {
    if (s === r) {
      return;
    }
    const outline = outlines[s];
    const otherEdges = edgeOptions(other);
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
      const otherFloor = num(other.floor, 0);
      const otherCeiling = num(other.ceiling, otherFloor + 3);
      let bottom = Math.max(floor, otherFloor);
      let top;
      if (room.sky && other.sky) {
        top = Infinity;
      } else if (room.sky) {
        top = otherCeiling;
      } else if (other.sky) {
        top = ceiling;
      } else {
        top = Math.min(ceiling, otherCeiling);
      }
      for (const o of [options, otherOptions]) {
        if (typeof o.openingBottom === 'number') {
          bottom = Math.max(bottom, o.openingBottom);
        }
        if (typeof o.openingTop === 'number') {
          top = Math.min(top, o.openingTop);
        }
      }
      if (top - bottom > TOLERANCE) {
        found.push({ from, to, bottom, top });
      }
    }
  });
  return found;
}

// The wall left round the openings: [{from, to, bottom, top}]. As the engine builds it: from
// the floor up to each opening and between them, then on up to wallTop (a sky room's edge may
// set it under an opening)
export function wallPieces(openings, length, floor, wallTop) {
  const cuts = new Set([0, length]);
  for (const o of openings) {
    cuts.add(o.from);
    cuts.add(o.to);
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
    const gaps = openings.filter((o) => o.from <= mid && o.to >= mid).map((o) => [o.bottom, o.top]).sort((p, q) => p[0] - q[0]);
    let y = floor;
    for (const [bottom, top] of gaps) {
      if (bottom > y + TOLERANCE / 2) {
        pieces.push({ from, to, bottom: y, top: bottom });
      }
      y = Math.max(y, top);
    }
    if (y < wallTop - TOLERANCE / 2) {
      pieces.push({ from, to, bottom: y, top: wallTop });
    }
  }
  return pieces.filter((p) => p.top - p.bottom > TOLERANCE / 2);
}

function flat(mesh, outline, y, up, tile) {
  const [ox, oz] = outline[0];
  for (let i = 1; i + 1 < outline.length; i++) {
    for (const [x, z] of [[ox, oz], outline[i], outline[i + 1]]) {
      mesh.positions.push(x, y, z);
      mesh.uvs.push(x / tile, z / tile);
      mesh.normals.push(0, up, 0);
    }
  }
}

function quad(mesh, a, b, length, piece, normal, tileW, tileH, floor, ceiling) {
  const at = (t) => [a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length];
  const [x0, z0] = at(piece.from);
  const [x1, z1] = at(piece.to);
  const u = (t) => (tileW > 0 ? t / tileW : t / length);
  const v = (y) => (tileH > 0 ? (ceiling - y) / tileH : (ceiling - y) / (ceiling - floor || 1));
  const corners = [
    [x0, piece.bottom, z0, u(piece.from), v(piece.bottom)],
    [x1, piece.bottom, z1, u(piece.to), v(piece.bottom)],
    [x1, piece.top, z1, u(piece.to), v(piece.top)],
    [x0, piece.top, z0, u(piece.from), v(piece.top)]
  ];
  for (const k of [0, 1, 2, 0, 2, 3]) {
    const c = corners[k];
    mesh.positions.push(c[0], c[1], c[2]);
    mesh.uvs.push(c[3], c[4]);
    mesh.normals.push(...normal);
  }
}
