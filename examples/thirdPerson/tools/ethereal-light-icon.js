#!/usr/bin/env node
// Draws art/items/ethereal_light.png, the Ethereal Light's icon source (Father Edmund's blessing): a
// pale wisp of cool light on black, 128 x 128. tools/item-icons.py scales it into item_icons.png.
//
// Usage: node tools/ethereal-light-icon.js [out]   (from examples/thirdPerson)

const path = require('path');
const sharp = require('sharp');

const OUT = process.argv[2] || path.join(__dirname, '..', 'art', 'items', 'ethereal_light.png');
const SIZE = 128;
const CENTER_X = 64;
const CENTER_Y = 70;

// Same hue as the knight's light (KnightLight in src/source/Entities/Knight.bs), whiter at the core
const CORE = [240, 248, 255];
const HALO = [120, 170, 255];

// Repeatable motes drifting up round the wisp: x, y, radius, brightness
const MOTES = [
  [38, 44, 2.2, 0.8], [91, 38, 1.8, 0.7], [30, 86, 1.6, 0.55], [99, 80, 2.0, 0.65],
  [52, 20, 1.5, 0.6], [80, 104, 1.4, 0.45], [104, 58, 1.3, 0.5], [24, 62, 1.2, 0.4]
];

function main() {
  const rgb = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = x + 0.5 - CENTER_X;
      let dy = y + 0.5 - CENTER_Y;
      // a teardrop: drawn out upward like a candle's flame
      if (dy < 0) {
        dy *= 0.62 + 0.38 * Math.min(1, Math.abs(dx) / 18);
      }
      const r = Math.sqrt(dx * dx + dy * dy);
      const core = Math.exp(-(r * r) / (2 * 13 * 13));
      const halo = 0.95 * Math.exp(-r / 24);
      // a faint four-point glint across the core
      const glint = 0.35 * (Math.exp(-Math.abs(dx) / 1.6) + Math.exp(-Math.abs(y + 0.5 - CENTER_Y) / 1.6)) * Math.exp(-r / 40);
      let motes = 0;
      for (const [mx, my, mr, mb] of MOTES) {
        const d = Math.hypot(x + 0.5 - mx, y + 0.5 - my);
        motes += mb * Math.exp(-(d * d) / (2 * mr * mr));
      }
      const haloAmount = Math.min(1, halo + glint + motes);
      const coreAmount = Math.min(1, core);
      const i = (y * SIZE + x) * 3;
      for (let c = 0; c < 3; c++) {
        const value = HALO[c] * haloAmount * (1 - coreAmount) + CORE[c] * coreAmount;
        rgb[i + c] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  return sharp(rgb, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png().toFile(OUT);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
