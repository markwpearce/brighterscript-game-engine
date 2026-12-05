#!/usr/bin/env bash
# Generates src/images/skybox_space.jpg: stars plus a faint coloured nebula band, 2048x512
# (a 360 x 90 degree cylindrical panorama). Needs ImageMagick (`magick`). Usage: make-skybox.sh [out.jpg]
set -euo pipefail

EXAMPLE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$EXAMPLE_DIR/src/images/skybox_space.jpg}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
W=2048
H=512

# Nebula clouds: two plasmas blended, then made to wrap by cross-fading with a copy rolled half a width.
magick -size ${W}x${H} -seed 477 plasma:'#2a3cff'-'#d02a90' -blur 0x8 -colorspace sRGB "$TMP/p1.png"
magick -size ${W}x${H} -seed 91 plasma:'#101040'-'#20c0b0' -blur 0x10 -colorspace sRGB "$TMP/p2.png"
magick "$TMP/p1.png" "$TMP/p2.png" -compose blend -define compose:args=50 -composite "$TMP/plasma.png"
# mask: 0 at both edges, 1 at the centre
magick -size ${H}x${W} gradient:black-white -rotate -90 -function Polynomial -4,4,0 "$TMP/mask.png"
magick "$TMP/plasma.png" -roll +$((W / 2))+0 "$TMP/plasma.png" "$TMP/mask.png" -composite "$TMP/neb_tile.png"

# Band: strongest across the middle, fading to black toward the poles.
magick -size ${W}x${H} gradient:black-white -function Polynomial -4,4,0 -evaluate pow 1.5 "$TMP/band.png"
magick "$TMP/neb_tile.png" -modulate 100,140 -level 25%,85% "$TMP/band.png" -compose multiply -composite \
  -evaluate multiply 0.42 "$TMP/neb.png"

# Stars: many dim, some medium (cool tint), a few bright with a small glow.
magick -size ${W}x${H} xc:black -seed 11 +noise Random -channel G -separate +channel -threshold 99.4% -blur 0x0.6 -level 0,60% \
  -evaluate multiply 0.55 "$TMP/s_dim.png"
magick -size ${W}x${H} xc:black -seed 12 +noise Random -channel G -separate +channel -threshold 99.8% -blur 0x0.7 -level 0,50% \
  -fill '#bcd0ff' -tint 60 "$TMP/s_mid.png"
magick -size ${W}x${H} xc:black -seed 13 +noise Random -channel G -separate +channel -threshold 99.97% -morphology Dilate Disk:1 \
  \( +clone -blur 0x3 -evaluate multiply 1.5 \) -compose screen -composite "$TMP/s_bright.png"

magick "$TMP/neb.png" "$TMP/s_dim.png" -compose screen -composite \
  "$TMP/s_mid.png" -compose screen -composite \
  "$TMP/s_bright.png" -compose screen -composite \
  -quality 88 "$OUT"
