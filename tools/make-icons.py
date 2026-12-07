#!/usr/bin/env python3
"""Generate toolbar/store icons from the master logo.

Trims transparent padding (ignoring near-invisible alpha speckle), centres the
artwork on a square canvas with a small margin, and writes one PNG per size.
Usage: python3 tools/make-icons.py  (requires Pillow)
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src/images/landcat-logo-v1.png'
OUT = ROOT / 'src/images/icons'
SIZES = [16, 32, 48, 64, 128]
NOISE = 16      # alpha below this is treated as transparent
MARGIN = 0.04   # fraction of the square left empty on each side

im = Image.open(SRC).convert('RGBA')
r, g, b, a = im.split()
a = a.point(lambda v: 0 if v < NOISE else v)
im = Image.merge('RGBA', (r, g, b, a)).crop(a.getbbox())

side = round(max(im.size) / (1 - 2 * MARGIN))
square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
square.paste(im, ((side - im.width) // 2, (side - im.height) // 2))

OUT.mkdir(exist_ok=True)
for s in SIZES:
    square.resize((s, s), Image.LANCZOS).save(OUT / f'icon-{s}.png', optimize=True)
    print(f'icon-{s}.png')
