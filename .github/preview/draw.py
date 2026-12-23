"""Draws the status pictures: python3 draw.py <marcellus.woff2>  (needs fonttools and brotli)

GitHub shows no web fonts inside pictures, so the words are drawn as shapes. Colours: the game's ember, bronze and ice.
"""
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1])
glyphs, names, metrics = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]


def words(text, x, y, size, right=False, spacing=0.0):
    scale = size / font["head"].unitsPerEm
    width = sum(metrics[names[ord(c)]][0] * scale + spacing for c in text) - spacing
    x -= width if right else 0
    pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    for c in text:
        glyphs[names[ord(c)]].draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
        x += metrics[names[ord(c)]][0] * scale + spacing
    return pen.getCommands(), width


STATES = {  # title, line below, words on the right, light, dark, text, breathing
    "live": ("Preview is live", "Try it on your Mac or phone", "Open", "#ffd08a", "#ff8a2e", "#ffd08a", False),
    "building": ("Building the preview", "Ready in a minute or two", "", "#ffd08a", "#b98246", "#f1dfc2", True),
    "failed": ("Preview failed", "The log tells why", "Log", "#ff9a80", "#c8321e", "#ffb3a0", False),
    "conflict": ("Conflicts with main", "A new preview comes once they are solved", "", "#ff9a80", "#c8321e", "#ffb3a0", False),
    "closed": ("Preview closed", "This pull request is finished", "", "#a9d8ee", "#4d7f9b", "#a9d8ee", False),
}

for state, (title, line, action, light, dark, text, breathing) in STATES.items():
    big, _ = words(title, 104, 46, 27)
    small, _ = words(line, 104, 70, 14.5, spacing=0.3)
    button = ""
    if action:
        label, width = words(action, 672, 54.5, 19, right=True)
        left = 672 - width - 22
        button = (
            f'<rect x="{left:.1f}" y="28" width="{width + 44:.1f}" height="40" rx="20" fill="{dark}" fill-opacity=".16" '
            f'stroke="{dark}" stroke-width="1.5"/><path d="{label}" fill="{light}"/>'
        )
    pulse = '<animate attributeName="opacity" values="1;.35;1" dur="2.4s" repeatCount="indefinite"/>' if breathing else ""
    Path(__file__).with_name(f"{state}.svg").write_text(f"""<svg xmlns="http://www.w3.org/2000/svg" width="720" height="96" viewBox="0 0 720 96">
<defs>
<radialGradient id="g" cx="54" cy="48" r="210" gradientUnits="userSpaceOnUse"><stop stop-color="{dark}" stop-opacity=".5"/><stop offset="1" stop-color="{dark}" stop-opacity="0"/></radialGradient>
<linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{light}"/><stop offset="1" stop-color="{dark}"/></linearGradient>
</defs>
<rect x="1" y="1" width="718" height="94" rx="14" fill="#0d1118"/>
<g><rect x="1" y="1" width="718" height="94" rx="14" fill="url(#g)"/>{pulse}</g>
<rect x="1" y="1" width="718" height="94" rx="14" fill="none" stroke="#b98246" stroke-opacity=".55" stroke-width="1.5"/>
<path d="M54 18 72 40 54 78 36 40Z" fill="url(#c)"/>
<path d="M54 18 61 41 54 78 47 41Z" fill="#fff" fill-opacity=".28"/>
<path d="M36 40 47 41 54 18 61 41 72 40 61 41 54 78 47 41Z" fill="none" stroke="#0d1118" stroke-opacity=".45" stroke-linejoin="round"/>
<path d="{big}" fill="{text}"/>
<path d="{small}" fill="#f1dfc2" fill-opacity=".72"/>
{button}
</svg>
""")
