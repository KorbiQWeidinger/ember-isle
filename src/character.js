// A rigged character with its own walk and run clips (temporary stand-in:
// the CC0 "dragonkin" from grab3d.com). Clips are blended by speed.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const WALK_SPEED = 1.5; // m/s the walk clip looks right at
const RUN_SPEED = 3.4;

export async function loadCharacter(url = "./dragonkin.glb", height = 1.65) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
    }
  });

  // Scale to the wanted height with the feet on the ground.
  const box = new THREE.Box3().setFromObject(model);
  const s = height / (box.max.y - box.min.y);
  model.scale.multiplyScalar(s);
  model.position.y = -box.min.y * s;
  const root = new THREE.Group();
  root.add(model);

  // Remove root motion: the game moves the character, not the clip.
  for (const clip of gltf.animations) {
    for (const track of clip.tracks) {
      if (/hips\.position$/i.test(track.name)) {
        const v = track.values;
        for (let i = 0; i < v.length; i += 3) {
          v[i] = v[0];
          v[i + 2] = v[2];
        }
      }
    }
  }

  const mixer = new THREE.AnimationMixer(model);
  const clip = (n) => gltf.animations.find((a) => a.name.toLowerCase() === n);
  const walk = mixer.clipAction(clip("walk"));
  const run = mixer.clipAction(clip("run"));
  walk.play();
  run.play();

  // Idle: the rest pose, plus breathing and a slow look around.
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const pq = new THREE.Quaternion();
  const rq = new THREE.Quaternion();
  const mq = new THREE.Quaternion();
  // Turn a bone about an axis given in the model's space (x = its left, z = forward).
  // The mixer skips bones whose blended value did not change, so every turn
  // is undone before the next frame's mixer update.
  const undo = new Map();
  function turn(name, axis, angle) {
    const b = model.getObjectByName(name);
    if (!b || !angle) return;
    if (!undo.has(b)) undo.set(b, b.quaternion.clone());
    b.parent.getWorldQuaternion(pq).premultiply(mq);
    rq.setFromAxisAngle(axis, angle);
    b.quaternion.premultiply(pq.clone().invert().multiply(rq).multiply(pq));
    b.updateMatrixWorld(true);
  }
  let move = 0;
  let time = 0;
  let phase = 0;
  const walkLen = walk.getClip().duration;
  const runLen = run.getClip().duration;

  function update(dt, speed = 0) {
    time += dt;
    move += (THREE.MathUtils.clamp(speed / 0.6, 0, 1) - move) * Math.min(1, dt * 8);
    const r = THREE.MathUtils.clamp((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1);

    // Shared phase keeps both clips' feet in step while blending.
    const rate = THREE.MathUtils.lerp(speed / WALK_SPEED, speed / RUN_SPEED, r);
    phase = (phase + (dt * Math.max(rate, 0)) / THREE.MathUtils.lerp(walkLen, runLen, r)) % 1;
    walk.time = phase * walkLen;
    run.time = phase * runLen;
    walk.setEffectiveWeight((1 - r) * move);
    run.setEffectiveWeight(r * move);
    walk.timeScale = run.timeScale = 0;
    for (const [b, q] of undo) b.quaternion.copy(q);
    undo.clear();
    mixer.update(0);

    const idle = 1 - move;
    // The rest pose is an A-pose: lower the arms to the sides.
    model.updateWorldMatrix(true, true);
    model.getWorldQuaternion(mq).invert();
    turn("LeftArm", Z, -0.45 * idle);
    turn("RightArm", Z, 0.45 * idle);
    turn("Spine01", X, Math.sin(time * 2) * 0.02 * idle);
    turn("Head", Y, Math.sin(time * 0.5) * 0.25 * idle * idle);
  }

  return { root, update };
}
