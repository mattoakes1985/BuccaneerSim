import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PHANTOM_EYE, PHANTOM_EXTERIOR_EYE } from "./phantomAirframe";

function selectTriangles(source: Mesh, copy: Mesh, keep: (positions: ArrayLike<number>, indices: ArrayLike<number>) => number[]) {
  const positions = source.getVerticesData(VertexBuffer.PositionKind);
  const indices = source.getIndices();
  if (!positions || !indices) return;
  copy.makeGeometryUnique();
  copy.setIndices(keep(positions, indices));
}

/** The source includes its own instrument panel, seats and opaque canopy
 * bands. Remove skin triangles that touch the new liner in source metres. */
function skinOutsideCabin(
  positions: ArrayLike<number>, indices: ArrayLike<number>, sourceToCockpit: Matrix, eyeOffset: Vector3,
): number[] {
  // Imported nodes can carry their own transform. Check the low liner in
  // cockpit metres, even for long triangles that span the footwell.
  const local = new Float32Array(positions.length);
  const vertex = Vector3.Zero();
  for (let i = 0; i < positions.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(positions[i], positions[i + 1], positions[i + 2], sourceToCockpit, vertex);
    vertex.addInPlace(eyeOffset).toArray(local, i);
  }
  const kept: number[] = [];
  const inside = (vertex: number): boolean => {
    const i = vertex * 3;
    return Math.abs(positions[i]) < .60 && positions[i + 1] > 2.02
      && positions[i + 2] > 2.86 && positions[i + 2] < 7.58;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (inside(a) || inside(b) || inside(c)) continue;
    const iA = a * 3, iB = b * 3, iC = c * 3;
    const crossesFootwell =
      Math.min(local[iA], local[iB], local[iC]) < .42 &&
      Math.max(local[iA], local[iB], local[iC]) > -.42 &&
      Math.max(local[iA + 1], local[iB + 1], local[iC + 1]) > 1.955 &&
      Math.min(local[iA + 1], local[iB + 1], local[iC + 1]) < 2.29 &&
      Math.min(local[iA + 2], local[iB + 2], local[iC + 2]) < 6.95 &&
      Math.max(local[iA + 2], local[iB + 2], local[iC + 2]) > 5.14;
    if (!crossesFootwell) kept.push(a, b, c);
  }
  return kept;
}

/** The same material is used by the windscreen and by the source's small
 * dial lenses. The actual panes are separate connected components. */
function windowPanes(positions: ArrayLike<number>, indices: ArrayLike<number>): number[] {
  const welded = new Map<string, number>();
  const parents = Array.from({ length: positions.length / 3 }, (_, i) => {
    const key = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]]
      .map(coordinate => Math.round(coordinate * 1e4)).join(",");
    const leader = welded.get(key) ?? i;
    welded.set(key, leader);
    return leader;
  });
  const root = (index: number): number => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const first = root(indices[i]);
    parents[root(indices[i + 1])] = first;
    parents[root(indices[i + 2])] = first;
  }
  const extents = new Map<number, { min: number; max: number }>();
  for (let i = 0; i < parents.length; i++) {
    const component = root(i), z = positions[3 * i + 2];
    const span = extents.get(component);
    if (span) {
      span.min = Math.min(span.min, z);
      span.max = Math.max(span.max, z);
    } else extents.set(component, { min: z, max: z });
  }
  const kept: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const span = extents.get(root(indices[i]))!;
    // The fixed windscreen is built with the cockpit liner. Keep the canopy bubbles.
    if (span.max - span.min > .15 && span.min < 6.30) kept.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  return kept;
}

export function mountPhantomCockpitExterior(
  body: TransformNode, exterior: TransformNode, environment: RawCubeTexture,
): { meshes: Mesh[]; update: () => void } {
  const meshes: Mesh[] = [];
  const followers: Array<{ source: Mesh; mesh: Mesh }> = [];
  const mount = exterior.getChildren().find(node => node.name === "phantom-model-mount") as TransformNode | undefined;
  if (!mount) throw new Error("The Phantom cockpit needs the player airframe mount");

  const glazing = new PBRMaterial("phantom-closed-canopy-glazing", body.getScene());
  glazing.albedoColor = new Color3(.34, .44, .46);
  glazing.alpha = .045;
  glazing.metallic = 0;
  glazing.roughness = .19;
  glazing.backFaceCulling = false;
  glazing.reflectionTexture = environment;
  glazing.environmentIntensity = .18;
  const offset = PHANTOM_EYE.subtract(PHANTOM_EXTERIOR_EYE);
  const pose = new Matrix();
  const inverse = new Matrix();
  const place = (source: Mesh, mesh: Mesh) => {
    source.computeWorldMatrix(true).multiplyToRef(inverse, pose);
    pose.decompose(mesh.scaling, mesh.rotationQuaternion!, mesh.position);
    mesh.position.addInPlace(offset);
  };
  mount.computeWorldMatrix(true).invertToRef(inverse);

  // The pilot already downloads this model for chase view. Share its
  // geometry and paint, omitting stores, the old cabin fittings and gear.
  for (const source of mount.getChildMeshes()) {
    if (!(source instanceof Mesh)) continue;
    const parent = source.parent?.name;
    const moving = /^(?:fold|tipFlap|flap|aileron|leadingFlap|spoiler)[LR]$/.test(parent ?? "");
    const glass = parent === "phantom" && source.material?.name === "glass";
    const skin = parent === "phantom" && source.material?.name.startsWith("XT869");
    if (!glass && !skin && !moving) continue;
    const mesh = source.clone("pilot-surround-" + source.name, body, true);
    if (!mesh) continue;
    mesh.rotationQuaternion = Quaternion.Identity();
    place(source, mesh);
    if (skin) selectTriangles(source, mesh, (positions, indices) => skinOutsideCabin(positions, indices, pose, offset));
    if (glass) {
      selectTriangles(source, mesh, windowPanes);
      mesh.material = glazing;
      mesh.alphaIndex = 1;
    }
    if (moving) followers.push({ source, mesh });
    meshes.push(mesh);
  }

  return {
    meshes,
    update: () => {
      // Parent-relative transforms keep the wing panels together during
      // flaps or roll while the two views use their own camera origins.
      mount.computeWorldMatrix(true).invertToRef(inverse);
      for (const { source, mesh } of followers) place(source, mesh);
    },
  };
}
