#!/usr/bin/env node
// Writes the pickup, regen and door sounds (src/sounds/pickup_*.wav, regen.wav, door_*.wav):
// short synthesised blips, mono 16 kHz 16-bit, made for this repo. No dependencies.
//
//   node tools/make-pickup-sounds.js
'use strict';

const fs = require('fs');
const path = require('path');

const RATE = 16000;
const OUT = path.resolve(__dirname, '..', 'src', 'sounds');

// notes: [{f0, f1 (Hz, swept), start, length (s), wave: 'sine'|'square'|'noise', gain}]
function render(notes, seconds) {
  const samples = new Float32Array(Math.round(seconds * RATE));
  let noise = 12345;
  for (const n of notes) {
    const first = Math.round(n.start * RATE);
    const count = Math.round(n.length * RATE);
    let phase = 0;
    for (let i = 0; i < count && first + i < samples.length; i++) {
      const t = i / count;
      const f = n.f0 + (n.f1 - n.f0) * t;
      phase += (2 * Math.PI * f) / RATE;
      let v;
      if (n.wave === 'square') {
        v = Math.sin(phase) >= 0 ? 0.6 : -0.6;
      } else if (n.wave === 'noise') {
        noise = (noise * 1103515245 + 12345) & 0x7fffffff;
        v = noise / 0x3fffffff - 1;
      } else {
        v = Math.sin(phase);
      }
      // quick attack, linear release
      const env = Math.min(1, i / (0.004 * RATE)) * (1 - t);
      samples[first + i] += v * env * (n.gain ?? 0.5);
    }
  }
  return samples;
}

function writeWav(name, samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path.join(OUT, name), Buffer.concat([header, data]));
  console.log(`src/sounds/${name}: ${(samples.length / RATE).toFixed(2)} s`);
}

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
