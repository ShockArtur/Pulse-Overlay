#!/usr/bin/env python3
"""Generates the app/tray icons. Requires Pillow (only needed when editing assets)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
RESOURCES = ROOT / "resources"
BUILD.mkdir(exist_ok=True)
RESOURCES.mkdir(exist_ok=True)

S = 1024
CYAN = (34, 211, 238)
VIOLET = (139, 92, 246)
INK = (8, 13, 24)
WHITE = (240, 249, 255)


def lerp(a: int, b: int, t: float) -> int:
    return round(a + (b - a) * t)


canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((40, 40, S - 40, S - 40), radius=238, fill=255)

gradient = Image.new("RGBA", (S, S))
pixels = gradient.load()
for y in range(S):
    for x in range(S):
        t = min(1.0, max(0.0, (x / S * 0.45) + (y / S * 0.55)))
        r = lerp(CYAN[0], VIOLET[0], t)
        g = lerp(CYAN[1], VIOLET[1], t)
        b = lerp(CYAN[2], VIOLET[2], t)
        pixels[x, y] = (r, g, b, 255)

inner = Image.new("RGBA", (S, S), (0, 0, 0, 0))
inner_draw = ImageDraw.Draw(inner)
inner_draw.rounded_rectangle((70, 70, S - 70, S - 70), radius=214, fill=(*INK, 236))
# subtle inner glow
inner_draw.rounded_rectangle(
    (70, 70, S - 70, S - 70), radius=214, outline=(255, 255, 255, 26), width=4
)

canvas.paste(gradient, (0, 0), mask)
canvas.alpha_composite(inner)

# pulse line with glow
line_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
line_draw = ImageDraw.Draw(line_layer)
points = [(225, 548), (342, 548), (405, 420), (476, 660), (548, 492), (610, 548), (795, 548)]
line_draw.line(points, fill=(*WHITE, 255), width=38, joint="curve")
line_draw.ellipse((778, 531, 812, 565), fill=(*WHITE, 255))

glow = line_layer.filter(ImageFilter.GaussianBlur(24))
glow.putalpha(glow.getchannel("A").point(lambda value: min(255, value * 2)))
canvas.alpha_composite(glow)
canvas.alpha_composite(line_layer)

# top-right status dot
dot = Image.new("RGBA", (S, S), (0, 0, 0, 0))
dot_draw = ImageDraw.Draw(dot)
dot_draw.ellipse((730, 205, 806, 281), fill=(103, 232, 249, 255))
dot_glow = dot.filter(ImageFilter.GaussianBlur(20))
canvas.alpha_composite(dot_glow)
canvas.alpha_composite(dot)

icon_512 = canvas.resize((512, 512), Image.Resampling.LANCZOS)
icon_512.save(BUILD / "icon.png", "PNG")
icon_256 = canvas.resize((256, 256), Image.Resampling.LANCZOS)
icon_256.save(RESOURCES / "icon.png", "PNG")
icon_512.save(
    BUILD / "icon.ico",
    format="ICO",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)

# tray icon: transparent background, high-contrast pulse
T = 128
tray = Image.new("RGBA", (T, T), (0, 0, 0, 0))
draw = ImageDraw.Draw(tray)
tray_points = [(8, 66), (30, 66), (44, 34), (61, 96), (78, 52), (92, 66), (120, 66)]
draw.line(tray_points, fill=(*WHITE, 255), width=10, joint="curve")
draw.ellipse((111, 57, 129, 75), fill=(*WHITE, 255))
tray.resize((32, 32), Image.Resampling.LANCZOS).save(RESOURCES / "tray.png", "PNG")
tray.resize((64, 64), Image.Resampling.LANCZOS).save(RESOURCES / "tray@2x.png", "PNG")

print("Generated build/icon.png, build/icon.ico, resources/icon.png, resources/tray.png")
