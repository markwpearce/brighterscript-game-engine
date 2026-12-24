#!/usr/bin/env python3
"""Draws the crypt's textures and props (32 px per metre, like the knight).

    python3 tools/crypt-art.py src/sprites [preview.png]

Writes crypt_wall.webp (one 2 x 4 m wall segment, tiles left/right), crypt_floor.webp (flagstones,
tiles both ways), crypt_alcove.webp (a niche with a seated skeleton, hung on a wall),
crypt_rubble.webp, crypt_block.webp, crypt_bones.webp, crypt_skulls.webp and crypt_ribs.webp
(cut-outs, base on the bottom row), as lossless WebP, and the Black Keep's keep_wall.webp and
keep_floor.webp, the same sizes as the crypt's. The altar is a model (tools/make-props.py).
With a second path, also writes a preview of the wall and floor tiled, to check the seams.
Needs ImageMagick (`magick`) to write the images.
"""
import math
import os
import random
import subprocess
import sys
import tempfile

MORTAR = (22, 20, 19)


class Image:
    def __init__(self, width, height, fill=(0, 0, 0, 0)):
        self.width = width
        self.height = height
        self.px = [list(fill) for _ in range(width * height)]

    def get(self, x, y):
        return self.px[(y % self.height) * self.width + (x % self.width)]

    def put(self, x, y, rgb, alpha=255, wrap=False):
        if wrap:
            x %= self.width
            y %= self.height
        elif x < 0 or y < 0 or x >= self.width or y >= self.height:
            return
        p = self.px[y * self.width + x]
        if alpha >= 255 or p[3] == 0:
            p[0], p[1], p[2] = rgb
            p[3] = max(p[3], alpha)
        else:
            t = alpha / 255.0
            for i in range(3):
                p[i] = int(p[i] * (1 - t) + rgb[i] * t)
            p[3] = max(p[3], alpha)

    def rect(self, x0, y0, x1, y1, rgb, wrap=False):
        for y in range(int(y0), int(y1)):
            for x in range(int(x0), int(x1)):
                self.put(x, y, rgb, wrap=wrap)

    def ellipse(self, cx, cy, rx, ry, rgb, alpha=255):
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
                if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1:
                    self.put(x, y, rgb, alpha)

    def line(self, x0, y0, x1, y1, rgb, width=1.0):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            t = i / steps
            self.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2, width / 2, rgb)

    def write(self, path):
        with tempfile.TemporaryDirectory() as tmp:
            pam = os.path.join(tmp, "image.pam")
            with open(pam, "wb") as f:
                f.write(f"P7\nWIDTH {self.width}\nHEIGHT {self.height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n".encode())
                f.write(bytes(v for p in self.px for v in p))
            # Lossless for .webp; the preview's extension picks its own format
            subprocess.run(["magick", pam, "-strip", "-define", "webp:lossless=true", "-define", "webp:exact=true", path], check=True)


def shade(rgb, k):
    return tuple(max(0, min(255, int(c * k))) for c in rgb)


def stone_colour(rng):
    base = rng.choice([(92, 86, 78), (84, 80, 76), (98, 90, 80), (78, 74, 70), (88, 84, 82)])
    return shade(base, rng.uniform(0.8, 1.1))


def fill_stone(img, x0, y0, x1, y1, rgb, rng, wrap):
    """A block with a lit top-left edge, a dark bottom-right edge and grain."""
    for y in range(y0, y1):
        for x in range(x0, x1):
            k = rng.uniform(0.9, 1.08)
            if y == y0 or x == x0:
                k *= 1.18
            elif y == y1 - 1 or x == x1 - 1:
                k *= 0.7
            img.put(x, y, shade(rgb, k), wrap=wrap)


def wall(rng):
    """64 x 128: courses of blocks with a period of 64 px, so segments tile side by side."""
    img = Image(64, 128, (*MORTAR, 255))
    y = 0
    course = 0
    while y < 128:
        h = min(rng.choice([14, 16, 18]), 128 - y)
        offset = (course % 2) * rng.choice([8, 16, 24])
        x = 0
        while x < 64:
            w = min(rng.choice([16, 24, 32]), 64 - x)
            fill_stone(img, offset + x + 1, y + 1, offset + x + w - 1, y + h - 1, stone_colour(rng), rng, True)
            x += w
        y += h
        course += 1
    # Damp and grime near the floor, and a few cracks
    for yy in range(96, 128):
        k = 1 - (yy - 96) / 32 * 0.35
        for xx in range(64):
            p = img.get(xx, yy)
            img.put(xx, yy, (int(p[0] * k * 0.92), int(p[1] * k), int(p[2] * k * 0.9)))
    for _ in range(5):
        x, yy = rng.randrange(64), rng.randrange(128)
        for _ in range(rng.randrange(4, 10)):
            img.put(x, yy, MORTAR, wrap=True)
            x += rng.choice([-1, 0, 1])
            yy += 1
    return img


def floor(rng):
    """128 x 128 (8 m at 16 texels per metre): flagstones in uneven rows, tiling both ways."""
    img = Image(128, 128, (*MORTAR, 255))
    y = 0
    while y < 128:
        h = min(rng.choice([12, 14, 16]), 128 - y)
        if 128 - (y + h) < 10:
            h = 128 - y
        start = rng.randrange(128)
        x = 0
        while x < 128:
            w = rng.choice([10, 13, 16, 18])
            if 128 - (x + w) < 8:
                w = 128 - x
            rgb = shade(stone_colour(rng), 0.85)
            for yy in range(y + 1, y + h - 1):
                for xx in range(x + 1, x + w - 1):
                    k = rng.uniform(0.88, 1.08)
                    if yy == y + 1 or xx == x + 1:
                        k *= 1.12
                    img.put(start + xx, yy, shade(rgb, k), wrap=True)
            x += w
        y += h
    return img


BONE = (196, 186, 160)
BONE_DARK = (120, 112, 96)


def alcove(rng):
    """64 x 80 (2 x 2.5 m): an arched niche with a seated skeleton, framed in stone."""
    img = Image(64, 80)
    # Stone frame then the dark recess, both arched
    for (inset, rgb) in [(0, (70, 66, 62)), (5, (14, 12, 12))]:
        cx, top, half = 32, 10 + inset, 26 - inset
        for y in range(top, 80):
            for x in range(32 - half, 32 + half):
                arch_y = top + half - math.sqrt(max(0, half * half - (x + 0.5 - cx) ** 2))
                if y >= arch_y:
                    img.put(x, y, shade(rgb, rng.uniform(0.9, 1.08)) if inset == 0 else rgb)
    # Seated skeleton: skull, spine, ribs, arms, pelvis, legs drawn up
    img.ellipse(32, 36, 5, 5.5, BONE)
    img.ellipse(30, 36, 1.4, 1.6, (20, 18, 16))
    img.ellipse(34, 36, 1.4, 1.6, (20, 18, 16))
    img.rect(30, 40, 35, 42, BONE_DARK)
    img.line(32, 42, 32, 60, BONE, 2)
    for i in range(5):
        y = 46 + i * 2.5
        img.line(26 + i * 0.6, y, 38 - i * 0.6, y, BONE, 1.2)
    img.line(26, 45, 22, 56, BONE, 1.5)
    img.line(22, 56, 27, 63, BONE, 1.5)
    img.line(38, 45, 42, 56, BONE, 1.5)
    img.line(42, 56, 37, 63, BONE, 1.5)
    img.ellipse(32, 62, 6, 3, BONE)
    img.line(27, 63, 20, 70, BONE, 2)
    img.line(20, 70, 26, 79, BONE, 2)
    img.line(37, 63, 44, 70, BONE, 2)
    img.line(44, 70, 38, 79, BONE, 2)
    return img


def rubble(rng):
    """48 x 16 (1.5 x 0.5 m): a heap of broken blocks."""
    img = Image(48, 16)
    for _ in range(14):
        w, h = rng.randrange(5, 12), rng.randrange(4, 8)
        x = rng.randrange(0, 48 - w)
        mid = 1 - abs(x + w / 2 - 24) / 24
        y = 16 - h - int(rng.uniform(0, 7) * mid)
        fill_stone(img, x, y, x + w, y + h, stone_colour(rng), rng, False)
    return img


def bones(rng):
    """40 x 12 (1.25 x 0.4 m): a scatter of bones and a skull."""
    img = Image(40, 12)
    for _ in range(7):
        x0, y0 = rng.uniform(3, 37), rng.uniform(7, 11)
        a = rng.uniform(-0.5, 0.5)
        length = rng.uniform(6, 12)
        x1, y1 = x0 + math.cos(a) * length, y0 + math.sin(a) * length * 0.3
        img.line(x0, y0, x1, y1, shade(BONE, rng.uniform(0.75, 1)), 1.4)
        img.ellipse(x0, y0, 1.2, 1.2, BONE)
        img.ellipse(x1, y1, 1.2, 1.2, BONE)
    img.ellipse(20, 7, 4, 3.5, BONE)
    img.ellipse(18.5, 7, 1, 1.1, (20, 18, 16))
    img.ellipse(21.5, 7, 1, 1.1, (20, 18, 16))
    return img


def skulls(rng):
    """32 x 16 (1 x 0.5 m): skulls heaped against a wall."""
    img = Image(32, 16)
    for (x, y, r) in [(7, 12, 3.6), (14, 12.5, 3.8), (22, 12, 3.6), (27, 13, 3), (10, 7.5, 3.5), (18, 7.5, 3.6), (14, 3.5, 3.2)]:
        x += rng.uniform(-0.6, 0.6)
        img.ellipse(x, y, r, r * 0.9, shade(BONE, rng.uniform(0.8, 1)))
        img.ellipse(x - r * 0.4, y, r * 0.25, r * 0.3, (20, 18, 16))
        img.ellipse(x + r * 0.4, y, r * 0.25, r * 0.3, (20, 18, 16))
    return img


def ribs(rng):
    """40 x 14 (1.25 x 0.45 m): a fallen skeleton, ribs, spine and long bones, a skull at one end."""
    img = Image(40, 14)
    img.line(9, 10, 27, 10, BONE_DARK, 1.6)
    for i in range(6):
        x = 11 + i * 2.6
        img.line(x, 10, x - 1.5, 4 + abs(i - 2.5) * 0.6, shade(BONE, rng.uniform(0.85, 1)), 1.1)
        img.line(x, 10, x - 1, 12.5, shade(BONE, 0.8), 1)
    img.ellipse(28.5, 10.5, 3.5, 2, BONE)
    img.line(31, 11, 38, 12.5, BONE, 1.4)
    img.line(30, 12, 36, 13.2, shade(BONE, 0.85), 1.4)
    img.line(10, 9, 3, 12, BONE, 1.2)
    img.ellipse(5.5, 9, 3.5, 3.2, BONE)
    img.ellipse(4.3, 8.6, 0.9, 1, (20, 18, 16))
    img.ellipse(6.7, 8.6, 0.9, 1, (20, 18, 16))
    return img


def block(rng):
    """48 x 24 (1.5 x 0.75 m): a broken carved block fallen from the vault, and the chips off it."""
    img = Image(48, 24)
    base = (86, 82, 78)
    top, t = [], 8
    for x in range(48):
        t = max(7, min(10, t + rng.choice([-1, 0, 0, 1])))
        top.append(t)
    for x in range(5, 36):
        # broken off to the right: the top falls away
        t = top[x] + max(0, x - 26)
        for y in range(t, 24):
            k = rng.uniform(0.88, 1.06) * (1.2 if y == t else 1) * (0.8 if y > 19 else 1)
            img.put(x, y, shade(base, k))
    for x in range(7, 26):
        img.put(x, 14, shade(base, 0.6))
        img.put(x, 17, shade(base, 0.6))
        if x % 4 == 0:
            img.put(x, 15, shade(base, 0.7))
            img.put(x, 16, shade(base, 0.7))
    img.line(19, 10, 22, 15, shade(base, 0.45), 1)
    img.line(22, 15, 20, 23, shade(base, 0.45), 1)
    for _ in range(8):
        w, h = rng.randrange(3, 7), rng.randrange(2, 5)
        x = rng.choice([rng.randrange(0, 4), rng.randrange(36, 44)])
        fill_stone(img, x, 24 - h, min(48, x + w), 24, stone_colour(rng), rng, False)
    return img


KEEP_MORTAR = (14, 12, 14)
KEEP_RED = (138, 32, 28)


def keep_stone(rng):
    base = rng.choice([(98, 92, 100), (88, 84, 94), (106, 98, 104), (92, 90, 98)])
    return shade(base, rng.uniform(0.85, 1.1))


def keep_wall(rng):
    """64 x 128: big dressed blocks in even courses with a red band at 3 m, tiling side by side."""
    img = Image(64, 128, (*KEEP_MORTAR, 255))
    for course, y in enumerate(range(0, 128, 16)):
        offset = (course % 2) * 16
        for x in range(0, 64, 32):
            fill_stone(img, offset + x + 1, y + 1, offset + x + 31, y + 15, keep_stone(rng), rng, True)
    # the band: a diamond every metre between two dark lines
    for x in range(64):
        for y in range(28, 38):
            diamond = abs(x % 32 - 15.5) / 2 + abs(y - 32.5) < 4.5
            k = rng.uniform(0.88, 1.08)
            img.put(x, y, shade((186, 142, 78) if diamond else KEEP_RED, k))
        img.put(x, 27, KEEP_MORTAR)
        img.put(x, 38, KEEP_MORTAR)
    # soot rising from the floor
    for y in range(104, 128):
        k = 1 - (y - 104) / 24 * 0.4
        for x in range(64):
            img.put(x, y, shade(img.get(x, y)[:3], k))
    return img


def keep_floor(rng):
    """128 x 128 (8 m): 1 m slabs, dark and darker in a chequer, a few cracked."""
    img = Image(128, 128, (*KEEP_MORTAR, 255))
    for row in range(8):
        for col in range(8):
            base = (108, 100, 106) if (row + col) % 2 == 0 else (72, 62, 70)
            x, y = col * 16, row * 16
            fill_stone(img, x, y, x + 15, y + 15, shade(base, rng.uniform(0.9, 1.1)), rng, False)
            if rng.random() < 0.15:
                cx, cy = x + rng.randrange(3, 12), y + 1
                while cy < y + 14:
                    img.put(cx, cy, KEEP_MORTAR)
                    cx = max(x + 1, min(x + 13, cx + rng.choice([-1, 0, 1])))
                    cy += 1
    return img


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    rng = random.Random(1347)
    images = {
        "crypt_wall": wall(rng),
        "crypt_floor": floor(rng),
        "crypt_alcove": alcove(rng),
        "crypt_rubble": rubble(rng),
        "crypt_bones": bones(rng),
        "crypt_skulls": skulls(rng),
        "crypt_ribs": ribs(rng),
        "crypt_block": block(rng),
        # last, so the ones above keep their random numbers
        "keep_wall": keep_wall(rng),
        "keep_floor": keep_floor(rng),
    }
    for name, img in images.items():
        img.write(os.path.join(out, name + ".webp"))
    if len(sys.argv) > 2:
        w, f = images["crypt_wall"], images["crypt_floor"]
        preview = Image(w.width * 3 + 8 + f.width * 2, max(w.height, f.height * 2), (40, 0, 40, 255))
        for y in range(w.height):
            for x in range(w.width * 3):
                preview.put(x, y, tuple(w.get(x, y)[:3]))
        for y in range(f.height * 2):
            for x in range(f.width * 2):
                preview.put(w.width * 3 + 8 + x, y, tuple(f.get(x, y)[:3]))
        preview.write(sys.argv[2])


if __name__ == "__main__":
    main()
