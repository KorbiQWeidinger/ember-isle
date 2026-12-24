// Puts a thing into a hand and closes the fingers around it.
import * as THREE from "three";

const X = new THREE.Vector3();

/** Only the fingers of one hand. grip: bone name -> quaternion of the closed fingers; those of this side are used. */
export function createGrip(model, side, grip) {
  const fingers = Object.entries(grip)
    .filter(([name]) => name.includes(`${side}Hand`))
    .map(([name, q]) => ({ bone: model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)), closed: new THREE.Quaternion().fromArray(q).normalize(), before: new THREE.Quaternion() }))
    .filter((f) => f.bone);
  let closed = false;
  return {
    release() {
      if (closed) for (const f of fingers) f.bone.quaternion.copy(f.before);
      closed = false;
    },
    close() {
      closed = true;
      for (const f of fingers) {
        f.before.copy(f.bone.quaternion);
        f.bone.quaternion.copy(f.closed);
        f.bone.updateMatrixWorld(true);
      }
    },
  };
}

/**
 * thing: its grip at the origin, pointing up +y. fit: where it was placed by eye, { joint, position, quaternion } from clips.json.
 * Call release() before the skeleton is posed and close() after it: the mixer leaves bones alone whose value did not change.
 * grip: as for createGrip().
 */
export function createFitted(model, side, thing, { joint, position, quaternion }, grip = {}) {
  const find = (name) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  const bone = find(joint);
  model.updateWorldMatrix(true, true);
  const metre = 1 / bone.getWorldScale(new THREE.Vector3()).x;
  const group = new THREE.Group().add(thing);
  group.position.fromArray(position).multiplyScalar(metre);
  group.quaternion.fromArray(quaternion).normalize();
  group.scale.setScalar(metre);
  bone.add(group);
  return {
    group,
    ...createGrip(model, side, grip),
    point: (y, into) => group.localToWorld((into ?? X).set(0, y, 0)),
  };
}
