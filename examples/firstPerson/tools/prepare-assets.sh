#!/usr/bin/env bash
# Rebuilds examples/firstPerson's gun textures and skybox from the source downloads (the levels'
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

# The guns' textures, each resized to 256 px: pistol weapon2, shotgun weapon4, rifle weapon8,
# machine gun weapon9. The .obj files aren't rebuilt: the shotgun is weapon4 (100 faces)
# simplified to 46, the rifle weapon8 (80) to 50 and the machine gun weapon9 (114) to 88, each
# by edge collapses chosen against renders of the held view; the pistol is weapon2 as is.
for pair in pistol:weapon2 shotgun:weapon4 rifle:weapon8 machinegun:weapon9; do
  magick "$GUNS_DIR/${pair#*:}.png" -resize 256x256! -strip "$TMP/${pair%%:*}.png"
done

node -e '
const fs = require("fs"), path = require("path");
const { readRgba, writeWebp } = require(process.argv[1]);
(async () => {
  for (const f of fs.readdirSync(process.argv[2])) {
    if (!f.endsWith(".png")) continue;
    const { data, width, height } = await readRgba(path.join(process.argv[2], f));
    const dest = path.join(process.argv[3], "models", f.replace(/\.png$/, ".webp"));
    await writeWebp(data, width, height, dest, { quality: 85 });
  }
})();
' "$REPO_DIR/scripts/webp.js" "$TMP" "$OUT"

# Skybox (our own: stars + a faint nebula)
bash "$EXAMPLE_DIR/tools/make-skybox.sh" "$OUT/images/skybox_space.jpg"
