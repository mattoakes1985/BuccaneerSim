/**
 * The Phantom's radar screen: bearing across, range up, as the navigator sees it. A piece of its own, so that any cockpit can hold it:
 * give it a node to hang on and a `ScopePlace`, and call `update` each frame. The screen faces the node's -Z side.
 */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { RADAR_NM, SCAN_AZIMUTH, type RadarView } from "./interceptRadar";

/** Centre and half width in the parent's metres, and how far it leans back, in radians. */
export interface ScopePlace { x: number; y: number; z: number; radius: number; lean?: number }
const SIZE = 256, FRAME_SECONDS = 0.1, GREEN = "#6dff9a", DIM = "#1f5c34";

export function createRadarScope(scene: Scene, parent: TransformNode, place: ScopePlace): { meshes: Mesh[]; update: (view: RadarView, seconds: number) => void } {
  const bezel = MeshBuilder.CreateTorus("radar-bezel", { diameter: 2 * place.radius * 1.06, thickness: place.radius * 0.16, tessellation: 40 }, scene);
  const metal = new StandardMaterial("radar-bezel", scene);
  metal.diffuseColor = new Color3(0.05, 0.055, 0.05);
  metal.specularColor = new Color3(0.12, 0.12, 0.12);
  bezel.material = metal;
  const screen = MeshBuilder.CreateDisc("radar-screen", { radius: place.radius, tessellation: 40 }, scene);
  for (const mesh of [bezel, screen]) {
    mesh.parent = parent;
    mesh.position.set(place.x, place.y, place.z);
    mesh.rotation.x = (place.lean ?? 0) + (mesh === bezel ? Math.PI / 2 : 0);
  }
  const texture = new DynamicTexture("radar-screen", SIZE, scene, true), glow = new StandardMaterial("radar-screen", scene);
  glow.disableLighting = true;
  glow.diffuseColor = Color3.Black();
  glow.specularColor = Color3.Black();
  glow.emissiveTexture = texture;
  glow.backFaceCulling = false;
  screen.material = glow;
  const g = texture.getContext() as CanvasRenderingContext2D;
  let drawnAt = -Infinity, clock = 0;
  const draw = ({ echoes, lock, sweep }: RadarView) => {
    // The scale follows the locked target in, so that the last miles can be read.
    const full = !lock || lock.rangeNm > 25 ? RADAR_NM : lock.rangeNm > 9 ? 30 : 10;
    const across = (azimuth: number) => SIZE / 2 + azimuth / SCAN_AZIMUTH * 88, along = (nm: number) => 206 - nm / full * 160;
    g.fillStyle = "#04140a";
    g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = DIM;
    g.lineWidth = 2;
    g.beginPath();
    for (const part of [-1, 0, 1]) { g.moveTo(across(part * SCAN_AZIMUTH / 2), 46); g.lineTo(across(part * SCAN_AZIMUTH / 2), 206); }
    for (const part of [0, 0.5, 1]) { g.moveTo(40, along(part * full)); g.lineTo(216, along(part * full)); }
    g.stroke();
    g.strokeStyle = "#2f9a55";
    g.beginPath(); g.moveTo(across(sweep * SCAN_AZIMUTH), 46); g.lineTo(across(sweep * SCAN_AZIMUTH), 206); g.stroke();
    g.fillStyle = g.strokeStyle = GREEN;
    g.lineWidth = 3;
    for (const e of echoes) {
      if (e.rangeNm > full || e.id === lock?.id) continue;
      // One of ours answers, and shows hollow.
      if (e.friendly) g.strokeRect(across(e.azimuth) - 6, along(e.rangeNm) - 4, 12, 8);
      else g.fillRect(across(e.azimuth) - 8, along(e.rangeNm) - 4, 16, 8);
    }
    g.textAlign = "center";
    g.font = "bold 28px monospace";
    if (lock) {
      const x = across(lock.azimuth), y = along(lock.rangeNm);
      g.fillRect(x - 7, y - 4, 14, 8);
      g.beginPath(); g.moveTo(x - 14, y - 14); g.lineTo(x - 14, y + 14); g.moveTo(x + 14, y - 14); g.lineTo(x + 14, y + 14); g.stroke();
      g.fillText(lock.rangeNm.toFixed(1), SIZE / 2, 236);
    } else g.fillText(String(full), SIZE / 2, 236);
    texture.update(false);
  };
  return {
    meshes: [bezel, screen],
    update(view, seconds) {
      clock += seconds;
      if (clock - drawnAt < FRAME_SECONDS) return;
      drawnAt = clock;
      draw(view);
    },
  };
}
