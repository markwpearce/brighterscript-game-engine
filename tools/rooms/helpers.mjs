// Level-script helpers: rooms, areas with blocks, stairs, polygons (split when concave),
// wall decoration, objects and level properties, building *.rooms.json data (first written
// for examples/firstPerson's levels). All sizes are metres; rectangles are
// [x0, z0, x1, z1] in any corner order, x east and z south. No Node APIs.

import { splitOutline, greedyRectangles, signedArea } from './split.mjs';
import { isConvex } from './validate.mjs';
import { snap, snapPoint } from './shapes.mjs';

const EPS = 1e-6;
const normRect = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];

/**
 * The helpers a level script is given. Each room gets an id (0, 1, 2… in the order made).
 *
 * Room options (room, area, stairs, poly): floor, ceiling, wall, floorTex, ceilingTex, sky,
 * space (sets properties.space), properties (the room's properties object), deco, sides,
 * tile (wall tile size override [w, h]).
 *
 * - room(name, rect, opts): one rectangular room.
 * - area(name, rect, opts): a room with blocks in it, cut into as few rectangles as the blocks
 *   allow (one piece keeps the name; several are "name 1", "name 2", …). opts as room() plus
 *   blocks: [{rect, top, wall, topTex, name, properties}]: a block is solid from the floor to `top`
 *   metres over it (a crate, a console, a planter: its own room, its top the floor, merging
 *   `properties` over the area's), or to the ceiling when top is omitted (a pillar: no room at
 *   all). Its sides take `wall`. cutX/cutZ add grid lines. Records an `area` group in editor.groups.
 * - stairs(name, rect, dir, floor0, steps, opts): a flight of `steps` rooms ("name step1", …)
 *   rising `rise` (opts, default 0.5) each towards dir ('n', 's', 'e' or 'w'); the first step is
 *   floor0 + rise. opts.headroom (default 3) is each step's ceiling over its floor. Records a
 *   `stairs` group.
 * - ramp(name, rect, dir, floor0, floorTo, opts): one room whose floor slopes from floor0 at the
 *   side opposite dir ('n', 's', 'e' or 'w') up to floorTo at the side dir. opts.headroom
 *   (default 3) keeps the ceiling that far over the floor along the slope (ceiling/ceilingTo
 *   override); with opts.sky the ceiling (its wall height) stays flat, headroom over the higher
 *   end. room() and poly() take floorTo, ceilingTo and slopeEdge (the outline edge index of the
 *   low edge) directly; a concave or holed poly can't slope.
 * - poly(name, points, opts): a room from [x, z] points (any winding; at least 3, enclosing
 *   some area). A concave outline, or one with opts.holes (a list of outlines), is split into
 *   convex rooms: the first keeps the name, the rest are "name 2", "name 3", …, and a `split`
 *   group records the outline. opts.edges (edge objects with an index: edge i runs from point i
 *   to point i + 1 as written) works on a convex poly without holes only. deco and sides don't
 *   apply to a poly: use edges.
 * - deco(side, from, to, opts): a deco entry, {side, from, to, ...opts}.
 * - sides(map): a sides value, returned as given.
 * - object(type, fields): adds a level object {id, type, ...fields} (ids 0, 1, 2…; fields.id
 *   is ignored) and returns it.
 * - properties(fields): merges fields into the level's properties.
 *
 * deco: [{side, from, to, tex, h, w, openingBottom, openingTop, wallTop, solid, glassTexture}]
 * gives a stretch of a wall its own texture and/or edge options (a window: openingBottom/openingTop,
 * glazed with glassTexture; a sky room's wall height there: wallTop): side 'n', 's',
 * 'e' or 'w'; from/to the metres along that side (x for n/s, z for e/w; absolute, not relative).
 * One copy of tex fills from..to across (or one every w metres) and repeats every h metres up
 * from the floor (default the level's wallTileHeight, else the engine's). On an area it's split
 * over the rooms along that side.
 * sides: {n: {openingBottom, openingTop, wallTop, solid, glassTexture}, ...}: edge options for every edge on that side
 * (absolute heights).
 */
export function makeLib() {
  const rooms = [];
  const names = new Set();
  const objects = [];
  const groups = [];
  const levelProperties = {};

  function addRoom(r) {
    if (names.has(r.name)) {
      throw new Error('duplicate room name ' + r.name);
    }
    names.add(r.name);
    r.id = rooms.length;
    rooms.push(r);
    return r;
  }

  // A rectangular room. Its sides get split where deco stretches or block faces start and end.
  function room(name, rect, opts = {}) {
    const [x0, z0, x1, z1] = normRect(rect);
    return addRoom({ name, kind: 'rect', rect: [x0, z0, x1, z1], opts: { ...opts }, faces: [] });
  }

  function poly(name, points, opts = {}) {
    // copies, so a caller reusing its arrays can't change the level afterwards; snapped to the
    // millimetre first, so the convexity check sees the points the file will hold
    const pts = points.map(snapPoint);
    // a repeated first point closing the loop isn't a vertex (the engine drops it too), so edge
    // indices count the same here as there
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
      pts.pop();
    }
    const holes = opts.holes ? opts.holes.map((h) => h.map(snapPoint)) : null;
    if (pts.length < 3 || Math.abs(signedArea(pts)) < EPS * EPS) {
      throw new Error(`${name}: a poly needs at least 3 points enclosing some area`);
    }
    const roomOpts = { ...opts };
    delete roomOpts.holes;
    if (isConvex(pts) && !holes) {
      return addRoom({ name, kind: 'poly', points: pts, opts: roomOpts });
    }
    if (opts.edges) {
      throw new Error(`${name}: edges on a concave or holed poly aren't supported`);
    }
    // each piece would slope from its own edge over its own run, so the floors wouldn't meet
    if (['slopeEdge', 'floorTo', 'ceilingTo'].some((field) => opts[field] !== undefined)) {
      throw new Error(`${name}: slopes on a concave or holed poly aren't supported`);
    }
    const pieces = splitOutline(pts, holes || []);
    const out = pieces.map((piece, i) => addRoom({ name: i === 0 ? name : `${name} ${i + 1}`, kind: 'poly', points: piece, opts: { ...roomOpts } }));
    const group = { kind: 'split', name, rooms: out.map((r) => r.id), outline: pts.map((p) => [...p]) };
    if (holes) {
      group.holes = holes;
    }
    groups.push(group);
    return out;
  }

  function stairs(name, rect, dir, floor0, steps, opts = {}) {
    if (!['n', 's', 'e', 'w'].includes(dir)) {
      throw new Error(`${name}: dir must be 'n', 's', 'e' or 'w'`);
    }
    const [x0, z0, x1, z1] = normRect(rect);
    const rise = opts.rise ?? 0.5;
    const headroom = opts.headroom ?? 3;
    const out = [];
    for (let i = 0; i < steps; i++) {
      let r;
      const f0 = i / steps;
      const f1 = (i + 1) / steps;
      if (dir === 'n') {
        r = [x0, z1 - (z1 - z0) * f1, x1, z1 - (z1 - z0) * f0];
      } else if (dir === 's') {
        r = [x0, z0 + (z1 - z0) * f0, x1, z0 + (z1 - z0) * f1];
      } else if (dir === 'e') {
        r = [x0 + (x1 - x0) * f0, z0, x0 + (x1 - x0) * f1, z1];
      } else {
        r = [x1 - (x1 - x0) * f1, z0, x1 - (x1 - x0) * f0, z1];
      }
      const floor = floor0 + rise * (i + 1);
      const ceiling = opts.ceiling ?? floor + headroom;
      out.push(room(`${name} step${i + 1}`, r, { ...opts, floor, ceiling }));
    }
    groups.push({ kind: 'stairs', name, rooms: out.map((r) => r.id), dir, steps, rise });
    return out;
  }

  function ramp(name, rect, dir, floor0, floorTo, opts = {}) {
    if (!['n', 's', 'e', 'w'].includes(dir)) {
      throw new Error(`${name}: dir must be 'n', 's', 'e' or 'w'`);
    }
    const headroom = opts.headroom ?? 3;
    // a sky ramp's ceiling is its flat wall height, so it clears the top of the slope
    const ceiling = opts.ceiling ?? (opts.sky ? Math.max(floor0, floorTo) : floor0) + headroom;
    // the low edge is on the side opposite the way it rises
    const slopeSide = { n: 's', s: 'n', e: 'w', w: 'e' }[dir];
    // the low edge is computed from dir, so a caller's slopeEdge is dropped
    const { slopeEdge: _ignored, ...rest } = opts;
    const slope = { ...rest, floor: floor0, floorTo, ceiling, slopeSide };
    // a sky room's ceiling is its flat wall height: it only slopes if the caller asks (an error)
    if (!opts.sky) {
      slope.ceilingTo = opts.ceilingTo ?? floorTo + headroom;
    }
    return room(name, rect, slope);
  }

  // Cuts the area round its blocks into rectangles over the grid of every block edge.
  function area(name, rect, opts = {}) {
    const [ax0, az0, ax1, az1] = normRect(rect);
    const blocks = (opts.blocks || []).map((b, i) => ({ ...b, rect: normRect(b.rect), index: i }));
    const xs = new Set([ax0, ax1]);
    const zs = new Set([az0, az1]);
    for (const b of blocks) {
      const [bx0, bz0, bx1, bz1] = b.rect;
      if (bx0 < ax0 - EPS || bz0 < az0 - EPS || bx1 > ax1 + EPS || bz1 > az1 + EPS) {
        throw new Error(`${name}: block ${b.index} is outside the area`);
      }
      xs.add(bx0);
      xs.add(bx1);
      zs.add(bz0);
      zs.add(bz1);
    }
    for (const x of opts.cutX || []) {
      xs.add(x);
    }
    for (const z of opts.cutZ || []) {
      zs.add(z);
    }
    const X = [...xs].sort((a, b) => a - b);
    const Z = [...zs].sort((a, b) => a - b);
    const cellBlock = (i, j) => {
      const cx = (X[i] + X[i + 1]) / 2;
      const cz = (Z[j] + Z[j + 1]) / 2;
      return blocks.find((b) => cx > b.rect[0] && cx < b.rect[2] && cz > b.rect[1] && cz < b.rect[3]);
    };
    // biggest rectangle of free cells first, until every free cell is in one: far fewer rooms
    // (and so fewer wall splits and openings to walk) than cutting along every grid line
    const merged = greedyRectangles(X, Z, (i, j) => !cellBlock(i, j));
    const roomOpts = { ...opts };
    delete roomOpts.blocks;
    delete roomOpts.cutX;
    delete roomOpts.cutZ;
    const floor = opts.floor ?? 0;
    const out = [];
    merged.forEach((r, i) => {
      const part = room(merged.length === 1 ? name : `${name} ${i + 1}`, [r.x0, r.z0, r.x1, r.z1], roomOpts);
      part.areaRect = [ax0, az0, ax1, az1];
      part.blocks = blocks;
      out.push(part);
    });
    for (const b of blocks) {
      if (b.top !== undefined) {
        const part = room(b.name || `${name} block${b.index + 1}`, b.rect, {
          ...roomOpts,
          floor: floor + b.top,
          // the area's ceiling, not 3 m over the block's top
          ceiling: roomOpts.ceiling ?? floor + 3,
          floorTex: b.topTex ?? roomOpts.floorTex,
          deco: roomOpts.deco,
          properties: b.properties ? { ...roomOpts.properties, ...b.properties } : roomOpts.properties
        });
        part.areaRect = [ax0, az0, ax1, az1];
        part.blocks = blocks.filter((o) => o !== b);
        part.isBlock = true;
        out.push(part);
      }
    }
    groups.push({ kind: 'area', name, rooms: out.map((r) => r.id), blocks: blocks.map(({ index, ...b }) => b) });
    return out;
  }

  function deco(side, from, to, opts = {}) {
    return { side, from, to, ...opts };
  }

  function sides(map) {
    return map;
  }

  function object(type, fields = {}) {
    const { id, ...rest } = fields;
    const obj = { id: objects.length, type, ...rest };
    objects.push(obj);
    return obj;
  }

  function properties(fields) {
    Object.assign(levelProperties, fields);
  }

  const buildRooms = (defaults) => rooms.map((r) => buildRoom(r, defaults));

  return { room, area, stairs, ramp, poly, deco, sides, object, properties, buildRooms, rooms, objects, groups, levelProperties };
}

// The edges of a rectangular room's side, split where its texture changes: deco stretches and
// the faces of blocks along it. Each: {a, b (points), tex?, w?, h?}
function sideEdges(r, side, defaults) {
  const [x0, z0, x1, z1] = r.rect;
  // clockwise from above (as ship.json): s (+x), e (-z), n (-x), w (+z)
  const ends = {
    s: [[x0, z1], [x1, z1]],
    e: [[x1, z1], [x1, z0]],
    n: [[x1, z0], [x0, z0]],
    w: [[x0, z0], [x0, z1]]
  }[side];
  const alongX = side === 's' || side === 'n';
  const lo = alongX ? x0 : z0;
  const hi = alongX ? x1 : z1;
  const fixed = { s: z1, n: z0, e: x1, w: x0 }[side];
  const spans = [];
  // deco on this side (an area's deco is on the area's outer sides only)
  if (onOuterSide(r, side)) {
    for (const d of r.opts.deco || []) {
      if (d.side === side) {
        const edgeOpts = {};
        for (const k of ['openingBottom', 'openingTop', 'wallTop', 'solid', 'glassTexture']) {
          if (d[k] !== undefined) {
            edgeOpts[k] = d[k];
          }
        }
        spans.push({ from: Math.max(lo, Math.min(d.from, d.to)), to: Math.min(hi, Math.max(d.from, d.to)), tex: d.tex, w: d.tex ? d.w ?? Math.abs(d.to - d.from) : undefined, h: d.h, deco: true, edgeOpts });
      }
    }
  }
  // faces of blocks this side runs along (the block lies just outside the room)
  for (const b of r.blocks || []) {
    const [bx0, bz0, bx1, bz1] = b.rect;
    let touches = false;
    if (side === 's') {
      touches = Math.abs(bz0 - fixed) < EPS;
    }
    if (side === 'n') {
      touches = Math.abs(bz1 - fixed) < EPS;
    }
    if (side === 'e') {
      touches = Math.abs(bx0 - fixed) < EPS;
    }
    if (side === 'w') {
      touches = Math.abs(bx1 - fixed) < EPS;
    }
    if (touches && b.wall) {
      const bl = alongX ? bx0 : bz0;
      const bh = alongX ? bx1 : bz1;
      // one copy a face up to the block's top, square unless the block says otherwise
      spans.push({ from: Math.max(lo, bl), to: Math.min(hi, bh), tex: b.wall, w: b.w ?? b.top, h: b.h ?? b.top });
    }
  }
  const valid = spans.filter((s) => s.to - s.from > EPS);
  // cut points
  const cuts = new Set([lo, hi]);
  for (const s of valid) {
    cuts.add(s.from);
    cuts.add(s.to);
  }
  let pts = [...cuts].sort((a, b) => a - b);
  // the side runs from ends[0] to ends[1]; order the cuts that way
  const forward = alongX ? ends[1][0] > ends[0][0] : ends[1][1] > ends[0][1];
  if (!forward) {
    pts = pts.reverse();
  }
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    const mid = (p + q) / 2;
    // block faces win over deco (a crate in front of a panel)
    const hit = valid.filter((s) => mid > s.from && mid < s.to).sort((a, b) => (a.deco ? 1 : 0) - (b.deco ? 1 : 0))[0];
    const a = alongX ? [p, fixed] : [fixed, p];
    const b = alongX ? [q, fixed] : [fixed, q];
    out.push({ a, b, span: hit });
  }
  return out;
}

// Whether the room's side lies on its area's outer side (always, for a room not in an area).
function onOuterSide(r, side) {
  if (!r.areaRect) {
    return true;
  }
  const [x0, z0, x1, z1] = r.rect;
  const fixed = { s: z1, n: z0, e: x1, w: x0 }[side];
  return Math.abs(fixed - { s: r.areaRect[3], n: r.areaRect[1], e: r.areaRect[2], w: r.areaRect[0] }[side]) < EPS;
}

function buildRoom(r, defaults) {
  const o = r.opts;
  const json = { id: r.id, name: r.name };
  let outline = [];
  const edges = [];
  let slopeEdge;
  let reversed = false;
  if (r.kind === 'poly') {
    outline = r.points.map(([x, z]) => [snap(x), snap(z)]);
    // clockwise from above as ship.json lists them: x right, z down, signed area < 0
    let area = 0;
    for (let i = 0; i < outline.length; i++) {
      const [ax, az] = outline[i];
      const [bx, bz] = outline[(i + 1) % outline.length];
      area += ax * bz - bx * az;
    }
    reversed = area > 0;
    if (reversed) {
      outline.reverse();
    }
    const n = outline.length;
    for (const e of o.edges || []) {
      const edge = { ...e };
      // reversed, the points' edge i runs backwards as edge n - 2 - i
      if (reversed && typeof edge.index === 'number') {
        edge.index = (((n - 2 - Math.trunc(edge.index)) % n) + n) % n;
      }
      edges.push(edge);
    }
  } else {
    for (const side of ['s', 'e', 'n', 'w']) {
      // like deco, an area's sides are its outer sides, not the edges between its pieces
      const sideOpts = onOuterSide(r, side) ? (o.sides || {})[side] : undefined;
      const sideList = sideEdges(r, side, defaults);
      if (o.slopeSide === side) {
        if (sideList.length !== 1) {
          throw new Error(`${r.name}: a ramp's low side can't be split by deco or blocks`);
        }
        slopeEdge = outline.length;
      }
      for (const e of sideList) {
        const index = outline.length;
        outline.push([snap(e.a[0]), snap(e.a[1])]);
        const edge = { index };
        // a deco stretch's own options win over its whole side's
        if (sideOpts) {
          Object.assign(edge, sideOpts);
        }
        if (e.span && e.span.edgeOpts) {
          Object.assign(edge, e.span.edgeOpts);
        }
        if (e.span && e.span.tex) {
          edge.wallTexture = e.span.tex;
          if (e.span.w) {
            edge.wallTileWidth = snap(e.span.w);
          }
          // no height and no level default: the engine's defaults fill it in
          const h = e.span.h ?? defaults.wallTileHeight;
          if (typeof h === 'number') {
            edge.wallTileHeight = snap(h);
          }
          // copies from the edge's start and up from the floor (a stretch is an edge of its own)
          edge.wallTextureFit = { verticalAnchor: 'bottom' };
          if (e.span.w) {
            edge.wallTextureFit.horizontalAnchor = 'start';
          }
        }
        if (Object.keys(edge).length > 1) {
          edges.push(edge);
        }
      }
    }
  }
  json.outline = outline;
  json.floor = snap(o.floor ?? 0);
  json.ceiling = snap(o.ceiling ?? (json.floor + 3));
  if (o.wall !== undefined) {
    json.wallTexture = o.wall;
  }
  if (o.floorTex !== undefined) {
    json.floorTexture = o.floorTex;
  }
  if (o.ceilingTex !== undefined) {
    json.ceilingTexture = o.ceilingTex;
  }
  if (o.tile) {
    json.wallTileWidth = o.tile[0];
    json.wallTileHeight = o.tile[1];
  }
  if (o.sky) {
    json.sky = true;
  }
  if (o.slopeEdge !== undefined) {
    slopeEdge = o.slopeEdge;
    // a reversed poly's edge i runs backwards as edge n - 2 - i, as its edges' indices do
    if (r.kind === 'poly' && reversed && typeof slopeEdge === 'number') {
      const n = outline.length;
      slopeEdge = (((n - 2 - Math.trunc(slopeEdge)) % n) + n) % n;
    }
  }
  if (slopeEdge !== undefined) {
    json.slopeEdge = slopeEdge;
  }
  for (const field of ['floorTo', 'ceilingTo']) {
    if (o[field] !== undefined) {
      json[field] = snap(o[field]);
    }
  }
  if (edges.length) {
    json.edges = edges;
  }
  const properties = { ...(o.properties || {}) };
  if (o.space) {
    properties.space = true;
  }
  if (Object.keys(properties).length) {
    json.properties = properties;
  }
  return json;
}
