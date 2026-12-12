// Plan 6 (#977): the rebuilt levels hold the same rooms and game data as the files the game read
// before (src/levels/<id>.json). Deleted with those files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEVELS_DIR = path.join(EXAMPLE_DIR, 'src', 'levels');
const LEVELS = ['ship', 'hangar', 'reactor', 'habitat', 'command'];
const ENEMIES = ['drone', 'rammer', 'heavy'];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// A rebuilt room as the old file wrote it: no id, and "space" a room field, not a property.
function asOldRoom(room) {
  const { id: _id, properties, ...rest } = room;
  const out = { ...rest };
  if (properties && properties.space) {
    out.space = true;
  }
  return out;
}

// A yaw in degrees as [0, 360), to 6 places, so the start facing compares however it's written.
function yawDegrees(d) {
  return (Math.round((((d % 360) + 360) % 360) * 1e6) / 1e6) % 360;
}

// The old file's game keys, in the shape compared.
function oldGameData(old) {
  return {
    title: old.title,
    objective: old.objective,
    tour: old.tour,
    player: { x: old.player.x, z: old.player.z, heading: yawDegrees(old.player.heading) },
    exit: old.exit,
    ambient: old.ambient,
    lights: old.lights,
    drones: old.drones.map((d) => ({ type: d.type || 'drone', x: d.x, y: d.y, z: d.z, room: d.room })),
    pickups: old.pickups || [],
    doors: old.doors || []
  };
}

// The same game data read back from a rebuilt level's properties and objects.
function newGameData(level) {
  const ofType = (type) => level.objects.filter((o) => o.type === type);
  const spawn = ofType('spawn')[0];
  return {
    title: level.properties.title,
    objective: level.properties.objective,
    tour: level.properties.tour,
    // the format's heading is clockwise, FirstPersonControls' yaw counter-clockwise: yaw = -heading
    player: { x: spawn.x, z: spawn.z, heading: yawDegrees(-spawn.heading * 180 / Math.PI) },
    exit: ofType('exit')[0].room,
    ambient: ofType('ambient')[0].properties,
    lights: ofType('light').map((o) => ({ x: o.x, y: o.y, z: o.z, radius: o.properties.range, color: o.properties.color, intensity: o.properties.intensity })),
    drones: level.objects.filter((o) => ENEMIES.includes(o.type)).map((o) => ({ type: o.type, x: o.x, y: o.y, z: o.z, room: o.room })),
    pickups: ofType('pickup').map((o) => {
      const p = { type: o.properties.kind, x: o.x, y: o.y, z: o.z, room: o.room };
      if (o.properties.color) {
        p.color = o.properties.color;
      }
      if (o.properties.weapon) {
        p.weapon = o.properties.weapon;
      }
      return p;
    }),
    doors: ofType('door').map((o) => ({ room: o.room, key: o.properties.key }))
  };
}

for (const id of LEVELS) {
  const oldFile = path.join(LEVELS_DIR, `${id}.json`);
  const newFile = path.join(LEVELS_DIR, `${id}.rooms.json`);

  test(`${id}: the rooms match src/levels/${id}.json`, () => {
    const old = readJson(oldFile);
    const level = readJson(newFile);
    assert.equal(level.rooms.length, old.rooms.length);
    level.rooms.forEach((room, i) => {
      assert.deepStrictEqual(asOldRoom(room), old.rooms[i], `room ${i} (${room.name})`);
    });
    assert.deepStrictEqual(level.defaults, old.defaults);
    assert.equal(level.unitsPerMetre, old.unitsPerMetre);
    // the same files, now as paths relative to the level file
    const files = Object.fromEntries(Object.entries(level.textures).map(([name, p]) => [name, p.replace(/^\.\.\/textures\//, '').replace(/\.webp$/, '')]));
    assert.deepStrictEqual(files, old.textures);
  });

  test(`${id}: the game data matches src/levels/${id}.json`, () => {
    assert.deepStrictEqual(newGameData(readJson(newFile)), oldGameData(readJson(oldFile)));
  });
}
