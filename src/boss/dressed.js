// The heroine as the game shows her: her body and her clothes, all on one skeleton.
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

/** Returns { root, moves: name -> clip, nodes: name -> joint }. */
export async function loadHeroine(stage) {
  const [her, regions, ...garments] = await Promise.all([
    stage.load(heroine.body),
    fetch(heroine.regions).then((r) => r.json()),
    ...heroine.wears.map(({ asset }) => stage.load(asset)),
  ]);
  const skin = her.meshes.find(({ name }) => name === "Heroine");
  her.put();
  for (const { meshes, root, put } of garments) {
    put();
    for (const mesh of meshes) fit(mesh, skin);
    root.dispose();
  }
  cover(skin, regions, heroine.wears.map(({ covers }) => covers));
  return {
    root: her.root,
    moves: Object.fromEntries(Object.entries(heroine.moves).map(([name, clip]) => [name, her.moves.find((one) => one.name === clip)])),
    nodes: new Map(her.root.getDescendants(false).map((node) => [node.name, node])),
  };
}
