import { type Airfield, type Point, distanceTo, rectangle } from "./airfieldGeometry.ts";
import type { TerrainManifest } from "./terrain.ts";

function bounds(points: Point[], radius = 0) {
  const x = points.map(p => p[0]), z = points.map(p => p[1]);
  return { points, radius, west: Math.min(...x) - radius, east: Math.max(...x) + radius,
    south: Math.min(...z) - radius, north: Math.max(...z) + radius };
}

function footprints(base: Airfield) {
  const shapes = [
    ...base.aprons,
    ...base.runways.map(r => rectangle(r.centre, r.heading, r.width, r.length)),
    ...base.hangars.map(h => rectangle(h.centre, h.heading, h.width, h.depth)),
    rectangle(base.tower, 0, 26, 24),
  ].map(points => ({ points, radius: 0 }));
  for (const { points, width } of base.taxiways) {
    for (let i = 1; i < points.length; i++) {
      shapes.push({ points: [points[i - 1], points[i]], radius: width / 2 });
    }
  }
  return shapes.map(({ points, radius }) => bounds(points, radius));
}

/** Sparse overrides preserve sub-decimetre elevations despite Terrain 50's encoded 20 cm steps.
 * Cover a full cell diagonal beyond pavement so all three vertices of every intersecting
 * triangle are level, including on the overview while detail tiles stream in. */
export function createAirfieldGround(grid: TerrainManifest, bases: Airfield[], overviewStride: number) {
  const { westMetres, southMetres, cellMetres, chunkCells, chunksPerSide } = grid;
  const side = chunkCells * chunksPerSide + 1;
  const fields = bases.map(base => {
    const shapes = footprints(base);
    const excluded = base.excludeBuildings.map(points => bounds(points));
    return { base, shapes, excluded,
      west: Math.min(...shapes.map(s => s.west)), east: Math.max(...shapes.map(s => s.east)),
      south: Math.min(...shapes.map(s => s.south)), north: Math.max(...shapes.map(s => s.north)) };
  });
  function raster(stride: number) {
    // Most sunlight and collision samples are nowhere near a base.
    const posts: (Map<number, number> | undefined)[] = new Array(side);
    const spacing = cellMetres * stride, margin = spacing * Math.SQRT2;
    for (const { base, shapes } of fields) {
      for (const shape of shapes) {
        const left = Math.ceil((shape.west - margin - westMetres) / spacing);
        const bottom = Math.ceil((shape.south - margin - southMetres) / spacing);
        for (let j = bottom; southMetres + j * spacing <= shape.north + margin; j++) {
          const row = posts[j * stride] ??= new Map<number, number>();
          for (let i = left; westMetres + i * spacing <= shape.east + margin; i++) {
            const key = i * stride;
            if (!row.has(key) && distanceTo(shape.points, westMetres + i * spacing, southMetres + j * spacing) <= margin + shape.radius) {
              row.set(key, base.elevation);
            }
          }
        }
      }
    }
    return posts;
  }
  const detail = raster(1), overview = raster(overviewStride);
  const level = (i: number, j: number, coarse: boolean) => (coarse ? overview : detail)[j]?.get(i);

  function overlaps(x: number, z: number, radius: number) {
    return fields.some(field =>
      x >= field.west - radius && x <= field.east + radius && z >= field.south - radius && z <= field.north + radius
      && field.shapes.some(s =>
        x >= s.west - radius && x <= s.east + radius && z >= s.south - radius && z <= s.north + radius
        && distanceTo(s.points, x, z) <= radius + s.radius));
  }

  // Filter once on tile load, before either texture painting or 3D instancing.
  function filterBuildings(data: Float32Array) {
    if (!fields.length) return data;
    let count = 0;
    for (let i = 0; i < data.length; i += 5) {
      const x = data[i], z = data[i + 1];
      const radius = Math.hypot(data[i + 2], data[i + 3]) / 2;
      if (overlaps(x, z, radius) || fields.some(({ excluded }) =>
        excluded.some(p => x >= p.west - radius && x <= p.east + radius && z >= p.south - radius
          && z <= p.north + radius && distanceTo(p.points, x, z) <= radius))) continue;
      if (count !== i) data.copyWithin(count, i, i + 5);
      count += 5;
    }
    return data.subarray(0, count);
  }
  return { level, filterBuildings, overlaps };
}
