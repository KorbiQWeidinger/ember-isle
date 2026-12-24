// Puts a thing into a hand and closes the fingers around it.
import * as THREE from "three";

const X = new THREE.Vector3();

/**
 * model: a character with Mixamo bone names. side: "Right" or "Left". thing: grip at its origin, pointing up +y.
 * out: m from the palm. Call release() before the skeleton is posed and close() after it.
 */
export function createHold(model, side, thing, { out = 0.02, turn = 0, tilt = 0, curl = 1 } = {}) {
  const bone = (name) => model.getObjectByName(`mixamorig${side}Hand${name}`) ?? model.getObjectByName(`${side}Hand${name}`);
  const hand = bone("");
  if (!hand) return { release() {}, close() {}, hand: null };
  model.updateWorldMatrix(true, true);
  const metre = 1 / hand.getWorldScale(new THREE.Vector3()).x;
  const group = new THREE.Group().add(thing);
  group.scale.setScalar(metre);
  hand.add(group);
  const names = ["Index", "Middle", "Ring", "Pinky"].filter((f) => bone(`${f}1`));
  const local = (b) => hand.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
  if (names.length < 2) {
    // No fingers: the hand points along +y
    group.position.set(0, 0.07 * metre, 0.02 * metre);
    group.rotation.set(Math.PI / 2, 0, 0);
    return { hand, group, release() {}, close() {} };
  }
  const first = local(bone(`${names[0]}1`));
  const last = local(bone(`${names.at(-1)}1`));
  const middle = first.clone().add(last).multiplyScalar(0.5);
  const along = first.clone().sub(last).normalize(); // across the knuckles, to the index finger
  const reach = middle.clone().normalize();
  const palm = new THREE.Vector3().crossVectors(along, reach).normalize();
  const thumb = bone("Thumb2") ?? bone("Thumb1");
  if (thumb ? palm.dot(local(thumb)) < 0 : side === "Left") palm.negate();
  along.addScaledVector(reach, -along.dot(reach)).normalize();
  group.position.copy(middle).multiplyScalar(0.94).addScaledVector(palm, out * metre);
  const across = new THREE.Vector3().crossVectors(along, palm).normalize();
  group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, new THREE.Vector3().crossVectors(across, along)));
  group.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0, "YXZ")));

  const fingers = names.flatMap((f) => [1, 2, 3].map((k) => bone(f + k)).filter(Boolean));
  const straight = fingers.map((f) => f.quaternion.clone());
  const bend = new THREE.Vector3().crossVectors(reach, palm).normalize();
  const [axis, handQ, parentQ, q] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  let closed = false;
  return {
    hand,
    group,
    /** The mixer leaves bones alone whose value did not change, so the grip is taken back first. */
    release() {
      if (closed) fingers.forEach((f, i) => f.quaternion.copy(straight[i]));
      closed = false;
    },
    close() {
      hand.updateWorldMatrix(true, false);
      hand.getWorldQuaternion(handQ);
      closed = true;
      fingers.forEach((f, i) => {
        straight[i].copy(f.quaternion);
        f.parent.getWorldQuaternion(parentQ).invert();
        axis.copy(bend).applyQuaternion(handQ).applyQuaternion(parentQ);
        f.quaternion.premultiply(q.setFromAxisAngle(axis, 0.95 * curl));
        f.updateMatrixWorld(true);
      });
    },
    /** A point of the thing in the world. */
    point: (y, into) => group.localToWorld((into ?? X).set(0, y, 0)),
  };
}
