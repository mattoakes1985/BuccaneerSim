/**
 * The Phantom's radar screen: bearing across, range up, as the navigator sees it. A piece of its own, so that any cockpit can hold it:
 * hang it on a node facing -Z, and call it each frame.
 */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { COCKPIT_GROUP } from "./cockpit";
import { RADAR_NM, SCAN_AZIMUTH, type RadarView } from "./interceptRadar";

/** A little inside the opening, which is 164 mm across. */
const RADIUS = 0.08, SIZE = 256, FRAME_SECONDS = 0.1, GREEN = "#6dff9a", DIM = "#1f5c34";

export function createRadarScope(scene: Scene, mount: TransformNode): (view: RadarView, cue: string, seconds: number) => void {
  const screen = MeshBuilder.CreateDisc("radar-screen", { radius: RADIUS, tessellation: 40 }, scene);
  screen.parent = mount;
  screen.renderingGroupId = COCKPIT_GROUP;
  screen.alwaysSelectAsActiveMesh = true;
  screen.isPickable = false;
  scene.getGlowLayerByName("glow")?.addExcludedMesh(screen);
  const texture = new DynamicTexture("radar-screen", SIZE, scene, true), glow = new StandardMaterial("radar-screen", scene);
  glow.disableLighting = true;
  glow.diffuseColor = Color3.Black();
  glow.specularColor = Color3.Black();
  glow.emissiveTexture = texture;
  glow.backFaceCulling = false;
  screen.material = glow;
  const g = texture.getContext() as CanvasRenderingContext2D;
  let drawnAt = -Infinity, clock = 0;
  const draw = ({ echoes, lock, sweep }: RadarView, cue: string) => {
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
    g.font = "bold 22px monospace";
    g.fillText(cue, SIZE / 2, 38);
    g.font = "bold 28px monospace";
    if (lock) {
      const x = across(lock.azimuth), y = along(lock.rangeNm);
      g.fillRect(x - 7, y - 4, 14, 8);
      g.beginPath(); g.moveTo(x - 14, y - 14); g.lineTo(x - 14, y + 14); g.moveTo(x + 14, y - 14); g.lineTo(x + 14, y + 14); g.stroke();
      g.fillText(lock.rangeNm.toFixed(1), SIZE / 2, 236);
    } else g.fillText(String(full), SIZE / 2, 236);
    texture.update(false);
  };
  return (view, cue, seconds) => {
    clock += seconds;
    if (clock - drawnAt < FRAME_SECONDS) return;
    drawnAt = clock;
    draw(view, cue);
  };
}
