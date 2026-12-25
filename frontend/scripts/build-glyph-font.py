"""Regenerate with uv run --with fonttools scripts/build-glyph-font.py."""
import ast
import re
from math import cos, sin, pi
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ui = Path(__file__).resolve().parents[1] / 'src/components/ui'
source = (ui / 'glyph-text.tsx').read_text()
columns = re.findall(r"""(\w|'[^']+'|"[^"]+"): (\[[0-9, ]+\])""", source)
glyphs = {'.notdef': TTGlyphPen(None).glyph()}
metrics = {'.notdef': (600, 0)}
cmap = {}

# Match GlyphText's seven rows, one-column advance gap and .76-pitch round strokes.
for key, pattern in columns:
    char = ast.literal_eval(key) if len(key) > 1 else key
    cells = ast.literal_eval(pattern)
    name = f'uni{ord(char):04X}'
    cmap[ord(char)] = name
    pen = TTGlyphPen(None)
    dense = char == '製'
    pitch = 700 / 11 if dense else 100
    radius = round(pitch * (.45 if dense else .38))
    for col, bits in enumerate(cells):
        for row in range(bits.bit_length()):
            if not bits & (1 << row):
                continue
            x = round((col + .5) * pitch)
            y = 700 - round((row + .5) * pitch)
            pen.moveTo((x, y + radius))
            for i in range(8):
                angle = (i + 1) * pi / 4
                mid = angle - pi / 8
                control = radius / cos(pi / 8)
                pen.qCurveTo((x + round(sin(mid) * control), y + round(cos(mid) * control)),
                             (x + round(sin(angle) * radius), y + round(cos(angle) * radius)))
            pen.closePath()
    glyphs[name] = pen.glyph()
    metrics[name] = (800 if dense else 100 * (len(cells) + 1), 12)

font = FontBuilder(1000, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap(cmap)
font.setupGlyf(glyphs)
for name, glyph in glyphs.items():
    metrics[name] = (metrics[name][0], getattr(glyph, 'xMin', 0))
font.setupHorizontalMetrics(metrics)
font.setupHorizontalHeader(ascent=850, descent=-150)
font.setupNameTable({'familyName': 'Shiba Matrix', 'styleName': 'Regular'})
font.setupOS2(sTypoAscender=850, sTypoDescender=-150, usWinAscent=850, usWinDescent=150)
font.setupPost()
font.font['head'].created = font.font['head'].modified = 3800000000
font.font.flavor = 'woff'
font.save(ui / 'shiba-matrix.woff')
