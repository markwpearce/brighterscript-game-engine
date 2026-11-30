#!/usr/bin/env node
// Paints the crypt's "steps down" and "steps up" wall decals (#826), Wile E. Coyote style: a
// stairwell painted on the wall at the end of each way down or up, as if the stone opened onto
// stairs, with a crude whitewash arrow beside it. 5 x 3.5 m at 32 px a metre, like the crypt's
// other art (tools/crypt-art.py), bottom row on the floor.
//
// Usage: node tools/crypt-signs.js [outDir] [preview.png]   (from examples/thirdPerson)
// Writes crypt_steps_down.webp and crypt_steps_up.webp (lossless) to outDir (src/sprites by
// default); with a second path, also a 4x preview of both side by side.

const path = require('path');
const sharp = require('sharp');
const { writeWebp } = require('../../../scripts/webp.js');

const OUT = process.argv[2] || path.join(__dirname, '..', 'src', 'sprites');
const PREVIEW = process.argv[3];

const PX_PER_METRE = 32;
const WIDTH = 160;
const HEIGHT = 112;

// The painted opening: centre x (metres from the image's middle), half width, the height its
// sides go straight up to, and the rise of the round top above them
const ARCH_X = -0.55;
const ARCH_HALF = 1.5;
const ARCH_SIDE = 2.0;
const ARCH_RISE = 0.95;
const RIM = 0.16;
// The arrow beside it, and the painter's eye: standing back this far, this high. Going down he
// cheats, as cartoon painters do, and looks from up near the ceiling, or the steps below the
// floor wouldn't show.
const ARROW_X = 1.75;
const EYE = {
  up: { distance: 6, height: 1.6 },
  down: { distance: 3, height: 3.4 }
};
// Steps: going and rise in metres, and how many before the top landing (up only)
const RUN = 0.42;
const RISE = 0.27;
const UP_STEPS = 9;
const HEADROOM = 2.95;

const PAINT = {
  tread: [206, 150, 78],
  riser: [134, 86, 46],
  wallLeft: [160, 108, 62],
  wallRight: [118, 76, 44],
  ceiling: [84, 56, 38],
  dark: [20, 22, 40],
  light: [246, 226, 160],
  rim: [196, 128, 52],
  ink: [44, 30, 22],
  white: [230, 224, 204]
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(a, b, t) {
  return a.map((v, i) => v + (b[i] - v) * t);
}

class Canvas {
  constructor() {
    this.rgba = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  }

  put(x, y, rgb, alpha = 255) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) {
      return;
    }
    const i = (y * WIDTH + x) * 4;
    const old = this.rgba[i + 3] / 255;
    const t = alpha / 255;
    for (let c = 0; c < 3; c++) {
      this.rgba[i + c] = old === 0 ? rgb[c] : this.rgba[i + c] * (1 - t) + rgb[c] * t;
    }
    this.rgba[i + 3] = Math.max(this.rgba[i + 3], alpha);
  }

  alphaAt(x, y) {
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) {
      return 0;
    }
    return this.rgba[(y * WIDTH + x) * 4 + 3];
  }

  disc(cx, cy, r, rgb, alpha = 255) {
    for (let y = Math.floor(cy - r) - 1; y <= cy + r + 1; y++) {
      for (let x = Math.floor(cx - r) - 1; x <= cx + r + 1; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
          this.put(x, y, rgb, alpha);
        }
      }
    }
  }

  // A brush stroke: dabs along the line, wobbling in width, with the odd thin bristle gap
  stroke(x0, y0, x1, y1, r, rgb, rand) {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const w = r * (0.85 + rand() * 0.3);
      this.disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w, mix(rgb, [0, 0, 0], rand() * 0.08), rand() < 0.06 ? 170 : 255);
    }
  }

  // A run of paint down from (x, y) ending in a bead
  drip(x, y, length, rgb) {
    for (let i = 0; i < length; i++) {
      this.put(x, y + i, rgb);
      this.put(x + 1, y + i, rgb, i < length / 2 ? 255 : 140);
    }
    this.disc(x + 0.5, y + length, 1.3, rgb);
  }
}

// Metres (x from the image's middle, y up from the floor) to pixels, and back
function toPx(mx, my) {
  return [(mx + WIDTH / PX_PER_METRE / 2) * PX_PER_METRE, HEIGHT - my * PX_PER_METRE];
}

function toMetres(px, py) {
  return [(px + 0.5) / PX_PER_METRE - WIDTH / PX_PER_METRE / 2, (HEIGHT - py - 0.5) / PX_PER_METRE];
}

// How far inside the arch a point is (metres, negative outside)
function archInset(mx, my) {
  const x = mx - ARCH_X;
  if (my < 0) {
    return -1;
  }
  if (my <= ARCH_SIDE) {
    return ARCH_HALF - Math.abs(x);
  }
  const e = Math.hypot(x / ARCH_HALF, (my - ARCH_SIDE) / ARCH_RISE);
  return (1 - e) * Math.min(ARCH_HALF, ARCH_RISE);
}

// The stairwell behind the wall, from the wall plane (z 0) back: floor and ceiling heights
function stairs(up) {
  // a landing just inside, then the steps
  const landing = up ? 0.6 : 0.2;
  const top = UP_STEPS * RUN + landing;
  return {
    up,
    end: up ? top + 1.2 : 14,
    step(z) {
      return z < landing ? -1 : Math.floor((z - landing) / RUN);
    },
    floor(z) {
      const k = this.step(z);
      if (k < 0) {
        return 0;
      }
      if (up) {
        return Math.min(k + 1, UP_STEPS) * RISE;
      }
      return -(k + 1) * RISE;
    },
    ceiling(z) {
      const slope = Math.max(0, Math.min(z, up ? top : 99) - (up ? 1.2 : 0.2)) * RISE / RUN;
      return ARCH_SIDE + ARCH_RISE + (up ? slope : -slope);
    }
  };
}

// What the eye sees through the painted opening at wall point (mx, my): a surface name, the
// step it's on and how deep (for the fade)
function look(well, mx, my) {
  let prevZ = 0;
  let prevY = my;
  const eye = well.up ? EYE.up : EYE.down;
  for (let z = 0.004; z < well.end; z += 0.004) {
    const k = (eye.distance + z) / eye.distance;
    const x = (mx - ARCH_X) * k;
    const y = eye.height + (my - eye.height) * k;
    if (Math.abs(x) > ARCH_HALF) {
      return { surface: x < 0 ? 'wallLeft' : 'wallRight', z, step: well.step(z) };
    }
    const floor = well.floor(z);
    if (y < floor) {
      // came in over the edge of this step: its tread; through its front: the riser
      const surface = well.step(z) !== well.step(prevZ) && prevY < floor ? 'riser' : 'tread';
      return { surface, z, step: well.step(z) };
    }
    if (y > well.ceiling(z)) {
      return { surface: 'ceiling', z, step: -2 };
    }
    prevZ = z;
    prevY = y;
  }
  return { surface: well.up ? 'light' : 'dark', z: well.end, step: -3 };
}

function paintStairwell(canvas, up, rand) {
  const well = stairs(up);
  const seen = [];
  for (let py = 0; py < HEIGHT; py++) {
    for (let px = 0; px < WIDTH; px++) {
      const [mx, my] = toMetres(px, py);
      if (archInset(mx, my) <= 0) {
        continue;
      }
      const hit = look(well, mx, my);
      seen[py * WIDTH + px] = hit;
      let rgb = PAINT[hit.surface];
      if (hit.surface !== 'light' && hit.surface !== 'dark') {
        // flat bands of colour into the dark, as a painter would: lit near the mouth, black
        // deep down, and lit again near the top of the stairs going up
        let fade = Math.max(0, 1 - hit.z / (up ? 4.2 : 5.5));
        if (up) {
          fade = Math.max(fade, (hit.z - well.end + 2.4) / 2.4 * 0.9);
        }
        fade = Math.round(fade * 4) / 4;
        rgb = mix(up && hit.z > well.end / 2 ? mix(PAINT.dark, PAINT.light, 0.25) : PAINT.dark, rgb, fade);
      }
      canvas.put(px, py, mix(rgb, [0, 0, 0], rand() * 0.07));
    }
  }
  // Ink where one step or surface meets another, so the steps read at a distance
  for (let py = 1; py < HEIGHT; py++) {
    for (let px = 1; px < WIDTH; px++) {
      const a = seen[py * WIDTH + px];
      const b = seen[(py - 1) * WIDTH + px];
      const c = seen[py * WIDTH + px - 1];
      if (!a || !b || !c || a.z > 3.8) {
        continue;
      }
      if (a.surface !== b.surface || a.step !== b.step || a.surface !== c.surface) {
        canvas.put(px, py, PAINT.ink, 210);
      }
    }
  }
}

function paintRim(canvas, rand) {
  // A rough ochre band round the opening, ragged at its outer edge, and a few drips off it
  for (let py = 0; py < HEIGHT; py++) {
    for (let px = 0; px < WIDTH; px++) {
      const [mx, my] = toMetres(px, py);
      const inset = archInset(mx, my);
      const ragged = RIM * (0.7 + rand() * 0.6);
      if (inset <= 0 && inset > -ragged && my > 0) {
        canvas.put(px, py, mix(PAINT.rim, [0, 0, 0], rand() * 0.12));
      }
    }
  }
  // side (-1 left, 1 right), height and length in pixels
  for (const [side, my, len] of [[-1, 1.1, 5], [-1, 2.2, 3], [1, 0.8, 4], [1, 1.9, 7]]) {
    const [px, py] = toPx(ARCH_X + side * (ARCH_HALF + RIM * 0.6), my);
    canvas.drip(Math.round(px), Math.round(py), len, PAINT.rim);
  }
}

function paintArrow(canvas, up, rand) {
  const r = 3.2;
  const [x, yTop] = toPx(ARROW_X, 2.75);
  const [, yBottom] = toPx(ARROW_X, 0.7);
  const lean = up ? 2 : -2;
  const [tipY, tailY] = up ? [yTop, yBottom] : [yBottom, yTop];
  const dir = up ? 1 : -1;
  canvas.stroke(x - lean, tailY, x + lean, tipY + dir * 4, r, PAINT.white, rand);
  canvas.stroke(x + lean, tipY, x + lean - 14, tipY + dir * 15, r, PAINT.white, rand);
  canvas.stroke(x + lean, tipY, x + lean + 13, tipY + dir * 14, r, PAINT.white, rand);
  // paint ran where the brush pressed hardest
  const drips = up ? [[x - lean - 1, tailY + 2, 6], [x + lean + 11, tipY + 16, 4]] : [[x + lean - 12, tipY - 12, 5], [x + lean, tipY + 3, 4], [x - lean + 2, tailY + 2, 3]];
  for (const [dx, dy, len] of drips) {
    canvas.drip(Math.round(dx), Math.round(dy), len, PAINT.white);
  }
}

function paint(up, seed) {
  const rand = rng(seed);
  const canvas = new Canvas();
  paintStairwell(canvas, up, rand);
  paintRim(canvas, rand);
  paintArrow(canvas, up, rand);
  return canvas;
}

async function main() {
  const images = {
    crypt_steps_down: paint(false, 826),
    crypt_steps_up: paint(true, 827)
  };
  for (const [name, canvas] of Object.entries(images)) {
    await writeWebp(canvas.rgba, WIDTH, HEIGHT, path.join(OUT, name + '.webp'), { lossless: true });
  }
  if (PREVIEW) {
    // Both on a stand-in for the crypt wall, 4x
    const gap = 8;
    const sheet = new Uint8ClampedArray((WIDTH * 2 + gap * 3) * (HEIGHT + gap * 2) * 4);
    const sheetWidth = WIDTH * 2 + gap * 3;
    for (let i = 0; i < sheet.length; i += 4) {
      sheet.set([72, 68, 62, 255], i);
    }
    Object.values(images).forEach((canvas, n) => {
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
          const s = (y * WIDTH + x) * 4;
          const t = ((y + gap) * sheetWidth + x + gap + n * (WIDTH + gap)) * 4;
          const a = canvas.rgba[s + 3] / 255;
          for (let c = 0; c < 3; c++) {
            sheet[t + c] = sheet[t + c] * (1 - a) + canvas.rgba[s + c] * a;
          }
        }
      }
    });
    await sharp(Buffer.from(sheet.buffer), { raw: { width: sheetWidth, height: HEIGHT + gap * 2, channels: 4 } })
      .resize({ width: sheetWidth * 4, kernel: 'nearest' })
      .png()
      .toFile(PREVIEW);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
