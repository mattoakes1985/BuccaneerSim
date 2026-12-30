import { Color3, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, VertexData, type Scene } from "@babylonjs/core";
import { conversation, directorSignal, marshalPosts, stations, stationPose, type Jersey } from "./deckLayout";
import type { FlightState } from "./simulation";
import type { Marshal } from "./deckMarshal";
import { DECK, carrierPose, localPoint } from "./carrier";
import { SUN_TOWARD } from "./sun";
import { loadDeckCrewSkin } from "./deckCrewSkin";
import face from "./deckCrewFace.json";
import { bat, boots, cuff, glove, headgear, helmet, jacket, shins, sleeve, trousers, vest, type Shape } from "./deckCrewModel";

// Articulated deck crew. Each articulated part is one draw across the
// entire deck. Positions are always local to the ship, even during a turn.
const shirts: Record<Jersey, string> = {
  gold: "#b58b35",
  green: "#527054",
  blue: "#527c9c",
  red: "#a34d3b",
  purple: "#715a80",
  white: "#bcbdb3",
};

function part(
  scene: Scene,
  parent: Mesh,
  material: StandardMaterial,
  name: string,
  shapes: Shape[],
  pairs = false,
  tint = false,
  profile: "cloth" | "gear" | "face" | "shadow" = "cloth",
) {
  const mesh = new Mesh("crew-" + name, scene);
  const positions: number[] = [],
    colours: number[] = [],
    indices: number[] = [],
    normals: number[] = [];
  const sides = profile === "gear" || profile === "face" ? 14 : 12;
  if (profile === "face") {
    positions.push(...face.positions);
    indices.push(...face.indices);
    const skin = Color3.FromHexString("#ab795d");
    for (let i = 0; i < face.positions.length; i += 3) {
      const [x, y, z] = face.positions.slice(i, i + 3);
      const cheek = Math.min(1, Math.abs(x) * 15);
      const underJaw = Math.max(0, .03 - y) * 1.2;
      const tone = .88 + .11 * cheek - underJaw;
      const lip = z > .085 && Math.abs(x) < .03 && y > -.072 && y < -.037;
      colours.push(skin.r * tone, skin.g * tone * (lip ? .79 : 1), skin.b * tone, 1);
    }
  } else if (profile === "shadow") {
    // Soft contact and cast shadows in the same draw. All rings are coplanar.
    for (const [width, length, forward, opacity] of [[.34, .44, 0, 1], [.22, 1.5, 1.32, .67]]) {
      const start = positions.length / 3;
      positions.push(0, .001, forward);
      colours.push(0, 0, 0, opacity);
      for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        positions.push(width * Math.sin(angle), .001, forward + length * Math.cos(angle));
        colours.push(0, 0, 0, 0);
        indices.push(start, start + 1 + i, start + 1 + (i + 1) % sides);
      }
    }
  }
  for (const [hex, x, rings] of shapes) {
    const rgb = Color3.FromHexString(hex);
    const first = positions.length / 3;
    for (const [j, [y, w, d, z = 0]] of rings.entries()) {
      for (let i = 0; i < sides; i++) {
        const a = (i * 2 * Math.PI) / sides;
        const fabric = profile === "cloth";
        const crease = fabric ? Math.sin(a * 4 + y * 19) * Math.sin(a * 2 - y * 12) : 0;
        const bulge = 1 + crease * .043;
        positions.push(x + w * Math.sin(a) * bulge, y, z + d * Math.cos(a) * bulge);
        const shade = .93 + .055 * Math.cos(a) + crease * .11;
        colours.push(rgb.r * shade, rgb.g * shade, rgb.b * shade, 1);
        const p = first + j * sides + i,
          q = first + j * sides + ((i + 1) % sides);
        if (j) indices.push(p - sides, p, q, q, q - sides, p - sides);
        if (i > 0 && i < sides - 1) {
          if (!j) indices.push(first, p, q);
          if (j === rings.length - 1) indices.push(first + j * sides, q, p);
        }
      }
    }
  }
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  data.colors = colours;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  mesh.hasVertexAlpha = profile === "shadow";
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const count = stations.length * (pairs ? 2 : 1);
  const transforms = new Float32Array(count * 16);
  mesh.thinInstanceSetBuffer("matrix", transforms, 16, false);
  if (tint) {
    const colors = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const tint = Color3.FromHexString(shirts[stations[pairs ? i >> 1 : i][4]]);
      colors.set([tint.r, tint.g, tint.b, 1], 4 * i);
    }
    mesh.thinInstanceSetBuffer("color", colors, 4, true);
  }
  const matrix = Matrix.Identity(),
    scale = Vector3.One(),
    rotation = Quaternion.Identity();
  return {
    place(i: number, position: Vector3, yaw: number, pitch = 0, size = 1, build = 1) {
      Quaternion.FromEulerAnglesToRef(pitch, yaw, 0, rotation);
      Matrix.ComposeToRef(scale.set(size * build, size, size * build), rotation, position, matrix);
      matrix.copyToArray(transforms, 16 * i);
    },
    link(i: number, from: Vector3, to: Vector3) {
      const axis = to.subtract(from);
      const height = axis.length();
      Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, axis.normalize(), rotation);
      Matrix.ComposeToRef(scale.set(1, height, 1), rotation, from, matrix);
      matrix.copyToArray(transforms, 16 * i);
    },
    flush() {
      mesh.thinInstanceBufferUpdated("matrix");
    },
    hide() { mesh.setEnabled(false); },
  };
}

/** The marshal who leads the player, from how far they have walked. */
function walkingPose({ x, z, yaw, walked, speed }: Marshal["leader"], index: number) {
  const running = speed > 2.4, pace = Math.min(1, speed / 1.2), cycle = walked / (running ? 2.12 : 1.37) * 2 * Math.PI;
  return { x, z, yaw, stride: Math.sin(cycle) * pace, step: Math.cos(cycle) * pace, pace, phase: index * 2.41 };
}

export function createDeckCrew(scene: Scene, ship: Mesh) {
  const group = new Mesh("deck-party", scene);
  group.parent = ship;
  const cloth = new StandardMaterial("deck-clothing", scene);
  cloth.specularColor = new Color3(.021, .023, .026);
  cloth.specularPower = 24;
  cloth.backFaceCulling = false;
  const make = (name: string, shapes: Shape[], paired = false, tint = false, profile?: Parameters<typeof part>[7]) =>
    part(scene, group, cloth, name, shapes, paired, tint, profile);
  const body = make("jackets", jacket, false, true);
  const harness = make("harness", vest);
  const head = make("heads", headgear, false, false, "face");
  const crown = make("helmets", helmet, false, true, "gear");
  const thigh = make("trousers", trousers, true);
  const shin = make("shins", shins, true);
  const shoe = make("boots", boots, true);
  const upperArm = make("sleeves", sleeve, true, true);
  const forearm = make("cuffs", cuff, true, true);
  const hand = make("gloves", glove, true, false, "gear");
  const glow = new StandardMaterial("marshal-bats", scene);
  glow.emissiveColor = new Color3(.75, .24, .04);
  glow.specularColor = Color3.Black();
  const bats = part(scene, group, glow, "bats", bat, true, false, "gear");
  const shade = new StandardMaterial("crew-shadow", scene);
  shade.diffuseColor = shade.specularColor = Color3.Black();
  shade.disableLighting = true;
  shade.alpha = .52;
  shade.backFaceCulling = false;
  const shadow = part(scene, group, shade, "shadow", [], false, false, "shadow");
  const parts = [body, harness, head, crown, thigh, shin, shoe, upperArm, forearm, hand, bats, shadow];
  let skin: Awaited<ReturnType<typeof loadDeckCrewSkin>> | undefined;
  const replaced = [body, harness, head, thigh, shin, shoe, upperArm, forearm, hand];
  let loading = false;
  let last = -1;
  return (state: FlightState, heading: number, marshal?: Marshal) => {
    const near =
      Math.hypot(
        state.positionNed.y - ship.position.x,
        state.positionNed.x - ship.position.z,
        state.altitudeMeters - DECK,
      ) < 630;
    group.setEnabled(near);
    if (near && !loading) {
      loading = true;
      void loadDeckCrewSkin(group, stations.map(station => shirts[station[4]]), () => replaced.forEach(part => part.hide()))
        .then(model => { skin = model; last = -1; })
        .catch(error => console.warn("Could not load skinned deck crew", error));
    }
    const t = state.simulationTime;
    if (!near || (last <= t && t - last < 1 / 24)) return;
    last = t;
    const signal = directorSignal(state.carrier!, state.engineSpool);
    const marshalling = marshal?.call, leader = marshal?.leader;
    const taxiing = marshalling && localPoint(carrierPose(t), state.positionNed);
    stations.forEach((station, i) => {
      const { x, z, yaw: resting, stride, step, phase, pace } = leader && i === marshalPosts.leader
        ? walkingPose(leader, i) : stationPose(station, i, t);
      // The marshal in charge faces the aircraft.
      const directing = marshalling?.post === i && !(i === marshalPosts.leader && leader?.hurrying) ? marshalling.signal : undefined;
      const yaw = directing && taxiing ? Math.atan2(taxiing.x - x, taxiing.z - z) : resting;
      const job = station[3],
        scan = Math.sin(t * 0.89 + phase),
        wave = Math.sin(t * 3.6 + phase);
      const led = leader && i === marshalPosts.leader ? leader.speed : 0;
      const moving = job === "walk" || job === "run" || led > 0.3,
        running = job === "run" || led > 2.4;
      const chat = job === "talk" || job === "reply" ? conversation(i, job, t) : null;
      // Shift weight between boots, twist the shoulders and look independently.
      const beat = Math.sin(t * 1.36 + phase);
      const reach = 0.5 + 0.5 * Math.sin(t * 2.4 + phase);
      const alert = state.carrier!.phase === "launch" && x > 14 && z > 10 && z < 60;
      const sit =
        job === "inspect" ? 0.33 + 0.14 * scan : job === "service" ? 0.13 + 0.09 * beat : alert && !moving ? 0.17 : 0;
      const lean =
        job === "service"
          ? 0.65 + 0.24 * scan
          : job === "inspect"
            ? 0.51 + 0.14 * beat
            : moving
              ? (running ? 0.28 : 0.1) * pace
              : job === "direct"
                ? 0.05 + 0.18 * Math.max(0, signal - 1)
                : 0.045 + 0.035 * scan + (chat?.talk ?? 0) * 0.12;
      const lift =
        (moving ? 0.935 : 0.961) -
        sit -
        (running ? 0.095 : 0.067) * stride * stride +
        (running ? 0.052 : 0) * step * step;
      const shift = moving ? 0.043 * step : 0.052 * beat;
      const twist = moving
        ? -0.2 * stride
        : chat?.glance
          ? chat.glance * 0.5
          : job === "direct"
            ? 0.025 * scan
            : directing ? 0 : 0.145 * scan;
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw);
      const at = (right: number, h: number, fwd: number) =>
        new Vector3(x + right * cos + fwd * sin, DECK + h, z + fwd * cos - right * sin);
      const spine = (right: number, h: number) =>
        at(right * Math.cos(twist) + shift, lift + h * Math.cos(lean), h * Math.sin(lean) - right * Math.sin(twist));
      const hip = spine(0, 0),
        neck = spine(0, 0.677);
      const build = 1 + .09 * Math.sin(i * 1.28);
      if (!skin) body.place(i, hip, yaw + twist, lean, 1, build);
      if (!skin) harness.place(i, hip, yaw + twist, lean, 1, build);
      const gaze = yaw + (chat ? chat.glance : scan * (job === "watch" ? 0.85 : 0.26));
      const nod = lean * 0.57 + (chat?.nod ?? 0.05 * beat);
      const headSize = 1 + .06 * Math.sin(i * 2.75);
      if (skin) skin.torso(i, hip, neck, yaw + twist, lean, gaze, nod);
      else head.place(i, neck, gaze, nod, headSize);
      crown.place(i, skin ? neck.add(new Vector3(0, .058, 0)) : neck, gaze, nod, headSize);
      shadow.place(i, at(0, 0.038, 0), Math.atan2(-SUN_TOWARD[0], -SUN_TOWARD[2]) - heading, 0, 1 - sit * 0.7);
      for (const s of [-1, 1]) {
        const j = 2 * i + Number(s > 0);
        const pivotStep = moving ? 0 : Math.max(0, Math.sin(t * 0.94 + phase) * s - 0.65) / 0.35;
        const footZ = moving
          ? stride * s * (running ? 0.4 : 0.3425)
          : s * (job === "inspect" ? 0.27 : 0.09) + 0.14 * pivotStep;
        const footY =
          (running
            ? 0.27 * Math.max(0, s * step) + 0.195 * Math.max(0, -s * stride) ** 2
            : 0.115 * Math.max(0, s * step)) +
          0.065 * Math.sin(Math.PI * pivotStep);
        const width = moving ? 0.104 : 0.162;
        const ankle = at(s * width, 0.11 + footY, footZ);
        const kneeZ =
          footZ * 0.5 + Math.sqrt(Math.max(0.002, 0.43 ** 2 - ((lift - 0.11 - footY) ** 2 + footZ ** 2) / 4));
        const knee = at(
          s * width + shift * 0.5,
          (lift + 0.11 + footY) * 0.5 + (footZ * (kneeZ - footZ * 0.5)) / (lift - 0.11 - footY),
          kneeZ,
        );
        const legHip = spine(0.1 * s, 0);
        const footPitch = running ? footY * 1.7 : 0;
        if (skin) skin.leg(i, Number(s > 0), legHip, knee, ankle, yaw + s * 0.1, footPitch);
        else {
          thigh.link(j, legHip, knee);
          shin.link(j, knee, ankle);
          shoe.place(j, at(s * width, footY, footZ), yaw + s * 0.1, footPitch);
        }
        const shoulder = spine(0.21 * s * build, 0.461);
        let elbow = [0.285, -0.29, -0.06],
          wrist = [0.287, -0.55, 0.042];
        if (running && !directing) {
          // Bent elbows pump against the opposite leg. Relax them on arrival.
          const a = -0.35 - 0.91 * s * stride;
          elbow = [0.265, -0.3 * Math.cos(a), 0.3 * Math.sin(a)];
          wrist = [
            0.245,
            elbow[1] - 0.27 * Math.cos(a + 0.42 + pace * 1.18),
            elbow[2] + 0.27 * Math.sin(a + 0.42 + pace * 1.18),
          ];
        } else if (directing) {
          const up = Math.sin(t * 4.2);
          [elbow, wrist] = (directing === "left" && s > 0) || (directing === "right" && s < 0) ? [[0.52, 0, 0.02], [0.79, 0, 0.03]]
            : directing === "stop" ? [[0.36, 0.27, 0.05], [-0.06, 0.5, 0.09]]
            : directing === "hold" ? [[0.43, -0.22, 0.02], [0.62, -0.41, 0.03]]
            : directing === "slow" ? [[0.43, -0.12 + 0.05 * up, 0.12], [0.6, -0.2 + 0.16 * up, 0.24]]
            : [[0.47, 0.03, 0.1], [0.43, 0.3, 0.1 - 0.19 * up]];
        } else if (chat && s === (job === "talk" ? 1 : -1)) {
          const gesture = chat.talk;
          elbow = [0.274 + 0.1 * gesture, -0.29 + 0.2 * gesture, 0.21 * gesture];
          wrist = [
            0.265 + gesture * (0.06 + 0.16 * wave),
            -0.54 + gesture * (0.59 + 0.12 * beat),
            0.07 + 0.32 * gesture,
          ];
        } else if (job === "walk") {
          elbow = [0.26, -0.295, -s * stride * 0.136];
          wrist = [0.268, -0.522, 0.095 - s * stride * 0.29];
        } else if (job === "inspect" || job === "service") {
          const work = s > 0 ? reach : 1 - reach;
          elbow = [0.29, -0.28 + 0.16 * work, 0.06 + 0.16 * work];
          wrist = [0.17, -0.43 + 0.29 * work, 0.25 + 0.22 * work];
        } else if (job === "radio" && s > 0) {
          const listen = Math.min(1, Math.max(0, 1.9 * scan + 0.76));
          elbow = [0.29 + 0.07 * listen, -0.27 + 0.28 * listen, 0.09 + 0.135 * listen];
          wrist = [0.27 - 0.105 * listen, -0.51 + 0.742 * listen, 0.11 - 0.055 * listen];
        } else if (job === "signal" && s > 0) {
          elbow = [0.466, 0.135, 0.04];
          wrist = [0.466 + 0.177 * wave, 0.39, 0.081];
        } else if (job === "watch" && s < 0) {
          const point = Math.max(0, scan);
          elbow = [0.37 - 0.12 * point, -0.24 + 0.3 * point, 0.02 + 0.26 * point];
          wrist = [0.19, -0.39 + 0.51 * point, 0.06 + 0.48 * point];
        } else if (job === "direct" && state.carrier!.phase !== "flying" && !state.carrier!.hook) {
          const up = Math.min(1, signal),
            go = Math.max(0, signal - 1);
          const theta = 0.12 + (1 - up) * (0.32 * wave + 0.18 * beat) + up * 0.97 - go * (s === 1 ? 1.37 : 2.25);
          elbow = [0.21 + 0.31 * Math.cos(theta), 0.31 * Math.sin(theta), 0.034];
          wrist = [elbow[0] + 0.26 * Math.cos(theta + 0.65), elbow[1] + 0.26 * Math.sin(theta + 0.65), 0.103];
        } else {
          elbow = [0.285, -0.29, -0.06 + 0.07 * beat];
          wrist = [0.287, -0.54 + 0.05 * scan, 0.054 + 0.14 * beat];
        }
        const arm = (v: number[]) =>
          at(shift + s * v[0], shoulder.y - DECK + v[1], 0.461 * Math.sin(lean) + v[2] - s * 0.21 * Math.sin(twist));
        const mid = shoulder.add(arm(elbow).subtract(shoulder).normalize().scale(0.313));
        const end = mid.add(arm(wrist).subtract(mid).normalize().scale(0.267));
        // Only the marshal in charge carries them; the others are drawn at no size.
        bats.place(j, end, 0, 0, 0);
        if (directing) bats.link(j, end, end.add(end.subtract(mid).normalize()));
        if (skin) skin.arm(i, Number(s > 0), shoulder, mid, end, yaw + twist);
        else {
          upperArm.link(j, shoulder, mid);
          forearm.link(j, mid, end);
          hand.link(j, end, end.add(end.subtract(mid).normalize().scale(0.145)));
        }
      }
    });
    for (const p of (skin ? [crown, bats, shadow] : parts)) p.flush();
    skin?.flush();
  };
}
