// firstPerson's game data for a level script (tools/levels/<id>.js). A level script makes its
// rooms with the bge-rooms helpers, then ends with `return shipLevel(lib, {...})`. This turns
// the level's title, objective, tour, player start, exit, lights, drones, pickups and locked
// doors into bge-rooms properties and objects (what src/source/Level/ShipLevel.bs reads),
// checking them as it goes, and returns the level's unitsPerMetre, textures and defaults.
//
// All in metres, x east and z south; headings here are firstPerson's yaw in degrees
// (FirstPersonControls: 0 faces north, -z; 90 faces west, -x; counter-clockwise from above).
// - title, objective: shown as the level starts
// - tour: [[x, z, yaw, seconds], ...]: the tour=1 loop (seconds to get to each stop); a level
//   property in the game's own yaw degrees, written as is
// - player: {x, z, heading}: where the player starts, heading its yaw in degrees. Written as a
//   "spawn" object named "start" whose heading is in the room level format's convention
//   (radians in [0, 2π), 0 facing -z, clockwise from above: forward (sin h, -cos h)), so a
//   spawn from Tiled or the editor faces the same way: heading = -yaw, normalised
// - exit: the name of the room that ends the level once its drones are down
// - ambient: {color, intensity}; lights: [{x, y, z, radius, color, intensity}] (color "RRGGBB")
// - drones: [{x, y, z, room?, type?}]: type 'drone' (the default), 'rammer' or 'heavy', or a
//   variant (#1083): 'bobber' or 'gunner' (drones), 'striker' (a rammer), 'spreader' (a heavy);
//   y is the height above the ship's base; room the room it keeps to (default the one holding it)
// - pickups: [{type, x, z, floor?, room?, color?, weapon?}]: type 'health', 'ammo', 'key', 'log'
//   (color 'red', 'blue' or 'yellow'), 'regen' (a regen station: stand it against a wall) or
//   'weapon' (weapon a gun's name); an 'ammo' with a weapon is a box of that gun's ammo. It sits
//   on the floor (sloped or not) of the room holding (x, floor + 0.5, z) (floor default 0), or
//   the named room's.
// - doors: [{room, key}]: door rooms that stay locked until the player has that keycard
// - boss: {x, y, z, spawns: [[x, y, z], ...]}: ARCHON, on a south wall facing north, its eye's
//   centre y metres over the base; spawns are where its fabricators release drones
// - props: [{model, x, z, floor?, yaw?, scale?, lift?}]: a still model (src/models/<model>.obj)
//   standing on the floor of the room holding (x, z) (floor default 0), its nose facing yaw
//   degrees, scale times its size in metres, lift metres up (to stand its lowest point on the floor)
// - textures: {name: file}: each src/textures/<file>.webp
// - defaults: the level's defaults (tile sizes)
'use strict';

// the guns' names (weaponDefs() in src/source/Entities/Weapons.bs), for checking pickups
const WEAPONS = ['pistol', 'shotgun', 'rifle', 'machinegun'];
// enemyKinds() in src/source/Level/ShipLevel.bs
const ENEMIES = ['drone', 'rammer', 'heavy', 'bobber', 'gunner', 'striker', 'spreader'];
const PICKUPS = ['health', 'ammo', 'key', 'regen', 'weapon', 'log'];
const COLORS = ['red', 'blue', 'yellow'];
// the still models main.bs loads for props
const PROPS = ['starfighter'];

// Whether (x, z) is inside an outline (any polygon, by crossings)
function insideOutline(x, z, outline) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, zi] = outline[i];
    const [xj, zj] = outline[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// A built room's floor and ceiling heights at (x, z): a sloped room's planes rise square to its
// slopeEdge, reaching floorTo and ceilingTo at the outline point farthest from it.
function heightsAt(r, x, z) {
  if (r.slopeEdge === undefined) {
    return { floor: r.floor, ceiling: r.ceiling };
  }
  const [ax, az] = r.outline[r.slopeEdge];
  const [bx, bz] = r.outline[(r.slopeEdge + 1) % r.outline.length];
  const from = (px, pz) => Math.abs((bx - ax) * (pz - az) - (bz - az) * (px - ax));
  const t = from(x, z) / Math.max(...r.outline.map(([px, pz]) => from(px, pz)));
  const along = (low, high) => (high === undefined ? low : low + (high - low) * t);
  return { floor: along(r.floor, r.floorTo), ceiling: along(r.ceiling, r.ceilingTo) };
}

// The floor under (x, z), to the millimetre
const floorUnder = (r, x, z) => Math.round(heightsAt(r, x, z).floor * 1000) / 1000;

const SIDES8 = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

// The `edges` of a poly from options by side name ({n: {...}, se: {...}}), given which edge
// index faces each side.
function edgesBySide(sideIndex, bySide) {
  const edges = [];
  for (const [side, edgeOpts] of Object.entries(bySide || {})) {
    if (sideIndex[side] === undefined) {
      throw new Error(`no ${side} side`);
    }
    edges.push({ index: sideIndex[side], ...edgeOpts });
  }
  return edges.sort((a, b) => a.index - b.index);
}

// An octagonal room: rect with each corner cut `cut` metres back along both sides. Its n, e, s
// and w sides lie on the rect's, so square-on doors join them; opts.sides ({n, ne, ..., nw}:
// edge options, e.g. {tex: ...} becomes wallTexture) styles each side.
function octagon(lib, name, rect, cut, opts = {}) {
  const [x0, z0, x1, z1] = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])];
  const points = [[x0 + cut, z0], [x1 - cut, z0], [x1, z0 + cut], [x1, z1 - cut], [x1 - cut, z1], [x0 + cut, z1], [x0, z1 - cut], [x0, z0 + cut]];
  const sideIndex = {};
  SIDES8.forEach((side, i) => { sideIndex[side] = i; });
  const { sides, ...rest } = opts;
  return lib.poly(name, points, withEdges(rest, edgesBySide(sideIndex, styleEdges(sides))));
}

// A round room: a `count`-sided polygon (a multiple of 4, 8 or more) round (cx, cz) whose flat
// sides face north, east, south and west `apothem` metres out, so square-on doors join them
// there. opts.sides styles those four sides ({n, e, s, w}), opts.wall the rest.
function roundRoom(lib, name, cx, cz, apothem, count, opts = {}) {
  if (count % 4 !== 0 || count < 8) {
    throw new Error(`${name}: a round room's side count is a multiple of 4, 8 or more`);
  }
  const radius = apothem / Math.cos(Math.PI / count);
  const points = [];
  // edge i runs between vertices i and i + 1; edge 0 faces north (-z)
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 - Math.PI / count + (2 * Math.PI * i) / count;
    points.push([cx + radius * Math.cos(a), cz + radius * Math.sin(a)]);
  }
  const quarter = count / 4;
  const sideIndex = { n: 0, e: quarter, s: 2 * quarter, w: 3 * quarter };
  const { sides, ...rest } = opts;
  return lib.poly(name, points, withEdges(rest, edgesBySide(sideIndex, styleEdges(sides))));
}

// A curved hall: a ring's slice round (cx, cz) between radii r0 and r1, from angle `from` to `to`
// degrees (0 east, 90 south, 180 west, 270 north; either way round), as `segments` rooms named
// "<name> 1" on. Ends on a compass angle are square, so square-on rooms join them. opts.outer
// and opts.inner: edge options for the curve's outer and inner walls.
function curvedHall(lib, name, cx, cz, r0, r1, from, to, segments, opts = {}) {
  const { outer, inner, ...rest } = opts;
  const at = (r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cz + r * Math.sin((deg * Math.PI) / 180)];
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a = from + ((to - from) * i) / segments;
    const b = from + ((to - from) * (i + 1)) / segments;
    // wound from `from` to `to`, so either way round: the format accepts both windings
    const points = [at(r0, a), at(r1, a), at(r1, b), at(r0, b)];
    const edges = [];
    const style = styleEdges({ outer, inner });
    if (style.outer) {
      edges.push({ index: 1, ...style.outer });
    }
    if (style.inner) {
      edges.push({ index: 3, ...style.inner });
    }
    out.push(lib.poly(`${name} ${i + 1}`, points, withEdges(rest, edges)));
  }
  return out;
}

// poly() options with edges only if there are any (a holed poly takes none)
function withEdges(opts, edges) {
  return edges.length ? { ...opts, edges } : opts;
}

// Edge options with `tex` (as deco takes it) as the format's wallTexture
function styleEdges(bySide) {
  const out = {};
  for (const [side, o] of Object.entries(bySide || {})) {
    if (!o) {
      continue;
    }
    const { tex, w, h, ...rest } = o;
    const edge = { ...rest };
    if (tex) {
      edge.wallTexture = tex;
    }
    if (w) {
      edge.wallTileWidth = w;
    }
    if (h) {
      edge.wallTileHeight = h;
    }
    out[side] = edge;
  }
  return out;
}

function shipLevel(lib, level) {
  const { object, properties } = lib;
  const defaults = level.defaults || {};
  // the rooms as they'll be written, to find the room holding a point
  const rooms = lib.buildRooms(defaults);
  const roomNames = new Set(rooms.map((r) => r.name));
  const isSpace = (r) => !!(r.properties && r.properties.space);
  // the room holding a point: of those whose bounds hold it between floor and ceiling, the
  // highest floor (never a space room)
  const roomAt = (x, y, z) => {
    let best;
    let bestFloor;
    for (const r of rooms) {
      if (insideOutline(x, z, r.outline) && !isSpace(r)) {
        const { floor, ceiling } = heightsAt(r, x, z);
        if (y > floor && y < ceiling && (!best || floor > bestFloor)) {
          best = r;
          bestFloor = floor;
        }
      }
    }
    return best;
  };

  properties({ title: level.title, objective: level.objective, tour: level.tour || [] });

  const start = roomAt(level.player.x, 1, level.player.z);
  if (!start) {
    throw new Error('the player starts in no room');
  }
  // the format's heading is clockwise, the yaw counter-clockwise: heading = -yaw, in [0, 2π)
  const TWO_PI = 2 * Math.PI;
  const heading = (((-level.player.heading * Math.PI / 180) % TWO_PI) + TWO_PI) % TWO_PI;
  object('spawn', { name: 'start', x: level.player.x, y: floorUnder(start, level.player.x, level.player.z), z: level.player.z, heading });

  if (!roomNames.has(level.exit)) {
    throw new Error(`exit room ${level.exit} doesn't exist`);
  }
  object('exit', { room: level.exit });

  if (level.ambient) {
    object('ambient', { properties: { color: level.ambient.color, intensity: level.ambient.intensity } });
  }
  for (const l of level.lights || []) {
    // radius 0 would light every room alike (BGE.roomLightZones counts it everywhere)
    if (!(l.radius > 0)) {
      throw new Error(`light at ${l.x}, ${l.y}, ${l.z} needs a radius above 0`);
    }
    object('light', { x: l.x, y: l.y, z: l.z, properties: { color: l.color, range: l.radius, intensity: l.intensity } });
  }

  for (const d of level.drones || []) {
    const type = d.type || 'drone';
    if (!ENEMIES.includes(type)) {
      throw new Error(`drone type ${d.type} isn't one of ${ENEMIES.join(', ')}`);
    }
    let room = d.room;
    if (room) {
      if (!roomNames.has(room)) {
        throw new Error(`drone room ${room} doesn't exist`);
      }
    } else {
      const r = roomAt(d.x, d.y, d.z);
      if (!r) {
        throw new Error(`drone at ${d.x}, ${d.y}, ${d.z} is in no room`);
      }
      room = r.name;
    }
    object(type, { x: d.x, y: d.y, z: d.z, room });
  }

  const pickups = level.pickups || [];
  if (pickups.filter((p) => p.type === 'log').length > 1) {
    throw new Error('a level has one crew log at most');
  }
  pickups.forEach((p, i) => {
    if (!PICKUPS.includes(p.type)) {
      throw new Error(`pickup ${i} has unknown type ${p.type}`);
    }
    if (p.type === 'key' && !COLORS.includes(p.color)) {
      throw new Error(`key ${i} needs color red, blue or yellow`);
    }
    if ((p.type === 'weapon' || p.weapon) && !WEAPONS.includes(p.weapon)) {
      throw new Error(`pickup ${i} weapon ${p.weapon} isn't one of ${WEAPONS.join(', ')}`);
    }
    if (p.weapon && p.type !== 'weapon' && p.type !== 'ammo') {
      throw new Error(`pickup ${i} is a ${p.type}: only a weapon or ammo names a weapon`);
    }
    // the pistol's reserve is endless (Weapons.bs): a box of its ammo could never be taken
    if (p.type === 'ammo' && p.weapon === 'pistol') {
      throw new Error(`pickup ${i}: pistol ammo can't be picked up`);
    }
    const r = p.room ? rooms.find((q) => q.name === p.room) : roomAt(p.x, (p.floor ?? 0) + 0.5, p.z);
    if (!r) {
      throw new Error(`pickup ${i} at ${p.x}, ${p.z} is in no room`);
    }
    const props = { kind: p.type };
    if (p.color) {
      props.color = p.color;
    }
    if (p.weapon) {
      props.weapon = p.weapon;
    }
    object('pickup', { x: p.x, y: floorUnder(r, p.x, p.z), z: p.z, room: r.name, properties: props });
  });

  for (const d of level.doors || []) {
    if (!roomNames.has(d.room)) {
      throw new Error(`door room ${d.room} doesn't exist`);
    }
    if (!COLORS.includes(d.key)) {
      throw new Error(`door ${d.room} needs key red, blue or yellow`);
    }
    if (!pickups.some((p) => p.type === 'key' && p.color === d.key)) {
      throw new Error(`no ${d.key} keycard for door ${d.room}`);
    }
    object('door', { room: d.room, properties: { key: d.key } });
  }

  if (level.boss) {
    const b = level.boss;
    const r = roomAt(b.x, b.y, b.z);
    if (!r) {
      throw new Error(`boss at ${b.x}, ${b.y}, ${b.z} is in no room`);
    }
    if (!(b.spawns && b.spawns.length > 0)) {
      throw new Error('the boss needs spawns');
    }
    b.spawns.forEach(([x, y, z], i) => {
      if (!roomAt(x, y, z)) {
        throw new Error(`boss spawn ${i} at ${x}, ${y}, ${z} is in no room`);
      }
    });
    object('archon', { x: b.x, y: b.y, z: b.z, room: r.name, properties: { spawns: JSON.stringify(b.spawns) } });
  }

  (level.props || []).forEach((p, i) => {
    if (!PROPS.includes(p.model)) {
      throw new Error(`prop ${i} model ${p.model} isn't one of ${PROPS.join(', ')}`);
    }
    const r = roomAt(p.x, (p.floor ?? 0) + 0.5, p.z);
    if (!r) {
      throw new Error(`prop ${i} at ${p.x}, ${p.z} is in no room`);
    }
    object('prop', { x: p.x, y: floorUnder(r, p.x, p.z), z: p.z, room: r.name, properties: { model: p.model, yaw: p.yaw ?? 0, scale: p.scale ?? 1, lift: p.lift ?? 0 } });
  });

  const textures = {};
  for (const [name, file] of Object.entries(level.textures)) {
    textures[name] = `../textures/${file}.webp`;
  }
  return { unitsPerMetre: 32, textures, defaults };
}

module.exports = { shipLevel, octagon, roundRoom, curvedHall };
