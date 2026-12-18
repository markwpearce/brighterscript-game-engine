// Draws the glass textures:
// - src/textures/glass.webp: a pane of faintly blue glass (mostly see-through) with two
//   diagonal glints and a thin dark frame, for glazed openings (a room edge's glassTexture).
// - src/textures/glass_roof.webp: a roof pane for a ceiling (the habitat's atrium), clear but
//   for faint glints, in a broad frame. Ceiling spans overlap a row where they meet, so a
//   see-through tint would show stripes: its pixels are either clear or close to opaque.
//
//   node tools/make-glass-texture.js
'use strict';
const path = require('path');
const { writeWebp } = require('../../../scripts/webp.js');

const SIZE = 128;

function draw(pane, frame) {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const px = pane(x, y) ?? frame(x, y);
      rgba.set(px, i);
    }
  }
  return rgba;
}

// pane colour with glints along the diagonal, brighter at their middles
function glinted(x, y, base, glints) {
  let [r, g, b, a] = base;
  const d = x + y;
  for (const [centre, width, peak] of glints) {
    const off = Math.abs(d - centre);
    if (off < width) {
      const t = 1 - off / width;
      [r, g, b] = [230, 245, 255];
      a = Math.max(a, Math.round(base[3] + peak * t));
    }
  }
  return [r, g, b, a];
}

// the glazed opening's pane: pale blue, about a sixth opaque, a 3 px frame
const FRAME = 3;
const glass = draw(
  (x, y) => (x < FRAME || y < FRAME || x >= SIZE - FRAME || y >= SIZE - FRAME ? null : glinted(x, y, [170, 215, 255, 40], [[70, 9, 70], [96, 4, 55]])),
  () => [40, 48, 58, 230]
);

// the roof pane: clear, faint glints, a 6 px frame (tiles meet frame to frame: a 12 px beam)
// with a lit edge facing the glass
const BEAM = 6;
const roof = draw(
  (x, y) => {
    const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
    if (edge < BEAM) {
      return null;
    }
    const [r, g, b, a] = glinted(x, y, [0, 0, 0, 0], [[70, 4, 35], [92, 2, 35]]);
    return a > 0 ? [r, g, b, a] : [0, 0, 0, 0];
  },
  (x, y) => {
    const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
    return edge === BEAM - 1 ? [120, 136, 150, 255] : [52, 60, 70, 255];
  }
);

const out = path.join(__dirname, '..', 'src', 'textures');
Promise.all([
  writeWebp(glass, SIZE, SIZE, path.join(out, 'glass.webp'), { lossless: true }),
  writeWebp(roof, SIZE, SIZE, path.join(out, 'glass_roof.webp'), { lossless: true })
]).then(() => {
  console.log('wrote src/textures/glass.webp and glass_roof.webp');
});
