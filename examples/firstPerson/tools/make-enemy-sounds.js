#!/usr/bin/env node
// Writes the rammer's, heavy's and ARCHON's sounds (src/sounds/rammer_*.wav, heavy_*.wav,
// archon_die.wav) and the self-destruct alarm (alarm.wav): synthesised,
// mono 16 kHz 16-bit, made for this repo. No dependencies.
//
//   node tools/make-enemy-sounds.js
'use strict';

const { render, writeWav } = require('./synth');

// rammer winding up to charge: a rising whine
writeWav('rammer_charge.wav', render([
  { f0: 300, f1: 1400, start: 0, length: 0.6, wave: 'square', gain: 0.22 },
  { f0: 600, f1: 2800, start: 0, length: 0.6, gain: 0.15 }
], 0.62));
// rammer blowing up against the player: a noise burst over a falling thud
writeWav('rammer_blast.wav', render([
  { f0: 0, f1: 0, start: 0, length: 0.45, wave: 'noise', gain: 0.6 },
  { f0: 160, f1: 40, start: 0, length: 0.4, wave: 'square', gain: 0.45 }
], 0.47));
// a shot off the heavy's armour: a bright metallic ping
writeWav('heavy_ping.wav', render([
  { f0: 2400, f1: 2100, start: 0, length: 0.18, gain: 0.35 },
  { f0: 3600, f1: 3300, start: 0, length: 0.1, gain: 0.2 },
  { f0: 0, f1: 0, start: 0, length: 0.03, wave: 'noise', gain: 0.3 }
], 0.2));
// the heavy's core opening after a burst: a hiss and a falling tone
writeWav('heavy_vent.wav', render([
  { f0: 0, f1: 0, start: 0, length: 0.5, wave: 'noise', gain: 0.22 },
  { f0: 520, f1: 260, start: 0.02, length: 0.4, wave: 'square', gain: 0.18 }
], 0.52));
// ARCHON blowing apart: a long noise roar over a deep falling tone
writeWav('archon_die.wav', render([
  { f0: 0, f1: 0, start: 0, length: 1.6, wave: 'noise', gain: 0.55 },
  { f0: 220, f1: 30, start: 0, length: 1.5, wave: 'square', gain: 0.4 },
  { f0: 880, f1: 110, start: 0, length: 0.7, gain: 0.25 }
], 1.65));
// the self-destruct alarm: a two-tone klaxon
writeWav('alarm.wav', render([
  { f0: 660, f1: 660, start: 0, length: 0.3, wave: 'square', gain: 0.25 },
  { f0: 520, f1: 520, start: 0.32, length: 0.3, wave: 'square', gain: 0.25 }
], 0.64));
