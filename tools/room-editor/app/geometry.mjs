// Plan geometry for the room editor: points in metres as [x, z]. No DOM.

import { planeAt } from '../../rooms/validate.mjs';

// A file point ([x, z] or {x, z}) as [x, z]
export const pointOf = (p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.z]);

export const outlineOf = (room) => (Array.isArray(room?.outline) ? room.outline.map(pointOf) : []);

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// The outline without a repeated first point closing it, as the engine reads it
export function openOutline(room) {
  const points = outlineOf(room);
  const last = points[points.length - 1];
  if (points.length > 1 && points[0][0] === last[0] && points[0][1] === last[1]) {
    points.pop();
  }
  return points;
}

// The room's floor and ceiling as {floorAt(x, z), ceilingAt(x, z), sky, slope}, from the same
// maths as `bge-rooms check`. slope is null for a level room, or {edge, direction, run,
// floorRise, ceilingRise}. A slope the checks would refuse is taken as level, so a level with
// problems still draws.
export function planesOf(room) {
  const floor = num(room?.floor, 0);
  const ceiling = num(room?.ceiling, floor + 3);
  const src = { floor, ceiling, sky: !!room?.sky };
  const points = openOutline(room);
  const edge = room?.slopeEdge;
  if (Number.isInteger(edge) && edge >= 0 && edge < points.length && points.length >= 3) {
    const [a, b] = [points[edge], points[(edge + 1) % points.length]];
    if ((a[0] !== b[0] || a[1] !== b[1]) && Math.abs(polygonArea(points)) > 1e-9) {
      src.slopeEdge = edge;
      for (const field of ['floorTo', 'ceilingTo']) {
        if (num(room[field], null) !== null) {
          src[field] = room[field];
        }
      }
    }
  }
  const planes = planeAt({ points, src });
  if (planes.slope) {
    const ceilingRise = src.sky ? 0 : (src.ceilingTo ?? ceiling) - ceiling;
    planes.slope = { ...planes.slope, edge, floorRise: (src.floorTo ?? floor) - floor, ceilingRise };
  }
  return planes;
}

// The room's lowest floor (a slope may run down from its slopeEdge)
export function lowestFloor(room) {
  const floor = num(room?.floor, 0);
  const { slope } = planesOf(room);
  return slope ? Math.min(floor, floor + slope.floorRise) : floor;
}

const SIDES = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

// Which side of the outline an edge is on: 'south', 'north-east'... (-z is north)
export function edgeSide(outline, edge) {
  const a = outline[edge % outline.length];
  const b = outline[(edge + 1) % outline.length];
  const [cx, cz] = centreOf(outline);
  let nx = -(b[1] - a[1]);
  let nz = b[0] - a[0];
  if ((cx - a[0]) * nx + (cz - a[1]) * nz > 0) {
    nx = -nx;
    nz = -nz;
  }
  return SIDES[(Math.round(Math.atan2(nz, nx) / (Math.PI / 4)) + 8) % 8];
}

export function edgeLength(outline, edge) {
  const a = outline[edge % outline.length];
  const b = outline[(edge + 1) % outline.length];
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function snapValue(v, grid) {
  if (!(grid > 0)) {
    return v;
  }
  // millimetres, as the build tool snaps
  return Math.round(Math.round(v / grid) * grid * 1000) / 1000;
}

// Whether (x, z) is inside a convex outline (either winding; on an edge counts)
export function insideConvex(outline, x, z) {
  let sign = 0;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    const cross = (bx - ax) * (z - az) - (bz - az) * (x - ax);
    if (Math.abs(cross) < 1e-12) {
      continue;
    }
    const s = Math.sign(cross);
    if (sign === 0) {
      sign = s;
    } else if (s !== sign) {
      return false;
    }
  }
  return outline.length >= 3;
}

// Distance from (x, z) to segment a-b, and how far along it (0..1) the nearest point is
export function toSegment(x, z, a, b) {
  const qx = b[0] - a[0];
  const qz = b[1] - a[1];
  const len2 = qx * qx + qz * qz;
  let t = 0;
  if (len2 > 0) {
    t = Math.max(0, Math.min(1, ((x - a[0]) * qx + (z - a[1]) * qz) / len2));
  }
  const px = a[0] + qx * t;
  const pz = a[1] + qz * t;
  return { distance: Math.hypot(x - px, z - pz), t, point: [px, pz] };
}

export function polygonArea(outline) {
  let sum = 0;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    sum += ax * bz - bx * az;
  }
  return sum / 2;
}

export function centreOf(outline) {
  let x = 0;
  let z = 0;
  for (const p of outline) {
    x += p[0];
    z += p[1];
  }
  return outline.length ? [x / outline.length, z / outline.length] : [0, 0];
}

export function boundsOf(points) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ };
}

// The rooms (indexes) a storey shows: floors from its floor up to the next storey's. All rooms
// when storey is -1 or there are no storeys.
export function storeyRooms(data, storey) {
  const rooms = Array.isArray(data.rooms) ? data.rooms : [];
  const storeys = Array.isArray(data.editor?.storeys) ? [...data.editor.storeys].sort((a, b) => a.floor - b.floor) : [];
  const chosen = data.editor?.storeys?.[storey];
  if (!chosen) {
    return rooms.map((_, i) => i);
  }
  const next = storeys.find((s) => s.floor > chosen.floor);
  const lo = chosen.floor - 1e-6;
  const hi = next ? next.floor - 1e-6 : Infinity;
  return rooms.map((r, i) => {
    const floor = lowestFloor(r);
    return floor >= lo && floor < hi ? i : -1;
  }).filter((i) => i >= 0);
}

// The room at (x, z) among `among` (indexes): the highest floor there, then the smallest
export function roomAt(data, x, z, among) {
  let best = -1;
  let bestFloor = -Infinity;
  let bestArea = Infinity;
  for (const i of among) {
    const room = data.rooms[i];
    const outline = outlineOf(room);
    if (insideConvex(outline, x, z)) {
      const area = Math.abs(polygonArea(outline));
      const floor = planesOf(room).floorAt(x, z);
      if (floor > bestFloor || (floor === bestFloor && area < bestArea)) {
        best = i;
        bestFloor = floor;
        bestArea = area;
      }
    }
  }
  return best;
}

// The room an object at (x, y, z) stands in: of the rooms under (x, z), the one with the highest
// floor at or below y (else roomAt's pick), so stacked storeys don't take it upstairs
export function roomBelow(data, x, y, z, among) {
  let best = -1;
  let bestFloor = -Infinity;
  for (const i of among) {
    const room = data.rooms[i];
    if (!insideConvex(outlineOf(room), x, z)) {
      continue;
    }
    const floor = planesOf(room).floorAt(x, z);
    if (floor <= y + 1e-6 && floor > bestFloor) {
      best = i;
      bestFloor = floor;
    }
  }
  return best >= 0 ? best : roomAt(data, x, z, among);
}

// The edge of a room nearest (x, z) within `tolerance`: {edge, t, point, distance} or null
export function edgeAt(room, x, z, tolerance) {
  const outline = outlineOf(room);
  let best = null;
  for (let i = 0; i < outline.length; i++) {
    const hit = toSegment(x, z, outline[i], outline[(i + 1) % outline.length]);
    if (hit.distance <= tolerance && (!best || hit.distance < best.distance)) {
      best = { edge: i, ...hit };
    }
  }
  return best;
}

// The vertex of the given rooms nearest (x, z) within tolerance: {room, index, point} or null
export function vertexAt(data, x, z, among, tolerance) {
  let best = null;
  let bestDistance = tolerance;
  for (const i of among) {
    outlineOf(data.rooms[i]).forEach((p, index) => {
      const d = Math.hypot(p[0] - x, p[1] - z);
      if (d <= bestDistance) {
        bestDistance = d;
        best = { room: i, index, point: p };
      }
    });
  }
  return best;
}
