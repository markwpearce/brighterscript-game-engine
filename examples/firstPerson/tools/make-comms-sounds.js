#!/usr/bin/env node
// Writes the briefing screen's radio sounds (src/sounds/comms_open.wav, archon_static.wav):
// synthesised, mono 16 kHz 16-bit, made for this repo. No dependencies.
//
//   node tools/make-comms-sounds.js
'use strict';

const { render, writeWav } = require('./synth');

// Vance's channel opening: a radio chirp over a short hiss
writeWav('comms_open.wav', render([
  { f0: 0, f1: 0, start: 0, length: 0.25, wave: 'noise', gain: 0.18 },
  { f0: 1800, f1: 1800, start: 0.02, length: 0.06, wave: 'square', gain: 0.18 },
  { f0: 2400, f1: 2400, start: 0.09, length: 0.08, wave: 'square', gain: 0.18 }
], 0.3));
// ARCHON cutting in: a burst of static over a falling growl
writeWav('archon_static.wav', render([
  { f0: 0, f1: 0, start: 0, length: 0.7, wave: 'noise', gain: 0.32 },
  { f0: 110, f1: 55, start: 0, length: 0.7, wave: 'square', gain: 0.3 },
  { f0: 165, f1: 80, start: 0.1, length: 0.5, wave: 'square', gain: 0.15 }
], 0.72));
