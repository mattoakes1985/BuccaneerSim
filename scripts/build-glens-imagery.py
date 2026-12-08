#!/usr/bin/env python3
"""Builds the glens ground-colour tiles public/terrain-glens/i_<cx>_<cz>.jpg from a Sentinel-2 L2A scene.

Usage: python3 -I scripts/build-glens-imagery.py <glens_rgb_dn_10m.npy>
The .npy is B04,B03,B02 reprojected to British National Grid on the build-glens.py grid (E 260000-300000,
N 705000-745000, 10 m, row 0 north, uint16 digital numbers, reflectance = DN / 10000).

Source scene: S2A_MSIL2A_20210825T113321_N0500_R080_T30VVH (25 Aug 2021, 0% cloud over the block).
Contains modified Copernicus Sentinel data 2021 (Copernicus Sentinel Data legal notice: free, full and open).

Pipeline: tone-map to display colour; divide out the shading the sun baked into the photo (using a hillshade
from the terrain at the scene's approximate sun position) so the game's own lighting is not applied twice;
cut into the 2 km terrain chunks, south edge first, as JPEGs.
"""
import json, math, pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage

CELL, CHUNK, SIZE = 10, 200, 4000
SUN_AZIMUTH, SUN_ELEVATION = 170.0, 43.5   # degrees; approximate for 11:35 UTC on 25 Aug at 56.4 N 3.9 W (computed, not read from metadata)
SHADING_STRENGTH = 0.8

terrain = pathlib.Path("public/terrain-glens")
manifest = json.loads(pathlib.Path("src/terrainManifestGlens.json").read_text())
n = manifest["chunksPerSide"]
heights = np.zeros((SIZE, SIZE), dtype=np.float32)
for cz in range(n):
    for cx in range(n):
        block = np.fromfile(terrain / f"c_{cx}_{cz}.bin", "<i2").reshape(CHUNK + 1, CHUNK + 1)
        heights[cz * CHUNK:(cz + 1) * CHUNK, cx * CHUNK:(cx + 1) * CHUNK] = (block[:CHUNK, :CHUNK] >> 2) / 5

dn = np.load(sys.argv[1]).astype(np.float32) / 10000.0
rgb = np.clip(dn * 3.2, 0, 1) ** (1 / 2.2)           # display tone map
rgb = rgb[::-1]                                       # row 0 south, like the terrain

smooth = ndimage.gaussian_filter(heights, 1.0)
dzdy, dzdx = np.gradient(smooth, CELL)
az, el = math.radians(SUN_AZIMUTH), math.radians(SUN_ELEVATION)
sun = np.array([math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)])
lit = (-dzdx * sun[0] - dzdy * sun[1] + sun[2]) / np.sqrt(dzdx ** 2 + dzdy ** 2 + 1)
ratio = np.clip(lit / sun[2], 0.35, 1.9)
flat = np.clip(rgb / (ratio[..., None] ** SHADING_STRENGTH), 0, 1)
lochs = np.zeros_like(heights, dtype=bool)

out = terrain
for cz in range(n):
    for cx in range(n):
        tile = flat[cz * CHUNK:(cz + 1) * CHUNK, cx * CHUNK:(cx + 1) * CHUNK]
        Image.fromarray((tile * 255 + 0.5).astype("uint8")).save(out / f"i_{cx}_{cz}.jpg", quality=86)
Image.fromarray((flat[::-1][::4, ::4] * 255).astype("uint8")).save("/tmp/glens_albedo_preview.png")
print("tiles", n * n, "mb", round(sum(p.stat().st_size for p in out.glob("i_*.jpg")) / 1e6, 1))
