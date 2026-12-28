// The heroine as the game shows her: her body and her clothes, all on one skeleton.
import { fetchFile } from "../core/files.js";
import { holder, show, sibling } from "../core/space.js";
import heroine from "./heroine.json";

/** Leaves out the parts of her body that a garment covers, so that no skin comes through the cloth. */
function cover(body, { triangles, regions }, covered) {
  const index = body.getIndices();
  if (index.length / 3 !== triangles) throw new Error("The regions file was made for another version of the body. Run tools/heroine/export.py again.");
  const hidden = new Uint8Array(triangles);
  for (const name of covered) for (let i = 0; i < regions[name].length; i += 2) hidden.fill(1, regions[name][i], regions[name][i] + regions[name][i + 1]);
  body.setIndices(index.filter((_, i) => !hidden[Math.floor(i / 3)]));
}

/** Puts a garment on her skeleton. The joints from its own file are dropped. */
function fit(garment, body) {
  const mine = body.skeleton.bones.map(({ name }) => name);
  const order = garment.skeleton.bones.map(({ name }) => mine.indexOf(name));
  if (order.includes(-1)) throw new Error(`${garment.name} has a joint that she does not have`);
  if (order.some((to, from) => to !== from)) {
    const [joints, weights] = ["matricesIndices", "matricesWeights"].map((kind) => garment.getVerticesData(kind));
    garment.setVerticesData("matricesIndices", joints.map((joint, i) => (weights[i] ? order[joint] : 0)));
  }
  garment.skeleton = body.skeleton;
  garment.parent = body.parent;
}

/** The same body once more, to hide other parts of it. It shares the corners, a phone has no room for them twice. */
function again(body, name) {
  const copy = sibling(body, name);
  copy.setIndices(body.getIndices().slice(), body.getTotalVertices());
  Object.assign(copy, { parent: body.parent, skeleton: body.skeleton });
  return copy;
}

/** Loads what she wears: { regions, garments, covered }. set: of pictures, see stock.js. */
async function wardrobe(stage, { regions, wears }, set) {
  const [hides, ...garments] = await Promise.all([fetchFile(regions).then((r) => r.json()), ...wears.map(({ asset }) => stage.load(asset, set))]);
  return { regions: hides, garments, covered: wears.map(({ covers }) => covers) };
}

/** night: the set of pictures of her nightclothes, or null without them. Returns { root, moves: name -> clip, nodes: name -> joint, dress, garment }. */
export async function loadHeroine(stage, night = null) {
  const [her, ...clothes] = await Promise.all([stage.load(heroine.body), wardrobe(stage, heroine), night && wardrobe(stage, heroine.night, night)]);
  const skin = her.meshes.find(({ name }) => name === "Heroine");
  const [day, asleep] = clothes.filter(Boolean).map(({ regions, garments, covered }, i) => {
    return { body: i ? again(skin, `${skin.name} at night`) : skin, regions, garments, covered };
  });
  her.put();
  const outfits = Object.fromEntries(Object.entries({ day, night: asleep }).filter(([, outfit]) => outfit).map(([name, { body, regions, garments, covered }]) => {
    for (const { meshes, root, put } of garments) {
      put();
      for (const mesh of meshes) fit(mesh, skin);
      root.dispose();
    }
    cover(body, regions, covered);
    return [name, [body, ...garments.flatMap(({ meshes }) => meshes)]];
  }));
  /** name: day or night. */
  function dress(name) {
    for (const [outfit, meshes] of Object.entries(outfits)) for (const mesh of meshes) show(mesh, outfit === name);
  }
  dress("day");
  const lying = new Map();
  /** One of her everyday garments by itself, as it lies without her: { root }, or undefined. name: of its material. */
  function garment(name) {
    const worn = outfits.day.find((mesh) => mesh !== skin && mesh.material.name.startsWith(name));
    if (worn && !lying.has(name)) {
      const copy = sibling(worn, `${worn.name} by itself`);
      copy.skeleton = null;
      copy.parent = copy.rotationQuaternion = null;
      const root = holder(copy.name, copy.getScene(), copy);
      show(root, false);
      lying.set(name, { root });
    }
    return lying.get(name);
  }
  return {
    root: her.root, dress, garment,
    moves: Object.fromEntries(Object.entries(heroine.moves).map(([name, clip]) => [name, her.moves.find((one) => one.name === clip)])),
    nodes: new Map(her.root.getDescendants(false).map((node) => [node.name, node])),
  };
}
