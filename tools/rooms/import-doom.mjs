// Doom-format maps (wad.mjs's readMap()) to the shapes buildFromShapes() takes. Each sector is
// a room (split where concave, holes included; a sector in several pieces is a shape a piece:
// "sector 4", "sector 4 part 2"); rooms either side of a two-sided line join there, as the
// engine joins touching edges; things are objects. A mapping (<map>.doom.json) names the level's
// textures, maps wall texture and flat names to them and thing types to object types, and sets
// unitsPerMetre (default 32: map units a metre, and the level's world units a metre). Limits: no
// rooms over rooms; one wall texture an edge (a two-sided line's upper texture, else its lower,
// else its middle; a one-sided line's middle); texture offsets, light levels and line specials
// are dropped. A sector with its ceiling at its floor (a closed door) is left out: its sides are
// walls. No Node APIs.

import { isNumber, isObject } from './validate.mjs';
import { snap } from './shapes.mjs';
import { signedArea } from './split.mjs';

function checkReferences(map) {
  map.linedefs.forEach((line, i) => {
    for (const v of [line.v1, line.v2]) {
      if (!(v >= 0 && v < map.vertices.length)) {
        throw new Error(`linedef ${i}: vertex ${v} doesn't exist`);
      }
    }
    if (!(line.front >= 0 && line.front < map.sidedefs.length)) {
      throw new Error(`linedef ${i}: front sidedef ${line.front} doesn't exist`);
    }
    if (line.back >= map.sidedefs.length) {
      throw new Error(`linedef ${i}: back sidedef ${line.back} doesn't exist`);
    }
  });
  map.sidedefs.forEach((side, i) => {
    if (!(side.sector >= 0 && side.sector < map.sectors.length)) {
      throw new Error(`sidedef ${i}: sector ${side.sector} doesn't exist`);
    }
  });
}

// A sector's sides joined into closed loops. Where several sides leave one vertex, the loop
// takes the one turning furthest right, keeping to the sector's edge (it's on their right).
// A hole touching the outline at a vertex becomes one pinched loop (splitOutline handles it).
function traceLoops(sides, vertices, label) {
  const unused = new Set(sides.keys());
  const leaving = new Map();
  sides.forEach((side, i) => {
    if (!leaving.has(side.from)) {
      leaving.set(side.from, []);
    }
    leaving.get(side.from).push(i);
  });
  const direction = (side) => [vertices[side.to].x - vertices[side.from].x, vertices[side.to].y - vertices[side.from].y];
  const loops = [];
  for (const start of sides.keys()) {
    if (!unused.has(start)) {
      continue;
    }
    const loop = [];
    let current = start;
    for (;;) {
      unused.delete(current);
      loop.push(sides[current]);
      if (sides[current].to === sides[start].from) {
        break;
      }
      const next = (leaving.get(sides[current].to) || []).filter((i) => unused.has(i));
      if (next.length === 0) {
        throw new Error(`${label} isn't closed: nothing carries on from linedef ${sides[current].line}`);
      }
      const [ix, iy] = direction(sides[current]);
      // the turn from the way in, -pi..pi, left positive: the smallest turns furthest right
      const turn = (i) => {
        const [ox, oy] = direction(sides[i]);
        return Math.atan2(ix * oy - iy * ox, ix * ox + iy * oy);
      };
      current = next.reduce((best, i) => (turn(i) < turn(best) ? i : best));
    }
    loops.push(loop);
  }
  return loops;
}

// A loop's vertex indices without those on a straight run, in map units (a
// T-junction on a diagonal would otherwise snap off the line by up to 0.5 mm and look like a
// notch). Stretches keep their own endpoints; the engine joins overlapping collinear edges.
function dropCollinear(loop, vertices) {
  const ids = loop.map((e) => e.from);
  const kept = ids.filter((v, k) => {
    const a = vertices[ids[(k + ids.length - 1) % ids.length]];
    const b = vertices[v];
    const c = vertices[ids[(k + 1) % ids.length]];
    const [ux, uy, wx, wy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
    // relative to the sides' lengths, so UDMF's fractional vertices count too
    const cross = Math.abs(ux * wy - uy * wx);
    return !(cross <= 1e-9 * Math.hypot(ux, uy) * Math.hypot(wx, wy) && ux * wx + uy * wy > 0);
  });
  return kept.length >= 3 ? kept : ids;
}

function pointInRing([x, z], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

const insideRings = (point, rings) => rings.filter((ring) => pointInRing(point, ring)).length % 2 === 1;

// Loops as outlines with holes: a loop inside an even number of the others is an outline, one
// inside an odd number a hole in the smallest outline around it.
function nest(rings) {
  const probe = (ring) => [(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2];
  const inside = (ring, other) => pointInRing(probe(ring), other);
  const depth = rings.map((ring, i) => rings.filter((other, j) => j !== i && inside(ring, other)).length);
  const outers = rings.map((ring, i) => ({ outline: ring, holes: [], depth: depth[i] })).filter((o) => o.depth % 2 === 0);
  rings.forEach((ring, i) => {
    if (depth[i] % 2 === 1) {
      const around = outers.filter((o) => o.depth === depth[i] - 1 && inside(ring, o.outline));
      around.sort((a, b) => Math.abs(signedArea(a.outline)) - Math.abs(signedArea(b.outline)));
      if (around.length) {
        around[0].holes.push(ring);
      }
    }
  });
  return outers.map(({ outline, holes }) => ({ outline, holes }));
}

function checkMapping(mapping) {
  if (!isObject(mapping)) {
    throw new Error("the mapping isn't a JSON object");
  }
  if (mapping.sky !== undefined && !(Array.isArray(mapping.sky) && mapping.sky.every((n) => typeof n === 'string'))) {
    throw new Error("the mapping's sky must be a list of flat names");
  }
  for (const field of ['textures', 'walls', 'flats']) {
    if (mapping[field] !== undefined && !isObject(mapping[field])) {
      throw new Error(`the mapping's ${field} must be an object`);
    }
  }
  if (mapping.things !== undefined && !isObject(mapping.things)) {
    throw new Error("the mapping's things must be an object");
  }
  for (const [key, entry] of Object.entries(mapping.things || {})) {
    if (!(typeof entry === 'string' || (isObject(entry) && typeof entry.type === 'string'))) {
      throw new Error(`the mapping's thing ${key} needs a type`);
    }
    if (isObject(entry) && entry.properties !== undefined && !isObject(entry.properties)) {
      throw new Error(`the mapping's thing ${key}: properties must be an object`);
    }
  }
  for (const [key, file] of Object.entries(mapping.textures || {})) {
    if (typeof file !== 'string') {
      throw new Error(`the mapping's texture ${key} must be a file path`);
    }
  }
  if (mapping.defaults !== undefined && !isObject(mapping.defaults)) {
    throw new Error("the mapping's defaults must be an object");
  }
}

export function importDoom(map, mapping = {}, options = {}) {
  checkMapping(mapping);
  const texturePath = options.texturePath || ((p) => p);
  const unitsPerMetre = mapping.unitsPerMetre ?? 32;
  if (!(isNumber(unitsPerMetre) && unitsPerMetre > 0)) {
    throw new Error("the mapping's unitsPerMetre must be a number above 0");
  }
  checkReferences(map);
  const warnings = [];
  const warned = new Set();
  const warnOnce = (message) => {
    if (!warned.has(message)) {
      warned.add(message);
      warnings.push(message);
    }
  };
  const ownTextures = mapping.textures || {};
  const textureName = (table, name, kind, fallback) => {
    if (!name || name === '-') {
      return undefined;
    }
    const upper = String(name).toUpperCase();
    const find = (o) => Object.keys(o || {}).find((k) => k.toUpperCase() === upper);
    const mapped = find(table);
    if (mapped !== undefined) {
      return table[mapped];
    }
    const own = find(ownTextures);
    if (own !== undefined) {
      return own;
    }
    if (table && table['*'] !== undefined) {
      return table['*'];
    }
    warnOnce(`${kind} ${name} isn't in the mapping: the level's defaults are used`);
    return fallback;
  };
  // an unmapped wall gets the level's default by name, or it would take its room's texture
  const defaultWall = typeof mapping.defaults?.wallTexture === 'string' ? mapping.defaults.wallTexture : undefined;
  const sky = (mapping.sky || ['F_SKY1']).map((s) => s.toUpperCase());
  const point = (v) => [map.vertices[v].x / unitsPerMetre, -map.vertices[v].y / unitsPerMetre || 0];

  // each sector's sides, running with the sector on their right (in the map's y-up frame)
  const sides = map.sectors.map(() => []);
  map.linedefs.forEach((line, i) => {
    const front = map.sidedefs[line.front];
    const back = line.back >= 0 ? map.sidedefs[line.back] : null;
    if (back && back.sector === front.sector) {
      return;
    }
    sides[front.sector].push({ from: line.v1, to: line.v2, line: i, blocking: line.blocking, side: front, twoSided: back !== null });
    if (back) {
      sides[back.sector].push({ from: line.v2, to: line.v1, line: i, blocking: line.blocking, side: back, twoSided: true });
    }
  });
  // a closed sector is left out, so one that doesn't trace is too, rather than stopping the build
  const isClosed = (s) => map.sectors[s].ceiling <= map.sectors[s].floor;
  const loops = sides.map((list, s) => {
    if (list.length === 0) {
      return [];
    }
    try {
      return traceLoops(list, map.vertices, `sector ${s}`);
    } catch (e) {
      if (!isClosed(s)) {
        throw e;
      }
      return [];
    }
  });
  const rings = loops.map((sectorLoops) => sectorLoops.map((loop) => dropCollinear(loop, map.vertices).map(point)));

  const edgeTexture = (e) => {
    const { upper, middle, lower } = e.side;
    const name = e.twoSided ? [upper, lower, middle].find((t) => t && t !== '-') : middle;
    return textureName(mapping.walls, name, 'wall texture', defaultWall);
  };
  const shapes = [];
  map.sectors.forEach((sector, s) => {
    if (sides[s].length === 0) {
      return;
    }
    if (isClosed(s)) {
      warnings.push(`sector ${s} is closed (its ceiling is at its floor): left out, so its sides are walls`);
      return;
    }
    const sectorSides = loops[s].flat();
    const counts = new Map();
    for (const e of sectorSides) {
      const t = edgeTexture(e);
      if (t !== undefined) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    let wallTexture;
    let most = 0;
    for (const [t, n] of counts) {
      if (n > most) {
        wallTexture = t;
        most = n;
      }
    }
    const room = { floor: snap(sector.floor / unitsPerMetre), ceiling: snap(sector.ceiling / unitsPerMetre) };
    if (wallTexture !== undefined) {
      room.wallTexture = wallTexture;
    }
    const floorTexture = textureName(mapping.flats, sector.floorFlat, 'flat');
    if (floorTexture !== undefined) {
      room.floorTexture = floorTexture;
    }
    if (sky.includes(String(sector.ceilingFlat).toUpperCase())) {
      room.sky = true;
    } else {
      const ceilingTexture = textureName(mapping.flats, sector.ceilingFlat, 'flat');
      if (ceilingTexture !== undefined) {
        room.ceilingTexture = ceilingTexture;
      }
    }
    const properties = {};
    if (sector.tag) {
      properties.tag = sector.tag;
    }
    if (sector.special) {
      properties.special = sector.special;
    }
    if (Object.keys(properties).length) {
      room.properties = properties;
    }
    const edges = [];
    for (const e of sectorSides) {
      const options = {};
      const t = edgeTexture(e);
      if (t !== undefined && t !== wallTexture) {
        options.wallTexture = t;
      }
      if (e.twoSided && e.blocking) {
        options.solid = true;
      }
      if (Object.keys(options).length) {
        edges.push({ a: point(e.from), b: point(e.to), options });
      }
    }
    nest(rings[s]).forEach((o, k) => {
      shapes.push({ name: k === 0 ? `sector ${s}` : `sector ${s} part ${k + 1}`, outline: o.outline, holes: o.holes, room, edges });
    });
  });

  const objects = [];
  map.things.forEach((thing, i) => {
    if (thing.multiplayerOnly) {
      return;
    }
    const entry = (mapping.things || {})[String(thing.type)];
    if (entry === undefined) {
      warnOnce(`thing type ${thing.type} isn't in the mapping: left out`);
      return;
    }
    const at = [thing.x / unitsPerMetre, -thing.y / unitsPerMetre || 0];
    const s = rings.findIndex((sectorRings) => sectorRings.length > 0 && insideRings(at, sectorRings));
    if (s < 0) {
      warnings.push(`thing ${i} (type ${thing.type}) isn't in any sector: left out`);
      return;
    }
    if (isClosed(s)) {
      warnings.push(`thing ${i} (type ${thing.type}) is in closed sector ${s}: left out`);
      return;
    }
    const { type, name, properties } = typeof entry === 'string' ? { type: entry } : entry;
    const obj = { type };
    if (name !== undefined) {
      obj.name = name;
    }
    obj.x = at[0];
    obj.y = (map.sectors[s].floor + thing.height) / unitsPerMetre;
    obj.z = at[1];
    obj.heading = (((((90 - thing.angle) % 360) + 360) % 360) * Math.PI) / 180;
    if (properties !== undefined) {
      obj.properties = { ...properties };
    }
    objects.push(obj);
  });

  const textures = Object.fromEntries(Object.entries(ownTextures).map(([k, v]) => [k, texturePath(v)]));
  const level = { unitsPerMetre, textures, shapes, objects };
  if (mapping.defaults) {
    level.defaults = mapping.defaults;
  }
  if (mapping.properties) {
    level.properties = mapping.properties;
  }
  return { level, warnings };
}
