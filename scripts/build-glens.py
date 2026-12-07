#!/usr/bin/env python3
"""Builds public/terrain-glens and src/terrainManifestGlens.json (the "glens" region).

Usage: python3 -I scripts/build-glens.py <terr50_gagg_gb.zip> <opmplc_essh_nn.zip> <lidar dir with derived/*_5m.npy>

Sources (all Open Government Licence; contains OS data (c) Crown copyright and database right 2026):
  * OS Terrain 50, NN tiles: base heights everywhere, bilinear-resampled to the region cell size.
  * Scottish Public Sector LiDAR DTM (Phases 1 and 2), pre-averaged to 5 m on the user's Mac, then to 10 m here.
    Where present it replaces the base. Near the edge of coverage the LiDAR-minus-base difference fades out
    over FADE_METRES so there is no cliff where the datasets meet.
  * OS OpenMap Local NN: SurfaceWater_Area (lochs) and Woodland polygons set the water and wood bits.
Same chunk format as build-terrain.py: int16 = round(height_m * 5) * 4 + wood * 2 + water.
Not built for this region: buildings and roads/rails (OpenMap line features); chunks list, buildingChunks [] and no mapChunks.
"""
import io, json, pathlib, re, sys, zipfile
import numpy as np
import shapefile
from PIL import Image, ImageDraw
from scipy import ndimage

WEST, SOUTH, SPAN = 260_000, 705_000, 40_000     # British National Grid, inside square NN
CELL, CHUNK = 10, 200                            # 10 m posts, 2 km chunks
SIZE = SPAN // CELL
FADE_METRES = 300
ORIGIN = (WEST + SPAN / 2, SOUTH + SPAN / 2)     # world (0, 0) is the middle of the region

terr, openmap, lidar_dir = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3])

# --- OS Terrain 50 base, then resample to CELL ---
base50 = np.full((SPAN // 50, SPAN // 50), np.nan, dtype=np.float32)
bundle = zipfile.ZipFile(terr)
for name in bundle.namelist():
    if not re.search(r"data/nn/nn\d\d_", name):
        continue
    tile = zipfile.ZipFile(io.BytesIO(bundle.read(name)))
    lines = tile.read(next(n for n in tile.namelist() if n.lower().endswith(".asc"))).decode().split("\n")
    header = {k.lower(): float(v) for k, v in (l.split() for l in lines if l[:1].isalpha())}
    values = np.array(" ".join(l for l in lines if not l[:1].isalpha()).split(), dtype=np.float32)
    rows = values.reshape(int(header["nrows"]), int(header["ncols"]))[::-1]  # south first
    col = int(round((header["xllcorner"] - WEST) / 50))
    row = int(round((header["yllcorner"] - SOUTH) / 50))
    r0, c0 = max(row, 0), max(col, 0)
    r1, c1 = min(row + rows.shape[0], base50.shape[0]), min(col + rows.shape[1], base50.shape[1])
    if r1 > r0 and c1 > c0:
        base50[r0:r1, c0:c1] = rows[r0 - row:r1 - row, c0 - col:c1 - col]
print("terrain 50 coverage", round(100 * float((~np.isnan(base50)).mean()), 1), "%")
base50 = np.where(np.isnan(base50), np.nanmin(base50), base50)
# Posts sit at cell centres: zoom maps 50 m samples onto CELL samples (bilinear).
base = ndimage.zoom(base50, 50 / CELL, order=1, mode="nearest").astype(np.float32)
base = base[:SIZE, :SIZE]

# --- LiDAR at CELL ---
tiles = {"NN72": (275_000, 720_000), "NN73": (272_000, 732_000), "NN82": (280_000, 720_000),
         "NN90": (290_000, 700_000), "NN91": (290_000, 710_000), "NN70SE": (275_000, 700_000)}
lidar = np.full((SIZE, SIZE), np.nan, dtype=np.float32)
for path in sorted(lidar_dir.glob("derived/*_5m.npy")):
    key = path.name.split("_")[0]
    if key not in tiles:
        continue
    a = np.load(path)                                   # row 0 is north, 5 m cells
    h, w = a.shape
    k = CELL // 5
    h2, w2 = h // k * k, w // k * k
    blocks = a[:h2, :w2].reshape(h2 // k, k, w2 // k, k)
    valid = (~np.isnan(blocks)).sum(axis=(1, 3))
    mean = np.where(valid >= k * k - 1, np.nanmean(np.where(np.isnan(blocks), np.nan, blocks), axis=(1, 3)), np.nan)
    mean = mean[::-1]                                   # south first
    west, south = tiles[key]
    col, row = (west - WEST) // CELL, (south - SOUTH) // CELL
    r0, c0 = max(row, 0), max(col, 0)
    r1, c1 = min(row + mean.shape[0], SIZE), min(col + mean.shape[1], SIZE)
    if r1 > r0 and c1 > c0:
        piece = mean[r0 - row:r1 - row, c0 - col:c1 - col]
        target = lidar[r0:r1, c0:c1]
        lidar[r0:r1, c0:c1] = np.where(np.isnan(target), piece, target)
has = ~np.isnan(lidar)
print("lidar coverage of region", round(100 * float(has.mean()), 2), "%")

# --- merge with a fading offset so the datasets meet without a step ---
diff = np.where(has, lidar - base, 0).astype(np.float32)
distance, (ii, jj) = ndimage.distance_transform_edt(~has, return_indices=True)
near = diff[ii, jj]
fade = np.clip(1 - distance * CELL / FADE_METRES, 0, 1)
height = np.where(has, lidar, base + near * fade).astype(np.float32)
print("height range", float(height.min()), float(height.max()), "mean |lidar-base| m", round(float(np.abs(diff[has]).mean()), 2))

# --- OpenMap Local: lochs and woods ---
om = zipfile.ZipFile(openmap)
def polygons(layer):
    for name in sorted(om.namelist()):
        if name.endswith(f"_{layer}.shp"):
            dbf = name[:-4] + ".dbf"
            reader = shapefile.Reader(shp=io.BytesIO(om.read(name)), dbf=io.BytesIO(om.read(dbf)))
            for shape in reader.iterShapes():
                if shape.shapeType not in (5, 15, 25):
                    continue
                x0, y0, x1, y1 = shape.bbox
                if x1 < WEST or x0 > WEST + SPAN or y1 < SOUTH or y0 > SOUTH + SPAN:
                    continue
                bounds = list(shape.parts) + [len(shape.points)]
                yield [np.array(shape.points[a:b]) for a, b in zip(bounds, bounds[1:])]

def raster(layer):
    image = Image.new("1", (SIZE, SIZE), 0)
    draw = ImageDraw.Draw(image)
    for rings in polygons(layer):
        for ring in rings:
            pixels = (ring - (WEST, SOUTH)) / CELL - 0.5
            x, y = ring[:, 0], ring[:, 1]
            outer = np.sum(x[:-1] * y[1:] - x[1:] * y[:-1]) < 0  # clockwise
            draw.polygon([tuple(p) for p in pixels], fill=1 if outer else 0)
    return np.array(image, dtype=bool)

water = raster("SurfaceWater_Area")
wood = raster("Woodland") & ~water
print("water km2", round(float(water.sum()) * CELL * CELL / 1e6, 1), "wood km2", round(float(wood.sum()) * CELL * CELL / 1e6, 1))

encoded = (np.round(height * 5).astype(np.int32) * 4 + wood * 2 + water).astype("<i2")
padded = np.pad(encoded, ((0, 1), (0, 1)), mode="edge")

out = pathlib.Path("public/terrain-glens")
out.mkdir(parents=True, exist_ok=True)
for old in out.glob("*.bin"):
    old.unlink()
padded[::4, ::4].tofile(out / "overview.bin")
chunks = []
n = SIZE // CHUNK
for cz in range(n):
    for cx in range(n):
        padded[cz * CHUNK:(cz + 1) * CHUNK + 1, cx * CHUNK:(cx + 1) * CHUNK + 1].tofile(out / f"c_{cx}_{cz}.bin")
        chunks.append(cz * n + cx)

manifest = {
    "region": "glens",
    "buildingChunks": [], "cellMetres": CELL, "chunkCells": CHUNK, "chunksPerSide": n,
    "westMetres": round(WEST + CELL / 2 - ORIGIN[0], 1), "southMetres": round(SOUTH + CELL / 2 - ORIGIN[1], 1),
    "runway": {"lengthMetres": 0, "headingRadians": 0, "elevationMetres": 0},
    "chunks": chunks,
    "originBng": [ORIGIN[0], ORIGIN[1]],
}
pathlib.Path("src/terrainManifestGlens.json").write_text(json.dumps(manifest) + "\n")
# Preview for checking: 40 m hillshade.
small = height[::4, ::4]
gy, gx = np.gradient(small, 40)
shade = np.clip(0.55 + (gx - gy) * 0.9, 0, 1)
Image.fromarray((shade[::-1] * 255).astype("uint8")).save("/tmp/glens_preview.png")
print("chunks", len(chunks), "mb", round(sum(p.stat().st_size for p in out.glob('*.bin')) / 1e6, 1))
