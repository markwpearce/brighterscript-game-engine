#!/usr/bin/env node
// Builds src/levels/crypt<n>.rooms.json from the crypt's text grids (CryptLevels.bs), merging
// open cells into as few rectangular rooms as it can: the walls and floors CryptScene draws (#984).
// Rerun it after editing a layout: movement and enemies still use the grid.
// node tools/crypt-rooms.js (crypt<n>c: with ceilings)
// node tools/crypt-rooms.js --check: exits 1 if the committed files don't match the layouts (#1119)
const fs = require('fs');
const path = require('path');

const CELL = 6;
const WALL = 4;

function readLayouts() {
  const src = fs.readFileSync(path.join(__dirname, '../src/source/Crypt/CryptLevels.bs'), 'utf8');
  const layouts = [];
  const re = /function layout(\d)\(\) as string\[\]\s+return \[([\s\S]*?)\]/g;
  let match;
  while ((match = re.exec(src))) {
    layouts[Number(match[1])] = [...match[2].matchAll(/"([^"]*)"/g)].map((row) => row[1]);
  }
  return layouts;
}

// Greedy rectangles over the open cells, row by row
function rectangles(rows) {
  const open = rows.map((row) => [...row].map((ch) => ch !== '#'));
  const used = open.map((row) => row.map(() => false));
  const rects = [];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < open[r].length; c++) {
      if (!open[r][c] || used[r][c]) continue;
      let w = 1;
      while (open[r][c + w] && !used[r][c + w]) w++;
      let h = 1;
      for (;;) {
        const next = open[r + h];
        if (!next) break;
        let fits = true;
        for (let i = 0; i < w; i++) {
          if (!next[c + i] || used[r + h][c + i]) fits = false;
        }
        if (!fits) break;
        h++;
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[r + j][c + i] = true;
      rects.push({ c, r, w, h });
    }
  }
  return rects;
}

function level(rows, n, ceiling) {
  const cols = Math.max(...rows.map((row) => row.length));
  const x0 = (-cols * CELL) / 2;
  const z0 = (-rows.length * CELL) / 2;
  const rooms = rectangles(rows).map((rect, i) => {
    const ax = x0 + rect.c * CELL;
    const az = z0 + rect.r * CELL;
    const bx = ax + rect.w * CELL;
    const bz = az + rect.h * CELL;
    const room = {
      id: i + 1,
      name: `cells ${rect.c},${rect.r}`,
      outline: [[ax, bz], [bx, bz], [bx, az], [ax, az]],
      floor: 0,
      ceiling: WALL,
    };
    if (!ceiling) room.sky = true;
    return room;
  });
  const data = {
    format: 'bge-rooms',
    version: 1,
    unitsPerMetre: 32,
    textures: { stone: '../sprites/crypt_wall.webp', flags: '../sprites/crypt_floor.webp' },
    defaults: { wallTexture: 'stone', floorTexture: 'flags', ceilingTexture: 'flags', wallTileWidth: 2, wallTileHeight: WALL, floorTileSize: 8, ceilingTileSize: 8 },
    properties: { level: n },
    rooms,
    objects: [],
  };
  return data;
}

const out = path.join(__dirname, '../src/levels');
const check = process.argv.includes('--check');
const expected = new Map();
readLayouts().forEach((rows, n) => {
  if (!rows) return;
  for (const ceiling of [false, true]) {
    expected.set(`crypt${n}${ceiling ? 'c' : ''}.rooms.json`, level(rows, n, ceiling));
  }
});

if (check) {
  const stale = [];
  for (const [name, data] of expected) {
    const file = path.join(out, name);
    if (!fs.existsSync(file)) {
      stale.push(`${name} (missing)`);
    } else if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== JSON.stringify(data, null, 1) + '\n') {
      stale.push(name);
    }
  }
  const committed = fs.existsSync(out) ? fs.readdirSync(out) : [];
  for (const name of committed) {
    if (/^crypt\d+c?\.rooms\.json$/.test(name) && !expected.has(name)) stale.push(`${name} (no layout)`);
  }
  if (stale.length > 0) {
    console.error('Crypt rooms out of date with Crypt/CryptLevels.bs; run node examples/thirdPerson/tools/crypt-rooms.js:');
    for (const name of stale) console.error(`  ${name}`);
    process.exit(1);
  }
  console.log(`crypt rooms: ${expected.size} files match the layouts`);
} else {
  fs.mkdirSync(out, { recursive: true });
  for (const [name, data] of expected) {
    const file = path.join(out, name);
    fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
    console.log(`${path.relative(process.cwd(), file)}: ${data.rooms.length} rooms`);
  }
}
