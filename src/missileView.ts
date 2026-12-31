/**
 * Draws the Phantom's missiles: on the aircraft, in flight with their smoke, and as they go off, and the smoke of an aircraft they brought down.
 * It has rounds of its own, so nothing here depends on parts of the aircraft's model.
 */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Rails } from "./fighter";
import { velocityOf, type AirTarget } from "./interceptRadar";
import { EACH, type MissileKind, type Missiles } from "./missiles";
import { createPuffs } from "./puffs";

const SHAPE = { sidewinder: { length: 2.8, width: 0.127, span: 0.6, wing: -1.2 }, sparrow: { length: 3.66, width: 0.2, span: 0.98, wing: 0.1 } };
const TRAIL_SECONDS = 7, TRAIL_STEP = 0.07, TRAIL = 100, SMOKE = 30, KINDS = ["sidewinder", "sparrow"] as const;

function round(scene: Scene, kind: MissileKind, paint: StandardMaterial): Mesh {
  const { length, width, span, wing } = SHAPE[kind];
  const body = MeshBuilder.CreateCylinder(kind, { height: length * 0.88, diameter: width, tessellation: 10 }, scene), nose = MeshBuilder.CreateCylinder(kind, { height: length * 0.12, diameterTop: 0.01, diameterBottom: width, tessellation: 10 }, scene);
  for (const part of [body, nose]) part.rotation.x = Math.PI / 2;
  nose.position.z = length * 0.5;
  const fins = [0, 1].flatMap(turn => [[wing, 0.42], [-length * 0.4, 0.3]].map(([z, chord], i) => {
    const fin = MeshBuilder.CreateBox(kind, { width: span * (i ? 0.75 : 1), height: 0.012, depth: chord }, scene);
    fin.position.z = z;
    fin.rotation.z = Math.PI / 4 + turn * Math.PI / 2;
    return fin;
  }));
  const mesh = Mesh.MergeMeshes([body, nose, ...fins], true)!;
  mesh.name = "missile-" + kind;
  mesh.material = paint;
  mesh.isPickable = false;
  return mesh;
}

export function createMissileView(scene: Scene, aircraft: TransformNode, rails: Rails) {
  const paint = new StandardMaterial("missile-paint", scene);
  paint.diffuseColor = new Color3(0.78, 0.79, 0.78);
  paint.specularColor = new Color3(0.15, 0.15, 0.15);
  const make = Object.fromEntries(KINDS.map(kind => { const mesh = round(scene, kind, paint); mesh.setEnabled(false); return [kind, mesh]; })) as Record<MissileKind, Mesh>;
  const hung = KINDS.flatMap(kind => rails[kind].map(({ x, y, z }, index) => {
    const mesh = make[kind].createInstance(`${kind}-${index}`);
    mesh.parent = aircraft;
    mesh.position.set(y, -z, x);
    mesh.isPickable = false;
    return { mesh, kind, index };
  }));
  const loose = Object.fromEntries(KINDS.map(kind => [kind, Array.from({ length: EACH }, (_, i) => { const mesh = make[kind].createInstance(`${kind}-flying-${i}`); mesh.isPickable = false; mesh.setEnabled(false); return mesh; })])) as Record<MissileKind, ReturnType<Mesh["createInstance"]>[]>;
  let puffs: ReturnType<typeof createPuffs> | undefined, trail: { time: number; east: number; north: number; up: number }[] = [];
  const laid = new Map<string, number>();
  return (missiles: Missiles, wreck: AirTarget | undefined, now: number) => {
    for (const { mesh, kind, index } of hung) mesh.setEnabled(index >= EACH - missiles.left[kind]);
    for (const kind of KINDS) loose[kind].forEach((mesh, index) => mesh.setEnabled(missiles.flying.some(m => m.kind === kind && m.index === index)));
    trail = trail.filter(p => now >= p.time && now - p.time < TRAIL_SECONDS);
    for (const m of missiles.flying) {
      const mesh = loose[m.kind][m.index], { at, velocity: v } = m, key = m.kind + m.index;
      mesh.position.set(at.east, at.up, at.north);
      mesh.lookAt(new Vector3(at.east + v.east, at.up + v.up, at.north + v.north));
      if (now - (laid.get(key) ?? -1) >= TRAIL_STEP || laid.get(key)! > now) { laid.set(key, now); if (m.age < 4) trail.push({ time: now, east: at.east, north: at.north, up: at.up }); }
    }
    if (trail.length > TRAIL) trail.splice(0, trail.length - TRAIL);
    const bursts = missiles.bursts.filter(b => now - b.time < 4), any = trail.length > 0 || bursts.length > 0 || !!wreck || missiles.flying.length > 0;
    puffs?.mesh.setEnabled(any);
    if (!any || !scene.activeCamera) return;
    puffs ??= createPuffs(scene, "missile-smoke", TRAIL + EACH * 2 + 12 * 4 + SMOKE);
    const { x, y, z } = scene.activeCamera.globalPosition, puff = puffs.begin(x, z);
    for (const p of trail) { const age = now - p.time, r = 0.7 + age * 1.1; puff(p.east - x, p.up, p.north - z, r, r, 0.86, 0.87, 0.88, 0.5 * (1 - age / TRAIL_SECONDS)); }
    for (const m of missiles.flying) if (m.age < 3) {
      // Never smaller than a couple of pixels, so that it can be followed.
      const r = Math.max(0.5, 0.0022 * Math.hypot(m.at.east - x, m.at.up - y, m.at.north - z));
      puff(m.at.east - x, m.at.up, m.at.north - z, r, r, 1, 0.8, 0.5, 1);
    }
    for (const b of bursts.slice(-4)) {
      const age = now - b.time;
      for (let i = 0; i < 12; i++) {
        const turn = i * 2.4, out = (2 + i % 4) * Math.min(3, age * 5), hot = age < 0.5 && i % 2 === 0, r = (b.hit ? 5 : 2.5) * (0.6 + Math.sqrt(age)), shade = 0.14 + 0.03 * (i % 4);
        puff(b.at.east - x + out * Math.cos(turn), b.at.up + out * Math.sin(turn * 1.7) / 2, b.at.north - z + out * Math.sin(turn), r, r, hot ? 1 : shade, hot ? 0.6 : shade, hot ? 0.2 : shade, 0.8 * (1 - age / 4));
      }
    }
    if (wreck) {
      const v = velocityOf(wreck);
      for (let i = 0; i < SMOKE; i++) { const age = (i + now * 3 % 1) / 3, r = 4 + age * 2.5; puff(wreck.east - x - v.east * age, wreck.altitude + age * 14 + 2, wreck.north - z - v.north * age, r, r, 0.1, 0.1, 0.11, 0.7 * (1 - i / SMOKE)); }
    }
    puffs.end();
  };
}
