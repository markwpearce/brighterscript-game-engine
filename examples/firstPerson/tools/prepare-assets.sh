#!/usr/bin/env bash
# Rebuilds examples/firstPerson's textures, gun model and skybox from the source downloads.
# Needs ImageMagick (`magick`) and node (sharp, via the repo's scripts/webp.js).
#
#   TEXTURES_DIR=.../sci-fi_texture1 GUNS_DIR=.../afps_weapons ./tools/prepare-assets.sh
set -euo pipefail

EXAMPLE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_DIR="$(cd "$EXAMPLE_DIR/../.." && pwd)"
TEXTURES_DIR="${TEXTURES_DIR:?set TEXTURES_DIR to the sci-fi_texture1 folder}"
GUNS_DIR="${GUNS_DIR:?set GUNS_DIR to the afps_weapons folder}"
OUT="$EXAMPLE_DIR/src"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$OUT/textures" "$OUT/models" "$OUT/images"

# name:size - walls 256 px, floors/ceilings 128 px
TEXTURES="panels02b:256 wall03a:256 wall06-a:256 panel04-a:256 tile08-a:128 tile09_treadplate:128 floor01:128 light05-a:128 grate01-a:128 metal06_blue:128"
for spec in $TEXTURES; do
  name="${spec%%:*}"
  size="${spec##*:}"
  magick "$TEXTURES_DIR/$name.png" -resize "${size}x${size}!" -strip "$TMP/$name.png"
done

# Gun: weapon4's texture. gun.obj isn't rebuilt: it's weapon4 (100 faces) simplified to 46 by
# edge collapses chosen against renders of the held view, kept as is.
magick "$GUNS_DIR/weapon4.png" -resize 256x256! -strip "$TMP/gun.png"

node -e '
const fs = require("fs"), path = require("path");
const { readRgba, writeWebp } = require(process.argv[1]);
(async () => {
  for (const f of fs.readdirSync(process.argv[2])) {
    if (!f.endsWith(".png")) continue;
    const { data, width, height } = await readRgba(path.join(process.argv[2], f));
    const dest = f === "gun.png" ? path.join(process.argv[3], "models", "gun.webp") : path.join(process.argv[3], "textures", f.replace(".png", ".webp"));
    await writeWebp(data, width, height, dest, { quality: 85 });
  }
})();
' "$REPO_DIR/scripts/webp.js" "$TMP" "$OUT"

# Skybox (our own: stars + a faint nebula)
bash "$EXAMPLE_DIR/tools/make-skybox.sh" "$OUT/images/skybox_space.jpg"
