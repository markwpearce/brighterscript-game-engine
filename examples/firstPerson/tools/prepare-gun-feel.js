#!/usr/bin/env node
// Builds firstPerson's gun sounds and muzzle flash frames from the source downloads (#944), then
// the other guns' fire sounds and the pickup sound from those (#945). Needs ffmpeg on PATH. Plain
// Node (runs on Windows).
//
//   SHOOTER_DIR=.../shooter node examples/firstPerson/tools/prepare-gun-feel.js
//
// Without SHOOTER_DIR only the second step runs (from the machine gun's takes in src/sounds).
//
// SHOOTER_DIR holds: q009/ (Sauerbraten weapon sounds), reloads/ (Gun reload sounds),
// kenney_impact-sounds/, kenney_sci-fi-sounds/, qubodup-rts_warsounds_v2/ and
// "RC Art - Muzzle Effects/".
// All sounds together stay under 300 KB (the script prints what it built).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const { requireFfmpeg, buildSfx } = require('../../../scripts/audio.js');

const SRC = process.env.SHOOTER_DIR;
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

// The other guns' shots, reshaped from the machine gun's takes (built above, in src/sounds): the
// pistol higher and drier, the shotgun two takes together, low and boomy, the rifle lower with
// an echo. [inputs, output, buildSfx options]
const DERIVED = [
  [['gun_fire_1.wav'], 'pistol_fire.wav', { filter: `asetrate=${RATE}*1.35,aresample=${RATE},highpass=f=350,atrim=0:0.22,afade=t=out:st=0.12:d=0.1` }],
  [['gun_fire_1.wav', 'gun_fire_2.wav'], 'shotgun_fire.wav', { filter: `asetrate=${RATE}*0.62,aresample=${RATE},lowpass=f=3200,aecho=0.8:0.6:70:0.35,atrim=0:0.6,afade=t=out:st=0.35:d=0.25` }],
  [['gun_fire_3.wav'], 'rifle_fire.wav', { filter: `asetrate=${RATE}*0.85,aresample=${RATE},aecho=0.8:0.7:90|200:0.3|0.15,atrim=0:0.55,afade=t=out:st=0.3:d=0.25` }],
];
// Made here: a rising two-note chime for a pickup (0.25 s)
const PICKUP_TONE = 'aevalsrc=0.5*sin(2*PI*(if(lt(t\\,0.09)\\,880\\,1320))*t)*exp(-6*t):s=16000:d=0.25';

function derivedSounds() {
  let total = 0;
  for (const [from, to, options] of DERIVED) {
    const size = buildSfx(from.map((f) => path.join(OUT, 'sounds', f)), path.join(OUT, 'sounds', to), { ...options, sampleRate: RATE });
    total += size;
    console.log(`${to}: ${(size / 1024).toFixed(1)} KB`);
  }
  const pickup = path.join(OUT, 'sounds', 'pickup.wav');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', PICKUP_TONE, '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_s16le', pickup], { stdio: 'inherit' });
  total += fs.statSync(pickup).size;
  console.log(`pickup.wav: ${(fs.statSync(pickup).size / 1024).toFixed(1)} KB`);
  return total;
}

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
  if (SRC) {
    for (const [from, to, options] of SOUNDS) {
      const size = buildSfx([path.join(SRC, from)], path.join(OUT, 'sounds', to), { ...options, sampleRate: RATE });
      total += size;
      console.log(`${to}: ${(size / 1024).toFixed(1)} KB`);
    }
    await muzzleFrames();
  } else {
    console.log('SHOOTER_DIR not set: only the derived sounds');
  }
  total += derivedSounds();
  console.log(`sounds built: ${(total / 1024).toFixed(1)} KB`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
