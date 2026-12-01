#!/usr/bin/env python3
"""Builds the item icon strip from the source art in art/items/: 64 x 64 each, on black, in one row.

    python3 tools/item-icons.py src/images/item_icons.png

Needs ImageMagick (`magick`). The order is the `icon` index in src/source/Items.bs: longsword,
Bloodrune Greatsword, Warden's Blade, Knight's Shield, Kite Shield, draught, coin, Chieftain's
Tusk, Barrow Flask, Oak Buckler, Ethereal Light. Append new icons at the end so the indices don't move.

The weapons and the first shields are the OSARE paintings of the Isometric Hero items the knight
is rendered from. coin_render.png and kite_shield_render.png were rendered in Blender from
coin03.blend and Kite Shield 1.fbx (its "Textures 1"), front three-quarter, lit warm from the
upper left. ethereal_light.png is drawn by tools/ethereal-light-icon.js. See CREDITS.md.
"""
import os
import subprocess
import sys

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "art", "items")

# Each icon: its source file and the ImageMagick steps that make it a 64 x 64 on black
FIT = ["-resize", "64x64"]
ICONS = [
    ("osare_longsword.png", FIT),
    ("osare_greatsword.png", FIT),
    ("osare_shortsword.png", FIT),
    ("osare_shield.png", FIT),
    ("kite_shield_render.png", ["-trim", "+repage", "-sigmoidal-contrast", "5,35%", "-modulate", "108,115"] + FIT),
    # the red round flask on the bottom row, its grey ground taken down to black
    ("hjm-flasks.png", ["-crop", "110x200+555+355", "+repage", "-level", "13%,100%", "-fuzz", "6%", "-trim", "+repage",
                        "-resize", "64x62"]),
    ("coin_render.png", ["-trim", "+repage", "-resize", "52x52"]),
    ("tusk.jpg", ["-fuzz", "10%", "-trim", "+repage", "-resize", "62x62"]),
    # the empty flask, the same cut as the draught
    ("hjm-flasks.png", ["-crop", "110x200+20+355", "+repage", "-level", "13%,100%", "-fuzz", "6%", "-trim", "+repage",
                        "-resize", "64x62"]),
    ("osare_buckler.png", FIT),
    ("ethereal_light.png", FIT),
]


def icon_args(source, steps):
    # -gravity is a setting and outlives the parentheses: reset it so crops measure from the corner
    return (["(", "-gravity", "NorthWest", os.path.join(ART, source)] + steps
            + ["-background", "black", "-gravity", "center", "-extent", "64x64", "-alpha", "remove", "-alpha", "off", ")"])


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    command = ["magick"]
    for source, steps in ICONS:
        command += icon_args(source, steps)
    command += ["+append", "-strip", "-depth", "8", sys.argv[1]]
    subprocess.run(command, check=True)


if __name__ == "__main__":
    main()
