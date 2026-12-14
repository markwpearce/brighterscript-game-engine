#!/usr/bin/env node
// Builds the music in remote-assets/music/ from the downloaded tracks (96 kbps MP3, by the repo's
// scripts/audio.js; needs ffmpeg). The game downloads them at runtime (src/source/ShipMusic.bs).
//
//   node examples/firstPerson/tools/build-music.js <sourceDir>

const path = require('path');
const { requireFfmpeg, buildMusic } = require('../../../scripts/audio');

const OUT = path.join(__dirname, '..', 'remote-assets', 'music');

const TRACKS = [
  // ten minutes of ambient is a lot to download: the first four, faded to loop
  { out: 'ambient.mp3', from: 'ville_seppanen-1_g.mp3', start: 0, end: 240, fadeOut: 6 },
  { out: 'fly.mp3', from: 'Fly.mp3' },
  { out: 'fly_long.mp3', from: 'Fly_1.mp3' },
  { out: 'industria.mp3', from: 'Industria.mp3' },
  { out: 'industria_long.mp3', from: 'Industria_1.mp3' },
];

function main() {
  const sourceDir = process.argv[2];
  if (!sourceDir) {
    console.error('Usage: node build-music.js <sourceDir>');
    process.exit(1);
  }
  requireFfmpeg();
  for (const track of TRACKS) {
    const out = path.join(OUT, track.out);
    const size = buildMusic([path.join(sourceDir, track.from)], out, track);
    console.log(`${track.out} ${Math.round(size / 1024)} KB`);
  }
}

main();
