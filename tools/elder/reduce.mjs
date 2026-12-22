// Takes triangles away where they are not seen, keeping shape, shading and texture seams.
// node reduce.mjs in.glb out.glb <triangles>
import { NodeIO } from "@gltf-transform/core";
import { compactPrimitive, prune, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const [, , source, target, triangles] = process.argv;
await MeshoptSimplifier.ready;
const io = new NodeIO();
const doc = await io.read(source);
await doc.transform(weld());
const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const position = mesh.getAttribute("POSITION");
const normal = mesh.getAttribute("NORMAL").getArray();
const uv = mesh.getAttribute("TEXCOORD_0").getArray();
const seen = new Float32Array(position.getCount() * 5);
for (let i = 0; i < position.getCount(); i++) seen.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
const index = new Uint32Array(mesh.getIndices().getArray());
const [fewer, error] = MeshoptSimplifier.simplifyWithAttributes(index, position.getArray(), 3, seen, 5, [0.3, 0.3, 0.3, 1, 1], null, triangles * 3, 0.02, ["Prune"]);
mesh.getIndices().setArray(fewer);
compactPrimitive(mesh);
await doc.transform(prune());
await io.write(target, doc);
console.log(`${index.length / 3} -> ${fewer.length / 3} triangles, error ${error.toFixed(4)}`);
