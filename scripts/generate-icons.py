"""Regenerate the desktop icons and standalone signatures from the app SVG."""
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image
from resvg_py import svg_to_bytes

root = Path(__file__).resolve().parents[1]
icons = root / "frontend/src/assets/icons"
native = root / "desktop/icons"
source = (icons / "gentum-app.svg").read_text()
ElementTree.fromstring(source)
tile = source[source.index("<defs>"):source.index("</svg>")]

# Outline Inter Bold so a standalone signature needs no installed fonts.
font = TTFont(icons.parent / "fonts/inter-latin-wght-normal.woff2")
glyphs = font.getGlyphSet(location={"wght": 700})
scale = 60 / font["head"].unitsPerEm
pen = SVGPathPen(glyphs, ntos=lambda value: str(round(value, 2)))
x = 96
for letter in "Gentum":
    glyph = glyphs[font.getBestCmap()[ord(letter)]]
    glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 61)))
    x += glyph.width * scale - 2.7

for name, start, end in [
    ("brand", "#79acff", "#80ed99"),
    ("mark", "#245cd1", "#067344"),
]:
    signature = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 80">
  <title>Gentum</title>
  <g transform="scale(.15625)">
    {tile.strip()}
  </g>
  <linearGradient id="word" x2="100%" y2="35%">
    <stop stop-color="{start}"/>
    <stop offset="1" stop-color="{end}"/>
  </linearGradient>
  <path fill="url(#word)" d="{pen.getCommands()}"/>
</svg>
"""
    (icons / f"gentum-{name}.svg").write_text(signature, encoding="utf-8", newline="\n")

sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
png = svg_to_bytes(svg_string=source, width=512, height=512)
(native / "icon.png").write_bytes(png)
with Image.open(BytesIO(png)) as image:
    frames = [Image.open(BytesIO(svg_to_bytes(svg_string=source, width=n, height=n))) for n in sizes]
    image.save(native / "icon.ico", append_images=frames, sizes=[(n, n) for n in sizes])
with Image.open(native / "icon.ico") as ico:
    for n in sizes:
        frame = ico.ico.getimage((n, n))
        assert frame.size == (n, n)
        assert all(frame.getpixel((x, y))[3] == 0 for x in (0, n-1) for y in (0, n-1))
