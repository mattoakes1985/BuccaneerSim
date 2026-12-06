#!/usr/bin/env python3
"""Builds public/terrain/v_*.bin ground features from OS OpenMap Local (Open Government Licence).

Usage: python3 -I scripts/build-map.py <openmap shp zip> [<more zips>...]
Run after build-terrain.py (it clears public/terrain/*.bin).
Contains OS data (c) Crown copyright and database right 2026.

Each file is little-endian int16: repeated [type, ringCount, (pointCount, x, z * pointCount) * ringCount],
in metres from the chunk's south-west sample.
"""
import collections, io, json, pathlib, sys, zipfile
import numpy as np
import shapefile

manifest = json.loads(pathlib.Path("src/terrainManifest.json").read_text())
CHUNK = manifest["chunkCells"] * manifest["cellMetres"]
SIDE = manifest["chunksPerSide"]
WEST, SOUTH, CELL = 220_000, 770_000, manifest["cellMetres"]
# National Grid position of chunk (0, 0)'s south-west sample.
BASE = np.array([WEST + CELL / 2, SOUTH + CELL / 2])
WOOD, WATER, STREAM, MINOR, MAIN, PRIMARY, RAIL = range(7)

def simplify(points, tolerance):
    keep = np.zeros(len(points), bool)
    keep[[0, -1]] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        line = points[b] - points[a]
        rel = points[a + 1:b] - points[a]
        length = np.hypot(*line)
        distance = np.abs(line[0] * rel[:, 1] - line[1] * rel[:, 0]) / length if length > 0 else np.hypot(*rel.T)
        i = int(np.argmax(distance))
        if distance[i] > tolerance:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return points[keep]

chunks = collections.defaultdict(list)
counts = collections.Counter()

def add(kind, rings):
    rings = [r - BASE for r in rings if len(r) >= 2]
    if not rings:
        return
    low = np.min([r.min(axis=0) for r in rings], axis=0)
    high = np.max([r.max(axis=0) for r in rings], axis=0)
    counts[kind] += 1
    for cz in range(max(0, int(low[1] // CHUNK)), min(SIDE - 1, int(high[1] // CHUNK)) + 1):
        for cx in range(max(0, int(low[0] // CHUNK)), min(SIDE - 1, int(high[0] // CHUNK)) + 1):
            record = [kind, len(rings)]
            for ring in rings:
                local = np.clip(np.round(ring - (cx * CHUNK, cz * CHUNK)), -32767, 32767)
                record.append(len(local))
                record.extend(local.astype(int).ravel().tolist())
            chunks[cz * SIDE + cx].extend(record)

LAYERS = {"Woodland": (WOOD, 5), "SurfaceWater_Area": (WATER, 3), "SurfaceWater_Line": (STREAM, 5), "Road": (MINOR, 3), "RailwayTrack": (RAIL, 3)}
for archive in sys.argv[1:]:
    bundle = zipfile.ZipFile(archive)
    for name in sorted(bundle.namelist()):
        layer = name[3:-4]
        if not name.endswith(".shp") or layer not in LAYERS:
            continue
        kind, tolerance = LAYERS[layer]
        part = lambda ext: io.BytesIO(bundle.read(name[:-3] + ext)) if name[:-3] + ext in bundle.namelist() else None
        reader = shapefile.Reader(shp=part("shp"), shx=part("shx"), dbf=part("dbf"), encoding="latin-1")
        fields = [f[0] for f in reader.fields[1:]] if layer == "Road" else []
        records = reader.iterRecords() if layer == "Road" else None
        for shape in reader.iterShapes():
            bounds = list(shape.parts) + [len(shape.points)]
            rings = [simplify(np.array(shape.points[a:b]), tolerance) for a, b in zip(bounds, bounds[1:]) if b - a >= 2]
            road = kind
            if layer == "Road":
                label = next(records)[fields.index("CLASSIFICA")]
                counts[label] += 1
                road = PRIMARY if label.startswith(("Motorway", "Primary", "A Road")) else MAIN if label.startswith("B Road") else MINOR
            add(road, rings)

out = pathlib.Path("public/terrain")
for old in out.glob("v_*.bin"):
    old.unlink()
for key, data in chunks.items():
    np.array(data, dtype="<i2").tofile(out / f"v_{key % SIDE}_{key // SIDE}.bin")
manifest["mapChunks"] = sorted(chunks)
pathlib.Path("src/terrainManifest.json").write_text(json.dumps(manifest) + "\n")
print(dict(counts))
