// Draws src/textures/glass.webp: a pane of faintly blue glass (mostly see-through) with two
// diagonal glints and a thin dark frame, for glazed openings (a room edge's glassTexture).
//
//   node tools/make-glass-texture.js
'use strict';
const path = require('path');
const { writeWebp } = require('../../../scripts/webp.js');

const SIZE = 128;
const FRAME = 3;
const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4;
    // the glass: pale blue, about a sixth opaque
    let [r, g, b, a] = [170, 215, 255, 40];
    // two glints along the diagonal, brighter at their middles
    const d = x + y;
    for (const [centre, width, peak] of [[70, 9, 70], [96, 4, 55]]) {
      const off = Math.abs(d - centre);
      if (off < width) {
        const t = 1 - off / width;
        r = 230;
        g = 245;
        b = 255;
        a = Math.max(a, Math.round(40 + peak * t));
      }
    }
    // the frame round each pane (tiles repeat, so panes meet frame to frame)
    if (x < FRAME || y < FRAME || x >= SIZE - FRAME || y >= SIZE - FRAME) {
      [r, g, b, a] = [40, 48, 58, 230];
    }
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = a;
  }
}

writeWebp(rgba, SIZE, SIZE, path.join(__dirname, '..', 'src', 'textures', 'glass.webp'), { lossless: true }).then(() => {
  console.log('wrote src/textures/glass.webp');
});
