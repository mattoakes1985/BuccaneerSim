#!/usr/bin/env python3
"""Builds public/terrain from OS Terrain 50 (Open Government Licence).

Usage: python3 -I scripts/build-terrain.py <zip of 10 km Terrain 50 tile zips> <zip of OpenMap Local shp files>
The second zip holds <square>_Building, _ImportantBuilding and _Woodland .shp files.
Contains OS data (c) Crown copyright and database right 2026.

Each terrain sample is int16: round(height_m * 5) * 4 + woodland * 2 + water.
Each building is five float32: x, z, length, width, heading (OS footprint as an oriented box).
"""
import io, json, math, pathlib, sys, zipfile
import numpy as np
import shapefile
from PIL import Image, ImageDraw
from scipy import ndimage

WEST, SOUTH, SPAN, CELL, CHUNK = 220_000, 770_000, 160_000, 50, 200
SIZE = SPAN // CELL  # 3200 posts, each at the centre of its 50 m cell

def to_osgb(lat, lon):
    """WGS84 to British National Grid (Helmert + transverse Mercator, a few metres)."""
    la, lo = math.radians(lat), math.radians(lon)
    a, b = 6378137.0, 6356752.314245
    e2 = 1 - (b / a) ** 2
    nu = a / math.sqrt(1 - e2 * math.sin(la) ** 2)
    x, y, z = nu * math.cos(la) * math.cos(lo), nu * math.cos(la) * math.sin(lo), (1 - e2) * nu * math.sin(la)
    s = 20.4894e-6
    rx, ry, rz = (math.radians(v / 3600) for v in (-0.1502, -0.2470, -0.8421))
    x, y, z = (-446.448 + (1 + s) * x - rz * y + ry * z,
               125.157 + rz * x + (1 + s) * y - rx * z,
               -542.060 - ry * x + rx * y + (1 + s) * z)
    a, b = 6377563.396, 6356256.909
    e2 = 1 - (b / a) ** 2
    p = math.hypot(x, y)
    la = math.atan2(z, p * (1 - e2))
    for _ in range(8):
        nu = a / math.sqrt(1 - e2 * math.sin(la) ** 2)
        la = math.atan2(z + e2 * nu * math.sin(la), p)
    lo = math.atan2(y, x)
    F0, lat0, lon0, N0, E0 = 0.9996012717, math.radians(49), math.radians(-2), -100000, 400000
    n = (a - b) / (a + b)
    s_, c, t = math.sin(la), math.cos(la), math.tan(la)
    nu = a * F0 / math.sqrt(1 - e2 * s_ ** 2)
    rho = a * F0 * (1 - e2) / (1 - e2 * s_ ** 2) ** 1.5
    eta2 = nu / rho - 1
    dl, sl = la - lat0, la + lat0
    M = b * F0 * ((1 + n + 1.25 * n**2 + 1.25 * n**3) * dl
                  - (3 * n + 3 * n**2 + 21 / 8 * n**3) * math.sin(dl) * math.cos(sl)
                  + (15 / 8 * n**2 + 15 / 8 * n**3) * math.sin(2 * dl) * math.cos(2 * sl)
                  - 35 / 24 * n**3 * math.sin(3 * dl) * math.cos(3 * sl))
    d = lo - lon0
    north = (M + N0 + nu / 2 * s_ * c * d**2 + nu / 24 * s_ * c**3 * (5 - t**2 + 9 * eta2) * d**4
             + nu / 720 * s_ * c**5 * (61 - 58 * t**2 + t**4) * d**6)
    east = (E0 + nu * c * d + nu / 6 * c**3 * (nu / rho - t**2) * d**3
            + nu / 120 * c**5 * (5 - 18 * t**2 + t**4 + 14 * eta2 - 58 * t**2 * eta2) * d**5)
    return east, north

# UK Mil AIP, EGQS: runway 05/23 thresholds.
runway05 = to_osgb(57 + 41.88 / 60, -(3 + 21.20 / 60))
runway23 = to_osgb(57 + 42.92 / 60, -(3 + 19.34 / 60))
origin = ((runway05[0] + runway23[0]) / 2, (runway05[1] + runway23[1]) / 2)

height = np.full((SIZE, SIZE), -1.5, dtype=np.float32)  # absent tiles are open sea
bundle = zipfile.ZipFile(sys.argv[1])
for name in bundle.namelist():
    if not name.endswith(".zip"):
        continue
    tile = zipfile.ZipFile(io.BytesIO(bundle.read(name)))
    lines = tile.read(next(n for n in tile.namelist() if n.endswith(".asc"))).decode().split("\n")
    header = {k: float(v) for k, v in (l.split() for l in lines if l[:1].isalpha())}
    values = np.array(" ".join(l for l in lines if not l[:1].isalpha()).split(), dtype=np.float32)
    rows = values.reshape(int(header["nrows"]), int(header["ncols"]))[::-1]  # south first
    col = int(header["xllcorner"] - WEST) // CELL
    row = int(header["yllcorner"] - SOUTH) // CELL
    height[row:row + rows.shape[0], col:col + rows.shape[1]] = rows

sea = height <= -1.45
# Inland water is perfectly flat in Terrain 50.
flat = (ndimage.maximum_filter(height, 3) == ndimage.minimum_filter(height, 3)) & ~sea
labels, count = ndimage.label(flat)
sizes = ndimage.sum(flat, labels, np.arange(count + 1))
loch = ndimage.binary_dilation((sizes >= 60)[labels] & flat) & ~sea
height[sea] = -4.0  # seabed under the rendered sea surface

# Level the airfield under both runway ends.
ux, uy = runway23[0] - runway05[0], runway23[1] - runway05[1]
length = length_runway = math.hypot(ux, uy)
ux, uy = ux / length, uy / length
cols, rows_ = np.meshgrid(WEST + (np.arange(SIZE) + 0.5) * CELL - origin[0], SOUTH + (np.arange(SIZE) + 0.5) * CELL - origin[1])
along, across = cols * ux + rows_ * uy, -cols * uy + rows_ * ux
strip = (np.abs(along) <= length / 2) & (np.abs(across) <= 40)
field = float(np.median(height[strip]))
outside = np.maximum(np.maximum(np.abs(along) - (length / 2 + 120), np.abs(across) - 140), 0)
blend = np.clip(outside / 200, 0, 1)
height = np.where((blend < 1) & ~sea, field + (height - field) * blend, height)

openmap = zipfile.ZipFile(sys.argv[2])

def polygons(layer):
    for name in sorted(openmap.namelist()):
        if name.endswith(f"_{layer}.shp"):
            for shape in shapefile.Reader(shp=io.BytesIO(openmap.read(name))).iterShapes():
                bounds = list(shape.parts) + [len(shape.points)]
                yield [np.array(shape.points[a:b]) for a, b in zip(bounds, bounds[1:])]

woods = Image.new("1", (SIZE, SIZE), 0)
draw = ImageDraw.Draw(woods)
for rings in polygons("Woodland"):
    for ring in rings:
        pixels = (ring - (WEST, SOUTH)) / CELL - 0.5
        x, y = ring[:, 0], ring[:, 1]
        outer = np.sum(x[:-1] * y[1:] - x[1:] * y[:-1]) < 0  # clockwise
        draw.polygon([tuple(p) for p in pixels], fill=1 if outer else 0)
wood = np.array(woods, dtype=bool) & ~(sea | loch)

buildings = {}
for layer in ("Building", "ImportantBuilding"):
    for rings in polygons(layer):
        ring = rings[0] - origin
        edges = np.diff(ring, axis=0)
        if len(edges) < 3:
            continue
        axis = edges[np.argmax((edges ** 2).sum(axis=1))]
        axis = axis / np.linalg.norm(axis)
        frame = np.array([axis, [-axis[1], axis[0]]])
        local = ring @ frame.T
        low, high = local.min(axis=0), local.max(axis=0)
        centre = (low + high) / 2 @ frame
        length, width = high - low
        grid = (centre + origin - (WEST, SOUTH)) // (CHUNK * CELL)
        if not (0 <= grid[0] < SIZE // CHUNK and 0 <= grid[1] < SIZE // CHUNK):
            continue
        if abs(centre @ (ux, uy)) <= length_runway / 2 and abs(centre @ (-uy, ux)) <= 40:
            continue
        key = int(grid[1]) * (SIZE // CHUNK) + int(grid[0])
        buildings.setdefault(key, []).append((centre[0], centre[1], length, width, math.atan2(axis[0], axis[1])))

encoded = (np.round(height * 5).astype(np.int32) * 4 + wood * 2 + (sea | loch)).astype("<i2")
padded = np.pad(encoded, ((0, 1), (0, 1)), mode="edge")  # shared chunk edges

out = pathlib.Path("public/terrain")
out.mkdir(parents=True, exist_ok=True)
for old in out.glob("*.bin"):
    old.unlink()
padded[::4, ::4].tofile(out / "overview.bin")
chunks = []
for cz in range(SIZE // CHUNK):
    for cx in range(SIZE // CHUNK):
        block = padded[cz * CHUNK:(cz + 1) * CHUNK + 1, cx * CHUNK:(cx + 1) * CHUNK + 1]
        if np.all((block < 0) & ((block & 1) == 1)):
            continue  # open sea
        block.tofile(out / f"c_{cx}_{cz}.bin")
        chunks.append(cz * (SIZE // CHUNK) + cx)

for key, items in buildings.items():
    np.array(items, dtype="<f4").tofile(out / f"b_{key % (SIZE // CHUNK)}_{key // (SIZE // CHUNK)}.bin")

manifest = {
    "buildingChunks": sorted(buildings),
    "cellMetres": CELL, "chunkCells": CHUNK, "chunksPerSide": SIZE // CHUNK,
    # Position of sample (0, 0) relative to the runway midpoint.
    "westMetres": round(WEST + CELL / 2 - origin[0], 1), "southMetres": round(SOUTH + CELL / 2 - origin[1], 1),
    "runway": {"lengthMetres": round(length_runway, 1), "headingRadians": round(math.atan2(ux, uy), 5), "elevationMetres": round(field, 2)},
    "chunks": chunks,
}
pathlib.Path("src/terrainManifest.json").write_text(json.dumps(manifest) + "\n")
print("origin", origin, "runway", manifest["runway"], "chunks", len(chunks), "loch cells", int(loch.sum()), "buildings", sum(map(len, buildings.values())), "wood km2", int(wood.sum() * 0.0025))
