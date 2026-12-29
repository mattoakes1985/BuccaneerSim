import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import type { ShipKind } from "./fleet";

// Fictional paint schemes. U runs left to right on either side of the ship.
const liveries = {
  coaster: ["#425769", "#a43f27", "MORVEN"],
  frigate: ["#879aa4", "#303b40", "F 83"],
  tanker: ["#26333b", "#a34530", "FIRTH STAR"],
  cruiser: ["#7d8a90", "#5f2c26", "850"],
  trawler: ["#24608c", "#ad4329", "INS 42"],
};

export function hullPaint(scene: Scene, kind: ShipKind) {
  const name = kind + "-plating";
  const existing = scene.getMaterialByName(name);
  if (existing) return existing;
  const mat = new StandardMaterial(name, scene);
  mat.backFaceCulling = false;
  mat.twoSidedLighting = true;
  mat.specularColor.setAll(.065);
  mat.emissiveColor = new Color3(.075, .09, .11);
  const w = 1024, h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const [paint, bottom, marking] = liveries[kind];
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, w, h);
  const naval = kind === "frigate" || kind === "cruiser";
  const boot = kind === "tanker" ? 81 : 100;
  ctx.fillStyle = bottom;
  ctx.fillRect(0, boot, w, h - boot);
  ctx.fillStyle = "#1d2529";
  ctx.fillRect(0, boot - 6, w, 6);
  ctx.fillStyle = naval ? "#697883" : "#e1d6b7";
  ctx.fillRect(0, 4, w, 3);
  for (let x = 0; x < w; x += 42) {
    ctx.fillStyle = "#0912192c";
    ctx.fillRect(x, 0, 1, h);
    ctx.fillStyle = "#ffffff18";
    ctx.fillRect(x + 1, 0, 1, h);
  }
  // Rain streaks from the freeing ports and salt staining towards the waterline.
  for (let x = 16; x < w; x += 32) {
    const run = ctx.createLinearGradient(0, 12, 0, 58 + 35 * Math.sin(x));
    run.addColorStop(0, "#541f0b88");
    run.addColorStop(1, "#73351d00");
    ctx.fillStyle = run;
    ctx.fillRect(x, 12, 3, 92);
    ctx.fillStyle = "#151e25";
    ctx.fillRect(x - 2, 10, 7, 4);
  }
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "#030c194d");
  shade.addColorStop(.23, "#ffffff0c");
  shade.addColorStop(.8, "#16202d35");
  shade.addColorStop(1, "#0c131fb3");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  // A separate half of the atlas for each side keeps lettering upright at the bow.
  const atlas = new DynamicTexture(name + "-sides", {width: w, height: h * 2}, scene, true);
  atlas.wrapU = atlas.wrapV = Texture.CLAMP_ADDRESSMODE;
  const sides = atlas.getContext() as CanvasRenderingContext2D;
  for (let i = 0; i < 2; i++) {
    sides.drawImage(ctx.canvas, 0, i * h);
    sides.fillStyle = kind === "frigate" ? "#202931" : "#efe6c9";
    sides.textAlign = "center";
    sides.font = "bold " + (kind === "frigate" ? 54 : 32) + "px sans-serif";
    sides.fillText(marking, i ? 185 : w - 185, i * h + 62, 124);
    sides.fillStyle = "#171d22";
    sides.beginPath();
    sides.ellipse(i ? 64 : w - 64, i * h + 32, 9, 11, 0, 0, Math.PI * 2);
    sides.fill();
    for (let y = 71; y < 112; y += 7) {
      sides.fillStyle = "#eee6cd";
      sides.fillRect(i ? 82 : w - 86, i * h + y, 4, 2);
    }
  }
  atlas.update();
  mat.diffuseTexture = atlas;
  return mat;
}
