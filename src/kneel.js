// How the golem goes down on one knee. Meshy gave him no such clip, so it is made from two he has:
// his legs buckle as in "fallfront", and he comes to rest as at the bottom of "slam", fist on the ground,
// with the other arm laid on his raised knee and his head bowed.
import * as THREE from "three";

const BUCKLE = 0.42; // s into fallfront
const LOW = 2.12; // s into slam
export const KNEE_DOWN = 1.15; // s into the finished clip when his weight lands
const LENGTH = 1.7;
const KEYS = 14;

const { clamp, smoothstep } = THREE.MathUtils;
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const turn = new THREE.Quaternion();
const world = new THREE.Quaternion();
const parent = new THREE.Quaternion();

// Turns a bone so that the one after it lies in the direction of a point in the world.
function aim(bone, child, target) {
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(a);
  child.getWorldPosition(b).sub(a).normalize();
  turn.setFromUnitVectors(b, a.negate().add(target).normalize());
  bone.getWorldQuaternion(world).premultiply(turn);
  bone.quaternion.copy(bone.parent.getWorldQuaternion(parent).invert().multiply(world));
  bone.updateWorldMatrix(true, true);
}

// Bends an arm so that the hand reaches a point, the elbow pointing towards `out`.
function reach(upper, lower, hand, target, out) {
  const from = upper.getWorldPosition(new THREE.Vector3());
  const elbow = lower.getWorldPosition(new THREE.Vector3());
  const l1 = from.distanceTo(elbow);
  const l2 = elbow.distanceTo(hand.getWorldPosition(new THREE.Vector3()));
  const way = target.clone().sub(from);
  const d = clamp(way.length(), Math.abs(l1 - l2) * 1.01, (l1 + l2) * 0.99);
  way.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const side = out.clone().addScaledVector(way, -out.dot(way)).normalize();
  aim(upper, lower, from.clone().addScaledVector(way, along).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - along * along))));
  aim(lower, hand, from.addScaledVector(way, d));
}

/** body: his model, still at the origin and facing +z. bone(name): one of its bones. */
export function kneelClip(body, clips, bone) {
  const mixer = new THREE.AnimationMixer(body);
  const bones = [];
  body.traverse((o) => o.isBone && bones.push(o));
  const hips = bone("Hips");
  const pose = (name, time) => {
    mixer.stopAllAction();
    const action = mixer.clipAction(clips.find((c) => c.name === name)).play();
    action.time = time;
    mixer.update(0);
    body.updateWorldMatrix(true, true);
  };
  const read = () => ({ hips: hips.position.clone(), turns: bones.map((o) => o.quaternion.clone()) });

  pose("fallfront", BUCKLE);
  const first = read();
  pose("slam", LOW);
  const knee = bone("LeftLeg").getWorldPosition(new THREE.Vector3());
  reach(bone("LeftArm"), bone("LeftForeArm"), bone("LeftHand"), knee.add(new THREE.Vector3(0.05, 0.3, 0.02)), new THREE.Vector3(1, 0.1, -0.3));
  bone("Head").rotateX(0.3);
  const last = read();
  mixer.stopAllAction();
  mixer.uncacheRoot(body);

  const times = Array.from({ length: KEYS }, (_, i) => (i / (KEYS - 1)) * LENGTH);
  // Falls faster and faster, lands, and settles a little.
  const share = (t) => (t < KNEE_DOWN ? 0.96 * (t / KNEE_DOWN) ** 2.2 : 0.96 + 0.04 * smoothstep(t, KNEE_DOWN, LENGTH));
  const q = new THREE.Quaternion();
  const tracks = bones.map((o, i) => new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, times.flatMap((t) => q.slerpQuaternions(first.turns[i], last.turns[i], share(t)).toArray())));
  const p = new THREE.Vector3();
  tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, times.flatMap((t) => p.lerpVectors(first.hips, last.hips, share(t)).toArray())));
  return new THREE.AnimationClip("kneel", LENGTH, tracks);
}
