"""Original texture artwork for 892 NAS XT869 (R-002), Ark Royal 1973.

The texture contains two side elevations, two wing plans, tank paint and
paint chips in rest coordinates. Project before cutting the rig so the
markings stay on their panels through the entire actuator travel.
"""
from io import BytesIO

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SIZE = 2048
SCALE = 2
GREY = (77, 87, 97)
WHITE = (233, 235, 231)
NAVY = (35, 53, 94)
RED = (171, 37, 38)
BLACK = (28, 33, 37)
GOLD = (242, 183, 37)
METAL = (125, 128, 127)


def side_coordinates(z, y, sign):
    return 1024 - 91 * sign * z, (545 if sign < 0 else 0) + 510 - 87 * y


def wing_coordinates(x, z, upper):
    # Nose up on the page: +X, the left wing, is on the left from above and on the right from below.
    return 1024 + (-1 if upper else 1) * 127 * x, (1302 if upper else 1745) - 46 * z


def side_uv(skin, sign):
    return np.stack(side_coordinates(skin[..., 2], skin[..., 1], sign), axis=-1) / SIZE


def wing_uv(skin, upper):
    return np.stack(wing_coordinates(skin[..., 0], skin[..., 2], upper), axis=-1) / SIZE


def tank_uv(skin):
    x = np.full(skin.shape[:-1], 160)
    return np.stack((x, 2003 - 32 * skin[..., 1]), axis=-1) / SIZE


def chip_uv(colour):
    return np.array([{"grey": 1904, "white": 1936, "metal": 1968, "dark": 2000}[colour], 2014]) / SIZE


def paint_texture():
    artwork = Image.new("RGB", (SIZE * SCALE, SIZE * SCALE), GREY)
    draw = ImageDraw.Draw(artwork)
    glyph_font = ImageFont.load_default(size=100)

    def pixels(x, y):
        return round(x * SCALE), round(y * SCALE)

    def polygon(project, points, colour):
        draw.polygon([pixels(*project(*point)) for point in points], fill=colour)

    def line(project, points, colour, width=1):
        draw.line([pixels(*project(*point)) for point in points], fill=colour, width=width * SCALE)

    def ellipse(project, x, y, rx, ry, colour):
        a, b = project(x - rx, y - ry), project(x + rx, y + ry)
        draw.ellipse([pixels(min(a[0], b[0]), min(a[1], b[1])),
                      pixels(max(a[0], b[0]), max(a[1], b[1]))], fill=colour)

    def roundel(project, x, y, radius):
        ellipse(project, x, y, radius, radius, NAVY)
        ellipse(project, x, y, radius * .68, radius * .68, WHITE)
        ellipse(project, x, y, radius * .34, radius * .34, RED)

    def lettering(project, x, y, width, height, text, colour):
        bounds = glyph_font.getbbox(text, stroke_width=1)
        mask = Image.new("L", (bounds[2] - bounds[0], bounds[3] - bounds[1]))
        ImageDraw.Draw(mask).text((-bounds[0], -bounds[1]), text, font=glyph_font, fill=255, stroke_width=1)
        a, b = project(x - width / 2, y - height / 2), project(x + width / 2, y + height / 2)
        corner = pixels(min(a[0], b[0]), min(a[1], b[1]))
        size = pixels(abs(a[0] - b[0]), abs(a[1] - b[1]))
        glyph = mask.resize(size, Image.Resampling.LANCZOS)
        artwork.paste(colour, corner, glyph)

    for sign in (1, -1):
        def side(z, y):
            return side_coordinates(z, y, sign)

        # White below the wing root, curving up along the forward fuselage.
        polygon(side, [(-11.2, 0), (11.2, 0), (11.2, 1.48), (7.7, 1.57), (5.5, 1.55),
                       (3.9, 1.48), (1.3, 1.43), (-4.2, 1.44), (-5.8, 1.58), (-8.5, 2.25),
                       (-11.2, 2.55)], WHITE)
        # Bare aft shroud and the black radome, with the seam beneath the flash.
        polygon(side, [(-11.2, .5), (-5.81, .5), (-5.81, 2.45), (-6.48, 2.83), (-8.45, 3.33),
                       (-11.2, 3.35)], METAL)
        polygon(side, [(7.87, .3), (11.2, .3), (11.2, 3.25), (7.98, 3.25)], BLACK)
        for z, upper in [(-6.05, 2.55), (-6.38, 2.75), (-6.91, 2.92), (-7.38, 3.09)]:
            line(side, [(z, 1.0), (z - .14, upper)], (102, 107, 108))
        for z, y in [(5.33, 2.40), (6.16, 2.40), (-1.50, 2.25), (-3.1, 2.11)]:
            line(side, [(z - .24, y), (z - .24, y + .20), (z + .20, y + .20), (z + .20, y),
                        (z - .24, y)], (65, 75, 84))

        lettering(side, 6.44, 2.23, 1.10, .40, "002", WHITE)

        roundel(side, 3.67, 2.15, .46)
        lettering(side, -3.95, 3.10, 2.69, .24, "ROYAL NAVY", WHITE)
        lettering(side, -5.17, 2.87, .64, .14, "XT869", WHITE)
        for z, y in [(5.18, 2.75), (6.35, 2.72)]:
            polygon(side, [(z - .11, y + .10), (z + .11, y + .10), (z, y - .13)], RED)
            line(side, [(z - .053, y + .04), (z + .053, y + .04)], WHITE)
        polygon(side, [(5.82, 1.95), (6.04, 1.95), (6.04, 2.03), (6.23, 1.89),
                       (6.04, 1.77), (6.04, 1.85), (5.82, 1.85)], GOLD)

        # 892 Squadron's red fin flash, elongated white diamond and black omega.
        polygon(side, [(-6.00, 3.66), (-9.06, 5.43), (-10.16, 3.66)], RED)
        polygon(side, [(-9.06, 5.43), (-9.51, 4.08), (-9.06, 3.67), (-8.61, 4.08)], WHITE)
        curve = [(-9.06 + .218 * np.cos(a), 4.18 + .43 * np.sin(a))
                 for a in np.linspace(-.50, np.pi + .50, 48)]
        line(side, curve, BLACK, 3)
        line(side, [(-9.26, 3.98), (-9.38, 3.98)], BLACK, 3)
        line(side, [(-8.86, 3.98), (-8.74, 3.98)], BLACK, 3)
        lettering(side, -9.80, 4.91, .26, .40, "R", WHITE)

    for upper in (True, False):
        def wing(x, z):
            return wing_coordinates(x, z, upper)

        if not upper:
            draw.rectangle([pixels(0, 1536), pixels(SIZE, 1969)], fill=WHITE)
        for sign in (-1, 1):
            # Naval wing roundels sit on the folding outer panels.
            roundel(wing, sign * 5.78, -2.72, .58 if upper else .53)
            if not upper:
                lettering(wing, sign * 3.38, -1.54, 2.41, .56, "XT869", BLACK)
            for z, x0, x1 in [(1.05, 2.02, 2.81), (-.78, 1.42, 3.38), (-2.57, 1.45, 2.47)]:
                line(wing, [(sign * x0, z), (sign * x1, z - .22)], (70, 79, 89) if upper else (211, 215, 210))
    draw.rectangle([pixels(0, 1979), pixels(220, 2016)], fill=WHITE)
    draw.rectangle([pixels(0, 1970), pixels(220, 1979)], fill=GREY)
    for colour, x in [(GREY, 1904), (WHITE, 1936), (METAL, 1968), (BLACK, 2000)]:
        draw.rectangle([pixels(x - 12, 2002), pixels(x + 12, 2026)], fill=colour)

    out = BytesIO()
    artwork.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(out, format="PNG", optimize=True)
    return out.getvalue()
