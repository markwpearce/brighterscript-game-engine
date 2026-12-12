#!/usr/bin/env node
// Builds src/levels/<id>.json for the campaign levels described in tools/levels/*.js.
//
//   node tools/build-levels.js            # every level
//   node tools/build-levels.js hangar     # one
//
// A level file exports a function (lib) => level, using the helpers below. Everything is in
// metres, x east and z south (heading 0 faces north, -z). The output is what ShipLevel reads:
// rooms for BGE.roomsFromData() plus the game's own keys.
//
// Helpers (all rectangles are [x0, z0, x1, z1], any corner order):
// - room(name, rect, opts): one rectangular room. opts: floor, ceiling, wall, floorTex,
//   ceilingTex, sky, space, deco, sides, tile (wall tile size override [w, h]).
// - area(name, rect, opts): a room with blocks in it, cut into as few rectangles as the blocks
//   allow. opts as room() plus blocks: [{rect, top, wall, topTex, name}]: a block is solid from
//   the floor to `top` metres over it (a crate, a console, a planter: its own room, its top the
//   floor), or to the ceiling when top is omitted (a pillar: no room at all). Its sides take
//   `wall`.
// - stairs(name, rect, dir, floor0, steps, opts): a flight of `steps` rooms rising `rise`
//   (opts, default 0.5) each towards dir ('n', 's', 'e' or 'w'); the first step is floor0 + rise.
//   opts.headroom (default 3) is each step's ceiling over its floor.
// - poly(name, points, opts): a convex room from [x, z] points (any winding).
//
// deco: [{side, from, to, tex, h, w, openingBottom, openingTop, solid}] gives a stretch of a wall its own texture
// and/or edge options (a window: openingBottom/openingTop): side 'n', 's',
// 'e' or 'w'; from/to the metres along that side (x for n/s, z for e/w; absolute, not relative).
// One copy of tex fills from..to across (or one every w metres) and repeats every h metres up from the
// floor (default the level's wallTileHeight). On an area it's split over the rooms along that side.
// sides: {n: {openingBottom, openingTop, solid}, ...}: edge options for every edge on that side
// (absolute heights).
//
// A level's pickups: [{type, x, z, floor?, room?, color?}]: type 'health', 'ammo', 'key' (color
// 'red', 'blue' or 'yellow') or 'regen' (a regen station: stand it against a wall). It sits on
// the floor of the room holding (x, floor + 0.5, z) (floor default 0), or the named room's.
// doors: [{room, key}]: door rooms that stay locked until the player has that keycard.
'use strict';

const fs = require('fs');
const path = require('path');

const EXAMPLE_DIR = path.resolve(__dirname, '..');
const LEVELS_SRC = path.join(__dirname, 'levels');
const LEVELS_OUT = path.join(EXAMPLE_DIR, 'src', 'levels');
const EPS = 1e-6;
// the guns' names (weaponDefs() in src/source/Entities/Weapons.bs), for checking pickups
const WEAPONS = ['pistol', 'shotgun', 'rifle', 'machinegun'];

const round = (v) => Math.round(v * 1000) / 1000;
const normRect = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];

function makeLib() {
  const rooms = [];
  const names = new Set();

  function addRoom(r) {
    if (names.has(r.name)) {
      throw new Error('duplicate room name ' + r.name);
    }
    names.add(r.name);
    rooms.push(r);
    return r;
  }

  // A rectangular room. Its sides get split where deco stretches or block faces start and end.
  function room(name, rect, opts = {}) {
    const [x0, z0, x1, z1] = normRect(rect);
    return addRoom({ name, kind: 'rect', rect: [x0, z0, x1, z1], opts: { ...opts }, faces: [] });
  }

  function poly(name, points, opts = {}) {
    return addRoom({ name, kind: 'poly', points, opts: { ...opts } });
  }

  function stairs(name, rect, dir, floor0, steps, opts = {}) {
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
    return out;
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
    const ni = X.length - 1;
    const nj = Z.length - 1;
    const taken = [];
    for (let i = 0; i < ni; i++) {
      taken.push([]);
      for (let j = 0; j < nj; j++) {
        taken[i].push(!!cellBlock(i, j));
      }
    }
    const merged = [];
    for (;;) {
      let best;
      for (let i0 = 0; i0 < ni; i0++) {
        for (let j0 = 0; j0 < nj; j0++) {
          if (taken[i0][j0]) continue;
          let jMax = nj;
          for (let i1 = i0; i1 < ni && !taken[i1][j0]; i1++) {
            let j1 = j0;
            while (j1 + 1 < jMax && !taken[i1][j1 + 1]) j1++;
            jMax = j1 + 1;
            const size = (X[i1 + 1] - X[i0]) * (Z[jMax] - Z[j0]);
            if (!best || size > best.size + EPS) {
              best = { size, i0, i1, j0, j1: jMax - 1 };
            }
          }
        }
      }
      if (!best) break;
      for (let i = best.i0; i <= best.i1; i++) {
        for (let j = best.j0; j <= best.j1; j++) {
          taken[i][j] = true;
        }
      }
      merged.push({ x0: X[best.i0], x1: X[best.i1 + 1], z0: Z[best.j0], z1: Z[best.j1 + 1] });
    }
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
          floorTex: b.topTex ?? roomOpts.floorTex,
          deco: roomOpts.deco
        });
        part.areaRect = [ax0, az0, ax1, az1];
        part.blocks = blocks.filter((o) => o !== b);
        part.isBlock = true;
        out.push(part);
      }
    }
    return out;
  }

  return { room, poly, stairs, area, rooms };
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
  const onOuter = !r.areaRect || Math.abs(fixed - { s: r.areaRect[3], n: r.areaRect[1], e: r.areaRect[2], w: r.areaRect[0] }[side]) < EPS;
  if (onOuter) {
    for (const d of r.opts.deco || []) {
      if (d.side === side) {
        const edgeOpts = {};
        for (const k of ['openingBottom', 'openingTop', 'solid']) {
          if (d[k] !== undefined) edgeOpts[k] = d[k];
        }
        spans.push({ from: Math.max(lo, Math.min(d.from, d.to)), to: Math.min(hi, Math.max(d.from, d.to)), tex: d.tex, w: d.tex ? d.w ?? Math.abs(d.to - d.from) : undefined, h: d.h, deco: true, edgeOpts });
      }
    }
  }
  // faces of blocks this side runs along (the block lies just outside the room)
  for (const b of r.blocks || []) {
    const [bx0, bz0, bx1, bz1] = b.rect;
    let touches = false;
    if (side === 's') touches = Math.abs(bz0 - fixed) < EPS;
    if (side === 'n') touches = Math.abs(bz1 - fixed) < EPS;
    if (side === 'e') touches = Math.abs(bx0 - fixed) < EPS;
    if (side === 'w') touches = Math.abs(bx1 - fixed) < EPS;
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
  if (!forward) pts = pts.reverse();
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

function buildRoom(r, defaults) {
  const o = r.opts;
  const json = { name: r.name };
  let outline = [];
  const edges = [];
  if (r.kind === 'poly') {
    outline = r.points.map(([x, z]) => [round(x), round(z)]);
    // clockwise from above as ship.json lists them: x right, z down, signed area < 0
    let area = 0;
    for (let i = 0; i < outline.length; i++) {
      const [ax, az] = outline[i];
      const [bx, bz] = outline[(i + 1) % outline.length];
      area += ax * bz - bx * az;
    }
    if (area > 0) outline.reverse();
    const sides = o.edges || [];
    for (const e of sides) edges.push({ ...e });
  } else {
    for (const side of ['s', 'e', 'n', 'w']) {
      const sideOpts = (o.sides || {})[side];
      for (const e of sideEdges(r, side, defaults)) {
        const index = outline.length;
        outline.push([round(e.a[0]), round(e.a[1])]);
        const edge = { index };
        if (e.span && e.span.edgeOpts) Object.assign(edge, e.span.edgeOpts);
        if (e.span && e.span.tex) {
          edge.wallTexture = e.span.tex;
          if (e.span.w) {
            edge.wallTileWidth = round(e.span.w);
          }
          edge.wallTileHeight = round(e.span.h ?? defaults.wallTileHeight);
          // copies from the edge's start and up from the floor (a stretch is an edge of its own)
          edge.wallTextureFit = { verticalAnchor: 'bottom' };
          if (e.span.w) {
            edge.wallTextureFit.horizontalAnchor = 'start';
          }
        }
        if (sideOpts) Object.assign(edge, sideOpts);
        if (Object.keys(edge).length > 1) edges.push(edge);
      }
    }
  }
  json.outline = outline;
  json.floor = round(o.floor ?? 0);
  json.ceiling = round(o.ceiling ?? (json.floor + 3));
  if (o.wall !== undefined) json.wallTexture = o.wall;
  if (o.floorTex !== undefined) json.floorTexture = o.floorTex;
  if (o.ceilingTex !== undefined) json.ceilingTexture = o.ceilingTex;
  if (o.tile) {
    json.wallTileWidth = o.tile[0];
    json.wallTileHeight = o.tile[1];
  }
  if (o.sky) json.sky = true;
  if (o.space) json.space = true;
  if (edges.length) json.edges = edges;
  return json;
}

function buildLevel(id) {
  const lib = makeLib();
  const def = require(path.join(LEVELS_SRC, id + '.js'))(lib);
  const defaults = { wallTileWidth: 2, wallTileHeight: 2, floorTileSize: 2, ceilingTileSize: 2, ...(def.defaults || {}) };
  const rooms = lib.rooms.map((r) => buildRoom(r, defaults));
  const usedTextures = new Set();
  for (const r of rooms) {
    for (const k of ['wallTexture', 'floorTexture', 'ceilingTexture']) {
      if (r[k]) usedTextures.add(r[k]);
    }
    for (const e of r.edges || []) {
      if (e.wallTexture) usedTextures.add(e.wallTexture);
    }
  }
  for (const t of usedTextures) {
    if (!def.textures[t]) throw new Error(`${id}: texture ${t} isn't in textures`);
  }
  for (const t of Object.keys(def.textures)) {
    if (!usedTextures.has(t)) console.warn(`${id}: texture ${t} is never used`);
  }
  const roomNames = new Set(rooms.map((r) => r.name));
  // a drone's room is the one holding it (highest floor below it) unless it names one
  const roomAt = (x, y, z) => {
    let best;
    for (const r of rooms) {
      const xs = r.outline.map((p) => p[0]);
      const zs = r.outline.map((p) => p[1]);
      if (x > Math.min(...xs) && x < Math.max(...xs) && z > Math.min(...zs) && z < Math.max(...zs) && y > r.floor && y < r.ceiling && !r.space) {
        if (!best || r.floor > best.floor) best = r;
      }
    }
    return best;
  };
  const drones = (def.drones || []).map((d) => {
    if (d.type && !['drone', 'rammer', 'heavy'].includes(d.type)) throw new Error(`${id}: drone type ${d.type} isn't drone, rammer or heavy`);
    if (d.room) {
      if (!roomNames.has(d.room)) throw new Error(`${id}: drone room ${d.room} doesn't exist`);
      return d;
    }
    const r = roomAt(d.x, d.y, d.z);
    if (!r) throw new Error(`${id}: drone at ${d.x}, ${d.y}, ${d.z} is in no room`);
    return { ...d, room: r.name };
  });
  const colors = ['red', 'blue', 'yellow'];
  // weapon is a name from src/source/Entities/Weapons.bs: a gun, or with type ammo a box of its ammo
  const pickups = (def.pickups || []).map((p, i) => {
    if (!['health', 'ammo', 'key', 'regen', 'weapon'].includes(p.type)) throw new Error(`${id}: pickup ${i} has unknown type ${p.type}`);
    if (p.type === 'key' && !colors.includes(p.color)) throw new Error(`${id}: key ${i} needs color red, blue or yellow`);
    if ((p.type === 'weapon' || p.weapon) && !WEAPONS.includes(p.weapon)) throw new Error(`${id}: pickup ${i} weapon ${p.weapon} isn't one of ${WEAPONS.join(', ')}`);
    if (p.weapon && p.type !== 'weapon' && p.type !== 'ammo') throw new Error(`${id}: pickup ${i} is a ${p.type}: only a weapon or ammo names a weapon`);
    // the pistol's reserve is endless (Weapons.bs): a box of its ammo could never be taken
    if (p.type === 'ammo' && p.weapon === 'pistol') throw new Error(`${id}: pickup ${i}: pistol ammo can't be picked up`);
    const r = p.room ? rooms.find((q) => q.name === p.room) : roomAt(p.x, (p.floor ?? 0) + 0.5, p.z);
    if (!r) throw new Error(`${id}: pickup ${i} at ${p.x}, ${p.z} is in no room`);
    const out = { type: p.type, x: p.x, y: r.floor, z: p.z, room: r.name };
    if (p.color) out.color = p.color;
    if (p.weapon) out.weapon = p.weapon;
    return out;
  });
  const doors = (def.doors || []).map((d) => {
    if (!roomNames.has(d.room)) throw new Error(`${id}: door room ${d.room} doesn't exist`);
    if (!colors.includes(d.key)) throw new Error(`${id}: door ${d.room} needs key red, blue or yellow`);
    if (!pickups.some((p) => p.type === 'key' && p.color === d.key)) throw new Error(`${id}: no ${d.key} keycard for door ${d.room}`);
    return { room: d.room, key: d.key };
  });
  const start = roomAt(def.player.x, 1, def.player.z);
  if (!start) throw new Error(`${id}: the player starts in no room`);
  if (!roomNames.has(def.exit)) throw new Error(`${id}: exit room ${def.exit} doesn't exist`);
  const out = {
    unitsPerMetre: 32,
    title: def.title,
    objective: def.objective,
    defaults: {
      wallTileWidth: defaults.wallTileWidth,
      wallTileHeight: defaults.wallTileHeight,
      floorTileSize: defaults.floorTileSize,
      ceilingTileSize: defaults.ceilingTileSize
    },
    textures: def.textures,
    player: def.player,
    exit: def.exit,
    ambient: def.ambient,
    lights: def.lights,
    drones,
    pickups: pickups.length ? pickups : undefined,
    doors: doors.length ? doors : undefined,
    tour: def.tour,
    rooms
  };
  // one array entry per line, as ship.json
  let text = '{\n';
  const keys = Object.keys(out).filter((k) => out[k] !== undefined);
  keys.forEach((k, i) => {
    const comma = i < keys.length - 1 ? ',' : '';
    const v = out[k];
    if (Array.isArray(v)) {
      text += `  ${JSON.stringify(k)}: [\n` + v.map((item) => '    ' + JSON.stringify(item)).join(',\n') + `\n  ]${comma}\n`;
    } else {
      text += `  ${JSON.stringify(k)}: ${JSON.stringify(v)}${comma}\n`;
    }
  });
  text += '}\n';
  fs.writeFileSync(path.join(LEVELS_OUT, id + '.json'), text);
  console.log(`${id}: ${rooms.length} rooms, ${usedTextures.size} textures -> src/levels/${id}.json`);
}

const wanted = process.argv.slice(2);
const ids = wanted.length ? wanted : fs.readdirSync(LEVELS_SRC).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, ''));
for (const id of ids) {
  buildLevel(id);
}
