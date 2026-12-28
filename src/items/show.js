// Shows an item as a thing one can look at: in the ring around her and in the menu. What she has not found yet is a lump of ice.
import { colour } from "../core/numbers.js";
import { twin } from "../core/shade.js";
import { boxOf, copyOf, holder, meshesOf } from "../core/space.js";
import { ITEMS } from "./belt.js";

/** One copy of a model, its middle at the origin (its foot, if it stands), its longest side 1. Shares its shape and pictures with the original. */
export function centred({ root }, stands = false) {
  const copy = copyOf(root);
  copy.position.setAll(0);
  const { min, max } = boxOf(copy);
  const size = max.subtract(min);
  copy.position.set(-(min.x + max.x) / 2, stands ? 0 : -(min.y + max.y) / 2, -(min.z + max.z) / 2);
  const inner = holder("centred", root.getScene(), copy);
  inner.scaling.setAll(1 / (stands ? size.y : Math.max(size.x, size.y, size.z)));
  for (const mesh of meshesOf(inner)) mesh.alwaysSelectAsActiveMesh = true;
  return holder("shown", root.getScene(), inner);
}
/** It shines in its own colours. light: of what colour, much: how strongly, own: how much of the light around it stays. */
export function kindle(model, light, much, own = 1) {
  for (const mesh of meshesOf(model)) {
    mesh.material = twin(mesh.material, `${mesh.material.name} that shines`);
    Object.assign(mesh.material, { emissiveTexture: mesh.material.albedoTexture, emissiveColor: colour(light, much), albedoColor: mesh.material.albedoColor.scale(own) });
  }
  return model;
}

/** things: what the ids stand for. models(file): the loaded model of a file in public/boss, or nothing. Returns { root, frozen }: a node, its thing about 1 high. */
export function showItem(id, models, frozen, things = ITEMS) {
  const parts = frozen ? [] : things[id].models.filter(({ file }) => models(file));
  const shown = parts.map(({ file, size = 1, turn = 0, at = [0, 0, 0] }) => {
    const part = centred(models(file));
    part.scaling.setAll(size);
    part.rotation.z = turn;
    part.position.set(...at);
    return part;
  });
  const lump = models("effects/ice-cluster");
  if (!parts.length) {
    shown.push(centred(lump));
    shown[0].scaling.setAll(0.72);
  }
  return { root: holder(id, lump.root.getScene(), ...shown), frozen: !parts.length };
}

/** A flame that is its own light, 1 high, its foot at the origin. */
export const showFlame = (models) => kindle(centred(models("effects/flame-tall"), true), 0xffffff, 1.3, 0.4);
