import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createEditorServer, listen, lanAddress, listImages } from '../server.mjs';

async function start(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'room-editor-'));
  fs.mkdirSync(path.join(dir, 'levels', 'textures'), { recursive: true });
  const file = path.join(dir, 'levels', 'test.rooms.json');
  fs.writeFileSync(path.join(dir, 'levels', 'textures', 'a.png'), 'png');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'secret');
  fs.writeFileSync(path.join(dir, 'other.json'), '{}');
  fs.writeFileSync(path.join(dir, '.env'), 'PASSWORD=x');
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'a.json'), '{}');
  const calls = [];
  const { server } = createEditorServer({ file, root: dir, host: '10.0.0.5', ecp: async (roku, command) => calls.push([roku, command]), ...options });
  const port = await listen(server, 0);
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  return { base, file, dir, calls, port };
}

test('serves the app and the build tool modules, nothing else under tools/', async (t) => {
  const { base } = await start(t);
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/tools/room-editor/app/doc.mjs`)).status, 200);
  const rooms = await fetch(`${base}/tools/rooms/validate.mjs`);
  assert.equal(rooms.status, 200);
  assert.match(rooms.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(`${base}/tools/room-editor/server.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/tools/room-editor/app/../server.mjs`)).status, 404);
});

test('a level that does not exist yet reads as a new one; a save writes it formatted and bumps the version', async (t) => {
  const { base, file } = await start(t);
  const first = await (await fetch(`${base}/api/level`)).json();
  assert.equal(first.version, 0);
  const data = JSON.parse(first.text);
  assert.equal(data.format, 'bge-rooms');
  assert.equal(fs.existsSync(file), false);
  data.properties = { title: 'x' };
  const saved = await fetch(`${base}/api/level`, { method: 'PUT', body: JSON.stringify(data) });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).version, 1);
  assert.equal(await (await fetch(`${base}/api/version`)).text(), '1');
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /"rooms": \[\n/);
  assert.equal(JSON.parse(text).properties.title, 'x');
});

test('rejects a save that is not JSON', async (t) => {
  const { base } = await start(t);
  assert.equal((await fetch(`${base}/api/level`, { method: 'PUT', body: '{nope' })).status, 400);
});

test('serves the root folder, so textures beside or above the level load, and nothing outside it', async (t) => {
  const { base } = await start(t);
  assert.equal(await (await fetch(`${base}/files/levels/textures/a.png`)).text(), 'png');
  assert.equal((await fetch(`${base}/files/levels/test.rooms.json`)).status, 200);
  assert.equal((await fetch(`${base}/files/other.json`)).status, 200);
  assert.equal((await fetch(`${base}/files/%2e%2e/%2e%2e/etc/hosts`)).status, 404);
  assert.equal((await fetch(`${base}/files/levels/%2e%2e%2f%2e%2e%2f%2e%2e/x`)).status, 404);
});

test('serves only levels and images, never dot files', async (t) => {
  const { base } = await start(t);
  assert.equal((await fetch(`${base}/files/secret.txt`)).status, 404);
  assert.equal((await fetch(`${base}/files/.env`)).status, 404);
  assert.equal((await fetch(`${base}/files/.git/a.json`)).status, 404);
});

test('play launches the viewer on the Roku with the level URL', async (t) => {
  const { base, calls, port } = await start(t, { roku: '10.0.0.9' });
  const played = await fetch(`${base}/api/play`, { method: 'POST' });
  assert.equal(played.status, 200);
  assert.deepEqual(calls, [['10.0.0.9', `/launch/dev?url=${encodeURIComponent(`http://10.0.0.5:${port}/files/levels/test.rooms.json`)}`]]);
});

test('play without --roku says how to set it', async (t) => {
  const { base } = await start(t);
  const played = await fetch(`${base}/api/play`, { method: 'POST' });
  assert.equal(played.status, 400);
  assert.match(await played.text(), /--roku/);
});

// a request with headers fetch won't let a page set (Host)
function raw(port, method, route, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: route, headers }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end('{}');
  });
}

test('saves and plays only for the editor page: not another site, nor a rebound host name', async (t) => {
  const { base, calls, port, file } = await start(t, { roku: '10.0.0.9' });
  assert.equal(await raw(port, 'POST', '/api/play', { origin: 'http://evil.example' }), 403);
  assert.equal(await raw(port, 'POST', '/api/play', { host: `evil.example:${port}` }), 403);
  assert.equal(await raw(port, 'PUT', '/api/level', { host: `evil.example:${port}` }), 403);
  assert.deepEqual(calls, []);
  assert.equal(fs.existsSync(file), false);
  assert.equal(await raw(port, 'POST', '/api/play', { host: `localhost:${port}`, origin: `http://localhost:${port}` }), 200);
  // the level's full path isn't handed out
  assert.equal('path' in (await (await fetch(`${base}/api/level`)).json()), false);
});

test("the level's folder goes to the editor page, for pastes into other levels, but not to a rebound host name", async (t) => {
  const { base, port, file } = await start(t);
  assert.equal((await (await fetch(`${base}/api/level`)).json()).levelDir, path.dirname(file));
  const rebound = await rawBody(port, 'GET', '/api/level', { host: `evil.example:${port}` });
  assert.equal('levelDir' in JSON.parse(rebound), false);
});

function rawBody(port, method, route, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: route, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
    req.end();
  });
}

test('the address for the Roku is the one on its network', () => {
  const interfaces = {
    lo0: [{ family: 'IPv4', address: '127.0.0.1', netmask: '255.0.0.0', internal: true }],
    en0: [{ family: 'IPv4', address: '10.0.5.2', netmask: '255.255.255.0', internal: false }],
    en9: [{ family: 'IPv4', address: '10.0.41.9', netmask: '255.255.255.0', internal: false }]
  };
  assert.equal(lanAddress('10.0.41.20', interfaces), '10.0.41.9');
  assert.equal(lanAddress('172.16.1.1', interfaces), '10.0.5.2');
  assert.equal(lanAddress('my-roku.local', interfaces), '10.0.5.2');
  assert.equal(lanAddress(null, interfaces), '10.0.5.2');
});

test('lists the images it serves, by their path from the level, nearest first', async (t) => {
  const { base, dir } = await start(t);
  fs.mkdirSync(path.join(dir, 'art'));
  fs.writeFileSync(path.join(dir, 'art', 'b.webp'), 'x');
  fs.writeFileSync(path.join(dir, '.git', 'c.png'), 'x');
  const response = await fetch(`${base}/api/images`);
  assert.deepEqual(await response.json(), { images: ['textures/a.png', '../art/b.webp'], more: false });
  const { images, more } = await listImages(dir, path.join(dir, 'levels'), { maxImages: 1 });
  assert.deepEqual([images, more], [['textures/a.png'], true]);
  // cut short in the last folder walked, with no folder left to say so
  fs.writeFileSync(path.join(dir, 'art', 'c.webp'), 'x');
  assert.deepEqual(await listImages(path.join(dir, 'art'), path.join(dir, 'art'), { maxImages: 1 }), { images: ['b.webp'], more: true });
  // not to another site's page
  assert.equal((await fetch(`${base}/api/images`, { headers: { origin: 'http://evil.example' } })).status, 403);
});
