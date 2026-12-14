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
// - drones: [{x, y, z, room?, type?}]: type 'drone' (the default), 'rammer' or 'heavy'; y is the
//   height above the ship's base; room the room it keeps to (default the one holding it)
// - pickups: [{type, x, z, floor?, room?, color?, weapon?}]: type 'health', 'ammo', 'key', 'log'
//   (color 'red', 'blue' or 'yellow'), 'regen' (a regen station: stand it against a wall) or
//   'weapon' (weapon a gun's name); an 'ammo' with a weapon is a box of that gun's ammo. It sits
//   on the floor of the room holding (x, floor + 0.5, z) (floor default 0), or the named room's.
// - doors: [{room, key}]: door rooms that stay locked until the player has that keycard
// - props: [{model, x, z, floor?, yaw?, scale?, lift?}]: a still model (src/models/<model>.obj)
//   standing on the floor of the room holding (x, z) (floor default 0), its nose facing yaw
//   degrees, scale times its size in metres, lift metres up (to stand its lowest point on the floor)
// - textures: {name: file}: each src/textures/<file>.webp
// - defaults: the level's defaults (tile sizes)
'use strict';

// the guns' names (weaponDefs() in src/source/Entities/Weapons.bs), for checking pickups
const WEAPONS = ['pistol', 'shotgun', 'rifle', 'machinegun'];
const ENEMIES = ['drone', 'rammer', 'heavy'];
const PICKUPS = ['health', 'ammo', 'key', 'regen', 'weapon', 'log'];
const COLORS = ['red', 'blue', 'yellow'];
// the still models main.bs loads for props
const PROPS = ['starfighter'];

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
    for (const r of rooms) {
      const xs = r.outline.map((p) => p[0]);
      const zs = r.outline.map((p) => p[1]);
      if (x > Math.min(...xs) && x < Math.max(...xs) && z > Math.min(...zs) && z < Math.max(...zs) && y > r.floor && y < r.ceiling && !isSpace(r)) {
        if (!best || r.floor > best.floor) {
          best = r;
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
  object('spawn', { name: 'start', x: level.player.x, y: start.floor, z: level.player.z, heading });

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
      throw new Error(`drone type ${d.type} isn't drone, rammer or heavy`);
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
    object('pickup', { x: p.x, y: r.floor, z: p.z, room: r.name, properties: props });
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

  (level.props || []).forEach((p, i) => {
    if (!PROPS.includes(p.model)) {
      throw new Error(`prop ${i} model ${p.model} isn't one of ${PROPS.join(', ')}`);
    }
    const r = roomAt(p.x, (p.floor ?? 0) + 0.5, p.z);
    if (!r) {
      throw new Error(`prop ${i} at ${p.x}, ${p.z} is in no room`);
    }
    object('prop', { x: p.x, y: r.floor, z: p.z, room: r.name, properties: { model: p.model, yaw: p.yaw ?? 0, scale: p.scale ?? 1, lift: p.lift ?? 0 } });
  });

  const textures = {};
  for (const [name, file] of Object.entries(level.textures)) {
    textures[name] = `../textures/${file}.webp`;
  }
  return { unitsPerMetre: 32, textures, defaults };
}

module.exports = { shipLevel };
