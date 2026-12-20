// OS OpenMap Local feature codes and binary layout from scripts/build-map.py.
export const WOOD = 0, WATER = 1, STREAM = 2, MINOR = 3, MAIN = 4, PRIMARY = 5, RAIL = 6;
export const ROAD_WIDTH = { [MINOR]: 7, [MAIN]: 10, [PRIMARY]: 15 } as const;

/** Each ring is a separate path of x,z pairs in metres from the tile's southwest corner. */
export function forEachMapRing(data: Int16Array, visit: (kind: number, start: number, end: number) => void): void {
  for (let i = 0; i < data.length;) {
    const kind = data[i++];
    const rings = data[i++];
    for (let r = 0; r < rings; r++) {
      const count = data[i++];
      visit(kind, i, i + count * 2);
      i += count * 2;
    }
  }
}

interface Segment {
  x: number; z: number; dx: number; dz: number; halfWidth: number;
}

const cell = (metres: number): number => Math.floor(metres / 100);
// A 160 km region spans at most 1601 cells along either axis.
const key = (i: number, j: number): number => j * 4096 + i;

/** Index in world coordinates so crowns can overlap a road in the next tile. */
export function createRoadIndex() {
  const cells = new Map<number, Segment[]>();
  function addTile(data: Int16Array, originX: number, originZ: number): void {
    forEachMapRing(data, (kind, start, end) => {
      if (kind !== MINOR && kind !== MAIN && kind !== PRIMARY) return;
      const halfWidth = ROAD_WIDTH[kind] / 2;
      for (let p = start + 2; p < end; p += 2) {
        const x = originX + data[p - 2], z = originZ + data[p - 1];
        const u = originX + data[p], v = originZ + data[p + 1];
        const segment = { x, z, dx: u - x, dz: v - z, halfWidth };
        for (let j = cell(Math.min(z, v) - halfWidth); j <= cell(Math.max(z, v) + halfWidth); j++) {
          for (let i = cell(Math.min(x, u) - halfWidth); i <= cell(Math.max(x, u) + halfWidth); i++) {
            const id = key(i, j);
            const bucket = cells.get(id);
            if (bucket) bucket.push(segment);
            else cells.set(id, [segment]);
          }
        }
      }
    });
  }

  function overlaps(x: number, z: number, radius: number): boolean {
    for (let j = cell(z - radius); j <= cell(z + radius); j++) {
      for (let i = cell(x - radius); i <= cell(x + radius); i++) {
        const bucket = cells.get(key(i, j));
        if (!bucket) continue;
        for (const s of bucket) {
          const ax = x - s.x, az = z - s.z;
          const lengthSquared = s.dx * s.dx + s.dz * s.dz;
          // Closest point on the finite segment, including round caps and joins.
          const t = lengthSquared ? Math.max(0, Math.min(1, (ax * s.dx + az * s.dz) / lengthSquared)) : 0;
          if ((ax - t * s.dx) ** 2 + (az - t * s.dz) ** 2 <= (s.halfWidth + radius) ** 2) return true;
        }
      }
    }
    return false;
  }

  return { addTile, overlaps };
}
