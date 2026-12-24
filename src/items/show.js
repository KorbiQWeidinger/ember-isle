// Shows an item as a thing one can look at: in the ring around her and in the menu. What she has not found yet is a lump of ice.
import * as THREE from "three";
import { ITEMS } from "./belt.js";

const box = new THREE.Box3();
const size = new THREE.Vector3();
const middle = new THREE.Vector3();

/** One copy of a model, its middle at the origin, its longest side 1. Shares its shape and pictures with the original. */
function centred(model) {
  const copy = model.clone(true);
  copy.position.set(0, 0, 0);
  copy.rotation.set(0, 0, 0);
  copy.scale.setScalar(1);
  copy.updateMatrixWorld(true);
  box.setFromObject(copy);
  box.getSize(size);
  box.getCenter(middle);
  copy.position.sub(middle);
  const group = new THREE.Group().add(copy);
  group.scale.setScalar(1 / Math.max(size.x, size.y, size.z));
  group.traverse((o) => {
    o.castShadow = o.receiveShadow = false;
    o.frustumCulled = false;
    o.visible = true;
  });
  return group;
}

/** models(file): the loaded model of a file in public/boss, or nothing. Returns an object about 1 high. */
export function showItem(id, models, frozen) {
  const root = new THREE.Group();
  const parts = frozen ? [] : ITEMS[id].models.filter(({ file }) => models(file));
  for (const { file, size: long = 1, turn = 0, at = [0, 0, 0] } of parts) {
    const part = centred(models(file));
    part.scale.multiplyScalar(long);
    part.rotation.z = turn;
    part.position.fromArray(at);
    root.add(part);
  }
  if (!parts.length) {
    const ice = centred(models("effects/ice-cluster") ?? new THREE.Mesh(new THREE.OctahedronGeometry(0.5)));
    ice.scale.multiplyScalar(0.72);
    root.add(ice);
  }
  root.userData.frozen = !parts.length;
  return root;
}

/** A flame that is its own light, 1 high, its foot at the origin. */
export function showFlame(models) {
  const source = models("effects/flame-tall");
  if (!source) return new THREE.Group();
  const flame = source.clone(true);
  flame.position.set(0, 0, 0);
  box.setFromObject(flame);
  box.getSize(size);
  flame.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    Object.assign(o.material, { emissive: new THREE.Color(1, 1, 1), emissiveMap: o.material.map, emissiveIntensity: 1.3 });
    o.material.color.multiplyScalar(0.4);
    o.castShadow = o.receiveShadow = o.frustumCulled = false;
  });
  const group = new THREE.Group().add(flame);
  flame.scale.multiplyScalar(1 / size.y);
  return group;
}
