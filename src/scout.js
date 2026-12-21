// The scout: a rigged model generated from the character sheet
// (see tools/README.md), animated in code by turning her bones.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

const BONES = [
  "hips", "spine", "chest", "neck", "head",
  "shoulder.L", "upperarm.L", "forearm.L", "hand.L", "thigh.L", "shin.L", "foot.L",
  "shoulder.R", "upperarm.R", "forearm.R", "hand.R", "thigh.R", "shin.R", "foot.R",
];

export async function loadScout(url = "./scout.glb") {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      o.material.roughness = 0.9;
      o.material.metalness = 0;
    }
  });
  const root = new THREE.Group();
  root.add(model);
  root.updateMatrixWorld(true);

  // Each bone remembers its rest pose so rotations can be given in the
  // character's own axes (x = her left, y = up, z = forward).
  const bones = {};
  const find = (name) => model.getObjectByName(name) || model.getObjectByName(name.replace(".", ""));
  for (const name of BONES) {
    const b = find(name);
    if (!b) throw new Error("scout.glb is missing bone " + name);
    bones[name] = {
      bone: b,
      restLocal: b.quaternion.clone(),
      restPos: b.position.clone(),
      restWorld: b.getWorldQuaternion(new THREE.Quaternion()),
      extra: new THREE.Quaternion(),
    };
  }

  const q = new THREE.Quaternion();
  const inv = new THREE.Quaternion();
  const turn = (name, axis, angle) => bones[name].extra.premultiply(q.setFromAxisAngle(axis, angle));
  function apply() {
    for (const b of Object.values(bones)) {
      inv.copy(b.restWorld).invert();
      b.bone.quaternion.copy(b.restLocal).multiply(inv.multiply(b.extra).multiply(b.restWorld));
      b.extra.identity();
    }
  }

  let phase = 0;
  let time = 0;
  let amp = 0;
  let lean = 0;

  function update(dt, speed = 0, turnRate = 0) {
    time += dt;
    const run = THREE.MathUtils.clamp((speed - 1.6) / 1.6, 0, 1);
    phase += (speed * dt * Math.PI * 2) / (1.1 + run * 0.5);
    amp += (THREE.MathUtils.clamp(speed / 1.4, 0, 1) - amp) * Math.min(1, dt * 8);
    lean += (THREE.MathUtils.clamp(-turnRate * speed * 0.04, -0.15, 0.15) - lean) * Math.min(1, dt * 6);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const idle = 1 - amp;
    const breathe = Math.sin(time * 2.2);

    // Legs: positive X rotation swings a leg backwards.
    const legAmp = (0.5 + run * 0.2) * amp;
    turn("thigh.L", X, s * legAmp);
    turn("thigh.R", X, -s * legAmp);
    const kneeL = (0.06 + Math.max(0, -c) * (0.85 + run * 0.5)) * amp;
    const kneeR = (0.06 + Math.max(0, c) * (0.85 + run * 0.5)) * amp;
    turn("shin.L", X, kneeL);
    turn("shin.R", X, kneeR);
    turn("foot.L", X, -(s * legAmp + kneeL) * 0.6);
    turn("foot.R", X, -(-s * legAmp + kneeR) * 0.6);

    // Body: bob, twist against the stride, lean into turns and speed.
    const hips = bones.hips;
    hips.bone.position.copy(hips.restPos);
    hips.bone.position.y += (-0.025 - run * 0.03 + Math.abs(c) * (0.03 + run * 0.03)) * amp + breathe * 0.002 * idle;
    turn("hips", Y, -s * 0.1 * amp);
    turn("hips", Z, lean);
    turn("spine", Y, s * 0.12 * amp);
    turn("spine", X, (0.04 + run * 0.1) * amp);
    turn("chest", Y, s * 0.06 * amp);
    turn("chest", X, breathe * 0.015 * idle);
    turn("head", Y, -s * 0.08 * amp + Math.sin(time * 0.5) * 0.18 * idle);
    turn("head", X, -(0.03 + run * 0.08) * amp + Math.sin(time * 0.7) * 0.03 * idle);

    // Arms: lower them out of the A-pose, then swing opposite to the legs.
    const armAmp = (0.45 + run * 0.4) * amp;
    turn("upperarm.L", Z, -0.42 - breathe * 0.015 * idle);
    turn("upperarm.R", Z, 0.42 + breathe * 0.015 * idle);
    turn("upperarm.L", X, -s * armAmp);
    turn("upperarm.R", X, s * armAmp);
    turn("forearm.L", X, -(0.12 + (0.2 + run * 0.7) * amp + Math.max(0, s) * 0.25 * amp));
    turn("forearm.R", X, -(0.12 + (0.2 + run * 0.7) * amp + Math.max(0, -s) * 0.25 * amp));

    apply();
  }

  return { root, bones, update };
}
