// The room editor's local server: serves the app and the build tool's modules, reads and writes
// the level file, serves the level's folder to the Roku viewer, and can launch it. Node
// built-ins only.
//
// The level and its textures are served under /files/ from a root folder, so texture paths
// relative to the level (../textures/a.png) resolve to URLs on the same server.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLevel, formatLevel } from '../rooms/format.mjs';
import { newLevel } from './app/ops.mjs';

const TOOLS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the only folders under tools/ the app may load from
const SERVED = ['room-editor/app/', 'rooms/'];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
};
// what /files/ serves (it's open to the LAN, for the Roku): levels and images only
const FILE_TYPES = new Set(['.json', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

// Whether a request may save or play: from this computer, to a local host name (not a
// rebound one), and from the editor's own page if from a page at all (another site's
// page can post here too)
function fromEditor(req) {
  if (!LOOPBACK.has(req.socket.remoteAddress)) {
    return false;
  }
  const host = req.headers.host || '';
  const name = host.replace(/:\d+$/, '').toLowerCase();
  if (!LOCAL_NAMES.has(name)) {
    return false;
  }
  const origin = req.headers.origin;
  return origin === undefined || origin.toLowerCase() === `http://${host.toLowerCase()}`;
}

const ipv4 = (address) => {
  const parts = String(address).split('.').map(Number);
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0 : null;
};

// This computer's IPv4 address for URLs the Roku can reach: the one on the Roku's subnet when
// `roku` is an IPv4 address (a computer on two networks has one per network), else the first
// non-internal one
export function lanAddress(roku = null, interfaces = os.networkInterfaces()) {
  const entries = Object.values(interfaces).flatMap((list) => list || []).filter((e) => (e.family === 'IPv4' || e.family === 4) && !e.internal);
  const target = ipv4(roku);
  if (target !== null) {
    const same = entries.find((e) => {
      const mask = ipv4(e.netmask);
      return mask !== null && ((ipv4(e.address) & mask) >>> 0) === ((target & mask) >>> 0);
    });
    if (same) {
      return same.address;
    }
  }
  return entries.length ? entries[0].address : '127.0.0.1';
}

const inside = (dir, target) => target === dir || target.startsWith(dir + path.sep);

// The level's URL path under /files/ (each part encoded)
const filesPath = (root, file) => '/files/' + path.relative(root, file).split(path.sep).map(encodeURIComponent).join('/');

// options: file (the level, which may not exist yet), root (the folder served under /files/:
// default the current folder when the level is in it, else the level's folder; textures
// outside it don't load), roku (a Roku's address, or null), ecp (for tests: replaces the ECP
// request), host (the address in URLs for the Roku)
export function createEditorServer(options) {
  const file = path.resolve(options.file);
  const cwd = process.cwd();
  const root = path.resolve(options.root || (inside(cwd, file) ? cwd : path.dirname(file)));
  const state = { version: 0, port: 0 };
  const host = options.host || lanAddress(options.roku);
  const levelPath = filesPath(root, file);
  const levelUrl = () => `http://${host}:${state.port}${levelPath}`;
  const ecp = options.ecp || sendEcp;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const route = decodeURIComponent(url.pathname);
      const local = fromEditor(req);
      if (req.method === 'GET' && (route === '/' || route === '/index.html')) {
        return sendFile(res, path.join(TOOLS_DIR, 'room-editor/app/index.html'));
      }
      if (req.method === 'GET' && route.startsWith('/tools/')) {
        const rel = route.slice('/tools/'.length);
        const target = path.resolve(TOOLS_DIR, rel);
        const inside = SERVED.some((dir) => target.startsWith(path.join(TOOLS_DIR, dir)));
        return inside ? sendFile(res, target) : send(res, 404, 'not found');
      }
      if (route === '/api/level' && req.method === 'GET') {
        const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : formatLevel(newLevel());
        const body = { text, file: path.basename(file), levelPath, version: state.version, roku: !!options.roku, levelUrl: levelUrl() };
        if (local) {
          // for copies, so a paste into a level in another folder can move the texture paths;
          // the folder goes only to this computer's editor page, not the network
          body.levelDir = path.dirname(file);
        }
        return send(res, 200, JSON.stringify(body), TYPES['.json']);
      }
      if (route === '/api/level' && req.method === 'PUT') {
        if (!local) {
          return send(res, 403, 'saving is only allowed from this computer');
        }
        const body = await readBody(req);
        let data;
        try {
          data = parseLevel(body, path.basename(file));
        } catch (e) {
          return send(res, 400, e.message);
        }
        fs.writeFileSync(file, formatLevel(data));
        state.version++;
        return send(res, 200, JSON.stringify({ version: state.version }), TYPES['.json']);
      }
      if (route === '/api/images' && req.method === 'GET') {
        // names of files, so only for this computer's editor page
        return local ? send(res, 200, JSON.stringify(await listImages(root, path.dirname(file))), TYPES['.json']) : send(res, 403, 'only from this computer');
      }
      if (route === '/api/version' && req.method === 'GET') {
        return send(res, 200, String(state.version), 'text/plain');
      }
      if (route === '/api/play' && req.method === 'POST') {
        if (!local) {
          return send(res, 403, 'only from this computer');
        }
        if (!options.roku) {
          return send(res, 400, 'start the editor with --roku <address> to play on a Roku');
        }
        await ecp(options.roku, `/launch/dev?url=${encodeURIComponent(levelUrl())}`);
        return send(res, 200, JSON.stringify({ url: levelUrl() }), TYPES['.json']);
      }
      if (req.method === 'GET' && route.startsWith('/files/')) {
        const target = path.resolve(root, '.' + path.sep + route.slice('/files/'.length));
        const parts = path.relative(root, target).split(path.sep);
        const hidden = parts.some((part) => part.startsWith('.') || part === 'node_modules');
        if (!inside(root, target) || hidden || !FILE_TYPES.has(path.extname(target).toLowerCase())) {
          return send(res, 404, 'not found');
        }
        if (target === file && !fs.existsSync(file)) {
          return send(res, 200, formatLevel(newLevel()), TYPES['.json']);
        }
        return sendFile(res, target);
      }
      return send(res, 404, 'not found');
    } catch (e) {
      return send(res, 500, e.message);
    }
  });
  server.on('listening', () => {
    state.port = server.address().port;
  });
  return { server, state, levelUrl };
}

// The images /files/ serves, as paths relative to the level's folder with forward slashes, those
// nearest the level first: {images, more (whether the limits cut the list short)}
export async function listImages(root, levelDir, { maxImages = 500, maxFolders = 2000 } = {}) {
  const images = [];
  const seen = new Set();
  // the level's folder, then each folder over it up to the root, each with what's in it
  const queue = [];
  for (let dir = levelDir; inside(root, dir); dir = path.dirname(dir)) {
    queue.push(dir);
    if (dir === root) {
      break;
    }
  }
  for (const start of queue) {
    const folders = [start];
    while (folders.length) {
      const dir = folders.shift();
      if (seen.has(dir)) {
        continue;
      }
      if (images.length >= maxImages || seen.size >= maxFolders) {
        return { images, more: true };
      }
      let skipped = false;
      seen.add(dir);
      const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') {
          continue;
        }
        const full = path.join(dir, entry.name);
        const type = path.extname(entry.name).toLowerCase();
        if (entry.isDirectory()) {
          folders.push(full);
        } else if (entry.isFile() && type !== '.json' && FILE_TYPES.has(type)) {
          if (images.length < maxImages) {
            images.push(path.relative(levelDir, full).split(path.sep).join('/'));
          } else {
            skipped = true;
          }
        }
      }
      if (skipped) {
        return { images, more: true };
      }
    }
  }
  return { images, more: false };
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendFile(res, target) {
  fs.readFile(target, (err, bytes) => {
    if (err) {
      send(res, 404, 'not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(bytes);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendEcp(roku, command) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: roku, port: 8060, path: command, method: 'POST', timeout: 5000 }, (res) => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('timeout', () => req.destroy(new Error(`no answer from the Roku at ${roku}`)));
    req.on('error', reject);
    req.end();
  });
}

// Listens on the first free port from `port` up (ten tries)
export function listen(server, port) {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const attempt = (p) => {
      server.once('error', (e) => {
        if (e.code === 'EADDRINUSE' && ++tries < 10) {
          attempt(p + 1);
        } else {
          reject(e);
        }
      });
      server.listen(p, '0.0.0.0', () => resolve(server.address().port));
    };
    attempt(port);
  });
}
