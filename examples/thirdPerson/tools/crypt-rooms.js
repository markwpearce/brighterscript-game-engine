#!/usr/bin/env node
// Builds src/levels/crypt<n>.rooms.json from the crypt's text grids (CryptLevels.bs): the rooms
// CryptScene draws and everyone moves through (#984). layout<n>() says which cells are open,
// floors<n>() how high each one's floor is, tops<n>() (optional) how high its walls go; a letter
// after the number (layout4b) is the next storey up. Open cells merge into as few rooms as they can.
// node tools/crypt-rooms.js (crypt<n>c: with ceilings)
// node tools/crypt-rooms.js --check: exits 1 if the committed files don't match the layouts (#1119)
// Either way it exits 1 if a level has a cell the knight can't reach, or can't get back from.
const fs = require('fs');
const path = require('path');

const CELL = 6;
const WALL = 4;
// The rock between a storey's ceiling and the floor over it
const SLAB = 1;
// A step's rise, under CryptMap.STEP_METRES
const STEP = 0.5;
const SLOPES = {
  '^': [0, -1], v: [0, 1], '<': [-1, 0], '>': [1, 0],
  n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0],
};
const STEPS = 'nswe';
// Things with a solid round them, or an exit, which act on every storey at once (bonfires too,
// placed from Bonfires.bs rather than the layouts)
const FIXED = 'EDSCA';
const FLOOR_TEXTURES = { 4: ['../sprites/keep_wall.webp', '../sprites/keep_floor.webp'] };

// The crypt's bonfire cells by level ({c, r} each), from Bonfires.bs: CryptScene puts them on
// the lowest storey
function readBonfires() {
  const src = fs.readFileSync(path.join(__dirname, '../src/source/Bonfires.bs'), 'utf8');
  const byLevel = [];
  const re = /scene: "CryptScene", level: (\d+), col: (\d+), row: (\d+)/g;
  let match;
  while ((match = re.exec(src))) {
    const n = Number(match[1]);
    byLevel[n] = byLevel[n] || [];
    byLevel[n].push({ c: Number(match[2]), r: Number(match[3]) });
  }
  return byLevel;
}

function readGrids() {
  const src = fs.readFileSync(path.join(__dirname, '../src/source/Crypt/CryptLevels.bs'), 'utf8');
  const levels = [];
  const re = /function (layout|floors|tops)(\d)([a-z]?)\(\) as string\[\]\s+return \[([\s\S]*?)\]/g;
  let match;
  while ((match = re.exec(src))) {
    const n = Number(match[2]);
    const storey = match[3] === '' ? 0 : match[3].charCodeAt(0) - 'a'.charCodeAt(0);
    levels[n] = levels[n] || [];
    levels[n][storey] = levels[n][storey] || {};
    levels[n][storey][match[1]] = [...match[4].matchAll(/"([^"]*)"/g)].map((row) => row[1]);
  }
  return levels;
}

const height = (ch) => (/^[0-9A-F]$/.test(ch || '') ? parseInt(ch, 16) : null);
const isSlope = (ch) => ch !== undefined && ch in SLOPES;

// Every open cell of a level: {storey, c, r, kind, slope, low, high, top, sky}
function solveCells(storeys, n, bonfires = []) {
  const fail = (message) => {
    throw new Error(`crypt level ${n}: ${message}`);
  };
  const at = (s, c, r) => (storeys[s] && storeys[s].floors[r] ? storeys[s].floors[r][c] : undefined);
  const cells = [];
  storeys.forEach((storey, s) => {
    const { layout, floors, tops } = storey;
    if (!layout || !floors) fail(`storey ${s} needs both a layout and its floors`);
    layout.forEach((row, r) => {
      if (row.length !== layout[0].length || floors[r]?.length !== row.length) fail(`storey ${s} row ${r}: its rows differ in length`);
      if (tops && tops[r]?.length !== row.length) fail(`storey ${s} row ${r}: tops differ in length`);
      [...row].forEach((kind, c) => {
        const open = kind !== '#' && kind !== '_';
        const ch = floors[r][c];
        if (open !== (ch !== '#')) fail(`storey ${s} cell ${c},${r} is '${kind}' in the layout but '${ch}' in the floors`);
        if (!open) return;
        const cell = { storey: s, c, r, kind, slope: '', low: height(ch), high: height(ch) };
        if (isSlope(ch)) {
          cell.slope = ch;
          Object.assign(cell, slopeEnds(s, c, r, ch));
        } else if (cell.low === null) {
          fail(`storey ${s} cell ${c},${r}: unknown floor '${ch}'`);
        }
        const top = height(tops?.[r][c]);
        cell.top = top === null ? cell.high + WALL : top;
        cell.sky = true;
        cells.push(cell);
      });
    });
  });

  // One end of a run of slopes: the floor past it, or, where that's rock, what the same slope
  // beside it meets
  function runEnd(s, c, r, ch, sign, sideways) {
    const [dc, dr] = SLOPES[ch];
    let count = 0;
    let cc = c;
    let rr = r;
    while (at(s, cc + dc * sign, rr + dr * sign) === ch) {
      cc += dc * sign;
      rr += dr * sign;
      count++;
    }
    const beyond = [cc + dc * sign, rr + dr * sign];
    let floor = height(at(s, ...beyond));
    if (floor === null && sign > 0) floor = height(at(s + 1, ...beyond));
    if (floor === null && sideways) {
      for (const side of [-1, 1]) {
        if (floor === null && at(s, c + dr * side, r + dc * side) === ch) {
          floor = runEnd(s, c + dr * side, r + dc * side, ch, sign, false).floor;
        }
      }
    }
    return { floor, count };
  }

  function slopeEnds(s, c, r, ch) {
    const up = runEnd(s, c, r, ch, 1, true);
    const down = runEnd(s, c, r, ch, -1, true);
    if (up.floor === null || down.floor === null) fail(`storey ${s} cell ${c},${r}: slope '${ch}' needs a floor at both ends`);
    if (up.floor <= down.floor) fail(`storey ${s} cell ${c},${r}: slope '${ch}' doesn't rise from ${down.floor} to ${up.floor}`);
    const perCell = (up.floor - down.floor) / (up.count + down.count + 1);
    const low = down.floor + perCell * down.count;
    return { low, high: low + perCell };
  }

  for (const { c, r } of bonfires) {
    const cell = cells.find((each) => each.storey === 0 && each.c === c && each.r === r);
    if (!cell) fail(`the bonfire at ${c},${r} isn't on a floor of the lowest storey`);
    cell.bonfire = true;
  }
  const fixed = (cell) => FIXED.includes(cell.kind) || cell.bonfire;

  // A storey over a cell gives it a ceiling
  for (const cell of cells) {
    for (const over of cells) {
      if (over.storey <= cell.storey || over.c !== cell.c || over.r !== cell.r) continue;
      if (fixed(cell) || fixed(over)) fail(`cell ${cell.c},${cell.r}: a ${cell.bonfire ? 'bonfire' : `'${cell.kind}'`} and a '${over.kind}' over each other`);
      cell.top = Math.min(cell.top, over.low - SLAB);
      cell.sky = false;
      if (cell.top < cell.high + 3) fail(`storey ${cell.storey} cell ${cell.c},${cell.r}: too low under the storey above`);
    }
  }
  return cells;
}

// The knight's way round: walks slopes and level floors, drops off ledges, climbs none. Fails
// unless he can get from the way in to every cell, and back.
function checkReachable(cells, n) {
  // a cell's floor in the middle of its side facing dc,dr
  const floorAt = (cell, dc, dr) => {
    if (cell.slope === '') return cell.low;
    const [sc, sr] = SLOPES[cell.slope];
    const along = sc * dc + sr * dr;
    return along > 0 ? cell.high : along < 0 ? cell.low : (cell.low + cell.high) / 2;
  };
  const links = cells.map(() => []);
  const back = cells.map(() => []);
  cells.forEach((from, i) => {
    cells.forEach((to, j) => {
      const dc = to.c - from.c;
      const dr = to.r - from.r;
      if (Math.abs(dc) + Math.abs(dr) !== 1) return;
      const a = floorAt(from, dc, dr);
      const b = floorAt(to, -dc, -dr);
      const headroom = Math.min(from.top, to.top) - Math.max(a, b);
      if (headroom >= 3 && b <= a + STEP) {
        links[i].push(j);
        back[j].push(i);
      }
    });
  });
  const start = cells.findIndex((cell) => cell.kind === 'E');
  const flood = (graph) => {
    const seen = new Set([start]);
    for (const i of seen) for (const j of graph[i]) seen.add(j);
    return seen;
  };
  const name = (cell) => `storey ${cell.storey} cell ${cell.c},${cell.r}`;
  for (const [graph, problem] of [[links, "can't be reached"], [back, 'has no way back']]) {
    const seen = flood(graph);
    const lost = cells.filter((cell, i) => !seen.has(i));
    if (lost.length > 0) throw new Error(`crypt level ${n}: ${lost.map(name).join('; ')} ${problem}`);
  }
}

// Greedy rectangles of cells alike in everything the room is made from, row by row.
// (Slopes one after another differ in height, so each cell of a run is its own room.)
function rectangles(cells) {
  const key = (cell) => [cell.storey, cell.slope, cell.low, cell.high, cell.top, cell.sky].join();
  const byPlace = new Map(cells.map((cell) => [`${cell.storey},${cell.c},${cell.r}`, cell]));
  const used = new Set();
  const rects = [];
  for (const cell of cells) {
    if (used.has(cell)) continue;
    const alike = (c, r) => {
      const other = byPlace.get(`${cell.storey},${c},${r}`);
      return other !== undefined && !used.has(other) && key(other) === key(cell);
    };
    let w = 1;
    while (alike(cell.c + w, cell.r)) w++;
    let h = 1;
    const rowAlike = (r) => {
      for (let i = 0; i < w; i++) if (!alike(cell.c + i, r)) return false;
      return true;
    };
    while (rowAlike(cell.r + h)) h++;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used.add(byPlace.get(`${cell.storey},${cell.c + i},${cell.r + j}`));
    rects.push({ ...cell, w, h });
  }
  return rects;
}

const round = (v) => Math.round(v * 1000) / 1000;

function level(storeys, n, ceiling, bonfires) {
  const cells = solveCells(storeys, n, bonfires);
  checkReachable(cells, n);
  const rows = storeys[0].layout;
  const x0 = (-rows[0].length * CELL) / 2;
  const z0 = (-rows.length * CELL) / 2;
  const rooms = [];
  const add = (name, ax, az, bx, bz, floor, rect, extra = {}) => {
    const room = {
      id: rooms.length + 1,
      name,
      outline: [[ax, bz], [bx, bz], [bx, az], [ax, az]].map((point) => point.map(round)),
      floor: round(floor),
      ceiling: rect.top,
      ...extra,
    };
    if (!ceiling && rect.sky) room.sky = true;
    rooms.push(room);
  };
  for (const rect of rectangles(cells)) {
    const name = `cells ${rect.c},${rect.r}${rect.storey > 0 ? ` storey ${rect.storey}` : ''}`;
    const ax = x0 + rect.c * CELL;
    const az = z0 + rect.r * CELL;
    const bx = ax + rect.w * CELL;
    const bz = az + rect.h * CELL;
    if (rect.slope === '') {
      add(name, ax, az, bx, bz, rect.low, rect);
      continue;
    }
    const [dc, dr] = SLOPES[rect.slope];
    if (!STEPS.includes(rect.slope)) {
      // the outline's edges run south, east, north, west: the low one is opposite the rise
      const slopeEdge = dr < 0 ? 0 : dc < 0 ? 1 : dr > 0 ? 2 : 3;
      add(name, ax, az, bx, bz, rect.low, rect, { slopeEdge, floorTo: round(rect.high) });
      continue;
    }
    // treads, the last one level with the top
    const count = Math.ceil((rect.high - rect.low) / STEP - 1e-6);
    for (let i = 0; i < count; i++) {
      const from = (i / count) * CELL;
      const to = ((i + 1) / count) * CELL;
      const floor = rect.low + ((rect.high - rect.low) * (i + 1)) / count;
      const tread = `${name} step ${i + 1}`;
      if (dr < 0) add(tread, ax, bz - to, bx, bz - from, floor, rect);
      else if (dr > 0) add(tread, ax, az + from, bx, az + to, floor, rect);
      else if (dc < 0) add(tread, bx - to, az, bx - from, bz, floor, rect);
      else add(tread, ax + from, az, ax + to, bz, floor, rect);
    }
  }
  const [stone, flags] = FLOOR_TEXTURES[n] || ['../sprites/crypt_wall.webp', '../sprites/crypt_floor.webp'];
  return {
    format: 'bge-rooms',
    version: 1,
    unitsPerMetre: 32,
    textures: { stone, flags },
    defaults: { wallTexture: 'stone', floorTexture: 'flags', ceilingTexture: 'flags', wallTileWidth: 2, wallTileHeight: WALL, floorTileSize: 8, ceilingTileSize: 8 },
    properties: { level: n },
    rooms,
    objects: [],
  };
}

const out = path.join(__dirname, '../src/levels');
const check = process.argv.includes('--check');
const expected = new Map();
try {
  const bonfires = readBonfires();
  readGrids().forEach((storeys, n) => {
    for (const ceiling of [false, true]) {
      expected.set(`crypt${n}${ceiling ? 'c' : ''}.rooms.json`, level(storeys, n, ceiling, bonfires[n]));
    }
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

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
