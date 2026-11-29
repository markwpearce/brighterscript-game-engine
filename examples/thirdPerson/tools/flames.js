#!/usr/bin/env node
// Builds src/sprites/flames.webp from tauran's CC0 "Animated flame texture" (art/flame.png, a 12x6
// grid of 72 frames): every third frame, cropped to the box the flame fills in any frame, scaled
// down, one row per FlameKind. Each row is gradient-mapped by brightness from the kind's end colour
// (dim) to its start colour (bright), so Torch.bs needs one image and no tinting at load (#789).
//
// Usage: node tools/flames.js [in] [out]   (from examples/thirdPerson)

const path = require('path');
const sharp = require('sharp');
const { readRgba, writeWebp } = require('../../../scripts/webp.js');

const IN = process.argv[2] || path.join(__dirname, '..', 'art', 'flame.png');
const OUT = process.argv[3] || path.join(__dirname, '..', 'src', 'sprites', 'flames.webp');

const SOURCE_COLS = 12;
const SOURCE_ROWS = 6;
const FRAME_STEP = 3;
const SCALE = 0.8;
// Brighter than the source's soft alpha, so it reads as fire against the night, not smoke
const ALPHA_GAIN = 1.25;
const ALPHA_THRESHOLD = 8;
// Above 1 keeps the start colour for the hottest part, so the body shows the gradient
const GAMMA = 1.8;

// Same order and colours as FlameKind / FlameStyle in src/source/Entities/Torch.bs
const KINDS = [
  { kind: 'fire', start: 0xFFE89A, end: 0xC02808 },
  { kind: 'spirit', start: 0xE0F4FF, end: 0x2050FF },
  { kind: 'grave', start: 0xE8FFD0, end: 0x208040 },
  { kind: 'ember', start: 0xFF7A30, end: 0x5A0C04 }
];

function cellRect(index, width, height) {
  const col = index % SOURCE_COLS;
  const row = Math.floor(index / SOURCE_COLS);
  const x0 = Math.round(col * width / SOURCE_COLS);
  const y0 = Math.round(row * height / SOURCE_ROWS);
  return {
    x0,
    y0,
    x1: Math.round((col + 1) * width / SOURCE_COLS),
    y1: Math.round((row + 1) * height / SOURCE_ROWS)
  };
}

function channel(rgb, shift) {
  return (rgb >> shift) & 0xFF;
}

async function main() {
  const { data, width, height } = await readRgba(IN);
  const frameCount = SOURCE_COLS * SOURCE_ROWS;
  const pixel = (x, y) => (y * width + x) * 4;

  // The box (relative to a cell) the flame fills in any frame, and its brightness range
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let minLum = 255;
  let maxLum = 0;
  for (let i = 0; i < frameCount; i++) {
    const cell = cellRect(i, width, height);
    for (let y = cell.y0; y < cell.y1; y++) {
      for (let x = cell.x0; x < cell.x1; x++) {
        const p = pixel(x, y);
        if (data[p + 3] > ALPHA_THRESHOLD) {
          minX = Math.min(minX, x - cell.x0);
          maxX = Math.max(maxX, x - cell.x0);
          minY = Math.min(minY, y - cell.y0);
          maxY = Math.max(maxY, y - cell.y0);
          const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
          minLum = Math.min(minLum, lum);
          maxLum = Math.max(maxLum, lum);
        }
      }
    }
  }
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const frames = [];
  for (let i = 0; i < frameCount; i += FRAME_STEP) {
    frames.push(i);
  }

  // Cropped frames side by side at full size: brightness in RGB, alpha in A
  const stripW = cropW * frames.length;
  const strip = Buffer.alloc(stripW * cropH * 4);
  frames.forEach((frame, f) => {
    const cell = cellRect(frame, width, height);
    for (let y = 0; y < cropH; y++) {
      for (let x = 0; x < cropW; x++) {
        const p = pixel(cell.x0 + minX + x, cell.y0 + minY + y);
        const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        const o = (y * stripW + f * cropW + x) * 4;
        const grey = Math.round(255 * Math.max(0, lum - minLum) / Math.max(1, maxLum - minLum));
        strip[o] = grey;
        strip[o + 1] = grey;
        strip[o + 2] = grey;
        strip[o + 3] = Math.min(255, Math.round(data[p + 3] * ALPHA_GAIN));
      }
    }
  });

  const frameW = Math.round(cropW * SCALE);
  const frameH = Math.round(cropH * SCALE);
  const scaledW = frameW * frames.length;
  const scaled = await sharp(strip, { raw: { width: stripW, height: cropH, channels: 4 } })
    .resize(scaledW, frameH, { kernel: 'lanczos3' })
    .raw()
    .toBuffer();

  const out = Buffer.alloc(scaledW * frameH * KINDS.length * 4);
  KINDS.forEach((style, row) => {
    for (let y = 0; y < frameH; y++) {
      for (let x = 0; x < scaledW; x++) {
        const s = (y * scaledW + x) * 4;
        const t = Math.pow(scaled[s] / 255, GAMMA);
        const o = ((row * frameH + y) * scaledW + x) * 4;
        for (let c = 0; c < 3; c++) {
          const shift = 16 - c * 8;
          out[o + c] = Math.round(channel(style.end, shift) + (channel(style.start, shift) - channel(style.end, shift)) * t);
        }
        out[o + 3] = scaled[s + 3];
      }
    }
  });

  await writeWebp(out, scaledW, frameH * KINDS.length, OUT);
  console.log(`${OUT}: ${frames.length} frames of ${frameW}x${frameH}, rows ${KINDS.map((k) => k.kind).join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
