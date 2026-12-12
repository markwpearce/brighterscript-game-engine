#!/usr/bin/env node
// Writes the pickup, regen and door sounds (src/sounds/pickup_*.wav, regen.wav, door_*.wav):
// short synthesised blips, mono 16 kHz 16-bit, made for this repo. No dependencies.
//
//   node tools/make-pickup-sounds.js
'use strict';

const { render, writeWav } = require('./synth');

// health: a rising two-note chime
writeWav('pickup_health.wav', render([
  { f0: 660, f1: 700, start: 0, length: 0.14, gain: 0.45 },
  { f0: 990, f1: 1050, start: 0.09, length: 0.22, gain: 0.45 }
], 0.32));
// ammo: two metallic clacks
writeWav('pickup_ammo.wav', render([
  { f0: 300, f1: 120, start: 0, length: 0.06, wave: 'square', gain: 0.5 },
  { f0: 0, f1: 0, start: 0, length: 0.05, wave: 'noise', gain: 0.35 },
  { f0: 360, f1: 140, start: 0.1, length: 0.07, wave: 'square', gain: 0.5 },
  { f0: 0, f1: 0, start: 0.1, length: 0.06, wave: 'noise', gain: 0.35 }
], 0.2));
// keycard: a three-note arpeggio
writeWav('pickup_key.wav', render([
  { f0: 880, f1: 880, start: 0, length: 0.1, wave: 'square', gain: 0.25 },
  { f0: 1109, f1: 1109, start: 0.08, length: 0.1, wave: 'square', gain: 0.25 },
  { f0: 1319, f1: 1319, start: 0.16, length: 0.22, wave: 'square', gain: 0.25 }
], 0.4));
// regen: a soft rising hum, played every half second while it heals
writeWav('regen.wav', render([
  { f0: 420, f1: 620, start: 0, length: 0.25, gain: 0.3 },
  { f0: 840, f1: 1240, start: 0, length: 0.25, gain: 0.1 }
], 0.26));
// door opening: a falling whoosh over a low hum
writeWav('door_open.wav', render([
  { f0: 0, f1: 0, start: 0, length: 0.6, wave: 'noise', gain: 0.25 },
  { f0: 140, f1: 70, start: 0, length: 0.6, wave: 'square', gain: 0.3 }
], 0.62));
// door locked: a low double buzz
writeWav('door_locked.wav', render([
  { f0: 150, f1: 150, start: 0, length: 0.12, wave: 'square', gain: 0.4 },
  { f0: 150, f1: 150, start: 0.16, length: 0.12, wave: 'square', gain: 0.4 }
], 0.3));
