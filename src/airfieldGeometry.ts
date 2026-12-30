/** Local British National Grid metres [east, north]. Headings clockwise from grid north in radians. */
export type Point = [number, number];
export interface Runway {
  centre: Point;
  heading: number;
  length: number;
  width: number;
  numbers: [string, string];
  displaced: [number, number];
}
export interface Airfield {
  id: string;
  icao: string;
  elevation: number;
  runways: Runway[];
  taxiways: { points: Point[]; width: number }[];
  aprons: Point[][];
  excludeBuildings: Point[][];
  hangars: { centre: Point; heading: number; depth: number; width: number; height: number; shelter: boolean }[];
  tower: Point;
  stands: { position: Point; heading: number; type: string; leadIn: number }[];
}

export function offset([x, z]: Point, heading: number, along: number, right = 0): Point {
  const s = Math.sin(heading), c = Math.cos(heading);
  return [x + s * along + c * right, z + c * along - s * right];
}

export function rectangle(p: Point, heading: number, width: number, depth: number): Point[] {
  const w = width / 2, d = depth / 2;
  return [offset(p, heading, -d, -w), offset(p, heading, -d, w),
    offset(p, heading, d, w), offset(p, heading, d, -w)];
}

export function runwayStart(r: Runway) {
  const [eastMetres, northMetres] = offset(r.centre, r.heading, -r.length / 2 + r.displaced[0] + 80);
  return { eastMetres, northMetres, headingRadians: r.heading };
}

export function selectBase(fields: Airfield[], search: string): Airfield | undefined {
  const id = new URLSearchParams(search).get("base");
  return fields.find(field => field.id === id) ?? fields[0];
}

export function baseVector(base: Airfield, north: number, east: number) {
  const [x, z] = base.runways[0].centre;
  return { bearing: Math.atan2(x - east, z - north), nauticalMiles: Math.hypot(x - east, z - north) / 1852 };
}

/** The nearest place on the edge of a polygon. */
export function nearestOn(points: Point[], [x, z]: Point): Point {
  let best = points[0], [a, b] = points[points.length - 1];
  for (const [c, d] of points) {
    const dx = c - a, dz = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))), p: Point = [a + t * dx, b + t * dz];
    if (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(best[0] - x, best[1] - z)) best = p;
    [a, b] = [c, d];
  }
  return best;
}

/** Distance to a polygon, zero inside. Also handles a two-point centreline. */
export function distanceTo(points: Point[], x: number, z: number): number {
  let inside = false, squared = Infinity;
  let [a, b] = points[points.length - 1];
  for (const [c, d] of points) {
    const dx = c - a, dz = d - b;
    if ((b > z) !== (d > z) && x < a + dx * (z - b) / dz) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    squared = Math.min(squared, (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2);
    a = c;
    b = d;
  }
  return inside ? 0 : Math.sqrt(squared);
}

/** Intersect a taxi segment with the hold-short boundary on either side of each runway. */
export function holds(a: Point, b: Point, runways: Runway[]): Point[] {
  const result: Point[] = [];
  for (const { centre: [x, z], heading, length, width } of runways) {
    const s = Math.sin(heading), c = Math.cos(heading);
    const across = ([e, n]: Point) => (e - x) * c - (n - z) * s;
    const start = across(a), delta = across(b) - start;
    if (Math.abs(delta) < 0.01) continue;
    for (const side of [-1, 1]) {
      const t = (side * (width / 2 + 32) - start) / delta;
      if (t < 0 || t >= 1) continue;
      const p: Point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      if (Math.abs((p[0] - x) * s + (p[1] - z) * c) <= length / 2) result.push(p);
    }
  }
  return result;
}

/** Clip a grid of panel joints to the apron, pairing crossings through concave sections. */
export function apronJoints(polygon: Point[]): Point[][] {
  const result: Point[][] = [];
  for (const axis of [0, 1]) {
    const values = polygon.map(p => p[axis]), other = 1 - axis;
    const high = Math.max(...values);
    for (let v = Math.ceil(Math.min(...values) / 20) * 20; v < high; v += 20) {
      const crossings: number[] = [];
      let a = polygon[polygon.length - 1];
      for (const b of polygon) {
        if ((a[axis] > v) !== (b[axis] > v)) {
          const t = (v - a[axis]) / (b[axis] - a[axis]);
          crossings.push(a[other] + (b[other] - a[other]) * t);
        }
        a = b;
      }
      crossings.sort((a, b) => a - b);
      for (let i = 1; i < crossings.length; i += 2) {
        const mid = (crossings[i - 1] + crossings[i]) / 2;
        result.push(rectangle(axis ? [mid, v] : [v, mid], axis * Math.PI / 2, 0.14, crossings[i] - crossings[i - 1]));
      }
    }
  }
  return result;
}
