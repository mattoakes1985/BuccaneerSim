/**
 * Makes public/models/badger.glb from assets/badger-mgg8.glb: takes the undercarriage off, because the aircraft is only ever seen
 * flying, thins the mesh and turns the compressed source into a plain GLB that the game can load without a decoder.
 *
 * Usage: node scripts/build-badger.mjs <folder with the tools installed>
 * The tools are not game dependencies. In an empty folder: npm i @gltf-transform/core @gltf-transform/extensions
 * @gltf-transform/functions meshoptimizer sharp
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
const model = await io.read(at("assets/badger-mgg8.glb"));
await model.transform(dequantize());

/** A loose piece belongs to the undercarriage if it hangs below the skin, or is the frame of the nose wheel's bay. In metres. */
const isGear = (low, high) => low[1] < 1.8 || (low[1] < 1.95 && high[1] < 2 && low[2] > 10.3 && high[2] < 12.4);
/** Only the unpainted parts hold it. The painted skin reaches as low, but is not loose. */
const HOLDS_GEAR = "PaletteMaterial001";
let removed = 0;
for (const node of model.getRoot().listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
  if (primitive.getMaterial().getName() !== HOLDS_GEAR) continue;
  const place = primitive.getAttribute("POSITION"), faces = primitive.getIndices().getArray(), m = node.getWorldMatrix();
  const points = Array.from({ length: place.getCount() }, (_, i) => { const [x, y, z] = place.getElement(i, []); return [0, 1, 2].map(c => x * m[c] + y * m[4 + c] + z * m[8 + c] + m[12 + c]); });
  // Vertices split by the exporter are joined where they share a position.
  const parent = points.map((_, i) => i), top = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, seen = new Map();
  points.forEach((p, i) => { const key = p.map(v => Math.round(v * 1000)).join(); if (seen.has(key)) parent[top(i)] = top(seen.get(key)); else seen.set(key, i); });
  for (let i = 0; i < faces.length; i += 3) { parent[top(faces[i])] = top(faces[i + 1]); parent[top(faces[i + 1])] = top(faces[i + 2]); }
  const bounds = new Map();
  points.forEach((p, i) => { const b = bounds.get(top(i)) ?? { low: [...p], high: [...p] }; p.forEach((v, c) => { b.low[c] = Math.min(b.low[c], v); b.high[c] = Math.max(b.high[c], v); }); bounds.set(top(i), b); });
  const kept = [];
  for (let i = 0; i < faces.length; i += 3) { const { low, high } = bounds.get(top(faces[i])); if (isGear(low, high)) removed++; else kept.push(faces[i], faces[i + 1], faces[i + 2]); }
  primitive.setIndices(model.createAccessor().setType("SCALAR").setArray(new Uint32Array(kept)).setBuffer(model.getRoot().listBuffers()[0]));
}
if (removed < 20_000 || removed > 40_000) throw new Error(`Took off ${removed} triangles, which is not the undercarriage`);

await model.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.22, error: 0.0008 }), prune(),
  textureCompress({ encoder: sharp, targetFormat: "jpeg", resize: [1024, 1024], quality: 85, slots: /baseColor/ }),
  textureCompress({ encoder: sharp, targetFormat: "png", resize: [1024, 1024] }));
for (const extension of model.getRoot().listExtensionsUsed()) if (extension.extensionName !== "KHR_materials_clearcoat") extension.dispose();
await io.write(at("public/models/badger.glb"), model);
const triangles = model.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
console.log(`${removed} undercarriage triangles removed, ${triangles} left`);
