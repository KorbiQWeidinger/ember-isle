// Takes a garment out of a fitting GLB (garment + duplicate character). See README.md.
//   node tools/wardrobe/extract.mjs <fitting.glb> "<garment node>" <item.glb>
import { readGlb, writeGlb } from "./glb.mjs";

const [fitPath, garmentName, itemPath] = process.argv.slice(2);
if (!itemPath) throw new Error("Usage: see the top of this file");
const fit = readGlb(fitPath);

const garment = fit.json.nodes.find((n) => n.skin !== undefined && n.name === garmentName);
if (!garment) throw new Error(`There is no skinned mesh called "${garmentName}"`);

// The garment on its own: its mesh, material and skin, with every byte copied as it is.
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
