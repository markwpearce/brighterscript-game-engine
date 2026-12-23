"""Draws src/sprites/vine.png: a hanging jungle vine, pixel art. Drawn hanging, then laid
on its side for DrawableSplineImage: the branch end on the left.

Usage: python3 tools/make-vine.py src/sprites/vine.png
"""
import math, struct, sys, zlib

W, H = 40, 208
px = [[(0, 0, 0, 0) for _ in range(W)] for _ in range(H)]

OUT = (24, 40, 14, 255)
STEM_D = (58, 86, 26, 255)
STEM = (86, 124, 36, 255)
STEM_L = (122, 160, 52, 255)
LEAF_D = (46, 110, 40, 255)
LEAF = (78, 156, 58, 255)
LEAF_L = (140, 206, 84, 255)

def put(x, y, c):
    if 0 <= x < W and 0 <= y < H:
        px[y][x] = c

def disc(cx, cy, r, c):
    for y in range(int(cy - r - 1), int(cy + r + 2)):
        for x in range(int(cx - r - 1), int(cx + r + 2)):
            if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r:
                put(x, y, c)

cx = W / 2
# two strands twisting round each other, thinning towards the tip
strands = []
for s in (0, math.pi):
    pts = []
    for y in range(H):
        t = y / H
        amp = 3.0 * (1 - 0.4 * t)
        pts.append((cx + amp * math.sin(y / 9.0 + s), y, 2.6 * (1 - 0.45 * t)))
    strands.append(pts)
# outline pass, then fill, so the strands read as one rope with an outline
for pts in strands:
    for x, y, r in pts:
        disc(x, y + 0.5, r + 1, OUT)
for i, pts in enumerate(strands):
    for x, y, r in pts:
        disc(x, y + 0.5, r, STEM_D if i else STEM)
        put(int(x - r * 0.4), y, STEM_L)

def leaf(x0, y0, side, size):
    # a pointed leaf hanging down and out from the stem
    pts = []
    for k in range(int(size * 2)):
        t = k / (size * 2)
        lx = x0 + side * (2 + t * size * 1.2)
        ly = y0 + t * size * 1.1
        w = math.sin(t * math.pi) * size * 0.45
        pts.append((lx, ly, w))
    for lx, ly, w in pts:
        disc(lx, ly, w + 1, OUT)
    for lx, ly, w in pts:
        disc(lx, ly, w, LEAF)
    # midrib and highlight
    for lx, ly, w in pts:
        put(int(lx), int(ly), LEAF_D)
        put(int(lx - side), int(ly - w * 0.6), LEAF_L)

side = 1
y = 10
while y < H - 22:
    size = 7.5 - 2.5 * (y / H)
    leaf(cx + side * 1.5, y, side, size)
    side = -side
    y += 19
# a curl at the tip
for k in range(14):
    a = k / 14 * math.pi * 1.4
    disc(cx + 3 * math.sin(a), H - 9 + 3 * -math.cos(a) + 3, 1.6, OUT)
for k in range(14):
    a = k / 14 * math.pi * 1.4
    disc(cx + 3 * math.sin(a), H - 9 + 3 * -math.cos(a) + 3, 0.9, STEM)

# a quarter turn anticlockwise
px = [[px[x][W - 1 - y] for x in range(H)] for y in range(W)]
W, H = H, W

raw = b"".join(b"\x00" + b"".join(struct.pack("BBBB", *p) for p in row) for row in px)
def chunk(t, d):
    return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
open(sys.argv[1], "wb").write(png)
print(W, H, len(png))
