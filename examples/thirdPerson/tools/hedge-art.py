#!/usr/bin/env python3
"""Draws the hedge round the forest's open ground (32 px per metre, like the crypt's art).

    python3 tools/hedge-art.py src/sprites [preview.png]

Writes forest_hedge.webp: 64 x 80 (2 m along, 2.5 m up), tiling left/right, opaque: clumps of
dark leaves, lighter on top, near black at the roots. Lossless WebP. With a second path, also
writes a preview tiled three times. Needs ImageMagick (`magick`) to write the images.
"""
import importlib.util
import math
import os
import random
import sys

_spec = importlib.util.spec_from_file_location("crypt_art", os.path.join(os.path.dirname(__file__), "crypt-art.py"))
crypt_art = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(crypt_art)
Image = crypt_art.Image
shade = crypt_art.shade

WIDTH = 64
HEIGHT = 80
LEAVES = [(34, 58, 30), (40, 66, 34), (30, 50, 28), (46, 72, 38), (38, 60, 26)]


def hedge(rng):
    img = Image(WIDTH, HEIGHT, (14, 22, 14, 255))
    # Leaf clumps, back to front, wrapping left/right so it tiles
    for _ in range(900):
        x = rng.randrange(WIDTH)
        y = rng.randrange(HEIGHT)
        r = rng.uniform(1.2, 3.2)
        # lit from above: lighter toward the top, darker toward the roots
        k = 1.25 - 0.75 * (y / HEIGHT) + rng.uniform(-0.12, 0.12)
        colour = shade(rng.choice(LEAVES), k)
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                if dx * dx + dy * dy <= r * r and 0 <= y + dy < HEIGHT:
                    img.put(x + dx, y + dy, colour, wrap=True)
        # a highlight on the clump's upper left
        img.put(x - 1, y - 1, shade(colour, 1.25), wrap=True)
    # Shadowy gaps between clumps
    for _ in range(140):
        x, y = rng.randrange(WIDTH), rng.randrange(8, HEIGHT)
        img.put(x, y, (10, 16, 10), wrap=True)
    # Roots: darken the bottom fifth
    for y in range(HEIGHT - 16, HEIGHT):
        k = 1 - (y - (HEIGHT - 16)) / 16 * 0.6
        for x in range(WIDTH):
            p = img.get(x, y)
            img.put(x, y, (int(p[0] * k), int(p[1] * k), int(p[2] * k)))
    return img


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    img = hedge(random.Random(4127))
    img.write(os.path.join(out, "forest_hedge.webp"))
    if len(sys.argv) > 2:
        preview = Image(WIDTH * 3, HEIGHT, (0, 0, 0, 255))
        for y in range(HEIGHT):
            for x in range(WIDTH * 3):
                preview.put(x, y, tuple(img.get(x, y)[:3]))
        preview.write(sys.argv[2])


if __name__ == "__main__":
    main()
