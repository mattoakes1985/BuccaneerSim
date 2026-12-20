import { Color3, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, VertexData, type Scene } from "@babylonjs/core";
import { DECK } from "./carrier";
import { conversation, directorSignal, stations, stationPose, type Jersey } from "./deckLayout";
import type { FlightState } from "./simulation";
import { SUN_TOWARD } from "./sun";

// Original low-poly figures. Each articulated part is one draw across the
// entire deck. Positions are always local to the ship, even during a turn.
const shirts: Record<Jersey, string> = {
  gold: "#ffb309",
  green: "#17a365",
  blue: "#257fe2",
  red: "#de3121",
  purple: "#a950bd",
  white: "#e8e8d9",
};
const black = "#141920",
  navy = "#26374c",
  ivory = "#eee8ce",
  skin = "#bb825b";
type Ring = [height: number, halfWidth: number, depth: number, forward?: number];
type Shape = [colour: string, x: number, rings: Ring[]];

function part(
  scene: Scene,
  parent: Mesh,
  material: StandardMaterial,
  name: string,
  shapes: Shape[],
  pairs = false,
  tint = false,
) {
  const mesh = new Mesh("crew-" + name, scene);
  const positions: number[] = [],
    colours: number[] = [],
    indices: number[] = [],
    normals: number[] = [];
  const sides = 10;
  for (const [hex, x, rings] of shapes) {
    const rgb = Color3.FromHexString(hex);
    const first = positions.length / 3;
    for (const [j, [y, w, d, z = 0]] of rings.entries()) {
      for (let i = 0; i < sides; i++) {
        const a = (i * 2 * Math.PI) / sides;
        positions.push(x + w * Math.sin(a), y, z + d * Math.cos(a));
        colours.push(rgb.r, rgb.g, rgb.b, 1);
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
    place(i: number, position: Vector3, yaw: number, pitch = 0, size = 1) {
      Quaternion.FromEulerAnglesToRef(pitch, yaw, 0, rotation);
      Matrix.ComposeToRef(scale.setAll(size), rotation, position, matrix);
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
  };
}

export function createDeckCrew(scene: Scene, ship: Mesh) {
  const group = new Mesh("deck-party", scene);
  group.parent = ship;
  const cloth = new StandardMaterial("deck-clothing", scene);
  cloth.specularColor = new Color3(0.055, 0.055, 0.06);
  cloth.emissiveColor = new Color3(0.09, 0.09, 0.09);
  cloth.backFaceCulling = false;
  const make = (name: string, shapes: Shape[], paired = false, tint = false) =>
    part(scene, group, cloth, name, shapes, paired, tint);
  const body = make(
    "jackets",
    [
      [
        ivory,
        0,
        [
          [-0.075, 0.177, 0.13],
          [0.04, 0.184, 0.135],
          [0.12, 0.163, 0.115],
          [0.33, 0.211, 0.152, 0.015],
          [0.49, 0.224, 0.139],
          [0.55, 0.141, 0.109],
        ],
      ],
      [
        black,
        0,
        [
          [0.526, 0.122, 0.1],
          [0.615, 0.09, 0.08],
        ],
      ],
      [
        black,
        0,
        [
          [0.008, 0.194, 0.139],
          [0.065, 0.188, 0.138],
        ],
      ],
      [
        ivory,
        0,
        [
          [0.48, 0.175, 0.144],
          [0.511, 0.167, 0.14],
        ],
      ],
    ],
    false,
    true,
  );
  const vest = make("harness", [
    ...[-1, 1].flatMap((s): Shape[] => [
      [
        navy,
        s * 0.112,
        [
          [0.06, 0.025, 0.1],
          [0.34, 0.029, 0.146, 0.008],
          [0.518, 0.027, 0.126],
        ],
      ],
      [
        ivory,
        s * 0.112,
        [
          [0.37, 0.029, 0.143, 0.013],
          [0.451, 0.029, 0.137, 0.01],
        ],
      ],
      [
        navy,
        s * 0.177,
        [
          [0, 0.038, 0.062],
          [0.109, 0.041, 0.067],
        ],
      ],
    ]),
    [
      navy,
      0,
      [
        [0.146, 0.188, 0.139],
        [0.181, 0.194, 0.145],
      ],
    ],
    [
      black,
      0,
      [
        [0.049, 0.012, 0.124],
        [0.34, 0.011, 0.157, 0.015],
        [0.535, 0.01, 0.13],
      ],
    ],
    [
      black,
      -0.067,
      [
        [0.218, 0.043, 0.026, 0.166],
        [0.324, 0.043, 0.026, 0.166],
      ],
    ],
    [
      ivory,
      0,
      [
        [0.014, 0.034, 0.012, 0.145],
        [0.054, 0.034, 0.012, 0.145],
      ],
    ],
  ]);
  const head = make("heads", [
    [
      skin,
      0,
      [
        [-0.116, 0.06, 0.072, 0.035],
        [-0.065, 0.098, 0.113, 0.012],
        [0.04, 0.103, 0.111],
        [0.09, 0.089, 0.086],
      ],
    ],
    [
      black,
      0,
      [
        [-0.035, 0.114, 0.126, 0.017],
        [0.026, 0.113, 0.131, 0.014],
      ],
    ],
    [
      "#415363",
      0,
      [
        [-0.024, 0.097, 0.04, 0.112],
        [0.014, 0.102, 0.046, 0.107],
      ],
    ],
    [
      black,
      -0.073,
      [
        [-0.089, 0.03, 0.016, 0.124],
        [-0.057, 0.033, 0.017, 0.122],
      ],
    ],
    [
      black,
      0,
      [
        [-0.128, 0.054, 0.08, 0.023],
        [-0.105, 0.073, 0.091, 0.026],
      ],
    ],
    ...[-1, 1].flatMap((s): Shape[] => [
      [
        black,
        s * 0.111,
        [
          [-0.081, 0.03, 0.052],
          [-0.054, 0.051, 0.068],
          [0.034, 0.048, 0.06],
          [0.055, 0.026, 0.044],
        ],
      ],
      [
        ivory,
        s * 0.142,
        [
          [-0.051, 0.019, 0.04],
          [0.021, 0.019, 0.045],
        ],
      ],
    ]),
    [
      ivory,
      0,
      [
        [0.068, 0.137, 0.151],
        [0.086, 0.134, 0.149],
      ],
    ],
  ]);
  const helmet = make(
    "helmets",
    [
      [
        ivory,
        0,
        [
          [0.028, 0.132, 0.163, 0.008],
          [0.053, 0.141, 0.162],
          [0.106, 0.124, 0.135],
          [0.146, 0.081, 0.087],
          [0.16, 0.039, 0.045],
        ],
      ],
    ],
    false,
    true,
  );
  const thigh = make(
    "trousers",
    [
      [
        navy,
        0,
        [
          [-0.13, 0.093, 0.098],
          [0.1, 0.118, 0.131],
          [0.54, 0.107, 0.114],
          [0.91, 0.087, 0.097],
          [1.12, 0.084, 0.084],
        ],
      ],
    ],
    true,
  );
  const shin = make(
    "shins",
    [
      [
        navy,
        0,
        [
          [-0.09, 0.078, 0.089],
          [0.23, 0.089, 0.092],
          [0.73, 0.075, 0.079],
          [0.92, 0.077, 0.078],
        ],
      ],
      [
        black,
        0,
        [
          [0.8, 0.07, 0.077],
          [1.09, 0.066, 0.066],
        ],
      ],
    ],
    true,
  );
  const shoe = make(
    "boots",
    [
      [
        black,
        0,
        [
          [0, 0.086, 0.156, 0.058],
          [0.063, 0.09, 0.16, 0.058],
          [0.1, 0.08, 0.13, 0.031],
          [0.126, 0.07, 0.074],
        ],
      ],
    ],
    true,
  );
  const sleeve = make(
    "sleeves",
    [
      [
        ivory,
        0,
        [
          [-0.2, 0.063, 0.069],
          [0.13, 0.096, 0.096],
          [0.83, 0.078, 0.079],
          [1.16, 0.067, 0.067],
        ],
      ],
    ],
    true,
    true,
  );
  const cuff = make(
    "cuffs",
    [
      [
        ivory,
        0,
        [
          [-0.16, 0.064, 0.064],
          [0.27, 0.078, 0.079],
          [0.91, 0.057, 0.061],
          [1, 0.047, 0.048],
        ],
      ],
      [
        black,
        0,
        [
          [0.84, 0.059, 0.061],
          [1.01, 0.055, 0.055],
        ],
      ],
    ],
    true,
    true,
  );
  const hand = make(
    "gloves",
    [
      [
        ivory,
        0,
        [
          [0, 0.048, 0.046],
          [0.33, 0.055, 0.048],
          [0.83, 0.044, 0.038],
          [1, 0.026, 0.027],
        ],
      ],
    ],
    true,
  );
  const shade = new StandardMaterial("crew-shadow", scene);
  shade.diffuseColor = shade.specularColor = Color3.Black();
  shade.alpha = 0.47;
  shade.backFaceCulling = false;
  const shadow = part(scene, group, shade, "shadow", [
    [
      black,
      0,
      [
        [0, 0.2, 1.66, 1.42],
        [0.001, 0.2, 1.66, 1.42],
      ],
    ],
    [
      black,
      0,
      [
        [0, 0.33, 0.49],
        [0.001, 0.33, 0.49],
      ],
    ],
  ]);
  const parts = [body, vest, head, helmet, thigh, shin, shoe, sleeve, cuff, hand, shadow];
  let last = -1;
  return (state: FlightState, heading: number) => {
    const near =
      Math.hypot(
        state.positionNed.y - ship.position.x,
        state.positionNed.x - ship.position.z,
        state.altitudeMeters - DECK,
      ) < 630;
    group.setEnabled(near);
    const t = state.simulationTime;
    if (!near || (last <= t && t - last < 1 / 24)) return;
    last = t;
    const signal = directorSignal(state.carrier!, state.engineSpool);
    stations.forEach((station, i) => {
      const { x, z, yaw, stride, step, phase, pace } = stationPose(station, i, t);
      const job = station[3],
        scan = Math.sin(t * 0.89 + phase),
        wave = Math.sin(t * 3.6 + phase);
      const moving = job === "walk" || job === "run",
        running = job === "run";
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
            : 0.145 * scan;
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw);
      const at = (right: number, h: number, fwd: number) =>
        new Vector3(x + right * cos + fwd * sin, DECK + h, z + fwd * cos - right * sin);
      const spine = (right: number, h: number) =>
        at(right * Math.cos(twist) + shift, lift + h * Math.cos(lean), h * Math.sin(lean) - right * Math.sin(twist));
      const hip = spine(0, 0),
        neck = spine(0, 0.709);
      body.place(i, hip, yaw + twist, lean);
      vest.place(i, hip, yaw + twist, lean);
      const gaze = yaw + (chat ? chat.glance : scan * (job === "watch" ? 0.85 : 0.26));
      const nod = lean * 0.57 + (chat?.nod ?? 0.05 * beat);
      head.place(i, neck, gaze, nod);
      helmet.place(i, neck, gaze, nod);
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
        thigh.link(j, spine(0.1 * s, 0), knee);
        shin.link(j, knee, ankle);
        shoe.place(j, at(s * width, footY, footZ), yaw + s * 0.1, running ? footY * 1.7 : 0);
        const shoulder = spine(0.21 * s, 0.461);
        let elbow = [0.285, -0.29, -0.06],
          wrist = [0.287, -0.55, 0.042];
        if (running) {
          // Bent elbows pump against the opposite leg. Relax them on arrival.
          const a = -0.35 - 0.91 * s * stride;
          elbow = [0.265, -0.3 * Math.cos(a), 0.3 * Math.sin(a)];
          wrist = [
            0.245,
            elbow[1] - 0.27 * Math.cos(a + 0.42 + pace * 1.18),
            elbow[2] + 0.27 * Math.sin(a + 0.42 + pace * 1.18),
          ];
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
        sleeve.link(j, shoulder, mid);
        cuff.link(j, mid, end);
        hand.link(j, end, end.add(end.subtract(mid).normalize().scale(0.145)));
      }
    });
    for (const p of parts) p.flush();
  };
}
