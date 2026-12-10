#!/usr/bin/env python3
"""Build georeferenced terrain-colour JPEGs from Sentinel-2 L2A.

Glens: python3 scripts/build-imagery.py --region glens /path/to/glens_rgb_dn_10m.npy
Moray: python3 scripts/build-imagery.py --region moray --scratch /path/to/cache
Moray's input granules come from Earth Search; rasterio warps B04, B03, B02 and
the Scene Classification Layer to the 10 m British National Grid. Keep scratch
outside the repository. Both builds require NumPy, Pillow and SciPy.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
RGB_CELL = 10
SHADING_STRENGTH = 0.8
CLEAR_SCL = (4, 5, 6)  # vegetation, bare ground, water


@dataclass(frozen=True)
class Region:
    terrain: str
    manifest: str
    west: int
    south: int
    jpeg_size: int
    quality: int


REGIONS = {
    "glens": Region("terrain-glens", "terrainManifestGlens.json", 260_000, 705_000, 200, 86),
    "moray": Region("terrain", "terrainManifest.json", 220_000, 770_000, 1024, 82),
}


def read_terrain(region, manifest):
    n, chunk = manifest["chunksPerSide"], manifest["chunkCells"]
    samples = np.full((n * chunk, n * chunk), -80, dtype="<i2")  # -4 m seabed
    built = set(manifest["chunks"])
    for cz in range(n):
        for cx in range(n):
            path = ROOT / "public" / region.terrain / f"c_{cx}_{cz}.bin"
            if cz * n + cx not in built:
                continue
            block = np.fromfile(path, "<i2").reshape(chunk + 1, chunk + 1)
            samples[cz*chunk:(cz+1)*chunk, cx*chunk:(cx+1)*chunk] = block[:chunk, :chunk]
    return (samples >> 2).astype(np.float32) / 5


def gradient(heights, cell):
    return np.gradient(ndimage.gaussian_filter(heights, 1.0), cell)


def sun_ratio(dzdy, dzdx, azimuth, elevation):
    az, el = math.radians(azimuth), math.radians(elevation)
    sun = np.array([math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)])
    lit = (-dzdx * sun[0] - dzdy * sun[1] + sun[2]) / np.sqrt(dzdx ** 2 + dzdy ** 2 + 1)
    return np.clip(lit / sun[2], 0.35, 1.9)


def display_rgb(dn):
    return np.clip(dn.astype(np.float32) / 10000.0 * 3.2, 0, 1) ** (1 / 2.2)


def remove_sun(rgb, ratio):
    return np.clip(rgb / (ratio[..., None] ** SHADING_STRENGTH), 0, 1)


def save_tile(rgb, output, region, cx, cz):
    image = Image.fromarray((rgb * 255 + 0.5).astype("uint8"))
    if image.width != region.jpeg_size:
        image = image.resize((region.jpeg_size,) * 2, Image.Resampling.BILINEAR)
    image.save(output / f"i_{cx}_{cz}.jpg", quality=region.quality, optimize=region.jpeg_size > 200)


def build_glens(region, manifest, heights, source, output):
    n, chunk = manifest["chunksPerSide"], manifest["chunkCells"]
    dn = np.load(source, mmap_mode="r")
    if dn.shape != (*heights.shape, 3):
        raise ValueError(f"Unexpected Glens RGB dimensions: {dn.shape}")
    # Preserve the existing Glens calibration and its south-first tile orientation.
    ratio = sun_ratio(*gradient(heights, RGB_CELL), 170.0, 43.5)
    flat = remove_sun(display_rgb(dn)[::-1], ratio)
    for cz in range(n):
        for cx in range(n):
            rows = slice(cz * chunk, (cz + 1) * chunk)
            cols = slice(cx * chunk, (cx + 1) * chunk)
            save_tile(flat[rows, cols], output, region, cx, cz)


def stage_moray(region, manifest, scratch):
    """Cache one windowed BNG warp per source granule at native 10 m."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.vrt import WarpedVRT
    from rasterio.warp import transform_bounds

    scenes = json.loads((ROOT / "scripts/moray-sentinel-scenes.json").read_text())
    size = manifest["chunksPerSide"] * manifest["chunkCells"] * manifest["cellMetres"] // RGB_CELL
    north = region.south + size * RGB_CELL
    scratch.mkdir(parents=True, exist_ok=True)

    def stage(scene):
        left, lower, right, upper = transform_bounds("EPSG:4326", "EPSG:27700", *scene["bbox"])
        x0 = max(0, math.floor((left - region.west) / RGB_CELL))
        y0 = max(0, math.floor((north - upper) / RGB_CELL))
        x1 = min(size, math.ceil((right - region.west) / RGB_CELL))
        y1 = min(size, math.ceil((north - lower) / RGB_CELL))
        path = scratch / f"{scene['id']}-{x0}-{y0}-{x1}-{y1}.npy"
        transform = from_origin(region.west + x0 * RGB_CELL, north - y0 * RGB_CELL, RGB_CELL, RGB_CELL)
        shape = (4, y1-y0, x1-x0)
        if path.exists():
            if np.load(path, mmap_mode="r").shape != shape:
                raise ValueError(f"Cached warp has unexpected dimensions: {path}")
        else:
            pending = path.with_suffix(".partial")
            out = np.lib.format.open_memmap(pending, mode="w+", dtype="uint16", shape=shape)
            with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                              GDAL_HTTP_TIMEOUT="30", GDAL_HTTP_MAX_RETRY="3",
                              CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
                for i, color in enumerate(("red", "green", "blue", "scl")):
                    with rasterio.open(scene["assets"][color]) as source, WarpedVRT(
                        source, crs="EPSG:27700", transform=transform, width=x1-x0, height=y1-y0,
                        src_nodata=0, nodata=0, resampling=Resampling.nearest if color == "scl" else Resampling.bilinear,
                    ) as warped:
                        warped.read(1, out=out[i])
                    print(f"Warped {scene['id']} {color}", flush=True)
            out.flush()
            del out
            pending.replace(path)
        return scene, (x0, y0, x1, y1), np.load(path, mmap_mode="r")

    with ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(stage, scenes))


def clear_pixels(bands):
    return np.isin(bands[3], CLEAR_SCL) & np.all(bands[:3] != 0, axis=0)


def match_scenes(staged, size):
    """Match each source to clear, co-located samples from earlier sources."""
    step = 25  # 250 m between tie points
    coarse = np.zeros((size // step, size // step, 3), dtype=np.float32)
    occupied = np.zeros(coarse.shape[:2], dtype=bool)
    positions = np.arange(size // step) * step + step // 2
    gains = []
    for scene, (x0, y0, x1, y1), values in staged:
        y = np.flatnonzero((positions >= y0) & (positions < y1))
        x = np.flatnonzero((positions >= x0) & (positions < x1))
        pixels = values[:, positions[y, None] - y0, positions[x] - x0]
        cut = np.ix_(y, x)
        rgb = np.moveaxis(pixels[:3], 0, -1).astype(np.float32)
        # Water and cloud edges make poor colour references.
        land = (pixels[3] == 4) | (pixels[3] == 5)
        clear = clear_pixels(pixels)
        shared = occupied[cut] & clear & land
        gain = np.ones(3, dtype=np.float32)
        if shared.sum() >= 100:
            gain = np.clip(np.median(coarse[cut][shared] / rgb[shared], axis=0), 0.82, 1.18)
        gains.append(gain)
        add = clear & ~occupied[cut]
        rows, cols = np.nonzero(add)
        coarse[y[rows], x[cols]] = (rgb * gain)[add]
        occupied[y[rows], x[cols]] = True
        print(f"Colour match {scene['id']}: {gain.round(3).tolist()}", flush=True)
    if not occupied.any():
        raise ValueError("No clear imagery found for Moray")
    nearest = ndimage.distance_transform_edt(~occupied, return_distances=False, return_indices=True)
    return gains, coarse[tuple(nearest)]


def build_moray(region, manifest, heights, scratch, output):
    staged = stage_moray(region, manifest, scratch)
    n, cell = manifest["chunksPerSide"], manifest["cellMetres"]
    chunk = manifest["chunkCells"] * cell // RGB_CELL
    size = n * chunk
    gains, coarse = match_scenes(staged, size)
    # All selected Earth Search assets use the same DN scale and offset as the
    # 2021 Glens source. Keep that encoding for the shared display colour curve.
    dzdy, dzdx = gradient(heights, cell)
    ratios = [sun_ratio(dzdy, dzdx, scene["sunAzimuth"], scene["sunElevation"]) for scene, _, _ in staged]
    fallback_ratio = ratios[0]
    pad = 80  # 800 m, wider than the blend and near-edge infill
    sea_colour = np.array([0.18, 0.26, 0.29], dtype=np.float32)

    def tile(key):
        cx, cz = key % n, key // n
        x, y = cx * chunk, (n - 1 - cz) * chunk
        x0, y0 = max(0, x-pad), max(0, y-pad)
        x1, y1 = min(size, x+chunk+pad), min(size, y+chunk+pad)
        cols, rows = np.arange(x0, x1), np.arange(y0, y1)
        terrain_index = np.meshgrid((cols + 0.5) * RGB_CELL / cell - 0.5,
                                    heights.shape[0] - (rows + 0.5) * RGB_CELL / cell - 0.5)
        coordinates = terrain_index[::-1]
        sample_height = ndimage.map_coordinates(heights, coordinates, order=0, mode="nearest")
        sea = sample_height <= -1.45
        inside = np.s_[y-y0:y-y0+chunk, x-x0:x-x0+chunk]
        if sea.all():
            save_tile(np.broadcast_to(sea_colour, (chunk, chunk, 3)), output, region, cx, cz)
            return 0, 0

        remaining = np.ones(sea.shape, dtype=bool)
        mosaic = np.zeros((*sea.shape, 3), dtype=np.float32)
        for (_, (sx0, sy0, sx1, sy1), source), gain, ratio in reversed(list(zip(staged, gains, ratios))):
            left, top, right, bottom = max(x0,sx0), max(y0,sy0), min(x1,sx1), min(y1,sy1)
            if left >= right or top >= bottom:
                continue
            data = source[:, top-sy0:bottom-sy0, left-sx0:right-sx0]
            valid = clear_pixels(data)
            # Keep a short buffer around cloud/shadow classes and swath gaps.
            valid = ndimage.binary_erosion(valid, iterations=3, border_value=1)
            if not valid.any():
                continue
            dest = np.s_[top-y0:bottom-y0, left-x0:right-x0]
            shade = ndimage.map_coordinates(ratio, [a[dest] for a in coordinates], order=1, mode="nearest")
            flat = remove_sun(display_rgb(np.moveaxis(data[:3], 0, -1) * gain), shade)
            # A swath edge or masked area tapers into the already matched next-best scene.
            distance = ndimage.distance_transform_edt(np.pad(valid, 1))[1:-1, 1:-1]
            alpha = np.where(remaining[dest], valid, np.minimum(distance / 20, 1)).astype(np.float32)
            mosaic[dest] += (flat - mosaic[dest]) * alpha[..., None]
            remaining[dest] &= ~valid

        missing = remaining & ~sea
        if missing.any():
            photographed_land = ~remaining & ~sea
            close = np.zeros_like(missing)
            if photographed_land.any():
                distance, nearest = ndimage.distance_transform_edt(~photographed_land, return_indices=True)
                close = missing & (distance <= 55)
                mosaic[close] = mosaic[tuple(a[close] for a in nearest)]
            far = missing & ~close
            if far.any():
                jj, ii = np.nonzero(far)
                rc = np.array([(rows[jj]+.5)/25-.5, (cols[ii]+.5)/25-.5])
                dn = np.stack([ndimage.map_coordinates(coarse[:,:,k], rc, order=1, mode="nearest")
                               for k in range(3)], axis=-1)
                shade = ndimage.map_coordinates(fallback_ratio, [a[far] for a in coordinates], order=1, mode="nearest")
                mosaic[far] = remove_sun(display_rgb(dn), shade)

        # Keep JPEGs quiet under the animated sea. Extend adjacent land colour a
        # few posts below the coast so the mesh/sea intersection has no blue outline.
        if sea.any():
            distance, nearest = ndimage.distance_transform_edt(sea, return_indices=True)
            alpha = np.clip(distance[sea] / 12, 0, 1)[:, None]
            mosaic[sea] = mosaic[tuple(a[sea] for a in nearest)] * (1 - alpha) + sea_colour * alpha

        save_tile(mosaic[inside][::-1], output, region, cx, cz)
        return int(missing[inside].sum()), int((~sea[inside]).sum())

    with ThreadPoolExecutor(max_workers=4) as pool:
        counts = list(pool.map(tile, manifest["chunks"]))
    missing, dry = map(sum, zip(*counts))
    print(f"Clear RGB coverage on the land grid after cloud buffers: {1 - missing/dry:.3%}; remaining gaps filled from nearby clear colour")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--region", choices=REGIONS, required=True)
    parser.add_argument("source", type=Path, nargs="?", help="Glens north-first uint16 RGB .npy")
    parser.add_argument("--scratch", type=Path, help="Directory for the Moray warp cache")
    parser.add_argument("--output", type=Path, help="Write JPEGs here instead of under public/")
    args = parser.parse_args()
    region = REGIONS[args.region]
    if args.region == "glens" and not args.source:
        parser.error("Glens requires the RGB .npy input")
    if args.region == "moray" and not args.scratch:
        parser.error("Moray requires a scratch directory outside the repository")
    manifest = json.loads((ROOT / "src" / region.manifest).read_text())
    output = args.output or ROOT / "public" / region.terrain
    output.mkdir(parents=True, exist_ok=True)
    heights = read_terrain(region, manifest)
    if args.region == "glens":
        build_glens(region, manifest, heights, args.source, output)
    else:
        build_moray(region, manifest, heights, args.scratch, output)
    files = list(output.glob("i_*.jpg"))
    print(f"{len(files)} tiles; {sum(p.stat().st_size for p in files):,} bytes")


if __name__ == "__main__":
    main()
