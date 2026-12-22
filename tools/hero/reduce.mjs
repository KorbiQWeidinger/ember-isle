// Takes triangles away in two passes: first everywhere, then everywhere but on her face, which stays fine.
// node reduce.mjs in.glb out.glb <triangles>
import { NodeIO } from "@gltf-transform/core";
import { compactPrimitive, prune, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const [, , source, target, triangles] = process.argv;
const FINE = 200000;
const isFace = (x, y, z) => z > 0.035 && y > 0.6 && y < 0.87 && Math.abs(x) < 0.1; // metres of the model as Meshy made it
await MeshoptSimplifier.ready;
const io = new NodeIO();
const doc = await io.read(source);
await doc.transform(weld());
const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0];

function pass(count, error, keepFace) {
  const position = mesh.getAttribute("POSITION").getArray();
  const normal = mesh.getAttribute("NORMAL").getArray();
  const uv = mesh.getAttribute("TEXCOORD_0").getArray();
  const n = position.length / 3;
  const seen = new Float32Array(n * 5);
  const lock = keepFace ? new Uint8Array(n) : null;
  for (let i = 0; i < n; i++) {
    seen.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
    if (lock && isFace(position[i * 3], position[i * 3 + 1], position[i * 3 + 2])) lock[i] = 1;
  }
  const index = new Uint32Array(mesh.getIndices().getArray());
  const [fewer, off] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, seen, 5, [0.3, 0.3, 0.3, 1, 1], lock, count * 3, error, ["Prune"]);
  mesh.getIndices().setArray(fewer);
  compactPrimitive(mesh);
  console.log(`${index.length / 3} -> ${fewer.length / 3} triangles, error ${off.toFixed(4)}`);
}

pass(FINE, 0.02, false);
pass(+triangles, 0.02, true);
await doc.transform(prune());
await io.write(target, doc);
