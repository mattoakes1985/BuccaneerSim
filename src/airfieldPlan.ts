import { type Airfield, type Point, apronJoints, holds, offset, rectangle } from "./airfieldGeometry.ts";
import { VASI_BARS } from "./vasi.ts";

const SEGMENTS: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc",
  "5": "afgcd", "6": "afgecd", "7": "abc", "8": "abcdefg", "9": "abcdfg",
};
const STROKES: Record<string, [number, number, number, number]> = {
  a: [0, 8, 6, 1.6], b: [2.6, 4, 1.6, 8], c: [2.6, -4, 1.6, 8], d: [0, -8, 6, 1.6],
  e: [-2.6, -4, 1.6, 8], f: [-2.6, 4, 1.6, 8], g: [0, 0, 6, 1.6],
};

export interface Lamp {
  point: Point;
  size: number;
  kind: "green" | "white" | "vasi";
  approach?: { heading: number; degrees: number };
}

/** Unlit plan in draw order. Runway asphalt covers taxi lines at crossings. */
export function airfieldPlan(field: Airfield) {
  const taxi: Point[][] = [], yellow: Point[][] = [], asphalt: Point[][] = [];
  const rubber: Point[][] = [], paint: Point[][] = [], lights: Lamp[] = [];
  for (const { points, width } of field.taxiways) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const middle = offset(a, heading, length / 2);
      taxi.push(rectangle(middle, heading, width, length));
      // Rounded joins stay closed even on the tight dispersal loops.
      taxi.push(Array.from({ length: 12 }, (_, j) => offset(a, j * Math.PI / 6, width / 2)));
      yellow.push(rectangle(middle, heading, 0.36, length + 0.2));
      for (const p of holds(a, b, field.runways)) {
        for (const d of [-0.6, 0.6]) yellow.push(rectangle(offset(p, heading, d), heading, width - 1, 0.35));
      }
    }
  }
  for (const stand of field.stands) {
    // Stop at the through taxiway centreline.
    const lead = stand.leadIn;
    yellow.push(rectangle(offset(stand.position, stand.heading, lead / 2), stand.heading, 0.32, lead));
  }
  for (const r of field.runways) {
    const { centre, heading, width, length, displaced } = r;
    const half = length / 2;
    asphalt.push(rectangle(centre, heading, width, length));
    for (const side of [-1, 1]) {
      paint.push(rectangle(offset(centre, heading, 0, side * (width / 2 - 1)), heading, 1.1, length));
      const intervals = Math.ceil(length / 90);
      for (let i = 0; i <= intervals; i++) {
        lights.push({ point: offset(centre, heading, -half + length * i / intervals, side * (width / 2 + 2)), kind: "white", size: 0.7 });
      }
    }
    for (let along = -half + displaced[0] + 110; along < half - displaced[1] - 90; along += 50) {
      paint.push(rectangle(offset(centre, heading, along), heading, 0.9, 28));
    }
    r.numbers.forEach((number, end) => {
      const inward = heading + end * Math.PI;
      const threshold = offset(centre, inward, displaced[end] - half);
      const at = (d: number, right = 0) => offset(threshold, inward, d, right);
      const mark = (d: number, right: number, w: number, depth: number) => paint.push(rectangle(at(d, right), inward, w, depth));
      rubber.push(rectangle(at(420), inward, 9, 330));
      for (const side of [-1, 1]) {
        for (let n = 0; n < 6; n++) mark(22, side * (3.5 + n * 3), 1.8, 30);
        mark(300, side * 10, 7, 45);
        for (const d of [150, 450]) mark(d, side * 10, 3, 22);
        for (const bar of VASI_BARS) for (let n = 0; n < 3; n++) {
          lights.push({ point: at(bar.fromThreshold, side * (width / 2 + 7 + n * 3.5)), size: 1.6, kind: "vasi",
            approach: { heading: inward, degrees: bar.degrees } });
        }
      }
      if (displaced[end]) mark(1, 0, width - 2, 1.6);
      [...number].forEach((digit, i) => {
        for (const segment of SEGMENTS[digit]) {
          const [x, y, w, d] = STROKES[segment];
          mark(62 + y, (i ? 5 : -5) + (digit === "1" ? 0 : x), w, d);
        }
      });
      for (let i = -4; i <= 4; i++) lights.push({ point: at(-2, i * (width - 2) / 8), kind: "green", size: 0.7 });
      for (let d = 90; d <= 390; d += 60) lights.push({ point: at(-d), kind: "white", size: 0.8 });
      for (const x of [-12, -6, 6, 12]) lights.push({ point: at(-270, x), kind: "white", size: 0.8 });
    });
  }
  return { layers: { taxi, apron: field.aprons, joints: field.aprons.flatMap(apronJoints), yellow, asphalt, rubber, paint }, lights };
}
