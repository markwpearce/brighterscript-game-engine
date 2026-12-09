#!/usr/bin/env node
// Builds firstPerson's gun sounds and muzzle flash frames from the source downloads (#944).
// Needs ffmpeg on PATH. Plain Node (runs on Windows).
//
//   SHOOTER_DIR=.../shooter node examples/firstPerson/tools/prepare-gun-feel.js
//
// SHOOTER_DIR holds: q009/ (Sauerbraten weapon sounds), reloads/ (Gun reload sounds),
// kenney_impact-sounds/, kenney_sci-fi-sounds/, qubodup-rts_warsounds_v2/ and
// "RC Art - Muzzle Effects/".
// All sounds together stay under 240 KB (the script prints the total).

const path = require('path');
const sharp = require('sharp');
const { requireFfmpeg, buildSfx } = require('../../../scripts/audio.js');

const SRC = process.env.SHOOTER_DIR;
if (!SRC) {
  console.error('Set SHOOTER_DIR to the folder holding the sound and muzzle packs.');
  process.exit(1);
}
const OUT = path.join(__dirname, '..', 'src');
const RATE = 16000;
// the reload sound is cut at 1.5 s; trimming silence leaves ~1.32 s, which Gun.reloadSeconds (1.3)
// follows
const RELOAD_SECONDS = 1.5;
// fire takes are cut short: at 5 rounds a second the next shot cuts the tail anyway
const FIRE_SECONDS = 0.35;
// the flash's direction on screen, degrees counterclockwise from pointing right: from the
// muzzle at rest (camera space x 0.198, y -0.219 units per metre) toward the crosshair
const FLASH_DEGREES = 132;

const SOUNDS = [
  ['q009/minigun.ogg', 'gun_fire_1.wav', { end: FIRE_SECONDS }],
  ['q009/minigun2.ogg', 'gun_fire_2.wav', { end: FIRE_SECONDS }],
  ['q009/minigun3.ogg', 'gun_fire_3.wav', { end: FIRE_SECONDS }],
  ['q009/outofammo.ogg', 'gun_empty.wav', {}],
  ['reloads/assaultriflereload1.wav', 'gun_reload.wav', { end: RELOAD_SECONDS }],
  ['kenney_impact-sounds/Audio/impactMetal_light_000.ogg', 'hit_wall.wav', {}],
  ['kenney_sci-fi-sounds/Audio/impactMetal_000.ogg', 'hit_drone.wav', {}],
  ['kenney_sci-fi-sounds/Audio/laserLarge_000.ogg', 'drone_fire.wav', {}],
  ['kenney_sci-fi-sounds/Audio/forceField_000.ogg', 'drone_hit_wall.wav', { end: 0.5 }],
  ['kenney_impact-sounds/Audio/impactPunch_heavy_000.ogg', 'player_hurt.wav', { end: 0.4 }],
  // the template's first clip (it holds four, between quiet gaps)
  ['qubodup-rts_warsounds_v2/destroyer/destroyer.template.wav', 'drone_wake.wav', { end: 1.47 }],
  ['qubodup-rts_warsounds_v2/artil/artil.die.wav', 'drone_die.wav', {}],
];

async function muzzleFrames() {
  for (let i = 1; i <= 3; i++) {
    const from = path.join(SRC, 'RC Art - Muzzle Effects', 'Sprites', 'Muzzle Large Fire', `Muzzle Large Fire_${i}.png`);
    const to = path.join(OUT, 'images', `muzzle_${i}.webp`);
    // sharp turns clockwise for a positive angle; the sprites point right
    await sharp(from)
      .rotate(-FLASH_DEGREES, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ lossless: true, effort: 6, exact: true })
      .toFile(to);
    console.log(to);
  }
}

(async () => {
  requireFfmpeg();
  let total = 0;
  for (const [from, to, options] of SOUNDS) {
    const size = buildSfx([path.join(SRC, from)], path.join(OUT, 'sounds', to), { ...options, sampleRate: RATE });
    total += size;
    console.log(`${to}: ${(size / 1024).toFixed(1)} KB`);
  }
  console.log(`sounds: ${(total / 1024).toFixed(1)} KB`);
  await muzzleFrames();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
