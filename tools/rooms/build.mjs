// Builds *.rooms.json data from a level script: a module whose default export (or
// module.exports) is (lib) => ({unitsPerMetre?, textures, defaults?, properties?}), calling
// lib's helpers (helpers.mjs) to make rooms and objects.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeLib } from './helpers.mjs';
import { FORMAT, VERSION } from './validate.mjs';
import { finishLevel } from './shapes.mjs';

export const LEVEL_KEYS = ['unitsPerMetre', 'textures', 'defaults', 'properties'];

export function buildFromFunction(levelFn) {
  const lib = makeLib();
  const returned = levelFn(lib) || {};
  if (typeof returned.then === 'function') {
    throw new Error('a level function returns its level, not a promise: make it synchronous');
  }
  for (const key of Object.keys(returned)) {
    if (!LEVEL_KEYS.includes(key)) {
      throw new Error(`the level returned "${key}": return only ${LEVEL_KEYS.join(', ')}, and put game data in properties() or object()`);
    }
  }
  const data = { format: FORMAT, version: VERSION };
  if (returned.unitsPerMetre !== undefined) {
    data.unitsPerMetre = returned.unitsPerMetre;
  }
  data.textures = returned.textures || {};
  if (returned.defaults) {
    data.defaults = returned.defaults;
  }
  const properties = { ...lib.levelProperties, ...(returned.properties || {}) };
  if (Object.keys(properties).length) {
    data.properties = properties;
  }
  data.rooms = lib.buildRooms(returned.defaults || {});
  if (lib.objects.length) {
    data.objects = lib.objects;
  }
  if (lib.groups.length) {
    data.editor = { groups: lib.groups };
  }
  return finishLevel(data);
}

export async function buildFromScript(file) {
  const mod = await import(pathToFileURL(path.resolve(file)).href);
  const levelFn = typeof mod.default === 'function' ? mod.default : mod;
  if (typeof levelFn !== 'function') {
    throw new Error('a level script exports a function (lib) => level');
  }
  return buildFromFunction(levelFn);
}
