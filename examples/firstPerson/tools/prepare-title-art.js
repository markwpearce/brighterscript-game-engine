#!/usr/bin/env node
// Makes the channel art and title screen from the DRIFT PROTOCOL key art (2720x1530, 16:9):
//
//   node tools/prepare-title-art.js <key art with the soldier> <key art without>
//
// - src/images/Splash_HD.jpg (1280x720) and Splash_SD.jpg (720x480, cropped to 3:2): the art
//   with the soldier
// - src/images/Channel_Icon_HD.jpg (336x210) and Channel_Icon_SD.jpg (246x140): the logo and
//   the drones from the same art
// - src/images/title_bg.jpg (1280x720): the art without the soldier, behind the title menu
'use strict';

const path = require('path');
const sharp = require('sharp');

const [keyArt, menuArt] = process.argv.slice(2);
if (!keyArt || !menuArt) {
  console.error('usage: node tools/prepare-title-art.js <key art with the soldier> <key art without>');
  process.exit(1);
}
const OUT = path.resolve(__dirname, '..', 'src', 'images');

const jpeg = (img, file) => img.jpeg({ quality: 85, mozjpeg: true }).toFile(path.join(OUT, file));

(async () => {
  await jpeg(sharp(keyArt).resize(1280, 720, { fit: 'cover' }), 'Splash_HD.jpg');
  await jpeg(sharp(keyArt).resize(720, 480, { fit: 'cover' }), 'Splash_SD.jpg');
  // the logo spans most of the art's width along its top: a 16:10 box from the top, centred
  const meta = await sharp(keyArt).metadata();
  const width = Math.round(meta.width * 0.78);
  const height = Math.round(width / 1.6);
  const icon = { left: Math.round((meta.width - width) / 2), top: Math.round(meta.height * 0.04), width, height };
  await jpeg(sharp(keyArt).extract(icon).resize(336, 210, { fit: 'cover' }), 'Channel_Icon_HD.jpg');
  await jpeg(sharp(keyArt).extract(icon).resize(246, 140, { fit: 'cover' }), 'Channel_Icon_SD.jpg');
  await jpeg(sharp(menuArt).resize(1280, 720, { fit: 'cover' }), 'title_bg.jpg');
  console.log('wrote the splash screens, channel icons and title background to src/images');
})();
