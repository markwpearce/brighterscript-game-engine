#!/usr/bin/env node
// Draws each gun's muzzle flash frames (src/images/flash_<gun>_1-3.webp): a burst around the
// muzzle, as seen from behind the gun, centred so Gun.bs can put the frame's middle on the
// muzzle. Each gun has its own shape and colours; the frames vary at random (seeded, so a run
// draws the same frames). Plain Node (runs on Windows).
//
//   node examples/firstPerson/tools/make-muzzle-flashes.js

const path = require('path');
const { writeWebp } = require('../../../scripts/webp.js');

const OUT = path.join(__dirname, '..', 'src', 'images');
const FRAMES = 3;

// size: px square. core: the hot middle's radius (of the half size). spikes: how many, their
// length (min, max, of the half size), width (radians at the root) and whether they alternate
// long and short. ragged: noise at the edge (0-1). colours: hot middle, body, outer edge (RGB).
const GUNS = {
  pistol: { size: 48, core: 0.34, spikes: 6, length: [0.55, 0.95], width: 0.32, alternate: false, ragged: 0.15,
    colours: [[255, 255, 225], [255, 214, 90], [255, 120, 30]] },
  shotgun: { size: 64, core: 0.46, spikes: 11, length: [0.55, 0.9], width: 0.55, alternate: false, ragged: 0.45,
    colours: [[255, 252, 220], [255, 222, 70], [235, 165, 25]] },
  rifle: { size: 64, core: 0.26, spikes: 4, length: [0.9, 1.0], width: 0.12, alternate: false, ragged: 0.05,
    colours: [[255, 255, 255], [190, 230, 255], [90, 150, 255]] },
  machinegun: { size: 64, core: 0.36, spikes: 6, length: [0.5, 0.95], width: 0.26, alternate: true, ragged: 0.2,
    colours: [[255, 255, 225], [255, 230, 80], [240, 180, 30]] },
};

// mulberry32: a small seeded random
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v) => Math.max(0, Math.min(1, v));

function drawFrame(style, seed) {
  const rand = random(seed);
  const { size } = style;
  const half = size / 2;
  const turn = rand() * Math.PI * 2;
  const spikes = [];
  for (let i = 0; i < style.spikes; i++) {
    let long = style.length[0] + rand() * (style.length[1] - style.length[0]);
    if (style.alternate && i % 2 === 1) {
      long *= 0.55;
    }
    const jitter = (rand() - 0.5) * (Math.PI * 2 / style.spikes) * 0.35;
    spikes.push({ angle: turn + (i / style.spikes) * Math.PI * 2 + jitter, length: long, width: style.width * (0.8 + rand() * 0.4) });
  }
  // the ragged edge: a few random bumps round the circle
  const bumps = [1, 2, 3].map(() => ({ k: 3 + Math.floor(rand() * 6), phase: rand() * Math.PI * 2, amount: rand() }));
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      const a = Math.atan2(dy, dx);
      let edge = 1;
      for (const b of bumps) {
        edge += style.ragged * 0.3 * b.amount * Math.sin(b.k * a + b.phase);
      }
      let heat = clamp(1 - r / (style.core * edge)) * 1.2;
      for (const s of spikes) {
        let d = Math.abs(a - s.angle) % (Math.PI * 2);
        if (d > Math.PI) {
          d = Math.PI * 2 - d;
        }
        // narrower toward the tip
        const along = clamp(1 - r / s.length);
        const across = clamp(1 - d / (s.width * (0.3 + along)));
        heat = Math.max(heat, along * across);
      }
      heat = clamp(heat);
      let colour;
      if (heat > 0.6) {
        colour = mix(style.colours[1], style.colours[0], (heat - 0.6) / 0.4);
      } else {
        colour = mix(style.colours[2], style.colours[1], heat / 0.6);
      }
      const alpha = clamp(heat / 0.3);
      const at = (y * size + x) * 4;
      rgba[at] = Math.round(colour[0]);
      rgba[at + 1] = Math.round(colour[1]);
      rgba[at + 2] = Math.round(colour[2]);
      rgba[at + 3] = Math.round(alpha * 255);
    }
  }
  return rgba;
}

(async () => {
  let seed = 1;
  for (const [gun, style] of Object.entries(GUNS)) {
    for (let frame = 1; frame <= FRAMES; frame++) {
      const out = path.join(OUT, `flash_${gun}_${frame}.webp`);
      await writeWebp(drawFrame(style, seed++ * 7919), style.size, style.size, out, { lossless: true });
      console.log(out);
    }
  }
})();
