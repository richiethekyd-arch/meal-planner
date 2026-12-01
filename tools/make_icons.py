"""Draws the app icons (a white plate on a green background) as PNG files.

Run this in Terminal from the project folder only if the icon needs changing:
    python3 tools/make_icons.py

Uses only built-in Python, nothing to install.
"""

import math
import struct
import zlib
from pathlib import Path

GREEN_TOP = (52, 160, 108)
GREEN_BOTTOM = (36, 120, 82)
ORANGE = (232, 121, 58)
WHITE = (255, 255, 255)
RIM = (226, 236, 230)


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw(size):
    s = size / 512  # design is drawn on a 512 grid
    cx, cy = 256 * s, 262 * s
    rows = []
    for y in range(size):
        row = bytearray([0])  # PNG filter byte
        for x in range(size):
            px, py = x + 0.5, y + 0.5
            colour = mix(GREEN_TOP, GREEN_BOTTOM, y / size)
            d = math.hypot(px - cx, py - cy)

            # Plate: outer rim, inner well, and an orange "meal" in the middle
            def blend(base, top, edge):
                # soft edge for smooth circles (edge > 0 is inside)
                t = max(0.0, min(1.0, edge + 0.5))
                return mix(base, top, t)

            colour = blend(colour, WHITE, 150 * s - d)
            colour = blend(colour, RIM, 118 * s - d)
            colour = blend(colour, WHITE, 112 * s - d)
            colour = blend(colour, ORANGE, 46 * s - d)
            row += bytes(colour)
        rows.append(bytes(row))

    raw = b"".join(rows)

    def chunk(kind, data):
        c = kind + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


out = Path(__file__).resolve().parent.parent / "icons"
out.mkdir(exist_ok=True)
for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
    (out / name).write_bytes(draw(size))
    print("made", name)
