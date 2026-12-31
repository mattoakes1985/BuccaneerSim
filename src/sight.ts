/**
 * Strike sight symbology. Marks are placed by projecting world directions through the camera, so
 * they overlie what they describe, and are clipped to the sight glass. An approximation, not the
 * real sight's format.
 */
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { FlightState } from "./simulation";

const GREEN = "#7dffa0";

export interface SightData {
  /** Predicted impact point in render coordinates, if any. */
  impact: { x: number; y: number; z: number } | null;
  cue: string;
  /** The aircraft the radar has locked, in render coordinates. */
  target?: { x: number; y: number; z: number };
  format?: "phantom-optical";
}

export function createSight(): { draw: (camera: Camera, cockpitEye: Camera, glass: Mesh, state: FlightState, data: SightData) => void; hide: () => void } {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:none";
  document.body.append(canvas);
  const ctx = canvas.getContext("2d")!;

  return {
    hide: () => { canvas.style.display = "none"; },
    draw: (camera, cockpitEye, glass, state, data) => {
      canvas.style.display = "block";
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      ctx.clearRect(0, 0, width, height);
      const viewport = camera.viewport.toGlobal(width, height);
      const transform = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
      const screen = (point: Vector3, through = transform): Vector3 | null => {
        const projected = Vector3.Project(point, Matrix.IdentityReadOnly, through, viewport);
        return projected.z > 0 && projected.z < 1 ? projected : null;
      };
      // Directions are taken from the eye out to a distant point.
      const ahead = (x: number, y: number, z: number): Vector3 | null => screen(camera.globalPosition.add(new Vector3(x, y, z).normalize().scale(5_000)));

      glass.computeWorldMatrix(true);
      const fromSeat = cockpitEye.getViewMatrix().multiply(camera.getProjectionMatrix());
      const positions = glass.getVerticesData(VertexBuffer.PositionKind)!;
      const corners = Array.from({ length: positions.length / 3 }, (_, n) =>
        screen(Vector3.TransformCoordinates(Vector3.FromArray(positions, n * 3), glass.getWorldMatrix()), fromSeat));
      if (corners.some(c => !c)) return;
      ctx.save();
      ctx.beginPath();
      corners.forEach((c, i) => { if (i) ctx.lineTo(c!.x, c!.y); else ctx.moveTo(c!.x, c!.y); });
      ctx.closePath();
      ctx.clip();
      const xs = corners.map(c => c!.x), ys = corners.map(c => c!.y);
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      const unit = (right - left) / 100;

      const t = data.target, box = t && ahead(t.x - camera.globalPosition.x, t.y - camera.globalPosition.y, t.z - camera.globalPosition.z);
      if (box) {
        ctx.strokeStyle = GREEN;
        ctx.lineWidth = Math.max(1.5, unit * 0.7);
        ctx.strokeRect(box.x - unit * 4, box.y - unit * 4, unit * 8, unit * 8);
      }

      if (data.format === "phantom-optical") {
        const heading = state.headingRadians, pitch = state.pitchRadians;
        const aim = ahead(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch));
        if (aim) {
          const radius = Math.max(3, unit * 8);
          ctx.strokeStyle = ctx.fillStyle = "#b5dd96";
          ctx.lineWidth = Math.max(1, unit * .62);
          ctx.beginPath();
          ctx.arc(aim.x, aim.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(aim.x, aim.y, Math.max(.8, unit), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        return;
      }

      ctx.strokeStyle = ctx.fillStyle = GREEN;
      ctx.lineWidth = Math.max(1.5, unit * 0.7);
      ctx.font = `bold ${Math.max(11, Math.round(unit * 7))}px monospace`;
      ctx.textBaseline = "middle";
      const heading = state.headingRadians;
      const line = (a: Vector3 | null, b: Vector3 | null): void => {
        if (!a || !b) return;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      };
      for (let pitch = -30; pitch <= 30; pitch += 5) {
        const elevation = pitch * Math.PI / 180;
        const at = (offset: number): Vector3 | null => ahead(
          Math.sin(heading + offset) * Math.cos(elevation), Math.sin(elevation), Math.cos(heading + offset) * Math.cos(elevation));
        if (pitch === 0) { line(at(-0.11), at(-0.025)); line(at(0.025), at(0.11)); continue; }
        ctx.setLineDash(pitch < 0 ? [unit * 3, unit * 2] : []);
        line(at(-0.042), at(-0.018));
        line(at(0.018), at(0.042));
        ctx.setLineDash([]);
        const label = at(0.052);
        if (label) { ctx.textAlign = "center"; ctx.fillText(String(pitch), label.x, label.y); }
      }
      // Velocity vector: where the aircraft is actually going.
      const v = state.velocityNed;
      const speed = Math.hypot(v.x, v.y, v.z);
      const vector = speed > 20 ? ahead(v.y, -v.z, v.x) : null;
      if (vector) {
        const r = unit * 3.5;
        ctx.beginPath(); ctx.arc(vector.x, vector.y, r, 0, 7); ctx.stroke();
        line(new Vector3(vector.x - r * 2.4, vector.y, 0), new Vector3(vector.x - r, vector.y, 0));
        line(new Vector3(vector.x + r, vector.y, 0), new Vector3(vector.x + r * 2.4, vector.y, 0));
        line(new Vector3(vector.x, vector.y - r * 1.9, 0), new Vector3(vector.x, vector.y - r, 0));
      }
      const impact = data.impact ? screen(new Vector3(data.impact.x, data.impact.y, data.impact.z)) : null;
      if (impact) {
        ctx.beginPath(); ctx.arc(impact.x, impact.y, unit * 5, 0, 7); ctx.stroke();
        ctx.fillRect(impact.x - unit, impact.y - unit, unit * 2, unit * 2);
        if (vector) line(vector, impact);
      }
      ctx.textAlign = "left";
      ctx.fillText(String(Math.round(state.indicatedAirspeedKnots)), left + unit * 7, (top + bottom) / 2);
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round(state.heightAboveGroundMeters * 3.28084 / 10) * 10), right - unit * 7, (top + bottom) / 2);
      ctx.textAlign = "center";
      ctx.fillText(String(Math.round(state.headingRadians * 180 / Math.PI + 360) % 360).padStart(3, "0"), (left + right) / 2, top + unit * 6);
      ctx.fillText(data.cue, (left + right) / 2, bottom - unit * 6);
      ctx.restore();
    },
  };
}
