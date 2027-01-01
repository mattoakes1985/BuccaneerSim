/** Rebuild the lightweight XS903 runtime model with separately switchable gear.
 * Install the tools listed in build-badger.mjs and pass their folder as the only argument.
 */
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const tools = createRequire(resolve(process.argv[2] ?? ".", "package.json")), load = name => import(pathToFileURL(tools.resolve(name)).href);
const { NodeIO } = await load("@gltf-transform/core"), { ALL_EXTENSIONS } = await load("@gltf-transform/extensions");
const { dequantize, prune, simplify, textureCompress, weld } = await load("@gltf-transform/functions");
const { MeshoptDecoder, MeshoptSimplifier } = await load("meshoptimizer"), { default: sharp } = await load("sharp");
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);

const at = path => fileURLToPath(new URL("../" + path, import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const model = await io.read(at("assets/lightning-f6-mgg8.glb"));
await model.transform(dequantize());

// The meshopt source groups parts by material. Recover the individual components
// geometrically, including the painted gear doors that are split between surfaces.
const buffer = model.getRoot().listBuffers()[0];
let gearFaces = 0;
let storesFaces = 0;
for (const node of model.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const gearMesh = model.createMesh("lightning-undercarriage");
  for (const primitive of mesh.listPrimitives()) {
    const positions = primitive.getAttribute("POSITION");
    const faces = primitive.getIndices().getArray();
    const matrix = node.getWorldMatrix();
    const points = Array.from({ length: positions.getCount() }, (_, i) => {
      const [x, y, z] = positions.getElement(i, []);
      return [0, 1, 2].map(c => x * matrix[c] + y * matrix[4 + c] + z * matrix[8 + c] + matrix[12 + c]);
    });
    const parent = points.map((_, i) => i);
    const root = i => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const seen = new Map();
    points.forEach((point, i) => {
      const key = point.map(v => Math.round(v * 1000)).join();
      if (seen.has(key)) parent[root(i)] = root(seen.get(key));
      else seen.set(key, i);
    });
    for (let i = 0; i < faces.length; i += 3) {
      parent[root(faces[i])] = root(faces[i + 1]);
      parent[root(faces[i + 1])] = root(faces[i + 2]);
    }
    const bounds = new Map();
    points.forEach((point, i) => {
      const key = root(i);
      const b = bounds.get(key) ?? { low: [...point], high: [...point] };
      point.forEach((v, c) => {
        b.low[c] = Math.min(b.low[c], v);
        b.high[c] = Math.max(b.high[c], v);
      });
      bounds.set(key, b);
    });
    const gear = [], airframe = [];
    const indices = array => model.createAccessor().setType("SCALAR").setArray(new Uint32Array(array)).setBuffer(buffer);
    for (let i = 0; i < faces.length; i += 3) {
      const { low, high } = bounds.get(root(faces[i]));
      const centreX = Math.abs((low[0] + high[0]) / 2);
      const width = high[0] - low[0];
      const mainGear = centreX > 1.78 && centreX < 2.25 && width < 0.45 && low[2] > -2.2 && high[2] < -1.02 && low[1] < 1.4;
      const noseGear = centreX < 0.32 && width < 0.58 && low[2] > 3.25 && high[2] < 4.65 && low[1] < 1.4;
      const stores = centreX > 0.65 && centreX < 1.4 && width < 0.7 && low[2] > 0.55 && high[2] < 4.45 && high[1] < 1.6;
      if (stores) {
        storesFaces++;
        continue;
      }
      const list = mainGear || noseGear ? gear : airframe;
      list.push(faces[i], faces[i + 1], faces[i + 2]);
    }
    if (gear.length) {
      gearMesh.addPrimitive(primitive.clone().setIndices(indices(gear)));
      gearFaces += gear.length / 3;
    }
    if (airframe.length) primitive.setIndices(indices(airframe));
    else primitive.dispose();
  }
  if (gearMesh.listPrimitives().length) node.addChild(model.createNode("lightning_gear").setMesh(gearMesh));
  else gearMesh.dispose();
}
if (gearFaces < 1000 || storesFaces < 1000) throw new Error("Expected XS903 gear and stores components");
await model.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.16, error: 0.001 }),
  prune(), textureCompress({ encoder: sharp, targetFormat: "jpeg", resize: [512, 512], quality: 84, slots: /baseColor/ }),
  textureCompress({ encoder: sharp, targetFormat: "png", resize: [512, 512] }));
for (const extension of model.getRoot().listExtensionsUsed()) extension.dispose();
await io.write(at("public/models/lightning-f6.glb"), model);
const triangles = model.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
console.log(`${gearFaces} gear triangles separated, ${storesFaces} stores triangles removed, ${triangles} runtime triangles`);
