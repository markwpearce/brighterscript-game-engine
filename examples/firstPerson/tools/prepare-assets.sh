#!/usr/bin/env bash
# Rebuilds examples/firstPerson's gun texture and skybox from the source downloads (the levels'
# textures: tools/prepare-level-textures.js). Needs ImageMagick (`magick`) and node (sharp, via
# the repo's scripts/webp.js).
#
#   GUNS_DIR=.../afps_weapons ./tools/prepare-assets.sh
set -euo pipefail

EXAMPLE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_DIR="$(cd "$EXAMPLE_DIR/../.." && pwd)"
GUNS_DIR="${GUNS_DIR:?set GUNS_DIR to the afps_weapons folder}"
OUT="$EXAMPLE_DIR/src"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$OUT/models" "$OUT/images"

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
    const dest = path.join(process.argv[3], "models", "gun.webp");
    await writeWebp(data, width, height, dest, { quality: 85 });
  }
})();
' "$REPO_DIR/scripts/webp.js" "$TMP" "$OUT"

# Skybox (our own: stars + a faint nebula)
bash "$EXAMPLE_DIR/tools/make-skybox.sh" "$OUT/images/skybox_space.jpg"
