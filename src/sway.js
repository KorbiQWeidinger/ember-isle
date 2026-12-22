// Loose hair, braids and cloth. Bones that carry `tail` in their extras (where they end, in metres) are not in any
// clip: each one is a pendulum here that is pulled back to how it was modelled, lags behind her and keeps out of her body.
import * as THREE from "three";

const STEP = 1 / 120; // s, so it moves the same at every frame rate
const CARRIED = 0.55; // share of her way through the world the hair is simply taken along; the rest blows it back
const JUMP = 0.8; // m in one frame: she was put somewhere else

// swings: per second. rest: 0 swings for ever, 1 not at all. hang: how much it keeps hanging when what it grows from
// tilts. limit: radians away from how it was modelled. Later bones of a chain are softer.
// Cloth over a leg (Front, Back) can fly away from the leg but not sink into it.
const KINDS = [
  { name: /^hair/, swings: 1.9, rest: 0.38, hang: 0.75, limit: 0.75, size: 0.02 },
  { name: /^pony/, swings: 2.1, rest: 0.25, hang: 0.45, limit: 0.7, size: 0.03 },
  { name: /^braid/, swings: 1.8, rest: 0.22, hang: 0.8, limit: 0.7, size: 0.018 },
  { name: /^tunic/, swings: 2.2, rest: 0.45, hang: 0.4, limit: 0.4, size: 0.01 },
];
// What it cannot get into: from bone, to bone, radius in m. Nothing that touches it as modelled pushes it away.
const BODY = [
  ["Spine", "Spine2", 0.125],
  ["Spine2", "Neck", 0.105],
  ["Neck", "Head", 0.065],
  ["LeftArm", "LeftForeArm", 0.06],
  ["RightArm", "RightForeArm", 0.06],
  ["LeftShoulder", "LeftArm", 0.065],
  ["RightShoulder", "RightArm", 0.065],
  ["LeftUpLeg", "LeftLeg", 0.085],
  ["RightUpLeg", "RightLeg", 0.085],
];

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const goal = new THREE.Vector3();
const hang = new THREE.Vector3();
const near = new THREE.Vector3();
const q = new THREE.Quaternion();
const line = new THREE.Line3();
const here = new THREE.Matrix4();
const moved = new THREE.Matrix4();

/** model: a loaded glb in its modelled pose. Call the returned update(dt) after its skeleton has been posed. */
export function createSway(model) {
  model.updateWorldMatrix(true, true);
  const bone = (name) => model.getObjectByName("mixamorig" + name);
  const body = BODY.map(([a, b, radius]) => ({ a: bone(a), b: bone(b), radius, from: new THREE.Vector3(), to: new THREE.Vector3() })).filter((c) => c.a && c.b);
  const home = new THREE.Quaternion();
  model.getWorldQuaternion(home).invert();

  const joints = []; // parents come before their children
  model.traverse((o) => {
    if (!o.userData.tail) return;
    const kind = KINDS.find((k) => k.name.test(o.name));
    if (!kind) return;
    if (o.userData.still) o.quaternion.fromArray(o.userData.still); // a copy of a model that has already moved
    else o.userData.still = o.quaternion.toArray();
    const tail = new THREE.Vector3(...o.userData.tail);
    const parent = joints.find((j) => j.bone === o.parent);
    const depth = parent ? parent.depth + 1 : 0;
    const pull = (2 * Math.PI * kind.swings * (1 - 0.13 * depth)) ** 2;
    const j = {
      bone: o, parent, depth, kind, pull,
      drag: 2 * kind.rest * Math.sqrt(pull),
      length: tail.length(),
      along: tail.clone().normalize(),
      still: o.quaternion.clone(),
      outward: /Front$/.test(o.name) ? new THREE.Vector3(0, 0, 1) : /Back$/.test(o.name) ? new THREE.Vector3(0, 0, -1) : null,
      upright: tail.clone().normalize().applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(home), // as modelled, seen from the model
      head: new THREE.Vector3(), turn: new THREE.Quaternion(), base: new THREE.Quaternion(), // in the world, this frame
      tip: new THREE.Vector3(), speed: new THREE.Vector3(),
    };
    const scale = o.getWorldScale(v).x;
    const end = o.localToWorld(tail.clone());
    j.keep = body.map((c) => {
      line.set(c.a.getWorldPosition(new THREE.Vector3()), c.b.getWorldPosition(new THREE.Vector3()));
      const room = line.closestPointToPoint(end, true, near).distanceTo(end) / scale;
      return Math.min(c.radius + kind.size, room - 0.002);
    });
    joints.push(j);
  });

  const before = new THREE.Matrix4();
  let known = false;
  let left = 0;

  /** Where a bone starts and how it would be turned without any swing. */
  function place(j, scale) {
    if (j.parent) {
      j.head.copy(j.bone.position).multiplyScalar(scale).applyQuaternion(j.parent.turn).add(j.parent.head);
      j.base.copy(j.parent.turn).multiply(j.still);
    } else {
      j.head.copy(j.bone.position).applyMatrix4(j.bone.parent.matrixWorld);
      j.bone.parent.getWorldQuaternion(j.base).multiply(j.still);
    }
  }

  function step(j, dt, scale, facing) {
    place(j, scale);
    const length = j.length * scale;
    const posed = v.copy(j.along).applyQuaternion(j.base);
    hang.copy(j.upright).applyQuaternion(facing);
    goal.copy(posed).lerp(hang, j.kind.hang).normalize();
    // towards the goal, braked
    if (dt > 0) {
      w.copy(goal).multiplyScalar(length).add(j.head).sub(j.tip);
      j.speed.addScaledVector(w, j.pull * dt).multiplyScalar(Math.exp(-j.drag * dt));
      near.copy(j.tip);
      j.tip.addScaledVector(j.speed, dt);
    }
    // out of her body
    for (let i = 0; i < body.length; i++) {
      const r = j.keep[i] * scale;
      if (r <= 0) continue;
      line.set(body[i].from, body[i].to).closestPointToPoint(j.tip, true, w);
      const d = w.distanceTo(j.tip);
      if (d < r && d > 1e-5) j.tip.sub(w).multiplyScalar(r / d).add(w);
    }
    // not too far from the pose, and as long as it is
    w.copy(j.tip).sub(j.head).normalize();
    const off = w.angleTo(goal);
    if (off > j.kind.limit) w.lerp(goal, 1 - j.kind.limit / off).normalize();
    if (j.outward) {
      hang.copy(j.outward).applyQuaternion(j.base);
      const sunk = posed.dot(hang) - w.dot(hang);
      if (sunk > 0) w.addScaledVector(hang, sunk).normalize();
    }
    j.tip.copy(w).multiplyScalar(length).add(j.head);
    if (dt > 0) j.speed.copy(j.tip).sub(near).divideScalar(dt);
    j.turn.setFromUnitVectors(posed, w).multiply(j.base);
  }

  return function update(dt) {
    if (!joints.length) return;
    model.updateWorldMatrix(true, true);
    here.copy(model.matrixWorld);
    const scale = here.getMaxScaleOnAxis();
    const facing = model.getWorldQuaternion(new THREE.Quaternion());
    for (const c of body) {
      c.from.setFromMatrixPosition(c.a.matrixWorld);
      c.to.setFromMatrixPosition(c.b.matrixWorld);
    }
    const far = !known || v.setFromMatrixPosition(here).distanceTo(w.setFromMatrixPosition(before)) > JUMP * scale;
    if (far) {
      for (const j of joints) {
        place(j, scale);
        j.turn.copy(j.base);
        j.tip.copy(j.along).applyQuaternion(j.base).multiplyScalar(j.length * scale).add(j.head);
        j.speed.set(0, 0, 0);
      }
    } else {
      moved.copy(before).invert().premultiply(here);
      for (const j of joints) j.tip.lerp(v.copy(j.tip).applyMatrix4(moved), CARRIED);
    }
    known = true;
    before.copy(here);
    left = Math.min(left + dt, 0.1);
    const n = Math.floor(left / STEP);
    left -= n * STEP;
    for (let i = 0; i < Math.max(n, 1); i++) for (const j of joints) step(j, n ? STEP : 0, scale, facing);
    for (const j of joints) {
      if (j.parent) q.copy(j.parent.turn);
      else j.bone.parent.getWorldQuaternion(q);
      j.bone.quaternion.copy(q.invert()).multiply(j.turn);
    }
  };
}
