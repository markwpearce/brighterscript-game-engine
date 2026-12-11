import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../main.mjs';
import { validateLevel } from '../validate.mjs';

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
  assert.equal(await main(['build', 'map.tmj', '-o', 'x.rooms.json'], io), 2);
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
