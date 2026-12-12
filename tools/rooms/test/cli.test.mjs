import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../main.mjs';
import { validateLevel } from '../validate.mjs';
import { parseLevel, formatLevel } from '../format.mjs';
import { TWO_ROOMS, writeWad, classicMapLumps, udmfMapLumps } from './doom-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');
const CLI = path.join(HERE, '..', 'cli.mjs');

function capture() {
  const lines = { log: [], warn: [], error: [] };
  return {
    lines,
    io: {
      log: (m) => lines.log.push(m),
      warn: (m) => lines.warn.push(m),
      error: (m) => lines.error.push(m)
    }
  };
}

test('build writes a valid level file and warns about unused textures', async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-')), 'deep', 'sample.rooms.json');
  const { io, lines } = capture();
  const code = await main(['build', path.join(FIXTURES, 'scripts', 'sample-level.js'), '-o', out], io);
  assert.equal(code, 0, lines.error.join('\n'));
  const data = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(validateLevel(data).errors, []);
  assert.match(lines.warn.join('\n'), /texture unused is never used/);
  assert.match(lines.log.join('\n'), /rooms/);
});

test('build reports a broken level and exits 1', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
  const script = path.join(dir, 'broken.mjs');
  fs.writeFileSync(script, "export default ({ room }) => { room('a', [0, 0, 1, -1], { wall: 'brick' }); return { textures: {} }; };\n");
  const { io, lines } = capture();
  assert.equal(await main(['build', script, '-o', path.join(dir, 'x.rooms.json')], io), 1);
  assert.match(lines.error.join('\n'), /unknown wallTexture "brick"/);
});

test('build without -o, or with another source type, is a usage error', async () => {
  const { io } = capture();
  assert.equal(await main(['build', 'level.js'], io), 2);
  assert.equal(await main(['build', 'notes.txt', '-o', 'x.rooms.json'], io), 2);
});

test('check passes good files and fails bad ones with the engine messages', async () => {
  const { io, lines } = capture();
  const good = path.join(FIXTURES, 'good', 'full.rooms.json');
  const bad = path.join(FIXTURES, 'bad', 'concave.rooms.json');
  assert.equal(await main(['check', good], io), 0);
  assert.equal(await main(['check', good, bad], io), 1);
  assert.match(lines.error.join('\n'), /concave\.rooms\.json: room "a": outline is not convex/);
});

test('check reports unreadable JSON, naming the file once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
  const file = path.join(dir, 'broken.rooms.json');
  fs.writeFileSync(file, '{');
  const { io, lines } = capture();
  assert.equal(await main(['check', file], io), 1);
  assert.match(lines.error.join('\n'), /broken\.rooms\.json: isn't a JSON object/);
  assert.equal(lines.error.join('\n').split('broken.rooms.json').length, 2);
});

test('check gives the engine file loader\'s messages for an empty file and a non-object', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
  const empty = path.join(dir, 'empty.rooms.json');
  const list = path.join(dir, 'list.rooms.json');
  fs.writeFileSync(empty, '');
  fs.writeFileSync(list, '[1, 2]');
  const { io, lines } = capture();
  assert.equal(await main(['check', empty, list, path.join(dir, 'gone.rooms.json')], io), 1);
  assert.deepEqual(lines.error, [`${empty}: is missing or empty`, `${list}: isn't a JSON object`, `${path.join(dir, 'gone.rooms.json')}: is missing or empty`]);
});

test('no command prints usage', async () => {
  const { io, lines } = capture();
  assert.equal(await main([], io), 0);
  assert.match(lines.error.join('\n'), /bge-rooms build/);
  assert.equal(await main(['frobnicate'], io), 2);
});

test('the bin runs as a program', () => {
  const result = spawnSync(process.execPath, [CLI, 'check', path.join(FIXTURES, 'good', 'minimal.rooms.json')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /minimal\.rooms\.json: ok/);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bge-rooms-'));
const readOut = (file) => parseLevel(fs.readFileSync(file, 'utf8'), file);

test('build imports a Tiled map, rebasing its texture paths onto the output', async () => {
  const input = path.join(FIXTURES, 'tiled', 'deck.tmj');
  const out = path.join(tmp(), 'levels', 'deck.rooms.json');
  const { io, lines } = capture();
  assert.equal(await main(['build', input, '-o', out], io), 0);
  assert.deepEqual(lines.warn, [`${input}: object 5: ellipses aren't imported`]);
  const data = readOut(out);
  assert.equal(path.resolve(path.dirname(out), data.textures.plate), path.join(FIXTURES, 'tiled', 'textures', 'plate.png'));
  assert.ok(!data.textures.plate.includes('\\'));
  const text = fs.readFileSync(out, 'utf8');
  assert.equal(formatLevel(parseLevel(text)), text);
  const checked = capture();
  assert.equal(await main(['check', out], checked.io), 0);
});

test('build imports a WAD map with the mapping beside it', async () => {
  const dir = tmp();
  const wad = path.join(dir, 'maps', 'two.wad');
  fs.mkdirSync(path.dirname(wad));
  fs.writeFileSync(wad, writeWad(classicMapLumps('E1M1', TWO_ROOMS)));
  fs.copyFileSync(path.join(FIXTURES, 'doom', 'two-rooms.doom.json'), path.join(dir, 'maps', 'E1M1.doom.json'));
  const out = path.join(dir, 'e1m1.rooms.json');
  const { io, lines } = capture();
  assert.equal(await main(['build', wad, '-o', out], io), 0);
  assert.deepEqual(lines.warn, [`${wad}: thing type 2014 isn't in the mapping: left out`]);
  const data = readOut(out);
  assert.equal(data.textures.brick, 'maps/textures/brick.png');
  assert.ok(data.rooms.some((r) => r.name === 'sector 1'));
  assert.equal(data.objects.length, 2);
  assert.match(lines.log[0], /rooms, 2 objects -> /);
});

test('build: --map picks among several maps; --mapping names the mapping file', async () => {
  const dir = tmp();
  const wad = path.join(dir, 'pack.wad');
  fs.writeFileSync(wad, writeWad([...classicMapLumps('E1M1', TWO_ROOMS), ...udmfMapLumps('E1M2', TWO_ROOMS)]));
  const out = path.join(dir, 'out.rooms.json');
  const several = capture();
  assert.equal(await main(['build', wad, '-o', out], several.io), 1);
  assert.deepEqual(several.lines.error, [`${wad}: has maps E1M1, E1M2: pick one with --map`]);
  const mappingFile = path.join(FIXTURES, 'doom', 'two-rooms.doom.json');
  const picked = capture();
  assert.equal(await main(['build', wad, '--map', 'e1m2', '--mapping', mappingFile, '-o', out], picked.io), 0);
  const data = readOut(out);
  assert.equal(path.resolve(dir, data.textures.brick), path.join(FIXTURES, 'doom', 'textures', 'brick.png'));
});

test('build: a WAD without a mapping warns and builds untextured, without objects', async () => {
  const dir = tmp();
  const wad = path.join(dir, 'bare.wad');
  fs.writeFileSync(wad, writeWad(classicMapLumps('MAP01', TWO_ROOMS)));
  const { io, lines } = capture();
  assert.equal(await main(['build', wad, '-o', path.join(dir, 'bare.rooms.json')], io), 0);
  assert.equal(lines.warn[0], `${wad}: no mapping file (MAP01.doom.json next to the WAD, or --mapping): no textures or objects`);
  const data = readOut(path.join(dir, 'bare.rooms.json'));
  assert.deepEqual(data.textures, {});
  assert.equal(data.objects, undefined);
});

test('build: misused flags and broken inputs', async () => {
  const dir = tmp();
  const script = path.join(FIXTURES, 'scripts', 'sample-level.js');
  const out = path.join(dir, 'x.rooms.json');
  const mapFlag = capture();
  assert.equal(await main(['build', script, '--map', 'E1M1', '-o', out], mapFlag.io), 2);
  assert.deepEqual(mapFlag.lines.error, [`${script}: --map and --mapping are for WAD files`]);
  const unknown = capture();
  assert.equal(await main(['build', script, '--fast', '-o', out], unknown.io), 2);
  const noValue = capture();
  assert.equal(await main(['build', script, '-o'], noValue.io), 2);
  const badJson = path.join(dir, 'bad.tmj');
  fs.writeFileSync(badJson, '{ nope');
  const json = capture();
  assert.equal(await main(['build', badJson, '-o', out], json.io), 1);
  assert.match(json.lines.error[0], new RegExp(`^${badJson.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}: isn't valid JSON \\(`));
  const wad = path.join(dir, 'w.wad');
  fs.writeFileSync(wad, writeWad(classicMapLumps('E1M1', TWO_ROOMS)));
  const missing = capture();
  assert.equal(await main(['build', wad, '--mapping', path.join(dir, 'none.json'), '-o', out], missing.io), 1);
  assert.deepEqual(missing.lines.error, [`${wad}: mapping ${path.join(dir, 'none.json')} doesn't exist`]);
  const notJson = path.join(dir, 'bad.doom.json');
  fs.writeFileSync(notJson, '{ nope');
  const badMapping = capture();
  assert.equal(await main(['build', wad, '--mapping', notJson, '-o', out], badMapping.io), 1);
  assert.ok(badMapping.lines.error[0].startsWith(`${wad}: mapping ${notJson}: isn't valid JSON (`));
  fs.writeFileSync(notJson, '[1]');
  const arrayMapping = capture();
  assert.equal(await main(['build', wad, '--mapping', notJson, '-o', out], arrayMapping.io), 1);
  assert.deepEqual(arrayMapping.lines.error, [`${wad}: mapping ${notJson}: isn't a JSON object`]);
  const junk = path.join(dir, 'junk.wad');
  fs.writeFileSync(junk, 'not a wad at all');
  const notWad = capture();
  assert.equal(await main(['build', junk, '-o', out], notWad.io), 1);
  assert.deepEqual(notWad.lines.error, [`${junk}: isn't a WAD file`]);
});
