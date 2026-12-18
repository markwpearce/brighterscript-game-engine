// The level files ShipLevel reads (src/levels/<id>.rooms.json) are what bge-rooms builds from
// tools/levels/<id>.js: after editing a level script, rebuild them with `npm run levels`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFromScript } from '../../../../tools/rooms/build.mjs';
import { formatLevel } from '../../../../tools/rooms/format.mjs';

const EXAMPLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEVELS_DIR = path.join(EXAMPLE_DIR, 'src', 'levels');
// campaignLevels() in src/source/Level/Campaign.bs
const LEVELS = ['ship', 'hangar', 'habitat', 'coolant', 'reactor', 'command', 'core'];

// a checkout with Windows line endings still matches
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

for (const id of LEVELS) {
  test(`src/levels/${id}.rooms.json is what tools/levels/${id}.js builds`, async () => {
    const { data, warnings } = await buildFromScript(path.join(EXAMPLE_DIR, 'tools', 'levels', `${id}.js`));
    assert.deepEqual(warnings, []);
    assert.equal(readText(path.join(LEVELS_DIR, `${id}.rooms.json`)), formatLevel(data));
  });
}
