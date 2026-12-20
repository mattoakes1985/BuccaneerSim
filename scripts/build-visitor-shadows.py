"""Bake the parked CC0 airframes at each apron heading. Requires NumPy and Pillow.

Source and licence details in public/models/CREDITS.md. Run after changing the
models, apron headings, or the fixed winter sun in src/sun.ts.
"""
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "public/models"
# These GLBs have only root meshes with translations, in metres.
FILES = {"jaguar": "jaguar-gr1a", "hercules": "hercules-c3", "nimrod": "nimrod-mr2", "shackleton": "shackleton-mr3", "sea-king": "sea-king-har3"}
ELEVATION, AZIMUTH = np.radians([16, 200])
# The low winter sun throws shadows north-east. Use the same tight
# rectangle for each stand, in metres relative to its origin (visitors.ts).
SIZE = np.array([48, 64])
PIXELS = tuple(SIZE * 16)


def geometry(model):
    data = (MODELS / (FILES[model] + ".glb")).read_bytes()
    length, = struct.unpack_from("<I", data, 12)
    doc = json.loads(data[20:20+length])

    def read(index, kind, width):
        a = doc["accessors"][index]
        v = doc["bufferViews"][a["bufferView"]]
        assert a["componentType"] == (5126 if kind == "<f4" else 5123) and "byteStride" not in v
        offset = 28 + length + v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(data, kind, a["count"] * width, offset).reshape(-1, width)

    for node in doc["nodes"]:
        assert set(node) <= {"mesh", "name", "translation"}
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            xyz = read(p["attributes"]["POSITION"], "<f4", 3) + node["translation"]
            yield xyz, read(p["indices"], "<u2", 1).reshape(-1, 3)


def bake(field, heading, model):
    mask = Image.new("L", PIXELS)
    draw = ImageDraw.Draw(mask)
    c, s = np.cos(heading), np.sin(heading)
    for pos, triangles in geometry(model):
        x, y, z = pos.T
        # Babylon mirrors X at import. Project along sunlight onto level concrete.
        reach = y / np.tan(ELEVATION)
        east = -c*x + s*z - reach*np.sin(AZIMUTH)
        north = s*x + c*z - reach*np.cos(AZIMUTH)
        uv = (np.column_stack([east - 4, 15 - north]) + SIZE / 2) * 16
        assert uv.min() > 16 and (uv.max(0) < SIZE * 16 - 16).all()
        for vertices in uv[triangles].reshape(-1, 6):
            draw.polygon(vertices.tolist(), fill=255)
    alpha = mask.filter(ImageFilter.GaussianBlur(5)).resize(tuple(SIZE * 5), Image.Resampling.LANCZOS)
    shadow = Image.new("LA", alpha.size)
    shadow.putalpha(alpha)
    shadow.save(MODELS / f"{field}-{model}-shadow.png", optimize=True)


for field in ["kinloss", "lossiemouth"]:
    stands = json.loads((ROOT / f"src/airfields/{field}.json").read_text())["stands"]
    heading, = {stand["heading"] for stand in stands}
    visitors = ["shackleton", "sea-king"] + (["nimrod"] if field == "kinloss" else ["hercules", "jaguar"])
    for model in visitors:
        bake(field, heading, model)
