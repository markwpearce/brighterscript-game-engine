// Splits a floor outline (maybe concave, maybe with holes) into convex rooms. Axis-aligned
// outlines become rectangles (the biggest first); any other shape is ear-clipped into
// triangles (holes bridged in first), which are then merged back into as few convex pieces as
// a greedy Hertel-Mehlhorn pass finds. Points are [x, z]. No Node APIs.

import { isConvex } from './validate.mjs';

const EPS = 1e-9;

export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[(i + 1) % points.length];
    sum += ax * bz - bx * az;
  }
  return sum / 2;
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const same = (a, b) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
const clockwise = (p) => (signedArea(p) < 0 ? p.slice() : p.slice().reverse());
const counterClockwise = (p) => (signedArea(p) > 0 ? p.slice() : p.slice().reverse());

// Drops repeated points and points straight on between their neighbours.
function simplify(points) {
  let out = points.filter((p, i) => !same(p, points[(i + 1) % points.length]));
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[i];
      const c = out[(i + 1) % out.length];
      if (Math.abs(cross(a, b, c)) < EPS && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) >= 0) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

const axisAligned = (p) => p.every((a, i) => {
  const b = p[(i + 1) % p.length];
  return Math.abs(a[0] - b[0]) < EPS || Math.abs(a[1] - b[1]) < EPS;
});

function pointInPolygon([x, z], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      hit = !hit;
    }
  }
  return hit;
}

export function greedyRectangles(xs, zs, isFree) {
  const ni = xs.length - 1;
  const nj = zs.length - 1;
  const taken = [];
  for (let i = 0; i < ni; i++) {
    taken.push([]);
    for (let j = 0; j < nj; j++) {
      taken[i].push(!isFree(i, j));
    }
  }
  const out = [];
  for (;;) {
    let best = null;
    for (let i0 = 0; i0 < ni; i0++) {
      for (let j0 = 0; j0 < nj; j0++) {
        if (taken[i0][j0]) {
          continue;
        }
        let jMax = nj;
        for (let i1 = i0; i1 < ni && !taken[i1][j0]; i1++) {
          let j1 = j0;
          while (j1 + 1 < jMax && !taken[i1][j1 + 1]) {
            j1++;
          }
          jMax = j1 + 1;
          const size = (xs[i1 + 1] - xs[i0]) * (zs[jMax] - zs[j0]);
          if (!best || size > best.size + EPS) {
            best = { size, i0, i1, j0, j1: jMax - 1 };
          }
        }
      }
    }
    if (!best) {
      return out;
    }
    for (let i = best.i0; i <= best.i1; i++) {
      for (let j = best.j0; j <= best.j1; j++) {
        taken[i][j] = true;
      }
    }
    out.push({ x0: xs[best.i0], z0: zs[best.j0], x1: xs[best.i1 + 1], z1: zs[best.j1 + 1] });
  }
}

function rectangles(outline, holes) {
  const xs = [...new Set([outline, ...holes].flat().map((p) => p[0]))].sort((a, b) => a - b);
  const zs = [...new Set([outline, ...holes].flat().map((p) => p[1]))].sort((a, b) => a - b);
  const free = (i, j) => {
    const c = [(xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2];
    return pointInPolygon(c, outline) && !holes.some((h) => pointInPolygon(c, h));
  };
  return greedyRectangles(xs, zs, free).map((r) => [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z0]]);
}

// Whether segments ab and cd cross at a point inside both (touching at ends doesn't count).
function properlyCross(a, b, c, d) {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

// Joins each hole to the outline by a two-way cut from its rightmost point to the nearest
// outline point that can see it, so ear clipping sees one polygon. The cut's two ends appear
// twice, as the same array objects.
function bridgeHoles(outer, holes) {
  let poly = counterClockwise(outer);
  const sorted = holes.map((h) => clockwise(h)).sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  sorted.forEach((hole, index) => {
    let mi = 0;
    for (let i = 1; i < hole.length; i++) {
      if (hole[i][0] > hole[mi][0]) {
        mi = i;
      }
    }
    const M = hole[mi];
    const rest = sorted.slice(index + 1);
    const edges = [];
    for (const ring of [poly, hole, ...rest]) {
      for (let i = 0; i < ring.length; i++) {
        edges.push([ring[i], ring[(i + 1) % ring.length]]);
      }
    }
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const V = poly[i];
      const dist = (V[0] - M[0]) ** 2 + (V[1] - M[1]) ** 2;
      if (dist >= bestDist) {
        continue;
      }
      const mid = [(V[0] + M[0]) / 2, (V[1] + M[1]) / 2];
      if (!pointInPolygon(mid, poly) || pointInPolygon(mid, hole) || rest.some((h) => pointInPolygon(mid, h))) {
        continue;
      }
      // a cut through another vertex touches that ring, which ear clipping can't untangle
      const onCut = (p) => !same(p, M) && !same(p, V) && Math.abs(cross(M, V, p)) < EPS &&
        (p[0] - M[0]) * (p[0] - V[0]) + (p[1] - M[1]) * (p[1] - V[1]) < 0;
      if (edges.some(([a, b]) => properlyCross(M, V, a, b) || onCut(a))) {
        continue;
      }
      best = i;
      bestDist = dist;
    }
    if (best < 0) {
      throw new Error('outline could not be split (does a hole cross it?)');
    }
    const V = poly[best];
    const loop = [];
    for (let k = 0; k <= hole.length; k++) {
      loop.push(hole[(mi + k) % hole.length]);
    }
    poly = [...poly.slice(0, best + 1), ...loop, V, ...poly.slice(best + 1)];
  });
  return poly;
}

function pointInTriangle(p, a, b, c) {
  return cross(a, b, p) >= -EPS && cross(b, c, p) >= -EPS && cross(c, a, p) >= -EPS;
}

// Ear clipping of a counter-clockwise polygon (positive signed area).
function earClip(poly) {
  const v = poly.slice();
  const triangles = [];
  while (v.length > 3) {
    let clipped = false;
    for (let i = 0; i < v.length; i++) {
      const a = v[(i + v.length - 1) % v.length];
      const b = v[i];
      const c = v[(i + 1) % v.length];
      if (cross(a, b, c) <= EPS) {
        continue;
      }
      const blocked = v.some((p) => !same(p, a) && !same(p, b) && !same(p, c) && pointInTriangle(p, a, b, c));
      if (blocked) {
        continue;
      }
      triangles.push([a, b, c]);
      v.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      throw new Error('outline could not be split (does it cross itself?)');
    }
  }
  if (Math.abs(cross(v[0], v[1], v[2])) > EPS) {
    triangles.push(v);
  }
  return triangles;
}

// p and q joined along an edge they share (in opposite directions), or null.
function joinAlongSharedEdge(p, q) {
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    for (let j = 0; j < q.length; j++) {
      if (same(a, q[(j + 1) % q.length]) && same(b, q[j])) {
        const out = [];
        for (let k = 0; k < p.length; k++) {
          out.push(p[(i + 1 + k) % p.length]);
        }
        for (let k = 1; k < q.length - 1; k++) {
          out.push(q[(j + 1 + k) % q.length]);
        }
        return simplify(out);
      }
    }
  }
  return null;
}

// Greedy Hertel-Mehlhorn: keeps removing a shared edge while the joined piece stays convex.
function mergeConvex(pieces) {
  const out = pieces.slice();
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length && !merged; j++) {
        const joined = joinAlongSharedEdge(out[i], out[j]);
        if (joined && joined.length >= 3 && isConvex(joined)) {
          out[i] = joined;
          out.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return out;
}

// Whether any two non-adjacent edges of the ring cross.
function crossesItself(ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) {
        continue;
      }
      if (properlyCross(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) {
        return true;
      }
    }
  }
  return false;
}

export function splitOutline(outline, holes = []) {
  const outer = simplify(outline);
  const cutouts = holes.map(simplify);
  if ([outer, ...cutouts].some(crossesItself)) {
    throw new Error('outline could not be split (does it cross itself?)');
  }
  if (cutouts.length === 0 && isConvex(outer)) {
    return [clockwise(outer)];
  }
  if (axisAligned(outer) && cutouts.every(axisAligned)) {
    return rectangles(outer, cutouts).map(clockwise);
  }
  const poly = cutouts.length ? bridgeHoles(outer, cutouts) : counterClockwise(outer);
  return mergeConvex(earClip(poly)).map(clockwise);
}
