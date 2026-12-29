import { loadAsset } from "./assetUrls";
import {
  BakedVertexAnimationManager, Color3, Constants, MaterialPluginBase, Matrix, Mesh, PBRMaterial,
  Quaternion, RawTexture, ImportMeshAsync, ShaderLanguage, Vector3, VertexBuffer,
} from "@babylonjs/core";

class CrewJersey extends MaterialPluginBase {
  constructor(material: PBRMaterial) {
    super(material, "CrewJersey", 190, {}, true, true);
  }

  isCompatible() { return true; }

  getAttributes(attributes: string[]) {
    attributes.push("crewDye");
  }

  getCustomCode(stage: string, language: ShaderLanguage): Record<string, string> {
    const gpu = language === ShaderLanguage.WGSL;
    if (stage === "vertex") return {
      CUSTOM_VERTEX_DEFINITIONS: gpu
        ? "attribute crewDye: vec3f; varying crewJersey: vec4f;"
        : "attribute vec3 crewDye; varying vec4 crewJersey;",
      CUSTOM_VERTEX_MAIN_BEGIN: gpu ? `
        let across = abs(vertexInputs.position.x - 0.075);
        let hem = mix(0.94, 1.12, smoothstep(0.20, 0.27, across));
        let mask = smoothstep(hem, hem + 0.035, vertexInputs.position.y) *
          (1.0 - smoothstep(1.51, 1.57, vertexInputs.position.y));
        vertexOutputs.crewJersey = vec4f(vertexInputs.crewDye, mask);
      ` : `
        float across = abs(position.x - 0.075);
        float hem = mix(0.94, 1.12, smoothstep(0.20, 0.27, across));
        float mask = smoothstep(hem, hem + 0.035, position.y) *
          (1.0 - smoothstep(1.51, 1.57, position.y));
        crewJersey = vec4(crewDye, mask);
      `,
    };
    const colour = gpu ? "fragmentInputs.crewJersey" : "crewJersey";
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: gpu ? "varying crewJersey: vec4f;" : "varying vec4 crewJersey;",
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
        surfaceAlbedo = mix(surfaceAlbedo,
          0.22 * surfaceAlbedo + ${colour}.rgb * (0.3 + 2.0 *
            dot(surfaceAlbedo, ${gpu ? "vec3f" : "vec3"}(0.21, 0.72, 0.07))),
          ${colour}.a * (1.0 - smoothstep(0.018, 0.065, surfaceAlbedo.r - surfaceAlbedo.b)));
      `,
    };
  }
}

/** Each row is one person's pose. Babylon's skinned instancing reads the row
 * selected by the instance, so the continuous body stays a single draw. */
export async function loadDeckCrewSkin(parent: Mesh, dyes: readonly string[], ready: () => void) {
  const scene = parent.getScene();
  const count = dyes.length;
  const model = await loadAsset("/models/ark-deck-crew.glb", url => ImportMeshAsync(url, scene));
  const body = model.meshes.find((mesh): mesh is Mesh => mesh instanceof Mesh && !!mesh.skeleton);
  if (!body?.skeleton) throw new Error("Ark Royal crew asset is missing its skeleton");
  const bones = body.skeleton.bones;
  const rest = new Map(bones.map(bone => [
    bone.name,
    { index: bone.getIndex(), point: bone.getAbsoluteInverseBindMatrix().clone().invert().getTranslation() },
  ]));
  const joint = (name: string) => {
    const found = rest.get(name);
    if (!found) throw new Error(`Ark Royal crew asset is missing ${name}`);
    return found;
  };

  const stride = bones.length * 16;
  const poses = new Float32Array(count * stride);
  const world = new Float32Array(count * 16);
  const settings = new Float32Array(count * 4);
  const crewDyes = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    Matrix.IdentityReadOnly.copyToArray(world, i * 16);
    settings.set([i, i, 0, 0], i * 4);
    Color3.FromHexString(dyes[i]).toLinearSpace().toArray(crewDyes, i * 3);
  }
  const palette = RawTexture.CreateRGBATexture(
    poses, bones.length * 4, count, scene, false, false,
    Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT,
  );
  const manager = new BakedVertexAnimationManager(scene);
  manager.texture = palette;

  const q = Quaternion.Identity(), base = Quaternion.Identity(), correction = Quaternion.Identity();
  const rotated = Vector3.Zero(), target = Vector3.Zero(), rigElbow = Vector3.Zero();
  const frame = Matrix.Identity(), transform = Matrix.Identity();
  const unit = Vector3.One(), stretch = Vector3.One();
  const subtractPivot = (p: Vector3) => Matrix.Translation(-p.x, -p.y, -p.z);
  const torso = ["Hips", "Spine", "Chest", "Neck"].map(joint);
  const hipPivot = subtractPivot(torso[0].point);
  const head = joint("Head"), headPivot = subtractPivot(head.point);
  const makeLink = (start: string, end: string) => {
    const a = joint(start), b = joint(end);
    const direction = b.point.subtract(a.point);
    const length = direction.length();
    direction.scaleInPlace(1 / length);
    const basis = Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, direction, Quaternion.Identity());
    const inverse = Matrix.Compose(unit, basis, a.point).invert();
    return { index: a.index, length, direction, basis, inverse };
  };
  const legs = ["Right", "Left"].map(side => {
    const foot = joint(side + "Foot");
    return {
      upper: makeLink(side + "UpperLeg", side + "LowerLeg"),
      lower: makeLink(side + "LowerLeg", side + "Foot"),
      foot,
      pivot: subtractPivot(foot.point),
    };
  });
  const arms = ["Right", "Left"].map(side => {
    const hand = joint(side + "Hand");
    const direction = hand.point.subtract(joint(side + "LowerArm").point).normalize();
    return {
      upper: makeLink(side + "UpperArm", side + "LowerArm"),
      lower: makeLink(side + "LowerArm", side + "Hand"),
      hand, direction, pivot: subtractPivot(hand.point),
    };
  });
  function write(i: number, index: number, inverse: Matrix, rotation: Quaternion, position: Vector3, scale = unit) {
    Matrix.ComposeToRef(scale, rotation, position, frame);
    inverse.multiplyToRef(frame, transform);
    transform.copyToArray(poses, i * stride + index * 16);
  }
  function link(i: number, limb: ReturnType<typeof makeLink>, from: Vector3, to: Vector3) {
    to.subtractToRef(from, target);
    const length = target.length();
    target.scaleInPlace(1 / length);
    limb.direction.rotateByQuaternionToRef(base, rotated);
    Quaternion.FromUnitVectorsToRef(rotated, target, correction);
    base.multiplyToRef(limb.basis, q);
    correction.multiplyToRef(q, q);
    write(i, limb.index, limb.inverse, q, from, stretch.set(1, length / limb.length, 1));
  }

  // Keep the mesh in its authored Y-up, +Z-forward rest space. The palette
  // places it in ship-local space, so the carrier remains the sole parent.
  body.parent = parent;
  body.position.setAll(0);
  body.scaling.setAll(1);
  body.rotationQuaternion = Quaternion.Identity();
  model.meshes[0].dispose(true);
  scene.stopAnimation(body.skeleton);
  body.name = "crew-skinned";
  body.isPickable = false;
  body.alwaysSelectAsActiveMesh = true;
  if (!(body.material instanceof PBRMaterial) || !body.isVerticesDataPresent(VertexBuffer.PositionKind)) {
    throw new Error("Ark Royal crew asset is missing its textured body");
  }
  body.material.backFaceCulling = false;
  new CrewJersey(body.material);
  body.thinInstanceSetBuffer("crewDye", crewDyes, 3, true);
  body.bakedVertexAnimationManager = manager;
  body.thinInstanceSetBuffer("matrix", world, 16, true);
  body.thinInstanceSetBuffer("bakedVertexAnimationSettingsInstanced", settings, 4, true);
  body.setEnabled(false);

  return {
    torso(i: number, hip: Vector3, neck: Vector3, yaw: number, lean: number, gaze: number, nod: number) {
      Quaternion.FromEulerAnglesToRef(lean, yaw, 0, q);
      for (const bone of torso) write(i, bone.index, hipPivot, q, hip);
      Quaternion.FromEulerAnglesToRef(nod, gaze, 0, q);
      // The stock helmet is centred on the face; the skin anchor is below it.
      write(i, head.index, headPivot, q, neck);
    },
    leg(i: number, side: number, hip: Vector3, knee: Vector3, ankle: Vector3, yaw: number, pitch: number) {
      const leg = legs[side];
      Quaternion.FromEulerAnglesToRef(0, yaw, 0, base);
      link(i, leg.upper, hip, knee);
      link(i, leg.lower, knee, ankle);
      Quaternion.FromEulerAnglesToRef(pitch, yaw, 0, q);
      write(i, leg.foot.index, leg.pivot, q, ankle);
    },
    arm(i: number, side: number, shoulder: Vector3, elbow: Vector3, wrist: Vector3, yaw: number) {
      const arm = arms[side];
      Quaternion.FromEulerAnglesToRef(0, yaw, 0, base);
      // The source's forearm bones are shorter than the deck gesture rig.
      // Retarget the elbow while keeping shoulder and wrist positions.
      Vector3.LerpToRef(elbow, wrist, 0.28, rigElbow);
      link(i, arm.upper, shoulder, rigElbow);
      link(i, arm.lower, rigElbow, wrist);
      arm.direction.rotateByQuaternionToRef(base, rotated);
      wrist.subtractToRef(rigElbow, target).normalize();
      Quaternion.FromUnitVectorsToRef(rotated, target, correction);
      correction.multiplyToRef(base, q);
      write(i, arm.hand.index, arm.pivot, q, wrist);
    },
    flush() {
      palette.update(poses);
      if (!body.isEnabled()) {
        ready();
        body.setEnabled(true);
      }
    },
  };
}
