// bge-rooms: builds and checks room level files (*.rooms.json). See docs/room-levels.md.

import fs from 'node:fs';
import path from 'node:path';
import { buildFromScript } from './build.mjs';
import { parseLevel, formatLevel } from './format.mjs';
import { validateLevel } from './validate.mjs';

const USAGE = [
  'Usage:',
  '  bge-rooms build <level.js|level.mjs> -o <out.rooms.json>',
  '  bge-rooms check <file.rooms.json>...'
].join('\n');

const SCRIPT_TYPES = ['.js', '.mjs', '.cjs'];

export async function main(argv, io = console) {
  const [command, ...rest] = argv;
  if (command === 'build') {
    return build(rest, io);
  }
  if (command === 'check') {
    return check(rest, io);
  }
  io.error(USAGE);
  return command === undefined || command === '--help' || command === '-h' ? 0 : 2;
}

async function build(args, io) {
  const o = args.indexOf('-o');
  const output = o >= 0 ? args[o + 1] : undefined;
  const inputs = args.filter((_, i) => i !== o && i !== o + 1);
  if (inputs.length !== 1 || !output) {
    io.error(USAGE);
    return 2;
  }
  const input = inputs[0];
  if (!SCRIPT_TYPES.includes(path.extname(input).toLowerCase())) {
    io.error(`${input}: build takes a level script (${SCRIPT_TYPES.join(', ')})`);
    return 2;
  }
  try {
    const { data, warnings } = await buildFromScript(input);
    for (const warning of warnings) {
      io.warn(`${input}: ${warning}`);
    }
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, formatLevel(data));
    io.log(`${input}: ${data.rooms.length} rooms, ${(data.objects || []).length} objects -> ${output}`);
    return 0;
  } catch (e) {
    io.error(`${input}: ${e.message}`);
    return 1;
  }
}

function check(files, io) {
  if (files.length === 0) {
    io.error(USAGE);
    return 2;
  }
  let failed = 0;
  for (const file of files) {
    let lines;
    try {
      const { errors } = validateLevel(parseLevel(fs.readFileSync(file, 'utf8'), file));
      lines = errors.map((error) => `${file}: ${error}`);
    } catch (e) {
      // parseLevel's message already starts with the file name
      lines = [e.message];
    }
    if (lines.length) {
      failed++;
      lines.forEach((line) => io.error(line));
    } else {
      io.log(`${file}: ok`);
    }
  }
  return failed ? 1 : 0;
}
