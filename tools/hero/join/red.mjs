// node red.mjs in.glb out.glb <head triangles> <body triangles> : the face stays fine
import { NodeIO } from "@gltf-transform/core"; import { compactPrimitive, weld } from "@gltf-transform/functions"; import { MeshoptSimplifier as S } from "meshoptimizer";
const [, , a, b, ...count] = process.argv; await S.ready; const io = new NodeIO(), doc = await io.read(a); await doc.transform(weld());
doc.getRoot().listMeshes()[0].listPrimitives().forEach((p, k) => {
  const pass = (target, w, keep) => {
    const [P, N, U] = ["POSITION", "NORMAL", "TEXCOORD_0"].map((n) => p.getAttribute(n).getArray()), n = P.length / 3, at = new Float32Array(n * 5), lock = new Uint8Array(n); let c = 0;
    for (let i = 0; i < n; i++) at.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1]], i * 5);
    if (keep) for (let i = 0; i < n; i++) { const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; if (z > 0.05 && y > 0.655 && y < 0.825 && x > -0.1 && x < 0.078) { lock[i] = 1; c++; } }
    const I = new Uint32Array(p.getIndices().getArray()); const [J, e] = S.simplifyWithAttributes(I, P, 3, at, 5, [w, w, w, 1, 1], lock, target * 3, 0.03, ["Prune"]);
    p.getIndices().setArray(J); compactPrimitive(p); console.log(k, I.length / 3, "->", J.length / 3, "off", e.toFixed(4), "locked", c);
  };
  if (k == 0) pass(230000, 0.4, false); pass(+count[k], 0.3, k == 0);
});
await io.write(b, doc);
