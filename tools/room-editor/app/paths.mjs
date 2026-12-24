// Texture paths: a level's texture paths are relative to the level file, so a paste into a level
// in another folder moves them. Plain string work (no node:path), so the page and Node alike run
// it, and folders may be POSIX or Windows ones (C:\levels, \\server\share\levels).

// pkg:/, http://, tmp:/ and C:\ alike
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// Whether a texture path is relative to the level (not a package path, URL or absolute path)
export function isLevelRelative(file) {
  return typeof file === 'string' && file !== '' && !SCHEME.test(file) && !/^[\\/]/.test(file);
}

// `..` above the start stays when `keepUp` (a relative path), else it's dropped (at a root)
function resolveParts(parts, keepUp) {
  const out = [];
  for (const part of parts) {
    if (part === '' || part === '.') {
      continue;
    }
    if (part !== '..') {
      out.push(part);
    } else if (out.length && out[out.length - 1] !== '..') {
      out.pop();
    } else if (keepUp) {
      out.push('..');
    }
  }
  return out;
}

// An absolute folder as {root, parts, windows}, or null when it isn't absolute
function splitDir(dir) {
  const s = String(dir).replace(/\\/g, '/');
  let root;
  let rest;
  const drive = /^([a-z]):(\/|$)/i.exec(s);
  const share = /^\/\/[^/]+\/[^/]+/.exec(s);
  if (drive) {
    root = `${drive[1].toLowerCase()}:/`;
    rest = s.slice(drive[0].length);
  } else if (share) {
    root = `${share[0].toLowerCase()}/`;
    rest = s.slice(share[0].length);
  } else if (s.startsWith('/')) {
    root = '/';
    rest = s.slice(1);
  } else {
    return null;
  }
  const windows = root !== '/';
  // Windows folder names ignore case
  const parts = resolveParts(rest.split('/'), false);
  return { root, parts, windows, key: root + (windows ? parts.map((p) => p.toLowerCase()) : parts).join('/') };
}

// A texture path that was relative to the level file in `fromDir`, made relative to one in
// `toDir` (both absolute folders), with forward slashes. Unchanged when it isn't relative, a
// folder is missing, they're the same folder, or they're on different drives.
export function rebaseTexturePath(file, fromDir, toDir) {
  if (!isLevelRelative(file) || !fromDir || !toDir) {
    return file;
  }
  const from = splitDir(fromDir);
  const to = splitDir(toDir);
  if (!from || !to || from.root !== to.root || from.key === to.key) {
    return file;
  }
  const same = (a, b) => (from.windows ? a.toLowerCase() === b.toLowerCase() : a === b);
  const target = resolveParts(from.parts.concat(file.replace(/\\/g, '/').split('/')), false);
  let common = 0;
  // the file's own name never counts as a shared folder
  while (common < to.parts.length && common < target.length - 1 && same(to.parts[common], target[common])) {
    common++;
  }
  return '../'.repeat(to.parts.length - common) + target.slice(common).join('/');
}

// Whether two texture paths of the same level name the same file ("./a.png" and "a.png")
export function sameTexturePath(a, b) {
  if (a === b) {
    return true;
  }
  if (!isLevelRelative(a) || !isLevelRelative(b)) {
    return false;
  }
  const norm = (p) => resolveParts(p.replace(/\\/g, '/').split('/'), true).join('/');
  return norm(a) === norm(b);
}

// The URL to load a level's texture from in the editor, or null when it has none (a pkg:/ path, a
// name the level hasn't). Names ignore case, as the loader's do.
export function textureUrl(data, name, levelUrl) {
  const key = textureKey(data, name);
  return key === undefined ? null : pathUrl(data.textures[key], levelUrl);
}

// The level's own key for a texture name (names ignore case), or undefined when it has none
export function textureKey(data, name) {
  const textures = data?.textures;
  if (typeof name !== 'string' || !name || !textures || typeof textures !== 'object') {
    return undefined;
  }
  const key = Object.hasOwn(textures, name) ? name : Object.keys(textures).find((n) => n.toLowerCase() === name.toLowerCase());
  return typeof textures[key] === 'string' ? key : undefined;
}

export function pathUrl(path, levelUrl) {
  if (/^https?:/i.test(path)) {
    return path;
  }
  if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) {
    return null;
  }
  try {
    return new URL(path, levelUrl).href;
  } catch (e) {
    return null;
  }
}

// A name for an image's texture: "textures/Old Brick.png" -> "Old Brick", or "Old Brick 2" when
// the level has one (ignoring case)
export function textureNameFor(path, names) {
  const base = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '') || 'texture';
  const taken = new Set(names.map((n) => n.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) {
    name = `${base} ${n}`;
  }
  return name;
}
