#!/usr/bin/env python3
"""The app icons, from one frame of the app itself (build/icon-source.png: the Vortex mode, rendered by the film's
renderer — film/tools/render.js look --cfg '{"mode":"VORTEX","raw":true,"audio":"audio/features3","start":3700,
"preroll":300,"frames":1}' at SWIRL_SCALE=2, cropped to the 1400 px square round the spiral).

    python3 app/scripts/icons.py            (from the repository root; needs Pillow)

Writes
    app/build/icon.png, icon.icns, icon.ico    desktop: the swirl on a black rounded square, with the margin and
                                               shadow of the macOS icon grid (Windows and Linux use the same picture)
    mobile/assets/icon-only.png                iOS, and Android's legacy icon: full bleed (the system rounds it)
    mobile/assets/icon-background.png          Android's adaptive icon: the swirl is the background layer ...
    mobile/assets/icon-foreground.png          ... and the foreground layer is empty
    mobile/assets/splash.png, splash-dark.png  a black launch screen with the swirl small in the middle
(the mobile sizes are then made from these by `npm run assets` in mobile/)."""
import os
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BUILD = os.path.join(ROOT, 'app', 'build')
ASSETS = os.path.join(ROOT, 'mobile', 'assets')
os.makedirs(ASSETS, exist_ok=True)

art = Image.open(os.path.join(BUILD, 'icon-source.png')).convert('RGB')


def squircle_mask(size, box, radius, scale=4):
    """an antialiased rounded square (drawn 4x and scaled down)"""
    m = Image.new('L', (size * scale, size * scale), 0)
    x0, y0, x1, y1 = (v * scale for v in box)
    ImageDraw.Draw(m).rounded_rectangle((x0, y0, x1, y1), radius=radius * scale, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def framed(art, size, zoom=1.0):
    """the art filling a size x size square, zoomed in about its middle"""
    w = art.width / zoom
    c = (art.width - w) / 2
    return art.crop((round(c), round(c), round(c + w), round(c + w))).resize((size, size), Image.LANCZOS)


# ---------------------------------------------------------------- desktop: the macOS grid (824 px body on 1024)
S, BODY = 1024, 824
off = (S - BODY) // 2
body = framed(art, BODY, 1.08)
# a faint light from above, and the edge kept dark, so the shape reads on a dark Dock as on a light one
grad = Image.linear_gradient('L').resize((BODY, BODY)).point(lambda v: int(26 * (1 - v / 255) ** 2))
body = ImageChops.add(body, Image.merge('RGB', (grad, grad, grad)))
mask = squircle_mask(S, (off, off, off + BODY, off + BODY), 185)
icon = Image.new('RGBA', (S, S), (0, 0, 0, 0))
shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
shadow.putalpha(mask.point(lambda v: int(v * 0.42)))
shadow = shadow.transform((S, S), Image.AFFINE, (1, 0, 0, 0, 1, -12)).filter(ImageFilter.GaussianBlur(14))
icon.alpha_composite(shadow)
layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
layer.paste(body, (off, off))
layer.putalpha(mask)
icon.alpha_composite(layer)
# a hairline round the edge
edge = squircle_mask(S, (off, off, off + BODY, off + BODY), 185)
inner = squircle_mask(S, (off + 2, off + 2, off + BODY - 2, off + BODY - 2), 183)
ring = ImageChops.subtract(edge, inner).point(lambda v: int(v * 0.16))
line = Image.new('RGBA', (S, S), (255, 255, 255, 0))
line.putalpha(ring)
icon.alpha_composite(line)

icon.save(os.path.join(BUILD, 'icon.png'))
icon.save(os.path.join(BUILD, 'icon.icns'), sizes=[(16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024)])
# Windows: small sizes from the picture without the shadow margin, so the swirl is not lost in a 16 px icon
tight = icon.crop((off - 8, off - 8, off + BODY + 8, off + BODY + 8))
tight.save(os.path.join(BUILD, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

# ---------------------------------------------------------------- mobile
full = framed(art, S, 1.0)
full.save(os.path.join(ASSETS, 'icon-only.png'))
full.save(os.path.join(ASSETS, 'icon-background.png'))
Image.new('RGBA', (S, S), (0, 0, 0, 0)).save(os.path.join(ASSETS, 'icon-foreground.png'))
splash = Image.new('RGB', (2732, 2732), (0, 0, 0))
dot = framed(art, 520, 1.25)
round_mask = Image.new('L', (520 * 4, 520 * 4), 0)
ImageDraw.Draw(round_mask).ellipse((0, 0, 520 * 4 - 1, 520 * 4 - 1), fill=255)
round_mask = round_mask.resize((520, 520), Image.LANCZOS).filter(ImageFilter.GaussianBlur(10))
splash.paste(dot, ((2732 - 520) // 2, (2732 - 520) // 2), round_mask)
splash.save(os.path.join(ASSETS, 'splash.png'))
splash.save(os.path.join(ASSETS, 'splash-dark.png'))

for f in ('app/build/icon.png', 'app/build/icon.icns', 'app/build/icon.ico', 'mobile/assets/icon-only.png', 'mobile/assets/splash.png'):
    print(f'{f:32s} {os.path.getsize(os.path.join(ROOT, f)) // 1024:6d} KB')
