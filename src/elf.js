// The hero: public/elf.glb, Korbi's Meshy "Emberleaf Wanderer" prepared by tools/elf/build.py.
// Same interface as fox.js: { root, update(dt, speed), play(name), show(name), jump(), land(), walkSpeed, runSpeed }.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createTumble } from "./tumble.js";

// Ground speeds the clips were made for (tools/elf/build.py prints them), so her feet do not slide.
// Her left foot lands at the same point of both loops, so they stay in step while blending.
const WALK_PACE = 1.31;
const RUN_PACE = 4.4;
const TOUCHDOWN = 0.7; // s into both jump clips where she lands; the rest is her straightening up
const RUN_JUMP = 2; // m/s from which she jumps with a running stride instead of from both feet
const PATIENCE = 9; // s of standing still before she looks around

export async function loadElf(url = "./elf.glb") {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.material.color.setScalar(1.15); // a little lift against the pale floor; more washes out her face
    if (o.material.map) o.material.map.anisotropy = 4;
  });

  // This file moves every clip itself, so the mixer only blends.
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = {};
  for (const clip of gltf.animations) {
    const a = (actions[clip.name] = mixer.clipAction(clip));
    a.timeScale = 0;
    a.setLoop(THREE.LoopOnce);
    a.clampWhenFinished = true;
  }
  const { idle, walk, run } = actions;
  for (const a of [idle, walk, run]) a.play();
  const length = (a) => a.getClip().duration;

  let phase = 0;
  let idleTime = 0;
  let move = 0; // 0 standing, 1 walking or faster
  let going = 0; // m/s, as of the last update
  let still = 0; // s since she last did anything
  let shot = null; // the clip that plays over the others: { name, a, time, loop, jump, air, w }

  function play(name, loop = false) {
    const a = actions[name];
    if (!a || a === idle || a === walk || a === run) return;
    shot?.a.stop();
    a.reset().play();
    a.timeScale = 0;
    shot = { name, a, time: 0, loop, jump: false, air: false, w: 0 };
  }

  // Off the ground: she holds the last airborne pose until land().
  function jump() {
    const w = shot?.jump ? shot.w : 0; // jumping again out of a landing
    play(going > RUN_JUMP ? "runjump" : "jump");
    shot.jump = true;
    shot.air = true;
    shot.w = w;
  }

  function land() {
    if (shot?.air) shot.air = false;
  }

  // Thrown onto her back; returns the seconds until she is on her feet again.
  const tumble = createTumble({ fall: actions.knockback, rise: actions.rise, flat: 1.15, rate: 1.35, end: 2.35 });
  function knockDown() {
    shot?.a.stop();
    shot = null;
    still = 0;
    tumble.start();
    return tumble.end;
  }

  // Model check: repeats one clip for as long as this is called every frame.
  function show(name) {
    if (shot?.name !== name) play(name, true);
  }

  function update(dt, speed = 0) {
    const v = Math.max(speed, 0);
    going = v;
    still = v < 0.05 && !shot ? still + dt : 0;
    if (still > PATIENCE) play("look");
    move += (THREE.MathUtils.clamp(v / 0.6, 0, 1) - move) * Math.min(1, dt * 8);
    const r = THREE.MathUtils.smoothstep(v, 1.6, 3.6);
    const pace = THREE.MathUtils.lerp(WALK_PACE, RUN_PACE, r);
    phase = (phase + (dt * v) / pace / THREE.MathUtils.lerp(length(walk), length(run), r)) % 1;
    idleTime = (idleTime + dt) % length(idle);

    let share = 1;
    if (shot) {
      shot.time += dt;
      const len = length(shot.a);
      const jumping = shot.jump;
      if (jumping && shot.air) shot.time = Math.min(shot.time, TOUCHDOWN);
      else if (jumping) shot.time = Math.max(shot.time, TOUCHDOWN);
      // Landing on the move goes straight back into the steps, and so does a look around.
      const hurry = (jumping && !shot.air && v > 0.4) || (shot.name === "look" && !shot.loop && v > 0.1);
      if ((shot.time >= len && !shot.loop) || (hurry && shot.w <= dt / 0.16)) {
        shot.a.stop();
        shot = null;
      } else {
        shot.a.time = shot.time % len;
        const fade = jumping ? 0.07 : shot.name === "look" ? 0.5 : 0.12;
        shot.w = THREE.MathUtils.clamp(shot.w + (hurry ? -dt / 0.16 : dt / fade), 0, 1);
        const w = shot.loop ? 1 : THREE.MathUtils.smoothstep(shot.w, 0, 1) * (1 - THREE.MathUtils.smoothstep(shot.time, len - 0.3, len));
        shot.a.setEffectiveWeight(w);
        share = 1 - w;
      }
    }
    share *= 1 - tumble.update(dt);
    idle.time = idleTime;
    walk.time = phase * length(walk);
    run.time = phase * length(run);
    idle.setEffectiveWeight((1 - move) * share);
    walk.setEffectiveWeight(move * (1 - r) * share);
    run.setEffectiveWeight(move * r * share);
    mixer.update(0);
  }

  return { root, update, play, show, jump, land, knockDown, clips: Object.keys(actions), walkSpeed: 1.5, runSpeed: 4.2 };
}
