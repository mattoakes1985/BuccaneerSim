#!/usr/bin/env python3
"""Prints the start menu's two paper charts, in the manner of a 1970s military air chart, from the game's own ground data.

Usage: python3 -I scripts/build-briefing-charts.py <font.ttf> <output folder>
Writes moray.png and glens.png: flat print only. build-briefing-props.py turns them into folded paper.
Contains OS data (c) Crown copyright and database right 2026 (Open Government Licence).
"""
import json, pathlib, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager, patheffects
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.colors import LightSource
from scipy import ndimage

FONT, OUT = sys.argv[1], pathlib.Path(sys.argv[2])
font_manager.fontManager.addfont(FONT)
plt.rcParams["font.family"] = font_manager.FontProperties(fname=FONT).get_name()
# Must match `sheets` in src/flightMenu.ts: west, east, south, north in kilometres from the mission origin.
SHEETS = {"moray": (-46, 50, -22, 46), "glens": (-17, 17, -44.1, -20)}
WIDTH = 2400
INK, BROWN, RED, BLUE, PURPLE = "#2b2a2e", "#9a6a3c", "#a8402f", "#3f7fa6", "#5d3a78"
TINTS = ["#d3dcae", "#dfe0b0", "#ebe0ae", "#ecd39a", "#e3bd80", "#d3a267", "#c18a54"]
GRID = (320_350.8, 869_302.6)
TOWNS = [("ELGIN", 3215, 8628, 2), ("Forres", 3035, 8588, 1), ("NAIRN", 2885, 8565, 2), ("INVERNESS", 2666, 8452, 2), ("Burghead", 3115, 8688, 1), ("BUCKIE", 3425, 8655, 2),
         ("Cullen", 3512, 8671, 1), ("BANFF", 3688, 8640, 2), ("Keith", 3430, 8506, 1), ("Rothes", 3278, 8492, 1), ("Cromarty", 2786, 8673, 1), ("TAIN", 2780, 8820, 2),
         ("Dornoch", 2797, 8896, 1), ("Golspie", 2832, 8998, 1), ("HELMSDALE", 3028, 9153, 2), ("Brora", 2907, 9039, 1), ("Fochabers", 3345, 8587, 1), ("Aberlour", 3265, 8430, 1)]

def moray_ground(west, east, south, north, step):
    m = json.loads(pathlib.Path("src/terrainManifest.json").read_text())
    side, cell = m["chunksPerSide"] * m["chunkCells"] + 1, m["cellMetres"]
    ground, sea = np.zeros((side, side), np.float32), np.ones((side, side), bool)
    n = m["chunkCells"]
    for k in m["chunks"]:
        cx, cz = k % m["chunksPerSide"], k // m["chunksPerSide"]
        raw = np.fromfile(f"public/terrain/c_{cx}_{cz}.bin", "<i2").reshape(n + 1, n + 1)
        ground[cz * n:cz * n + n + 1, cx * n:cx * n + n + 1] = (raw >> 2) / 5
        sea[cz * n:cz * n + n + 1, cx * n:cx * n + n + 1] = (raw & 1 > 0) | (raw <= 0)
    return resample(ground, sea, m["westMetres"], m["southMetres"], cell, west, east, south, north, step), m

def glens_ground(west, east, south, north, step):
    m = json.loads(pathlib.Path("src/terrainManifestGlens.json").read_text())
    side = m["chunksPerSide"] * m["chunkCells"] // 4 + 1
    raw = np.fromfile("public/terrain-glens/overview.bin", "<i2").reshape(side, side)
    # The game shifts this block 32 km south, to leave room for a training coast.
    return resample((raw >> 2) / 5, (raw & 1 > 0) | (raw <= 0), m["westMetres"], m["southMetres"] - 32_000, m["cellMetres"] * 4, west, east, south, north, step), m

def resample(ground, sea, west0, south0, cell, west, east, south, north, step):
    x, z = np.arange(west, east, step), np.arange(south, north, step)
    at = np.meshgrid((z - south0) / cell, (x - west0) / cell, indexing="ij")
    return x, z, ndimage.map_coordinates(ground.astype(np.float32), at, order=1, mode="nearest"), ndimage.map_coordinates(sea.astype(np.float32), at, order=1, mode="nearest") > .5

def features(m, box):
    west, east, south, north = box
    size, kinds = m["chunkCells"] * m["cellMetres"], {k: [] for k in range(7)}
    for k in m.get("mapChunks", []):
        cx, cz = k % m["chunksPerSide"], k // m["chunksPerSide"]
        ox, oz = m["westMetres"] + cx * size, m["southMetres"] + cz * size
        if ox > east or ox + size < west or oz > north or oz + size < south: continue
        d, i = np.fromfile(f"public/terrain/v_{cx}_{cz}.bin", "<i2"), 0
        while i < len(d):
            kind, rings = int(d[i]), int(d[i + 1]); i += 2
            for _ in range(rings):
                n = int(d[i]); kinds[kind].append(d[i + 1:i + 1 + 2 * n].reshape(-1, 2) + [ox, oz]); i += 1 + 2 * n
    return kinds

def halo(width=2.4, colour="#f1ecd2"): return [patheffects.withStroke(linewidth=width, foreground=colour, alpha=.85)]

for name, box in SHEETS.items():
    west, east, south, north = [1000 * v for v in box]
    wide, high = east - west, north - south
    step = wide / WIDTH
    (x, z, ground, sea), m = (moray_ground if name == "moray" else glens_ground)(west, east, south, north, step)
    smooth = ndimage.gaussian_filter(ground, 2.2 if name == "moray" else 1.6)
    fig = plt.figure(figsize=(12, 12 * high / wide), dpi=200)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(west, east); ax.set_ylim(south, north); ax.axis("off")
    U = wide / 96_000  # sizes on the ground follow the scale of the sheet
    levels = [-10, 60, 150, 300, 450, 600, 800, 3000]
    ax.set_facecolor("#bcd3d8"); fig.patch.set_facecolor("#bcd3d8")
    land = np.ma.masked_where(sea, smooth)
    ax.contourf(x, z, land, levels=levels, colors=TINTS, antialiased=False)
    shade = LightSource(315, 42).hillshade(smooth, vert_exag=3.2 if name == "moray" else 2, dx=step, dy=-step)
    shade = np.clip((shade - .62) * 1.25, -.5, .35); shade[sea] = 0
    rgba = np.zeros((*shade.shape, 4)); rgba[..., :3] = np.where(shade[..., None] < 0, np.array([.33, .27, .26]), 1.); rgba[..., 3] = np.abs(shade) * np.where(shade < 0, .95, .55)
    ax.imshow(rgba, extent=(west, east, south, north), origin="lower", interpolation="bilinear", zorder=2)
    ax.contour(x, z, land, levels=np.arange(50, 1400, 50), colors=BROWN, linewidths=.28, alpha=.75, zorder=3)
    index = ax.contour(x, z, land, levels=np.arange(200, 1400, 200), colors=BROWN, linewidths=.7, zorder=3)
    ax.clabel(index, fmt=lambda v: f"{v * 3.28084:.0f}", fontsize=5, inline_spacing=1, colors=BROWN)
    # Coastline with the fine blue water lines of a printed sheet.
    away = ndimage.distance_transform_edt(ndimage.binary_opening(sea, iterations=2)) if sea.any() else np.zeros_like(ground)
    if name == "moray": ax.contour(x, z, away, levels=[7, 15, 25, 37], colors=BLUE, linewidths=[.45, .38, .3, .22], alpha=.7, zorder=3)
    ax.contour(x, z, sea.astype(float), levels=[.5], colors="#2f6484", linewidths=.8, zorder=4)
    f = features(m, (west, east, south, north)) if name == "moray" else {k: [] for k in range(7)}
    def big(rings, area): return [r for r in rings if len(r) > 3 and np.ptp(r[:, 0]) * np.ptp(r[:, 1]) > area]
    ax.add_collection(PolyCollection(big(f[0], 6e5), facecolors="#7fa36a", alpha=.42, linewidths=0, zorder=2.5))
    ax.add_collection(PolyCollection(big(f[1], 1.5e5), facecolors="#a9cbd6", edgecolors=BLUE, linewidths=.4, zorder=4))
    ax.add_collection(LineCollection([r for r in f[2] if len(r) > 5], colors=BLUE, linewidths=.32, alpha=.8, zorder=3.5))
    ax.add_collection(LineCollection(f[4], colors=RED, linewidths=.45, alpha=.85, zorder=5))
    ax.add_collection(LineCollection(f[5], colors="#5e2a22", linewidths=1.5, zorder=5)); ax.add_collection(LineCollection(f[5], colors="#c9553f", linewidths=.9, zorder=5.1))
    ax.add_collection(LineCollection(f[6], colors=INK, linewidths=.8, zorder=5.2))
    # Ten-kilometre grid, letters and figures.
    every = 10_000 if name == "moray" else 5_000
    for v in np.arange(np.ceil(west / every) * every, east, every): ax.axvline(v, color=INK, lw=.45, alpha=.55, zorder=6)
    for v in np.arange(np.ceil(south / every) * every, north, every): ax.axhline(v, color=INK, lw=.45, alpha=.55, zorder=6)
    if name == "moray":
        for v in np.arange(np.ceil(west / 1000) * 1000, east, 2000): ax.plot([v, v], [30_000 - 260, 30_000 + 260], color=INK, lw=.35, zorder=6)
        for v in np.arange(np.ceil(south / 1000) * 1000, north, 2000): ax.plot([20_000 - 260, 20_000 + 260], [v, v], color=INK, lw=.35, zorder=6)
        rng = np.random.default_rng(7)
        for label, e, n, rank in TOWNS:
            px, pz = e * 100 - GRID[0], n * 100 - GRID[1]
            if not (west < px < east and south < pz < north): continue
            t = np.linspace(0, 2 * np.pi, 22)[:-1]; r = (900 if rank == 2 else 480) * (1 + .3 * rng.uniform(-1, 1, 21))
            ax.fill(px + r * np.cos(t), pz + r * .8 * np.sin(t), fc="#f0cf4e", ec=INK, lw=.45, zorder=5.5)
            ax.text(px + 1200, pz - 1500, label, fontsize=9.5 if rank == 2 else 7.5, color=INK, path_effects=halo(), zorder=9)
        for px, pz, turn, letters in ((0, 0, 45, "LOSSIEMOUTH"), (-13_900, -5_100, 72, "KINLOSS")):
            ax.add_patch(plt.Circle((px, pz), 1500, fc="none", ec=PURPLE, lw=1.6, zorder=8))
            for a in (turn, turn - 60):
                a = np.radians(90 - a); ax.plot([px - 1250 * np.cos(a), px + 1250 * np.cos(a)], [pz - 1250 * np.sin(a), pz + 1250 * np.sin(a)], color=PURPLE, lw=2, zorder=8)
            ax.text(px, pz + (1900 if letters == "LOSSIEMOUTH" else -3300), letters, fontsize=8, color=PURPLE, ha="center", path_effects=halo(), zorder=9)
            ax.add_patch(plt.Circle((px, pz), 9_260, fc="none", ec=PURPLE, lw=.9, ls=(0, (9, 4)), alpha=.8, zorder=7))
        for text, px, pz, size, turn in (("M O R A Y    F I R T H", 6_000, 13_500, 21, 9), ("Dornoch Firth", -37_500, 14_600, 8, 22), ("SPEY BAY", 13_500, 1_800, 8, -8)):
            ax.text(px, pz, text, fontsize=size, color="#2d6a92", rotation=turn, ha="center", style="italic", zorder=7)
        # A danger area of the period's kind. Its shape is made up, like the practice ships inside it.
        area = np.array([(21_500, 17_500), (43_000, 20_500), (44_500, 38_500), (24_000, 38_500)])
        ax.add_patch(plt.Polygon(area, fc="none", ec=BLUE, lw=0, hatch="////", alpha=.18, zorder=6)); ax.add_patch(plt.Polygon(area, fc="none", ec="#2d5f93", lw=1.5, zorder=7))
        ax.text(27_200, 19_800, "DANGER AREA\nSFC - 22 000", fontsize=7.5, color="#2d5f93", path_effects=halo(2, "#bcd3d8"), zorder=8)
        cx, cz, R = -31_000, 34_000, 7_200
    else:
        cx, cz, R = 12_600, -24_600, 2_300
    # Compass rose, with magnetic north about nine degrees west, as it was in the early 1970s.
    for a in range(0, 360, 5):
        t = np.radians(90 - a + 9); inner = .86 if a % 30 == 0 else .91 if a % 10 == 0 else .95
        ax.plot([cx + R * inner * np.cos(t), cx + R * np.cos(t)], [cz + R * inner * np.sin(t), cz + R * np.sin(t)], color=PURPLE, lw=.7, zorder=7)
        if a % 30 == 0: ax.text(cx + R * .74 * np.cos(t), cz + R * .74 * np.sin(t), f"{a // 10:02d}" if a else "N", fontsize=7, color=PURPLE, ha="center", va="center", rotation=-a + 9, zorder=7)
    ax.add_patch(plt.Circle((cx, cz), R, fc="none", ec=PURPLE, lw=.8, zorder=7))
    t = np.radians(99); ax.annotate("", (cx + R * .62 * np.cos(t), cz + R * .62 * np.sin(t)), (cx - R * .45 * np.cos(t), cz - R * .45 * np.sin(t)), arrowprops=dict(arrowstyle="-|>", color=PURPLE, lw=1), zorder=7)
    # Highest ground in each block, in hundreds of feet, printed large in blue.
    block = every * (2 if name == "moray" else 1)
    for bx in np.arange(np.floor(west / block) * block, east, block):
        for bz in np.arange(np.floor(south / block) * block, north, block):
            part = ground[(z >= bz) & (z < bz + block)][:, (x >= bx) & (x < bx + block)]
            if part.size == 0 or part.max() < 60: continue
            j, i = np.unravel_index(part.argmax(), part.shape); px = x[(x >= bx)][i]; pz = z[(z >= bz)][j]
            ax.plot(px, pz, "o", ms=2.4, color=INK, zorder=8); ax.text(px + 500 * U, pz + 300 * U, f"{part.max() * 3.28084:.0f}", fontsize=7, color=INK, path_effects=halo(), zorder=8)
            if bx + block / 2 < east - 2_000 * U and south + 3_000 * U < bz + block / 2 < north - 2_000 * U:
                hundreds = int(np.ceil(part.max() * 3.28084 / 100)) + 1
                ax.text(bx + block / 2, bz + block / 2, f"{hundreds // 10}", fontsize=21, color="#2d5f93", ha="right", va="center", alpha=.85, zorder=8); ax.text(bx + block / 2 + 150 * U, bz + block / 2 + 500 * U, f"{hundreds % 10}", fontsize=14, color="#2d5f93", ha="left", va="center", alpha=.85, zorder=8)
    fig.canvas.draw(); print_ = np.asarray(fig.canvas.buffer_rgba())[..., :3].astype(np.float32); plt.close(fig)
    # The colour plates never line up exactly, and the ink sits unevenly in the paper.
    print_ = np.dstack([np.roll(print_[..., 0], 1, 1), print_[..., 1], np.roll(print_[..., 2], 1, 0)])
    rng = np.random.default_rng(3); grain = ndimage.gaussian_filter(rng.normal(size=print_.shape[:2]), .8) * 9 + ndimage.gaussian_filter(rng.normal(size=print_.shape[:2]), 30) * 90
    print_ = 255 - (255 - print_) * (.93 + grain[..., None] / 255)
    from PIL import Image
    Image.fromarray(np.clip(print_, 0, 255).astype(np.uint8)).save(OUT / f"{name}.png")
    print(name, print_.shape)
