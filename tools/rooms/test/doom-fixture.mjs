// A two-room Doom-format test map, and writers for WAD files, classic map lumps and UDMF text,
// so tests build their WADs here rather than keeping binary fixtures.
//
// Sector 0: 256 x 256 map units, floor 0, ceiling 128, with a square pillar (a hole) in the
// middle. Sector 1: a room east of it, floor 16, sky ceiling, tag 7, joined to sector 0 by a
// two-sided line on x = 256 from y 64 to 192 (sector 0's side shows its lower texture, STEP6).

const vertices = [[0, 0], [0, 256], [256, 256], [256, 192], [256, 64], [256, 0], [96, 96], [160, 96], [160, 160], [96, 160], [384, 192], [384, 64]].map(([x, y]) => ({ x, y }));
const lines = [
  [0, 1, 0, -1], [1, 2, 1, -1], [2, 3, 2, -1], [3, 4, 3, 4], [4, 5, 5, -1], [5, 0, 6, -1],
  [6, 7, 7, -1], [7, 8, 8, -1], [8, 9, 9, -1], [9, 6, 10, -1],
  [3, 10, 11, -1], [10, 11, 12, -1], [11, 4, 13, -1]
];
const side = (sector, middle, lower = '-') => ({ sector, upper: '-', middle, lower });

export const TWO_ROOMS = {
  vertices,
  // one-sided lines are marked impassable, as editors do
  linedefs: lines.map(([v1, v2, front, back]) => ({ v1, v2, front, back, blocking: back < 0, special: 0, tag: 0 })),
  sidedefs: [
    side(0, 'STARTAN3'), side(0, 'STARTAN3'), side(0, 'STARTAN3'), side(0, '-', 'STEP6'), side(1, '-'),
    side(0, 'STARTAN3'), side(0, 'STARTAN3'),
    side(0, 'SUPPORT2'), side(0, 'SUPPORT2'), side(0, 'SUPPORT2'), side(0, 'SUPPORT2'),
    side(1, 'BROWN1'), side(1, 'BROWN1'), side(1, 'BROWN1')
  ],
  sectors: [
    { floor: 0, ceiling: 128, floorFlat: 'FLOOR4_8', ceilingFlat: 'CEIL3_5', light: 160, special: 0, tag: 0 },
    { floor: 16, ceiling: 112, floorFlat: 'FLAT5', ceilingFlat: 'F_SKY1', light: 255, special: 0, tag: 7 }
  ],
  things: [
    { x: 32, y: 32, height: 0, angle: 90, type: 1, multiplayerOnly: false },
    { x: 320, y: 128, height: 0, angle: 180, type: 3004, multiplayerOnly: false },
    { x: 200, y: 200, height: 0, angle: 0, type: 2014, multiplayerOnly: false },
    { x: 64, y: 200, height: 0, angle: 0, type: 5, multiplayerOnly: true }
  ]
};

const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

export function writeWad(lumps, magic = 'PWAD') {
  const dirAt = 12 + lumps.reduce((n, l) => n + l.data.length, 0);
  const bytes = new Uint8Array(dirAt + lumps.length * 16);
  const view = new DataView(bytes.buffer);
  bytes.set(ascii(magic), 0);
  view.setInt32(4, lumps.length, true);
  view.setInt32(8, dirAt, true);
  let at = 12;
  lumps.forEach((lump, i) => {
    bytes.set(lump.data, at);
    const entry = dirAt + i * 16;
    view.setInt32(entry, at, true);
    view.setInt32(entry + 4, lump.data.length, true);
    bytes.set(ascii(lump.name).subarray(0, 8), entry + 8);
    at += lump.data.length;
  });
  return bytes;
}

function pack(records, size, write) {
  const data = new Uint8Array(records.length * size);
  const view = new DataView(data.buffer);
  records.forEach((r, i) => write(view, i * size, r, data));
  return data;
}

const name8 = (data, at, s) => data.set(ascii(s).subarray(0, 8), at);
const empty = (name) => ({ name, data: new Uint8Array(0) });

export function classicMapLumps(name, map) {
  return [
    empty(name),
    { name: 'THINGS', data: pack(map.things, 10, (v, at, t) => {
      v.setInt16(at, t.x, true);
      v.setInt16(at + 2, t.y, true);
      v.setInt16(at + 4, t.angle, true);
      v.setUint16(at + 6, t.type, true);
      v.setUint16(at + 8, 7 | (t.multiplayerOnly ? 16 : 0), true);
    }) },
    { name: 'LINEDEFS', data: pack(map.linedefs, 14, (v, at, l) => {
      v.setUint16(at, l.v1, true);
      v.setUint16(at + 2, l.v2, true);
      v.setUint16(at + 4, (l.blocking ? 1 : 0) | (l.back >= 0 ? 4 : 0), true);
      v.setUint16(at + 6, l.special, true);
      v.setUint16(at + 8, l.tag, true);
      v.setUint16(at + 10, l.front, true);
      v.setUint16(at + 12, l.back < 0 ? 0xffff : l.back, true);
    }) },
    { name: 'SIDEDEFS', data: pack(map.sidedefs, 30, (v, at, s, data) => {
      name8(data, at + 4, s.upper);
      name8(data, at + 12, s.lower);
      name8(data, at + 20, s.middle);
      v.setUint16(at + 28, s.sector, true);
    }) },
    { name: 'VERTEXES', data: pack(map.vertices, 4, (v, at, p) => {
      v.setInt16(at, p.x, true);
      v.setInt16(at + 2, p.y, true);
    }) },
    empty('SEGS'), empty('SSECTORS'), empty('NODES'),
    { name: 'SECTORS', data: pack(map.sectors, 26, (v, at, s, data) => {
      v.setInt16(at, s.floor, true);
      v.setInt16(at + 2, s.ceiling, true);
      name8(data, at + 4, s.floorFlat);
      name8(data, at + 12, s.ceilingFlat);
      v.setInt16(at + 20, s.light, true);
      v.setUint16(at + 22, s.special, true);
      v.setUint16(at + 24, s.tag, true);
    }) },
    empty('REJECT'), empty('BLOCKMAP')
  ];
}

export function udmfText(map) {
  const block = (kind, fields) => {
    const lines = Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => `${k} = ${typeof v === 'string' ? JSON.stringify(v) : v};`);
    return `${kind}\n{\n${lines.join('\n')}\n}\n`;
  };
  const texture = (t) => (t === '-' ? undefined : t);
  return [
    'namespace = "doom";\n',
    ...map.vertices.map((v) => block('vertex', { x: v.x, y: v.y })),
    ...map.linedefs.map((l) => block('linedef', { v1: l.v1, v2: l.v2, sidefront: l.front, sideback: l.back >= 0 ? l.back : undefined, blocking: l.blocking || undefined, twosided: l.back >= 0 || undefined, special: l.special || undefined, id: l.tag || undefined })),
    ...map.sidedefs.map((s) => block('sidedef', { sector: s.sector, textureupper: texture(s.upper), texturemiddle: texture(s.middle), texturelower: texture(s.lower) })),
    ...map.sectors.map((s) => block('sector', { heightfloor: s.floor, heightceiling: s.ceiling, texturefloor: s.floorFlat, textureceiling: s.ceilingFlat, lightlevel: s.light, special: s.special || undefined, id: s.tag || undefined })),
    ...map.things.map((t) => block('thing', { x: t.x, y: t.y, height: t.height || undefined, angle: t.angle, type: t.type, skill1: true, skill2: true, skill3: true, skill4: true, skill5: true, single: t.multiplayerOnly ? undefined : true, coop: true, dm: true }))
  ].join('\n');
}

export function udmfMapLumps(name, map) {
  return [empty(name), { name: 'TEXTMAP', data: ascii(udmfText(map)) }, empty('ENDMAP')];
}
