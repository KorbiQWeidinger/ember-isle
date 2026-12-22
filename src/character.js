// The hero: public/hero.glb, built from the concept sheet by tools/hero.
// Her clips are blended by speed; hair, braids and scarf swing with small springs.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { dressMaterial } from "./heroLook.js";

// Speeds (m/s) the clips are made for: at these the planted foot does not slide.
const WALK_SPEED = 1.5;
const RUN_SPEED = 3.4;

// Loose chains, root bone first. max: how far each bone may swing from rest, in radians.
// side: -1 hangs behind the body, 1 in front of it.
const CHAINS = [
  { bones: ["pony1", "pony2"], max: 0.6, stiff: 60, drag: 5, side: 0 },
  { bones: ["hairback1", "hairback2"], max: 0.32, stiff: 55, drag: 6, side: -1 },
  { bones: ["braid1.L", "braid2.L"], max: 0.35, stiff: 70, drag: 6, side: 1 },
  { bones: ["braid1.R", "braid2.R"], max: 0.35, stiff: 70, drag: 6, side: 1 },
  { bones: ["tailA1", "tailA2", "tailA3"], max: 0.55, stiff: 48, drag: 3.5, side: -1, wind: 1 },
  { bones: ["tailB1", "tailB2"], max: 0.55, stiff: 48, drag: 3.5, side: -1, wind: 1 },
];
const STEP = 1 / 60;

function createSprings(model, bone) {
  const chest = bone("chest");
  const toChest = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const rest = new THREE.Vector3();
  const head = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const pq = new THREE.Quaternion();
  const dq = new THREE.Quaternion();
  const still = new THREE.Quaternion();
  const joints = [];
  model.updateWorldMatrix(true, true);
  toChest.copy(chest.matrixWorld).invert();
  // The chest bone's own axis that points forwards tells how far a point sticks out.
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld).transformDirection(toChest);
  for (const c of CHAINS) {
    c.bones.forEach((name, i) => {
      const b = bone(name);
      const next = c.bones[i + 1] && bone(c.bones[i + 1]);
      // The last bone has no child: use the one before for its length.
      const tip = next ? next.position.clone() : new THREE.Vector3(0, b.position.length() || 0.1, 0);
      const pos = b.localToWorld(tip.clone());
      joints.push({
        b, tip, stiff: c.stiff, max: c.max, drag: c.drag, side: c.side, wind: c.wind || 0,
        q: b.quaternion.clone(), len: tip.length(), pos, prev: pos.clone(),
        out: pos.clone().applyMatrix4(toChest).dot(fwd),
      });
    });
  }
  let time = 0;

  return function update(dt) {
    model.updateWorldMatrix(true, true);
    toChest.copy(chest.matrixWorld).invert();
    const steps = Math.max(1, Math.min(4, Math.round(dt / STEP)));
    const h = Math.min(dt, 0.1) / steps;
    time += dt;
    for (const j of joints) {
      j.b.quaternion.copy(j.q);
      j.b.updateWorldMatrix(false, false);
      head.setFromMatrixPosition(j.b.matrixWorld);
      rest.copy(j.tip).applyMatrix4(j.b.matrixWorld);
      // After a teleport or a long pause start again from rest.
      if (j.pos.distanceToSquared(rest) > 1) {
        j.pos.copy(rest);
        j.prev.copy(rest);
      }
      const keep = Math.exp(-j.drag * h);
      for (let s = 0; s < steps; s++) {
        v.copy(j.pos).sub(j.prev).multiplyScalar(keep);
        j.prev.copy(j.pos);
        j.pos.add(v).addScaledVector(dir.copy(rest).sub(j.pos), Math.min(1, j.stiff * h * h * 4));
        if (j.wind) j.pos.x += Math.sin(time * 1.7 + j.len * 40) * 0.012 * h;
        j.pos.sub(head).setLength(j.len).add(head);
      }
      if (j.side) {
        // Never swing into the body.
        const d = v.copy(j.pos).applyMatrix4(toChest).dot(fwd) - j.out;
        const over = j.side < 0 ? Math.max(0, d - 0.01) : Math.min(0, d + 0.01);
        if (over) j.pos.sub(dir.copy(fwd).transformDirection(chest.matrixWorld).multiplyScalar(over)).sub(head).setLength(j.len).add(head);
      }
      rest.sub(head).normalize();
      dir.copy(j.pos).sub(head).normalize();
      dq.setFromUnitVectors(rest, dir);
      const angle = rest.angleTo(dir);
      if (angle > j.max) {
        dq.slerp(still, 1 - j.max / angle);
        j.pos.copy(rest).applyQuaternion(dq).multiplyScalar(j.len).add(head);
      }
      j.b.parent.getWorldQuaternion(pq);
      j.b.quaternion.premultiply(pq.clone().invert().multiply(dq).multiply(pq));
      j.b.updateWorldMatrix(false, true);
    }
  };
}

export async function loadCharacter(url = "./hero.glb") {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      dressMaterial(o.material);
      if (o.material.map) o.material.map.anisotropy = 4;
    }
  });
  const root = new THREE.Group();
  root.add(model);

  // The loader drops the dots from bone names.
  const bone = (name) => {
    const b = model.getObjectByName(name.replace(".", ""));
    if (!b) throw new Error("hero.glb is missing bone " + name);
    return b;
  };
  const springs = createSprings(model, bone);

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
  const { idle, walk, run } = actions;
  for (const a of [idle, walk, run]) a.play();
  walk.timeScale = run.timeScale = 0; // driven by distance below

  let move = 0;
  let phase = 0;
  let lean = 0;
  let shot = null;
  let shotWeight = 0;

  // Play a clip once over the locomotion. Resolves when it has finished.
  function play(name) {
    const a = actions[name];
    if (!a) return Promise.reject(new Error("no clip " + name));
    if (shot) {
      shot.action.stop();
      shot.done();
    }
    a.reset().setLoop(THREE.LoopOnce).play();
    a.clampWhenFinished = true;
    shotWeight = 0;
    return new Promise((done) => (shot = { action: a, done }));
  }

  function update(dt, speed = 0, turnRate = 0) {
    move += (THREE.MathUtils.clamp(speed / 0.6, 0, 1) - move) * Math.min(1, dt * 8);
    const r = THREE.MathUtils.smoothstep(speed, WALK_SPEED, RUN_SPEED);
    const walkLen = walk.getClip().duration;
    const runLen = run.getClip().duration;
    // One phase for both clips keeps the feet in step while blending.
    const stride = THREE.MathUtils.lerp(WALK_SPEED * walkLen, RUN_SPEED * runLen, r);
    phase = (phase + (dt * Math.max(speed, 0)) / stride) % 1;
    walk.time = phase * walkLen;
    run.time = phase * runLen;

    if (shot) {
      const { action, done } = shot;
      const left = action.getClip().duration - action.time;
      shotWeight = Math.min(1, shotWeight + dt / 0.08, left / 0.15);
      if (left <= 0.001) {
        action.stop();
        shot = null;
        shotWeight = 0;
        done();
      } else action.setEffectiveWeight(shotWeight);
    }
    const base = 1 - shotWeight;
    idle.setEffectiveWeight((1 - move) * base);
    walk.setEffectiveWeight(move * (1 - r) * base);
    run.setEffectiveWeight(move * r * base);
    mixer.update(dt);

    lean += (THREE.MathUtils.clamp(-turnRate * speed * 0.02, -0.14, 0.14) - lean) * Math.min(1, dt * 6);
    model.rotation.z = lean;
    springs(dt);
  }

  return { root, update, play, clips: Object.keys(actions) };
}
