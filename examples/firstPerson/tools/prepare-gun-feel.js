#!/usr/bin/env node
// Builds firstPerson's gun sounds from the source downloads (#944), then
// the other guns' fire and reload sounds and the pickup sound from those (#945). Needs ffmpeg on PATH. Plain
// Node (runs on Windows).
//
//   SHOOTER_DIR=.../shooter node examples/firstPerson/tools/prepare-gun-feel.js
//
// Without SHOOTER_DIR only the second step runs (from the machine gun's takes in src/sounds).
//
// SHOOTER_DIR holds: q009/ (Sauerbraten weapon sounds), reloads/ (Gun reload sounds),
// kenney_impact-sounds/, kenney_sci-fi-sounds/, qubodup-rts_warsounds_v2/ and
// other/femalealienrobotvocalsfxpack.wav (RUOK's Female and Male Alien/Robot Vocal SFX). (The muzzle flash
// frames are drawn by make-muzzle-flashes.js.)
// The script prints what it built and the total.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { requireFfmpeg, buildSfx } = require('../../../scripts/audio.js');

const SRC = process.env.SHOOTER_DIR;
const OUT = path.join(__dirname, '..', 'src');
const RATE = 16000;
// the reload sound is cut at 1.5 s; trimming silence leaves ~1.32 s (gun_reload.wav, the rifle's)
const RELOAD_SECONDS = 1.5;
const RELOAD_TAKE_SECONDS = 1.32;
// A reload sound starts 0.2 s into the reload (Gun.bs), so the other guns' are sped up or slowed
// to end with it: each gun's reloadSeconds (Weapons.bs) less 0.2.
function reloadTempo(seconds) {
  return `atempo=${(RELOAD_TAKE_SECONDS / seconds).toFixed(3)}`;
}
// fire takes are cut short: at 5 rounds a second the next shot cuts the tail anyway
const FIRE_SECONDS = 0.35;

const ARCHON_BARKS = [[40.88, 42.7], [43.15, 44.65], [45.07, 46.16], [52.04, 53.91], [57.57, 59.26], [59.68, 60.93], [61.39, 62.78], [67.27, 69.37]];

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
  // the template's four clips, between its quiet gaps: a drone picks one as it wakes
  ...[[0, 1.47], [1.95, 2.95], [4.15, 5.35], [5.95, 7.17]].map(([start, end], i) =>
    ['qubodup-rts_warsounds_v2/destroyer/destroyer.template.wav', `drone_wake_${i + 1}.wav`, { start, end }]),
  ['qubodup-rts_warsounds_v2/artil/artil.die.wav', 'drone_die.wav', {}],
  // ARCHON's barks: the shorter of the pack's boss lines (from 37 s), between its quiet gaps
  ...ARCHON_BARKS.map(([start, end], i) =>
    ['other/femalealienrobotvocalsfxpack.wav', `archon_bark_${i + 1}.wav`, { start, end }]),
];

// The other guns' shots, reshaped from the machine gun's takes (built above, in src/sounds): the
// pistol higher and drier, the shotgun two takes together, low and boomy. (rifle_fire.wav is
// made by hand, not here.) Then the reload sound retimed for the pistol, shotgun and machine gun.
// [inputs, output, buildSfx options]
const DERIVED = [
  [['gun_fire_1.wav'], 'pistol_fire.wav', { filter: `asetrate=${RATE}*1.35,aresample=${RATE},highpass=f=350,atrim=0:0.22,afade=t=out:st=0.12:d=0.1` }],
  // a heavy's wake barks, the drones' a major third (0.78x) lower
  ...[1, 2, 3, 4].map((i) => [[`drone_wake_${i}.wav`], `heavy_wake_${i}.wav`, { filter: `asetrate=${RATE}*0.78,aresample=${RATE}` }]),
  [['gun_fire_1.wav', 'gun_fire_2.wav'], 'shotgun_fire.wav', { filter: `asetrate=${RATE}*0.62,aresample=${RATE},lowpass=f=3200,aecho=0.8:0.6:70:0.35,atrim=0:0.6,afade=t=out:st=0.35:d=0.25` }],
  [['gun_reload.wav'], 'pistol_reload.wav', { filter: reloadTempo(0.8) }],
  [['gun_reload.wav'], 'shotgun_reload.wav', { filter: reloadTempo(1.1) }],
  [['gun_reload.wav'], 'machinegun_reload.wav', { filter: reloadTempo(1.8) }],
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

(async () => {
  requireFfmpeg();
  let total = 0;
  if (SRC) {
    for (const [from, to, options] of SOUNDS) {
      const size = buildSfx([path.join(SRC, from)], path.join(OUT, 'sounds', to), { ...options, sampleRate: RATE });
      total += size;
      console.log(`${to}: ${(size / 1024).toFixed(1)} KB`);
    }
  } else {
    console.log('SHOOTER_DIR not set: only the derived sounds');
  }
  total += derivedSounds();
  console.log(`sounds built: ${(total / 1024).toFixed(1)} KB`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
