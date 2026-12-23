// Takes a garment out of a fitting GLB (garment + duplicate character) and works out which part of the base it covers.
//   node tools/wardrobe/extract.mjs <base.glb> <fitting.glb> "<garment node>" <item.glb> <regions.json> <region name>
// The base is only read. See README.md.
import { writeFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { readGlb, writeGlb } from "./glb.mjs";

const [basePath, fitPath, garmentName, itemPath, regionsPath, regionName] = process.argv.slice(2);
if (!regionName) throw new Error("Usage: see the top of this file");
const base = readGlb(basePath);
const fit = readGlb(fitPath);

const skinnedNodes = (glb) => glb.json.nodes.filter((n) => n.skin !== undefined);
const garment = skinnedNodes(fit).find((n) => n.name === garmentName);
const duplicate = skinnedNodes(fit).find((n) => n !== garment);
if (!garment || !duplicate) throw new Error(`Expected "${garmentName}" and one duplicate character`);

// ---- 1. The garment on its own: its mesh, material and skin, with every byte copied as it is.
{
  const { json } = fit;
  const mesh = json.meshes[garment.mesh];
  const skin = json.skins[garment.skin];
  const chunks = [];
  const accessors = [];
  const accessor = (i, target) => {
    const { bufferView, byteOffset, ...rest } = json.accessors[i];
    chunks.push({ bytes: fit.bytesOf(i), target });
    return accessors.push({ bufferView: chunks.length - 1, ...rest }) - 1;
  };

  const images = [];
  const textures = [];
  const newTexture = new Map();
  const texture = (i) => {
    if (!newTexture.has(i)) {
      const { bufferView, ...image } = json.images[json.textures[i].source];
      chunks.push({ bytes: fit.bytesOfView(bufferView) });
      images.push({ bufferView: chunks.length - 1, ...image });
      newTexture.set(i, textures.push({ ...json.textures[i], source: images.length - 1 }) - 1);
    }
    return newTexture.get(i);
  };
  const withTextures = (value, key = "") => {
    if (Array.isArray(value) || value === null || typeof value !== "object") return value;
    const copy = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withTextures(v, k)]));
    if (key.endsWith("Texture")) copy.index = texture(copy.index);
    return copy;
  };

  const materials = [];
  const primitives = mesh.primitives.map((p) => ({
    ...p,
    attributes: Object.fromEntries(Object.entries(p.attributes).map(([name, i]) => [name, accessor(i, 34962)])),
    indices: accessor(p.indices, 34963),
    material: materials.push(withTextures(json.materials[p.material])) - 1,
  }));

  // glTF can only store skin weights together with joints, so the bare joints come along. The game never puts them in a scene.
  const nodeOf = new Map(skin.joints.map((joint, i) => [joint, i]));
  const joints = skin.joints.map((joint) => {
    const { children, ...node } = json.nodes[joint];
    const kept = children?.filter((c) => nodeOf.has(c)).map((c) => nodeOf.get(c));
    return kept?.length ? { ...node, children: kept } : node;
  });
  const children = new Set(joints.flatMap((j) => j.children ?? []));
  const roots = joints.map((_, i) => i).filter((i) => !children.has(i));
  const nodes = [
    ...joints,
    { name: garment.name, mesh: 0, skin: 0 },
    { name: "Import joints", children: [joints.length, ...roots] },
  ];
  writeGlb(itemPath, {
    asset: { version: "2.0", generator: "ember-isle tools/wardrobe/extract.mjs" },
    scene: 0,
    scenes: [{ name: garment.name, nodes: [nodes.length - 1] }],
    nodes,
    meshes: [{ name: garment.name, primitives }],
    skins: [{ name: skin.name, joints: joints.map((_, i) => i), inverseBindMatrices: accessor(skin.inverseBindMatrices) }],
    materials, textures, images, samplers: json.samplers, accessors,
  }, chunks);
  console.log(`${itemPath}: ${joints.length} joints, ${images.length} pictures, no character, no animations`);
}

// ---- 2. The covered region: triangles of the base that the fitted character no longer has.
{
  const triangles = (glb, node) => {
    const p = glb.json.meshes[node.mesh].primitives[0];
    const xyz = glb.read(p.attributes.POSITION);
    const index = glb.read(p.indices);
    const list = [];
    for (let i = 0; i < index.length; i += 3) list.push([0, 1, 2].map((k) => Array.from(xyz.subarray(index[i + k] * 3, index[i + k] * 3 + 3))));
    return { list, index, vertices: xyz.length / 3 };
  };
  const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const centre = (t) => [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);

  // Same triangle: centres less than SAME apart. Looked up in a grid, neighbouring cells included.
  const SAME = 2e-5;
  const cell = (c) => c.map((v) => Math.floor(v / 1e-3));
  const gridOf = (list) => {
    const grid = new Map();
    list.forEach((t) => {
      const c = centre(t);
      const key = cell(c).join();
      grid.set(key, [...(grid.get(key) ?? []), c]);
    });
    return grid;
  };
  const isIn = (grid, t) => {
    const c = centre(t);
    const [x, y, z] = cell(c);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      if (grid.get([x + i, y + j, z + k].join())?.some((o) => Math.hypot(...minus(o, c)) < SAME)) return true;
    }
    return false;
  };

  const before = triangles(base, skinnedNodes(base)[0]);
  const after = triangles(fit, duplicate);
  const beforeGrid = gridOf(before.list);
  const afterGrid = gridOf(after.list);
  // The fitting cut straight through some triangles. What is left of those lies on the original triangle.
  const leftovers = after.list.filter((t) => !isIn(beforeGrid, t)).map(centre);
  const liesOn = (p, [a, b, c]) => {
    const n = cross(minus(b, a), minus(c, a));
    const size = Math.hypot(...n);
    if (!size || Math.abs(dot(minus(p, a), n)) / size > 1e-4) return false;
    return [[a, b], [b, c], [c, a]].every(([u, v]) => dot(cross(minus(v, u), minus(p, u)), n) >= -1e-6 * size);
  };

  // Of the cut ones, those at the waist stay, because one looks down into the waistband. Those at the hems go: they lie
  // behind the cloth, and small bits of skin came through it. For another garment, look at both edges again.
  const { min, max } = fit.json.accessors[fit.json.meshes[garment.mesh].primitives[0].attributes.POSITION];
  const middle = (min[1] + max[1]) / 2;
  const covered = [];
  let cut = 0;
  before.list.forEach((t, i) => {
    if (isIn(afterGrid, t)) return;
    if (centre(t)[1] > middle && leftovers.some((p) => liesOn(p, t))) cut++;
    else covered.push(i);
  });

  const runs = []; // start, length, start, length, ...
  for (const i of covered) {
    if (runs.length && runs.at(-2) + runs.at(-1) === i) runs[runs.length - 1]++;
    else runs.push(i, 1);
  }
  const heights = covered.flatMap((i) => before.list[i].map((v) => v[1]));
  const index = before.index;
  writeFileSync(regionsPath, `${JSON.stringify({
    vertices: before.vertices,
    triangles: before.list.length,
    indexCrc32: crc32(new Uint8Array(Uint32Array.from(index).buffer)),
    regions: { [regionName]: runs },
  })}\n`);
  console.log(`${regionsPath}: ${covered.length} of ${before.list.length} triangles, ${heights.reduce((a, b) => Math.min(a, b)).toFixed(3)} to ${heights.reduce((a, b) => Math.max(a, b)).toFixed(3)} m high; ${cut} cut ones at the top stay`);
}
