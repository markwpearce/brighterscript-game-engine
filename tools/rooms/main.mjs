// bge-rooms: builds and checks room level files (*.rooms.json). See docs/room-levels.md.

import fs from 'node:fs';
import path from 'node:path';
import { buildFromScript } from './build.mjs';
import { parseLevel, formatLevel } from './format.mjs';
import { validateLevel, isObject } from './validate.mjs';
import { buildFromShapes } from './shapes.mjs';
import { importTiled } from './import-tiled.mjs';
import { readWad, readMap } from './wad.mjs';
import { importDoom } from './import-doom.mjs';

const USAGE = [
  'Usage:',
  '  bge-rooms build <level.js|level.mjs|map.tmj|maps.wad> -o <out.rooms.json> [--map <name>] [--mapping <file.doom.json>]',
  '  bge-rooms check <file.rooms.json>...',
  '  bge-rooms edit <file.rooms.json | level.js | map.tmj | maps.wad> [-o <out.rooms.json>] [--port <n>] [--roku <address>] [--map <name>] [--mapping <file>]'
].join('\n');

const SCRIPT_TYPES = ['.js', '.mjs', '.cjs'];
const VALUE_FLAGS = ['-o', '--map', '--mapping', '--port', '--roku'];

// The flags with their values and the other arguments, or null for an unknown flag or a flag
// missing its value.
function parseArgs(args) {
  const flags = {};
  const inputs = [];
  for (let i = 0; i < args.length; i++) {
    if (VALUE_FLAGS.includes(args[i])) {
      if (i + 1 >= args.length) {
        return null;
      }
      flags[args[i]] = args[++i];
    } else if (args[i].startsWith('-')) {
      return null;
    } else {
      inputs.push(args[i]);
    }
  }
  return { flags, inputs };
}

function parseJsonText(text) {
  try {
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) {
    throw new Error(`isn't valid JSON (${e.message})`);
  }
}

// <MAP>.doom.json (as given, lower or upper case), then <wad name>.doom.json, next to the WAD.
function findMapping(wadFile, mapName) {
  const dir = path.dirname(wadFile);
  const names = [mapName, mapName.toLowerCase(), mapName.toUpperCase(), path.basename(wadFile, path.extname(wadFile))];
  return names.map((n) => path.join(dir, `${n}.doom.json`)).find((f) => fs.existsSync(f)) ?? null;
}

function importWad(input, flags, texturePathFrom) {
  const notes = [];
  const wad = readWad(new Uint8Array(fs.readFileSync(input)));
  const name = flags['--map'] ?? (wad.maps.length === 1 ? wad.maps[0] : null);
  if (!name) {
    throw new Error(wad.maps.length ? `has maps ${wad.maps.join(', ')}: pick one with --map` : 'has no maps');
  }
  const map = readMap(wad, name);
  const mappingFile = flags['--mapping'] ?? findMapping(input, name);
  let mapping = {};
  if (mappingFile) {
    if (!fs.existsSync(mappingFile)) {
      throw new Error(`mapping ${mappingFile} doesn't exist`);
    }
    try {
      mapping = parseJsonText(fs.readFileSync(mappingFile, 'utf8'));
      if (!isObject(mapping)) {
        throw new Error("isn't a JSON object");
      }
    } catch (e) {
      throw new Error(`mapping ${mappingFile}: ${e.message}`);
    }
  } else {
    notes.push(`no mapping file (${name.toUpperCase()}.doom.json next to the WAD, or --mapping): no textures or objects`);
  }
  const { level, warnings } = importDoom(map, mapping, { texturePath: texturePathFrom(path.dirname(mappingFile || input)) });
  return { level, warnings: [...notes, ...warnings] };
}

export async function main(argv, io = console) {
  const [command, ...rest] = argv;
  if (command === 'build') {
    return build(rest, io);
  }
  if (command === 'check') {
    return check(rest, io);
  }
  if (command === 'edit') {
    return edit(rest, io);
  }
  io.error(USAGE);
  return command === undefined || command === '--help' || command === '-h' ? 0 : 2;
}

async function build(args, io) {
  const parsed = parseArgs(args);
  if (!parsed || parsed.inputs.length !== 1 || !parsed.flags['-o'] || parsed.flags['--port'] !== undefined || parsed.flags['--roku'] !== undefined) {
    io.error(USAGE);
    return 2;
  }
  return importLevel(parsed.inputs[0], parsed.flags['-o'], parsed.flags, io);
}

// Builds `input` (a level script, Tiled map or WAD) into `output`. 0 when written.
async function importLevel(input, output, flags, io) {
  const ext = path.extname(input).toLowerCase();
  if (ext !== '.wad' && (flags['--map'] !== undefined || flags['--mapping'] !== undefined)) {
    io.error(`${input}: --map and --mapping are for WAD files`);
    return 2;
  }
  if (!SCRIPT_TYPES.includes(ext) && ext !== '.tmj' && ext !== '.wad') {
    io.error(`${input}: build takes a level script (${SCRIPT_TYPES.join(', ')}), a Tiled map (.tmj) or a WAD (.wad)`);
    return 2;
  }
  // a texture path relative to fromDir, made relative to the output's folder (paths with a
  // scheme, pkg:/ or https:, or a drive, and absolute ones, are left as given)
  const texturePathFrom = (fromDir) => (p) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('/')) {
      return p;
    }
    return path.relative(path.dirname(path.resolve(output)), path.resolve(fromDir, p)).split(path.sep).join('/');
  };
  try {
    let result;
    const notes = [];
    if (SCRIPT_TYPES.includes(ext)) {
      result = await buildFromScript(input);
    } else {
      const imported = ext === '.tmj'
        ? importTiled(parseJsonText(fs.readFileSync(input, 'utf8')), { texturePath: texturePathFrom(path.dirname(input)) })
        : importWad(input, flags, texturePathFrom);
      notes.push(...imported.warnings);
      result = buildFromShapes(imported.level);
    }
    for (const warning of [...notes, ...result.warnings]) {
      io.warn(`${input}: ${warning}`);
    }
    const { data } = result;
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, formatLevel(data));
    io.log(`${input}: ${data.rooms.length} rooms, ${(data.objects || []).length} objects -> ${output}`);
    return 0;
  } catch (e) {
    io.error(`${input}: ${e.message}`);
    return 1;
  }
}

const isRoomsFile = (file) => file.toLowerCase().endsWith('.rooms.json');

// Opens a level in the editor: a .rooms.json (new if missing), or anything build reads, built
// to -o (default beside it) first.
async function edit(args, io) {
  const parsed = parseArgs(args);
  if (!parsed || parsed.inputs.length !== 1) {
    io.error(USAGE);
    return 2;
  }
  const { flags } = parsed;
  const input = parsed.inputs[0];
  let file = input;
  if (!isRoomsFile(input)) {
    file = flags['-o'] ?? path.join(path.dirname(input), path.basename(input, path.extname(input)) + '.rooms.json');
    if (fs.existsSync(file)) {
      io.error(`${file} already exists: open it with bge-rooms edit ${file}, or give another -o`);
      return 1;
    }
    const built = await importLevel(input, file, flags, io);
    if (built !== 0) {
      return built;
    }
  } else if (flags['-o'] !== undefined || flags['--map'] !== undefined || flags['--mapping'] !== undefined) {
    io.error(`${input}: -o, --map and --mapping are for importing a script, Tiled map or WAD`);
    return 2;
  }
  const port = flags['--port'] !== undefined ? Number(flags['--port']) : 8090;
  if (!Number.isInteger(port) || port <= 0) {
    io.error(`--port must be a port number`);
    return 2;
  }
  const { createEditorServer, listen } = await import('../room-editor/server.mjs');
  const { server, levelUrl } = createEditorServer({ file, roku: flags['--roku'] ?? null });
  const used = await listen(server, port);
  io.log(`Editing ${file}${fs.existsSync(file) ? '' : ' (new: written on the first save)'}`);
  io.log(`  open  http://localhost:${used}/`);
  io.log(`  Roku  npm run run-example -- roomViewer url=${levelUrl()}`);
  io.log('Ctrl+C to stop.');
  // runs until stopped
  return new Promise(() => {});
}

// The parsed file, or the engine's BGE.RoomLevels.fromFile message for a file that isn't
// there, is empty, or isn't a JSON object.
function readLevelFile(file) {
  const text = fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? fs.readFileSync(file, 'utf8') : '';
  if (text === '') {
    return { problem: `${file}: is missing or empty` };
  }
  let data;
  try {
    data = parseLevel(text, file);
  } catch (e) {
    data = undefined;
  }
  return isObject(data) ? { data } : { problem: `${file}: isn't a JSON object` };
}

function check(files, io) {
  if (files.length === 0) {
    io.error(USAGE);
    return 2;
  }
  let failed = 0;
  for (const file of files) {
    const { data, problem } = readLevelFile(file);
    const result = problem ? { errors: [], warnings: [] } : validateLevel(data);
    const lines = problem ? [problem] : result.errors.map((error) => `${file}: ${error}`);
    if (lines.length) {
      failed++;
      lines.forEach((line) => io.error(line));
    } else {
      result.warnings.forEach((warning) => io.warn(`${file}: ${warning}`));
      io.log(`${file}: ok`);
    }
  }
  return failed ? 1 : 0;
}
