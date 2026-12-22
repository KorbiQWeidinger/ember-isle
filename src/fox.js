// The hero's fox form: public/fox.glb, Korbi's Meshy fox prepared by tools/fox/build.py.
// Same interface as elf.js: { root, update(dt, speed, turnRate), play(name), show(name) },
// plus jump() when she leaves the ground and land() when she touches it again.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createTumble } from "./tumble.js";

// speed: ground speed the clip was made for, so paws do not slide.
// lead: where in the clip the same paw lands, so blended walks stay in step.
const GAITS = [
  { name: "idle", speed: 0, lead: 0 },
  { name: "walk", speed: 0.59, lead: 0 },
  { name: "trot", speed: 0.95, lead: 0.13 },
  { name: "run", speed: 4.2, lead: 0 },
];
// From this speed on the faster gait has taken over completely.
const FULL = [0, 0.35, 0.95, 2.4];
// What she does by herself when you leave her standing, in this order.
const PASTIMES = ["look", "sniff", "stretch", "sit", "alert"];
const PATIENCE = 6; // s of standing still between two of them
const SIT_FOR = 9;
// The leap clip is a push-off followed by an airborne pose that repeats: in a jump that part
// goes round until she lands.
const AIRBORNE = [0.45, 0.917];
const PUSH = 0.06; // skips the crouch, so the jump answers the button at once

export async function loadFox(url = "./fox.glb") {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  root.animations = gltf.animations; // for the menu, which shows a copy of her
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.material.metalness = 0; // fur; there is nothing around her to reflect
    if (o.material.map) o.material.map.anisotropy = 4;
  });

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = {};
  for (const clip of gltf.animations) {
    const a = (actions[clip.name] = mixer.clipAction(clip));
    a.timeScale = 0; // this file moves every clip itself
    a.setLoop(THREE.LoopOnce);
    a.clampWhenFinished = true;
  }
  const gaits = GAITS.map((g) => ({ ...g, a: actions[g.name].play(), len: actions[g.name].getClip().duration }));

  const bone = (n) => gltf.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
  const tail = ["tail_01", "tail1", "tail2", "tail4", "tail_05"].map(bone);
  const neck = ["neck_01", "neck1", "head"].map(bone);
  const bones = [...tail, ...neck];
  const clean = bones.map((b) => b.quaternion.clone());
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const pq = new THREE.Quaternion();
  function yaw(b, angle) {
    b.parent.getWorldQuaternion(pq).invert();
    q.setFromAxisAngle(axis.copy(up).applyQuaternion(pq), angle);
    b.quaternion.premultiply(q);
    b.updateMatrixWorld(true);
  }

  let phase = 0;
  let idleTime = 0;
  let still = 0;
  let next = 0;
  let turn = 0;
  let turnV = 0;
  let shot = null; // { name, a, time, len, hold, w, leaving }

  // Plays a clip once over the gaits; `hold` keeps repeating it for that many seconds.
  function play(name, at = 0, hold = 0) {
    const a = actions[name];
    if (!a || gaits.some((g) => g.a === a)) return;
    if (shot) shot.a.stop();
    a.reset().play();
    a.timeScale = 0;
    shot = { name, a, time: at, len: a.getClip().duration, hold, w: name === "leap" ? 1 : 0, leaving: false };
  }

  function jump() {
    play("leap", PUSH);
    shot.air = true;
    shot.w = 0;
  }

  // A quick leap forward with a bite; see fight.js for the numbers.
  function attack() {
    play("attack");
    shot.w = 1;
    return { hit: 0.2, length: 0.5, next: 0.46, reach: 1.2, damage: 1, speed: 6, until: 0.26 };
  }

  function land() {
    if (shot?.air) shot.leaving = true;
  }

  // Thrown onto her side; returns the seconds until she is on her feet again,
  // or stays down until standUp().
  const tumble = createTumble({ fall: actions.dead, flat: 1.35, end: 1.95 });
  function knockDown(forGood) {
    shot?.a.stop();
    shot = null;
    still = 0;
    tumble.start(forGood);
    return tumble.end;
  }

  // Model check: repeats one clip until show(null).
  function show(name) {
    if (name && shot?.name !== name) {
      const w = shot?.w ?? 0; // straight from one clip to the next, not by way of standing
      play(name, 0, Infinity);
      if (shot) shot.w = w;
    } else if (!name && shot) shot.leaving = true;
  }

  function update(dt, speed = 0, turnRate = 0) {
    // The mixer skips bones whose value did not change, so undo last frame's turns first.
    bones.forEach((b, i) => b.quaternion.copy(clean[i]));
    const v = Math.max(speed, 0);

    let i = 1;
    while (i < gaits.length - 1 && v > FULL[i]) i++;
    const slow = gaits[i - 1];
    const fast = gaits[i];
    const k = THREE.MathUtils.smoothstep(v, FULL[i - 1], FULL[i]);
    let len = fast.len;
    let pace = fast.speed;
    if (i > 1) {
      len = THREE.MathUtils.lerp(slow.len, fast.len, k);
      pace = THREE.MathUtils.lerp(slow.speed, fast.speed, k);
    }
    phase = (phase + (dt * v) / pace / len) % 1;
    idleTime = (idleTime + dt) % gaits[0].len;

    still = v < 0.05 && !shot ? still + dt : 0;
    if (still > PATIENCE) {
      const name = PASTIMES[next++ % PASTIMES.length];
      play(name, 0, name === "sit" ? SIT_FOR : 0);
    }

    let share = 1;
    if (shot) {
      shot.time += dt;
      let end = Math.max(shot.hold, shot.len);
      if (shot.air) {
        end = Infinity;
        if (shot.time > AIRBORNE[1]) shot.time -= AIRBORNE[1] - AIRBORNE[0];
        shot.w = THREE.MathUtils.clamp(shot.w + (shot.leaving ? -dt / 0.16 : dt / 0.07), 0, 1);
      } else if (shot.name === "leap" && !shot.hold) {
        shot.w = 1 - THREE.MathUtils.smoothstep(shot.time, shot.len * 0.74, shot.len * 0.98);
      } else if (shot.name === "attack" && !shot.hold) {
        shot.w = THREE.MathUtils.smoothstep(shot.time, 0, 0.07) * (1 - THREE.MathUtils.smoothstep(shot.time, shot.len - 0.1, shot.len));
      } else {
        if (v > 0.1 || shot.time > end - 0.35) shot.leaving = true;
        shot.w = THREE.MathUtils.clamp(shot.w + (shot.leaving ? -dt / (v > 0.1 ? 0.15 : 0.35) : dt / 0.35), 0, 1);
      }
      if (shot.time >= end || (shot.leaving && shot.w === 0)) {
        shot.a.stop();
        shot = null;
      } else {
        shot.a.time = shot.hold ? shot.time % shot.len : Math.min(shot.time, shot.len - 1e-4);
        const w = shot.w * shot.w * (3 - 2 * shot.w);
        shot.a.setEffectiveWeight(w);
        share = 1 - w;
      }
    }
    share *= 1 - tumble.update(dt);
    for (const g of gaits) {
      g.a.time = g.speed ? ((phase + g.lead) % 1) * g.len : idleTime;
      g.a.setEffectiveWeight((g === slow ? 1 - k : g === fast ? k : 0) * share);
    }
    mixer.update(0);
    bones.forEach((b, j) => clean[j].copy(b.quaternion));

    // The head leads a turn; the tail lags behind on a spring.
    const want = THREE.MathUtils.clamp(turnRate * 0.12, -0.5, 0.5);
    turnV += ((want - turn) * 90 - turnV * 11) * dt;
    turn += turnV * dt;
    if (Math.abs(turn) > 1e-3 || Math.abs(want) > 1e-3) {
      root.updateWorldMatrix(true, true);
      for (const n of neck) yaw(n, want * 0.3);
      for (const t of tail) yaw(t, turn * 0.32);
    }
  }

  return { root, update, play, show, jump, land, attack, knockDown, standUp: tumble.reset, clips: Object.keys(actions), walkSpeed: 1.2, runSpeed: 4.6 };
}
