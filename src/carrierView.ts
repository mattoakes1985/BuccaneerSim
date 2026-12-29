import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  VertexData,
  type Scene,
  type TransformNode,
} from "@babylonjs/core";
import earcut from "earcut";
import { createDeckCrew } from "./deckCrew";
import { createParkShadows, parkAircraft, parkEquipment, paintContactShadows } from "./deckPark";
import type { Atmosphere } from "./atmosphere";
import { createBowSpray } from "./bowSpray";
import { Kit, createWake } from "./vessels";
import {
  AIM,
  ANGLE,
  CAT_END,
  CAT_START,
  CAT_X,
  DECK,
  FOOTPRINT,
  ISLAND,
  SCALE,
  WIRES,
  WIRE_HALF,
  carrierPose,
  hookTip,
  landingPoint,
  LANDING_LANE,
  SERVICE_BAY,
} from "./carrier";
import type { Marshalling } from "./deckMarshal";
import type { FlightState } from "./simulation";

const grey = new Color3(0.29, 0.34, 0.38),
  pale = new Color3(0.46, 0.52, 0.54),
  shade = new Color3(0.18, 0.22, 0.25);
const black = new Color3(0.065, 0.08, 0.09),
  glass = new Color3(0.055, 0.13, 0.17),
  white = new Color3(0.95, 0.94, 0.83);
const amber = new Color3(1, 0.61, 0.08),
  red = new Color3(0.78, 0.12, 0.08);

/** Paint in deck metres so the catapult and wire markers follow the physical layout. */
function flightDeck(scene: Scene): Mesh {
  const mesh = new Mesh("R09-flight-deck", scene);
  const data = new VertexData();
  data.positions = FOOTPRINT.flatMap(([x, z]) => [x, DECK, z]);
  data.normals = FOOTPRINT.flatMap(() => [0, 1, 0]);
  data.uvs = FOOTPRINT.flatMap(([x, z]) => [(x + 44) / 80, (z + 160) / 320]);
  data.indices = earcut(FOOTPRINT.flat());
  data.applyToMesh(mesh);
  const mat = new StandardMaterial("non-skid", scene);
  const texture = new DynamicTexture("deck markings", { width: 1024, height: 4096 }, scene, true);
  texture.anisotropicFilteringLevel = 8;
  const g = texture.getContext() as CanvasRenderingContext2D;
  const chalk = "#eee9d6",
    yellow = "#ffbf28",
    ink = "#20262a";
  const line = (x: number, z: number, b: number, d: number, w: number, c: string, dash: number[] = []) => {
    g.beginPath();
    g.moveTo(x, z);
    g.lineTo(b, d);
    g.lineWidth = w;
    g.strokeStyle = c;
    g.setLineDash(dash);
    g.stroke();
  };
  let seed = 1971;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.translate(44 * 12.8, 2048);
  g.scale(12.8, -12.8);
  g.fillStyle = "#636968";
  g.fillRect(-44, -160, 80, 320);
  for (let x = -42; x < 36; x += 3) {
    g.fillStyle = "rgba(17,24,30," + rnd() * 0.1 + ")";
    g.fillRect(x, -160, 3, 320);
    line(x, -160, x, 160, 0.065, "#464c4f");
  }
  for (let z = -150; z < 150; z += 7.5) line(-44, z, 36, z, 0.06, "#484f52");
  for (const [x, z] of [
    [-9, -63],
    [-7, 68],
  ]) {
    g.fillStyle = "#515759";
    g.fillRect(x - 9, z - 10, 18, 20);
    g.strokeStyle = ink;
    g.lineWidth = 0.25;
    g.strokeRect(x - 9, z - 10, 18, 20);
    g.setLineDash([1, 1]);
    g.strokeStyle = chalk;
    g.strokeRect(x - 9.6, z - 10.6, 19.2, 21.2);
    g.setLineDash([]);
  }
  g.save();
  g.translate(AIM.x, AIM.z);
  g.rotate(ANGLE);
  g.fillStyle = "rgba(8,16,24,.2)";
  const { halfWidth, aft, forward } = LANDING_LANE;
  g.fillRect(-halfWidth, aft, 2 * halfWidth, 175 - aft);
  for (let n = 0; n < 950; n++) {
    const x = (rnd() - 0.5) * 12,
      z = rnd() * 96 - 44;
    line(x, z, x + 0.3 * rnd(), z + rnd() * 25, rnd() * 0.22, "rgba(8,10,15,.11)");
  }
  for (const side of [-1, 1]) {
    const x = side * halfWidth;
    line(x, aft, x, forward, 1.12, ink);
    line(x, aft, x, forward, 0.72, chalk);
    line(x * 1.22, aft, x * 1.22, forward, 0.5, "#c84636");
    line(x * 1.22, aft, x * 1.22, forward, 0.5, chalk, [2, 2]);
    for (const z of WIRES) line(x, z, x - side * 2.8, z, 0.9, chalk);
    line(x, -57, 0, -57, 1.4, chalk);
  }
  line(0, -90, 0, 169, 1.25, ink);
  line(0, -90, 0, 169, 0.76, yellow);
  line(0, -90, 0, 169, 1.15, chalk, [8, 4]);
  line(-15, 0, 15, 0, 0.5, chalk);
  line(-4, 67, -4, 163, 0.85, "#959c99");
  line(-4, 67, -4, 163, 0.26, ink);
  g.restore();
  for (let i = 0; i < 140; i++) {
    const x = CAT_X + (rnd() - 0.5) * 6;
    line(x, CAT_START + rnd() * 5, x, CAT_END, 0.15, "rgba(10,12,14,.065)");
  }
  for (const side of [-1, 1]) {
    line(CAT_X + side * 8, CAT_START - 12, CAT_X + side * 8, 152, 0.3, chalk, [2, 1]);
    line(CAT_X + side * 0.63, CAT_START - 6, CAT_X + side * 0.63, 152, 0.19, yellow);
    for (let z = CAT_START; z < CAT_END; z += 7) line(CAT_X + side, z, CAT_X + side * 2, z, 0.25, chalk);
  }
  line(CAT_X, CAT_START - 6, CAT_X, 152, 0.95, "#adb2af");
  line(CAT_X, CAT_START - 6, CAT_X, 152, 0.32, ink);
  // Service bay corners. The working limits are in carrier.ts.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = SERVICE_BAY.x + sx * SERVICE_BAY.halfWidth,
        z = SERVICE_BAY.z + sz * SERVICE_BAY.halfLength;
      line(x, z, x - sx * 2.6, z, 0.6, "#ff8a2b");
      line(x, z, x, z - sz * 5, 0.6, "#ff8a2b");
    }
  for (let i = 0; i < FOOTPRINT.length; i++) {
    const [x, z] = FOOTPRINT[i],
      [b, d] = FOOTPRINT[(i + 1) % FOOTPRINT.length];
    line(x, z, b, d, 1.4, chalk);
  }
  for (let x = -40; x < 31; x += 2.5)
    for (let z = -150; z < 150; z += 2.5) {
      g.fillStyle = "#33383b";
      g.beginPath();
      g.arc(x, z, 0.105, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#949793";
      g.fillRect(x - 0.07, z - 0.035, 0.14, 0.07);
    }
  // Helicopter spots and fouling lines, after the 1971 overhead photograph.
  for (const [i, [x, z]] of [
    [5, 125],
    [5, 93],
    [-17, 51],
    [-12, 20],
    [-7, -22],
    [-3, -69],
    [4, -118],
    [-9, -133],
  ].entries()) {
    g.save();
    g.translate(x, z);
    g.scale(1, -1);
    g.strokeStyle = chalk;
    g.setLineDash([]);
    g.lineWidth = 0.25;
    g.beginPath();
    g.arc(0, 0, 3.3, 0, 2 * Math.PI);
    g.stroke();
    g.fillStyle = chalk;
    g.font = "bold 4px sans-serif";
    g.textAlign = "center";
    g.fillText(String(i + 1), 0, 1.4);
    g.restore();
  }
  g.scale(1, -1);
  g.fillStyle = chalk;
  g.font = "bold 13px sans-serif";
  g.fillText("R", -10, -126);
  g.scale(1, -1);
  paintContactShadows(g);
  g.resetTransform();
  for (let i = 0; i < 100000; i++) {
    g.fillStyle = rnd() > 0.5 ? "rgba(235,232,223,.09)" : "rgba(10,14,16,.11)";
    g.fillRect(rnd() * 1024, rnd() * 4096, 1 + rnd() * 3, 1 + rnd() * 5);
  }
  texture.update(true);
  mat.diffuseTexture = texture;
  mat.specularColor = new Color3(0.07, 0.07, 0.07);
  mat.backFaceCulling = false;
  mesh.material = mat;
  return mesh;
}

function structure(k: Kit) {
  const h = DECK;
  const stations = [
    [-120, 10],
    [-110, 14],
    [-78, 16],
    [53, 16],
    [90, 12],
    [112, 7],
    [122, 0.5],
  ];
  k.hull({
    length: 294,
    beam: 38,
    keel: 9,
    stations: stations.map(([z, x]) => [z * SCALE, x * SCALE, h - 4]),
    topside: grey,
    bottom: black,
    deck: shade,
    build: () => {},
  });
  const ring = [...FOOTPRINT, FOOTPRINT[0]];
  const row = (y: number, width: number) => ring.map(([x, z]) => new Vector3(x * width, y, z * width));
  k.loft([row(h, 1), row(h - 1.4, 1), row(h - 4.5, 0.77)], shade);
  k.loft([row(h - 0.04, 1.001), row(h - 0.38, 1.001)], pale);
  for (let i = 1; i < ring.length; i++) {
    const [x, z] = ring[i - 1],
      [b, d] = ring[i];
    const length = Math.hypot(b - x, d - z),
      heading = Math.atan2(b - x, d - z);
    const ox = Math.cos(heading),
      oz = -Math.sin(heading);
    k.box(1.5, 0.18, length, (x + b) / 2 + ox * 0.65, h - 0.86, (z + d) / 2 + oz * 0.65, grey).rotation.y = heading;
    const count = Math.ceil(length / 6);
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5) / count,
        px = x + (b - x) * u,
        pz = z + (d - z) * u;
      k.box(0.32, 0.21, 0.4, px, h + 0.09, pz, z < -140 ? red : white, 1.6);
      k.box(0.1, 0.82, 0.1, px + 1.3 * ox, h - 0.48, pz + 1.3 * oz, pale);
      if (j % 4 === 0 && length > 15)
        k.barrel(0.78, 3, px + ox * 0.6, h - 1.55, pz + oz * 0.6, pale).rotation.y = heading;
    }
    k.box(0.09, 0.09, length, (x + b) / 2 + ox * 1.3, h - 0.13, (z + d) / 2 + oz * 1.3, pale).rotation.y = heading;
  }
  for (const side of [-1, 1]) {
    for (let z = -112; z <= 94; z += 6) {
      k.box(0.15, 1, 2.8, side * 19.2, 12, z, black);
      k.box(2.5, 0.6, 4, side * 19.8, 11, z, pale);
    }
    for (let z = -93; z < 88; z += 24) {
      k.box(4, 2, 13, side * 20, 8, z, shade);
      k.box(4.4, 0.28, 14, side * 20, 9, z, pale);
      k.barrel(1.85, 10, side * 20.8, 10, z, grey);
    }
  }
  for (const [x, z] of [
    [CAT_X, 150],
    [-31, 78],
  ]) {
    k.box(4, 1.5, 16, x, h - 1, z, grey).rotation.y = x < 0 ? -ANGLE : 0;
    k.box(3.7, 0.2, 16, x, h - 0.22, z, shade).rotation.y = x < 0 ? -ANGLE : 0;
  }
  // Quarterdeck openings, stern gallery and landing lights.
  k.box(23, 4, 0.25, 0, 12, -144.1, shade);
  for (let j = -4; j <= 4; j++) {
    k.box(2.1, 2.4, 0.32, j * 2.48, 12, -144.25, black);
    k.box(0.23, 4, 0.5, j * 2.48 + 1.14, 12, -144.32, grey);
    k.box(0.16, 0.95, 0.16, j * 2.48, 10.5, -145, pale);
    k.box(0.46, 0.32, 0.45, j * 2.48, h - 1, -146.5, red, 1.5);
  }
  k.box(23, 0.28, 2, 0, 10, -144, grey);
  k.box(23, 0.12, 0.1, 0, 11, -145, pale);
  k.box(24, 0.85, 0.28, 0, 1, -144, black);
  // Starboard island, twin glazed bridge galleries, uptakes and radar masts.
  const cx = ISLAND.x;
  k.box(ISLAND.width, 8, ISLAND.length, cx, h + 4, ISLAND.z, grey);
  k.box(9.2, 1.1, 52, cx, h + 6, 6, shade);
  for (let j = 0; j < 24; j++) {
    const z = -20 + j * 2.22;
    k.box(0.18, 0.65, 0.65, cx - 4.5, h + 4.7, z, glass);
    k.box(0.25, 0.12, 0.95, cx - 4.52, h + 5.1, z, pale);
    k.box(0.12, 1, 0.12, cx - 5.43, h + 6.85, z, pale);
    if (j % 4 === 0) {
      k.box(0.19, 2.6, 1.4, cx - 4.5, h + 1.34, z, shade);
      k.box(0.22, 2.3, 1.16, cx - 4.52, h + 1.36, z, grey);
      k.box(0.28, 0.42, 0.42, cx - 4.55, h + 1.96, z, black);
      k.box(0.45, 0.3, 0.7, cx - 4.75, h + 3.1, z, amber, 0.5);
    }
  }
  k.box(1.2, 0.3, 54, cx - 5, h + 6.3, 6, grey);
  for (const y of [6.8, 7.25]) k.box(0.1, 0.09, 54, cx - 5.43, h + y, 6, pale);
  for (const z of [-14, 25]) {
    for (let tier = 0; tier < 2; tier++) {
      const w = 12 - tier * 2,
        depth = 13 - tier * 2,
        y = h + 8 + tier * 3.3;
      k.box(w, 0.55, depth, cx, y, z, pale);
      k.box(w - 1, 2.9, depth - 1, cx, y + 1.65, z, grey);
      k.box(w - 0.7, 1.32, depth - 0.7, cx, y + 2, z, glass);
      for (const side of [-1, 1])
        for (let j = -3; j <= 3; j++) {
          k.box(0.17, 1.42, 0.2, cx + (side * (w - 0.6)) / 2, y + 2, z + j * 1.43, pale);
          k.box(0.17, 1.42, 0.2, cx + j * 1.4, y + 2, z + (side * (depth - 0.6)) / 2, pale);
        }
      k.box(w, 0.38, depth, cx, y + 3.22, z, pale);
    }
    k.tube(3.4, 1.5, cx, h + 15, z, shade);
    for (let j = 0; j < 6; j++) k.tube(0.12, 4 + (j % 3), cx - 4 + j * 1.6, h + 16, z + 3, black);
  }
  for (const z of [-6, 14]) {
    const top = h + (z < 0 ? 28 : 35);
    k.tube(1.2, top - h - 6, cx, (top + h + 6) / 2, z, shade);
    for (const side of [-1, 1]) k.tube(0.5, 18, cx + side * 1.4, h + 16, z, grey).rotation.z = side * 0.13;
    for (let j = 0; j < 3; j++) k.box(11 - j * 2, 0.34, 3, cx, top - 12 + j * 4, z, grey);
    k.box(9, 3, 0.6, cx, top, z, shade);
    for (let j = -4; j <= 4; j++) k.box(0.14, 3.3, 0.9, cx + j, top, z, pale);
    k.tube(0.16, 6, cx, top + 2, z, black);
  }
  k.tube(7.7, 16, cx, h + 10, 3, grey, 20).scaling.z = 1.45;
  k.tube(7.9, 3, cx, h + 18, 3, black, 20).scaling.z = 1.45;
  for (const z of [-18, 29]) {
    k.tube(1.1, 4, cx, h + 16, z, grey);
    for (let j = -3; j <= 3; j++) k.tube(Math.sqrt(16 - j * j), 0.55, cx, h + 18 + j * 0.5, z, white, 18);
  }
  for (let i = -3; i <= 3; i++)
    k.box(0.5, 0.4, 0.45, -23 + i * 0.62, h + 1.7, -88, i === 0 ? amber : new Color3(0.08, 1, 0.46), 2.8);
  k.box(5, 2.4, 1, -23, h + 0.8, -87, shade);
}

/** Returns a setter: 0 raised and hidden, 1 fully down. */
export function createTailhook(scene: Scene, aircraft: TransformNode) {
  const hookKit = new Kit(scene, "tailhook");
  hookKit.barrel(0.14, 3.1, 0, 0, -1.55, black);
  for (let i = 0; i < 5; i++) hookKit.barrel(0.15, 0.27, 0, 0, -0.4 - i * 0.52, white);
  hookKit.box(0.26, 0.2, 0.5, 0, 0, -3.1, black);
  hookKit.box(0.26, 0.23, 0.13, 0, 0.16, -3.3, black);
  const hook = hookKit.finish();
  hook.parent = aircraft;
  hook.position.set(0, -0.68, -4.3);
  return (position: number) => {
    hook.setEnabled(position > 0);
    hook.rotation.x = -0.7 * position;
  };
}

export function createCarrierView(scene: Scene, aircraft: TransformNode, air: Atmosphere) {
  const kit = new Kit(scene, "HMS Ark Royal");
  structure(kit);
  parkEquipment(kit);
  const root = kit.finish();
  const deck = flightDeck(scene);
  deck.parent = root;
  const shade = createParkShadows(scene, deck);
  const crew = createDeckCrew(scene, root);
  void parkAircraft(scene, root).catch((error) => console.warn("Could not load deck aircraft", error));
  const wake = createWake(scene, "Ark Royal", 294, 39, air);
  const spray = createBowSpray(scene, air, 294, 39);
  wake.parent = root;
  wake.material!.alpha = 0.49;
  const steel = new StandardMaterial("wire", scene);
  steel.diffuseColor = black;
  const cables = WIRES.map((along) =>
    [-1, 1].map((side) => {
      const anchor = landingPoint(side * WIRE_HALF, along);
      const cable = MeshBuilder.CreateBox("purchase cable", { width: 0.18, height: 0.11, depth: 1 }, scene);
      cable.parent = root;
      cable.material = steel;
      return { anchor, cable };
    }),
  );
  const hook = createTailhook(scene, aircraft);
  return (state: FlightState, marshalling?: Marshalling) => {
    const c = state.carrier;
    root.setEnabled(!!c);
    hook(c?.hookPosition ?? 0);
    if (!c) return;
    const ship = carrierPose(state.simulationTime);
    root.position.set(ship.east, 0, ship.north);
    root.rotation.y = ship.heading;
    spray(ship.east, ship.north, ship.heading, Math.hypot(ship.eastMps, ship.northMps));
    crew(state, ship.heading, marshalling);
    shade(ship.heading);
    const tip = hookTip(state);
    cables.forEach((pair, i) => {
      const end = c.run?.wire === i + 1 ? landingPoint(tip.across, tip.along) : landingPoint(0, WIRES[i]);
      for (const { anchor, cable } of pair) {
        cable.position.set((anchor.x + end.x) / 2, DECK + 0.09, (anchor.z + end.z) / 2);
        cable.rotation.y = Math.atan2(end.x - anchor.x, end.z - anchor.z);
        cable.scaling.z = Math.hypot(end.x - anchor.x, end.z - anchor.z);
      }
    });
  };
}
