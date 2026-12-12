// Reads Doom-format WAD files: the lump directory, the maps in it, and a map's vertices,
// linedefs, sidedefs, sectors and things, from UDMF (TEXTMAP) or classic binary lumps, into one
// normalized shape (map units, y up). Hexen-format binary maps aren't read: save them as UDMF.
// No Node APIs: takes a Uint8Array.

const latin1 = new TextDecoder('latin1');
const CLASSIC_LUMPS = ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SEGS', 'SSECTORS', 'NODES', 'SECTORS', 'REJECT', 'BLOCKMAP', 'BEHAVIOR', 'SCRIPTS'];
const NONE = 0xffff;

// An 8-byte name, up to its first NUL, upper case.
function name8(bytes, at) {
  const raw = bytes.subarray(at, at + 8);
  const end = raw.indexOf(0);
  return latin1.decode(end < 0 ? raw : raw.subarray(0, end)).toUpperCase();
}

export function readWad(bytes) {
  const magic = bytes.length >= 12 ? latin1.decode(bytes.subarray(0, 4)) : '';
  if (magic !== 'IWAD' && magic !== 'PWAD') {
    throw new Error("isn't a WAD file");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getInt32(4, true);
  const dirAt = view.getInt32(8, true);
  if (count < 0 || dirAt < 0 || dirAt + count * 16 > bytes.length) {
    throw new Error("the WAD's directory is outside the file");
  }
  const lumps = [];
  for (let i = 0; i < count; i++) {
    const entry = dirAt + i * 16;
    const at = view.getInt32(entry, true);
    const size = view.getInt32(entry + 4, true);
    const name = name8(bytes, entry + 8);
    if (at < 0 || size < 0 || at + size > bytes.length) {
      throw new Error(`lump ${name} is outside the file`);
    }
    lumps.push({ name, data: bytes.subarray(at, at + size) });
  }
  const maps = lumps.filter((l, i) => i + 1 < lumps.length && ['THINGS', 'TEXTMAP'].includes(lumps[i + 1].name)).map((l) => l.name);
  return { lumps, maps };
}

export function readMap(wad, name) {
  const wanted = name.toUpperCase();
  const at = wad.lumps.findIndex((l, i) => l.name === wanted && i + 1 < wad.lumps.length && ['THINGS', 'TEXTMAP'].includes(wad.lumps[i + 1].name));
  if (at < 0) {
    throw new Error(`there's no map ${name} (maps: ${wad.maps.join(', ') || 'none'})`);
  }
  if (wad.lumps[at + 1].name === 'TEXTMAP') {
    return parseUdmf(latin1.decode(wad.lumps[at + 1].data));
  }
  const found = {};
  for (let i = at + 1; i < wad.lumps.length && CLASSIC_LUMPS.includes(wad.lumps[i].name); i++) {
    found[wad.lumps[i].name] = wad.lumps[i].data;
  }
  if (found.BEHAVIOR) {
    throw new Error(`${wanted} is a Hexen-format map: save it as UDMF`);
  }
  for (const lump of ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SECTORS']) {
    if (!found[lump]) {
      throw new Error(`${wanted} has no ${lump} lump`);
    }
  }
  const records = (lump, size, read) => {
    const data = found[lump];
    if (data.length % size !== 0) {
      throw new Error(`${wanted}'s ${lump} isn't a whole number of ${size}-byte records`);
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out = [];
    for (let i = 0; i < data.length; i += size) {
      out.push(read(view, i, data));
    }
    return out;
  };
  return {
    vertices: records('VERTEXES', 4, (v, i) => ({ x: v.getInt16(i, true), y: v.getInt16(i + 2, true) })),
    linedefs: records('LINEDEFS', 14, (v, i) => {
      const side = (offset) => {
        const s = v.getUint16(i + offset, true);
        return s === NONE ? -1 : s;
      };
      return { v1: v.getUint16(i, true), v2: v.getUint16(i + 2, true), front: side(10), back: side(12), blocking: (v.getUint16(i + 4, true) & 1) !== 0, special: v.getUint16(i + 6, true), tag: v.getUint16(i + 8, true) };
    }),
    sidedefs: records('SIDEDEFS', 30, (v, i, d) => ({ sector: v.getUint16(i + 28, true), upper: name8(d, i + 4), middle: name8(d, i + 20), lower: name8(d, i + 12) })),
    sectors: records('SECTORS', 26, (v, i, d) => ({ floor: v.getInt16(i, true), ceiling: v.getInt16(i + 2, true), floorFlat: name8(d, i + 4), ceilingFlat: name8(d, i + 12), light: v.getInt16(i + 20, true), special: v.getUint16(i + 22, true), tag: v.getUint16(i + 24, true) })),
    things: records('THINGS', 10, (v, i) => ({ x: v.getInt16(i, true), y: v.getInt16(i + 2, true), height: 0, angle: v.getInt16(i + 4, true), type: v.getUint16(i + 6, true), multiplayerOnly: (v.getUint16(i + 8, true) & 16) !== 0 }))
  };
}

const TOKEN = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"((?:[^"\\]|\\.)*)"|([+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))|([A-Za-z_][A-Za-z0-9_]*)|([{}=;])/y;

function toNumber(text) {
  const negative = text[0] === '-';
  const body = text.replace(/^[+-]/, '');
  const n = /^0x/i.test(body) ? parseInt(body, 16) : Number(body);
  return negative ? -n : n;
}

function tokenize(text) {
  const tokens = [];
  let line = 1;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) {
      throw new Error(`TEXTMAP line ${line}: unexpected ${JSON.stringify(text[at])}`);
    }
    if (m[1] !== undefined) {
      tokens.push({ kind: 'string', value: m[1].replace(/\\(.)/g, '$1'), line });
    } else if (m[2] !== undefined) {
      tokens.push({ kind: 'number', value: toNumber(m[2]), line });
    } else if (m[3] !== undefined) {
      tokens.push({ kind: 'name', value: m[3], line });
    } else if (m[4] !== undefined) {
      tokens.push({ kind: 'punct', value: m[4], line });
    }
    line += (m[0].match(/\n/g) || []).length;
  }
  return tokens;
}

export function parseUdmf(text) {
  const tokens = tokenize(text);
  const blocks = { vertex: [], linedef: [], sidedef: [], sector: [], thing: [] };
  let i = 0;
  const lineOf = (t) => (t ? t.line : tokens.length ? tokens[tokens.length - 1].line : 1);
  const isPunct = (t, value) => t && t.kind === 'punct' && t.value === value;
  const expect = (value) => {
    const t = tokens[i++];
    if (!isPunct(t, value)) {
      throw new Error(`TEXTMAP line ${lineOf(t)}: expected ${value}`);
    }
  };
  const value = () => {
    const t = tokens[i++];
    if (!t || t.kind === 'punct') {
      throw new Error(`TEXTMAP line ${lineOf(t)}: expected a value`);
    }
    if (t.kind === 'name') {
      const lower = t.value.toLowerCase();
      return lower === 'true' ? true : lower === 'false' ? false : t.value;
    }
    return t.value;
  };
  while (i < tokens.length) {
    const name = tokens[i++];
    if (name.kind !== 'name') {
      throw new Error(`TEXTMAP line ${name.line}: expected a name`);
    }
    if (isPunct(tokens[i], '=')) {
      i++;
      value();
      expect(';');
      continue;
    }
    expect('{');
    const fields = {};
    while (i < tokens.length && !isPunct(tokens[i], '}')) {
      const key = tokens[i++];
      if (key.kind !== 'name') {
        throw new Error(`TEXTMAP line ${key.line}: expected a name`);
      }
      expect('=');
      fields[key.value.toLowerCase()] = value();
      expect(';');
    }
    expect('}');
    const list = blocks[name.value.toLowerCase()];
    if (list) {
      list.push(fields);
    }
  }
  const need = (kind, index, o, field) => {
    if (o[field] === undefined) {
      throw new Error(`TEXTMAP: ${kind} ${index} has no ${field}`);
    }
    return o[field];
  };
  return {
    vertices: blocks.vertex.map((v, n) => ({ x: need('vertex', n, v, 'x'), y: need('vertex', n, v, 'y') })),
    linedefs: blocks.linedef.map((l, n) => ({ v1: need('linedef', n, l, 'v1'), v2: need('linedef', n, l, 'v2'), front: need('linedef', n, l, 'sidefront'), back: l.sideback ?? -1, blocking: l.blocking === true, special: l.special ?? 0, tag: l.id > 0 ? l.id : 0 })),
    sidedefs: blocks.sidedef.map((s, n) => ({ sector: need('sidedef', n, s, 'sector'), upper: s.textureupper ?? '-', middle: s.texturemiddle ?? '-', lower: s.texturelower ?? '-' })),
    sectors: blocks.sector.map((s, n) => ({ floor: s.heightfloor ?? 0, ceiling: s.heightceiling ?? 0, floorFlat: need('sector', n, s, 'texturefloor'), ceilingFlat: need('sector', n, s, 'textureceiling'), light: s.lightlevel ?? 160, special: s.special ?? 0, tag: s.id > 0 ? s.id : 0 })),
    things: blocks.thing.map((t, n) => ({ x: need('thing', n, t, 'x'), y: need('thing', n, t, 'y'), height: t.height ?? 0, angle: t.angle ?? 0, type: need('thing', n, t, 'type'), multiplayerOnly: t.single !== true && (t.coop === true || t.dm === true) }))
  };
}
