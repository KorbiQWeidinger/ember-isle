// What is not part of the world has a layer of its own, with its own lights: the menu, and the things that float around her.
import { DirectionalLight, HemisphericLight, Vector3 } from "./babylon.js";
import { colour } from "./numbers.js";
import { meshesOf } from "./space.js";

export const WORLD = 0x0fffffff;
export const MENU = 0x10000000;
export const RING = 0x20000000;

/** The world's lights, those that come later too, leave the other layers alone. */
export function keepApart(scene) {
  scene.onNewLightAddedObservable.add((light) => {
    if (!light.includeOnlyWithLayerMask) light.excludeWithLayerMask = MENU | RING; // called when the light has long been set up
  });
}
/** Puts a whole model on a layer. */
export function onLayer(root, layer) {
  for (const mesh of meshesOf(root)) mesh.layerMask = layer;
  return root;
}
/** A light that only this layer sees. */
export function only(light, layer) {
  light.excludeWithLayerMask = 0;
  light.includeOnlyWithLayerMask = layer;
  return light;
}
/** Lights for a layer. suns: [[colour, how strong, where it comes from]]. heaven: [above, below, how strong]. */
export function lightUp(scene, layer, suns, [above, below, strong]) {
  const all = suns.map(([hex, much, from]) => {
    const sun = only(new DirectionalLight("own light", Vector3.FromArray(from).negate().normalize(), scene), layer);
    sun.diffuse = sun.specular = colour(hex);
    sun.intensity = much;
    return sun;
  });
  const heaven = only(new HemisphericLight("own heaven", Vector3.Up(), scene), layer);
  Object.assign(heaven, { diffuse: colour(above), groundColor: colour(below), intensity: strong / Math.PI });
  heaven.specular.setAll?.(0);
  return [...all, heaven];
}
