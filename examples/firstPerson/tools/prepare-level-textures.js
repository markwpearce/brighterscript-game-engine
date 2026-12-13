#!/usr/bin/env node
// Converts the Zortch textures the levels use (every src/levels/*.rooms.json "textures" map, each
// "../textures/<name>.webp") to src/textures/<name>.webp: 256 px for walls, 128 px for textures only used on floors and
// ceilings. One with no source in the packs is left as it is (it must already be there).
//
//   ZORTCH_DIR=.../textures node tools/prepare-level-textures.js
//
// ZORTCH_DIR holds the zortchskin, zortch_unused2 and Zortch_unused1 folders (mutantleg's CC0
// packs, see CREDITS.md); a name in more than one is taken from the first of those.
'use strict';

const fs = require('fs');
const path = require('path');

const EXAMPLE_DIR = path.resolve(__dirname, '..');
const REPO_DIR = path.resolve(EXAMPLE_DIR, '..', '..');
const { readRgba, writeWebp } = require(path.join(REPO_DIR, 'scripts', 'webp.js'));
const sharp = require('sharp');

const ZORTCH_DIR = process.env.ZORTCH_DIR;
if (!ZORTCH_DIR) {
  console.error('set ZORTCH_DIR to the folder holding zortchskin, zortch_unused2 and Zortch_unused1');
  process.exit(1);
}
const PACKS = [path.join(ZORTCH_DIR, 'zortchskin', 'zortchskin'), path.join(ZORTCH_DIR, 'zortch_unused2'), path.join(ZORTCH_DIR, 'Zortch_unused1')];
const LEVELS = path.join(EXAMPLE_DIR, 'src', 'levels');
const OUT = path.join(EXAMPLE_DIR, 'src', 'textures');

(async () => {
  // file -> whether any level uses it on a wall
  const files = new Map();
  for (const f of fs.readdirSync(LEVELS).filter((n) => n.endsWith('.rooms.json'))) {
    const level = JSON.parse(fs.readFileSync(path.join(LEVELS, f), 'utf8'));
    const names = level.textures || {};
    const onWall = new Set();
    for (const room of level.rooms) {
      if (room.wallTexture) onWall.add(room.wallTexture);
      for (const e of room.edges || []) {
        if (e.wallTexture) onWall.add(e.wallTexture);
      }
    }
    for (const [name, texturePath] of Object.entries(names)) {
      // a path relative to the level file: ../textures/<file>.webp
      const file = path.basename(texturePath, '.webp');
      files.set(file, (files.get(file) || false) || onWall.has(name));
    }
  }
  let written = 0;
  for (const [file, wall] of files) {
    const source = PACKS.map((dir) => path.join(dir, file + '.png')).find((p) => fs.existsSync(p));
    const dest = path.join(OUT, file + '.webp');
    if (!source) {
      if (!fs.existsSync(dest)) {
        console.error(`no source for ${file} and no ${path.relative(EXAMPLE_DIR, dest)}`);
        process.exitCode = 1;
      }
      continue;
    }
    const size = wall ? 256 : 128;
    const resized = await sharp(source).resize(size, size, { fit: 'fill' }).png().toBuffer();
    // sharp reads a buffer as well as a path
    const { data, width, height } = await readRgba(resized);
    await writeWebp(data, width, height, dest, { quality: 85 });
    written++;
  }
  console.log(`wrote ${written} textures to ${path.relative(EXAMPLE_DIR, OUT)}`);
})();
