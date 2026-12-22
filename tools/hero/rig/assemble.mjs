// node assemble.mjs out.glb name=file.glb[#clip] ... : her mesh with the new weights and bones on Meshy's skeleton, with clips
import { readFileSync } from "node:fs"; import { NodeIO } from "@gltf-transform/core"; import { prune, dedup } from "@gltf-transform/functions";
const [, , target] = process.argv, io = new NodeIO(), doc = await io.read("heroine-rigged.glb"), root = doc.getRoot(), buf = root.listBuffers()[0], mesh = root.listMeshes()[0], skin = root.listSkins()[0];
mesh.setName("Heroine"); root.listNodes().find((n) => n.getMesh()).setName("Heroine"); mesh.listPrimitives().forEach((p) => p.dispose()); root.listTextures().forEach((t) => t.dispose());
const f = (i, n, T) => { const b = readFileSync(`f${i}_${n}.bin`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
const bones = new Map(root.listNodes().map((n) => [n.getName().replace("mixamorig:", ""), n]));
const ibm = Array.from(skin.getInverseBindMatrices().getArray());
for (const b of JSON.parse(readFileSync("bones.json"))) { const n = doc.createNode(b.name).setMatrix(b.local); bones.get(b.parent).addChild(n); bones.set(b.name, n); skin.addJoint(n); ibm.push(...b.ibm); n.setExtras({ tail: b.tail }); }
skin.setInverseBindMatrices(acc("MAT4", new Float32Array(ibm)));
[["head", "hc2", "hn", "hm"], ["body", "bc2", "bn2", "bm"]].forEach(([name, ...pics], i) => {
  const t = pics.map((p, k) => doc.createTexture(`${name} ${["colour", "relief", "roughness"][k]}`).setImage(new Uint8Array(readFileSync(`${p}.jpg`))).setMimeType("image/jpeg"));
  const m = doc.createMaterial(name).setBaseColorTexture(t[0]).setNormalTexture(t[1]).setMetallicRoughnessTexture(t[2]).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true);
  mesh.addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(acc("SCALAR", f(i, "i", Uint32Array))).setAttribute("POSITION", acc("VEC3", f(i, "pos", Float32Array))).setAttribute("NORMAL", acc("VEC3", f(i, "nor", Float32Array))).setAttribute("TEXCOORD_0", acc("VEC2", f(i, "uv", Float32Array))).setAttribute("JOINTS_0", acc("VEC4", f(i, "jo", Uint8Array))).setAttribute("WEIGHTS_0", acc("VEC4", f(i, "we", Float32Array))));
});
const { fps, clips: list } = JSON.parse(readFileSync("clips.json"));
for (const [name, { n, bones: names }] of Object.entries(list)) {
  const b = readFileSync(`clip_${name}.bin`), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), an = doc.createAnimation(name);
  const times = acc("SCALAR", Float32Array.from({ length: n }, (_, i) => i / fps));
  const add = (bone, path, type, values) => { const s = doc.createAnimationSampler().setInput(times).setOutput(acc(type, values)).setInterpolation("LINEAR"); an.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(bone).setTargetPath(path).setSampler(s)); };
  add(bones.get("Hips"), "translation", "VEC3", all.slice(0, n * 3));
  names.forEach((k, i) => add(bones.get(k), "rotation", "VEC4", all.slice(n * 3 + i * n * 4, n * 3 + (i + 1) * n * 4)));
}
await doc.transform(prune({ keepExtras: true, keepLeaves: true }), dedup()); await io.write(target, doc); console.log(root.listAnimations().map((a) => a.getName()).join(" "));
