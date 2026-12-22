// The hero: public/elf.glb, made with Meshy from Korbi's concept art and put together by tools/hero/.
// Same interface as fox.js: { root, update(dt, speed), play(name), show(name), jump(), land(), attack(step), walkSpeed, runSpeed }.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createSway } from "./sway.js";
import { createSword } from "./sword.js";
import { createTumble } from "./tumble.js";

// Ground speeds the clips were made for (tools/hero/rig/clips.py prints them), so her feet do not slide.
// Her left foot lands at the same point of both loops, so they stay in step while blending.
const WALK_PACE = 1.28;
const RUN_PACE = 3.75;
const TOUCHDOWN = 0.7; // s into both jump clips where she lands; the rest is her straightening up
const RUN_JUMP = 2; // m/s from which she jumps with a running stride instead of from both feet
// Her blows, as parts of the clips `combo` and `slash`. Seconds in the clip: from where a blow starts when it does not
// follow the one before, hit when the blade meets the enemy, to where she starts to recover, cut while it leaves a streak.
const BLOWS = [
  { clip: "combo", from: 0.56, hit: 0.8, to: 1.02, cut: [0.68, 0.95], rate: 1, damage: 1, speed: 2.4 },
  { clip: "combo", from: 1.1, hit: 1.6, to: 1.84, cut: [1.46, 1.78], rate: 1.75, damage: 1, speed: 1.6 },
  { clip: "combo", from: 1.95, hit: 2.28, to: 2.5, cut: [2.16, 2.44], rate: 1.45, damage: 1, speed: 1.6 },
  { clip: "slash", from: 0.28, hit: 0.65, to: 0.84, cut: [0.47, 0.8], rate: 1.25, damage: 2, speed: 2 },
];
const RUSH = { ...BLOWS[3], damage: 1, speed: 4.6 }; // out of a run
const BLOW_REACH = 1.45; // m
const PATIENCE = 9; // s of standing still before she looks around

export async function loadElf(url = "./elf.glb") {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  root.animations = gltf.animations; // for the menu, which shows a copy of her
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    if (o.material.map) o.material.map.anisotropy = 4;
  });

  const sway = createSway(gltf.scene);
  const sword = await createSword(gltf.scene);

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
  let shot = null; // the clip that plays over the others: { name, a, time, loop, jump, air, blow, w }
  let old = null; // the blow before, while it blends into the next: { a, w }

  function play(name, loop = false) {
    const a = actions[name];
    if (!a || a === idle || a === walk || a === run) return;
    old?.a.stop();
    old = null;
    if ((shot?.blow || shot?.loop) && shot.a !== a) old = { a: shot.a, w: shot.a.getEffectiveWeight() };
    else shot?.a.stop();
    a.reset().play();
    a.timeScale = 0;
    shot = { name, a, time: 0, loop, jump: false, air: false, blow: null, w: 0 };
  }

  // step: how many blows came right before this one. See fight.js for what it returns.
  function attack(step) {
    const blow = step === 0 && going > RUN_JUMP ? RUSH : BLOWS[step % BLOWS.length];
    if (shot?.blow && shot.name === blow.clip && shot.time < blow.hit - 0.2) shot.time = Math.max(shot.time, blow.from - 0.12);
    else {
      play(blow.clip);
      shot.time = blow.from;
    }
    shot.blow = blow;
    sword.draw(1.6);
    const after = (t) => (t - shot.time) / blow.rate;
    const hit = after(blow.hit);
    return { hit, next: after(blow.to), length: after(blow.to) + 0.08, reach: BLOW_REACH, damage: blow.damage, speed: blow.speed, until: hit };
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

  // Thrown onto her back; returns the seconds until she is on her feet again,
  // or stays down until standUp().
  const tumble = createTumble({ fall: actions.knockback, rise: actions.rise, flat: 1.15, rate: 1.35, end: 2.35 });
  function knockDown(forGood) {
    shot?.a.stop();
    old?.a.stop();
    shot = old = null;
    sword.drop();
    still = 0;
    tumble.start(forGood);
    return tumble.end;
  }

  // Model check: repeats one clip until show(null).
  function show(name) {
    if (name && shot?.name !== name) play(name, true);
    else if (!name && shot?.loop) {
      old?.a.stop();
      old = { a: shot.a, w: shot.a.getEffectiveWeight() };
      shot = null;
    }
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
    let cutting = false;
    if (shot?.blow) {
      const { blow } = shot;
      const over = shot.time >= blow.to;
      shot.time = Math.min(shot.time + dt * (over ? 0.5 : blow.rate), length(shot.a) - 1e-3);
      shot.w = THREE.MathUtils.clamp(shot.w + (over ? -dt / (v > 0.4 ? 0.2 : 0.42) : dt / 0.08), 0, 1);
      cutting = shot.time > blow.cut[0] && shot.time < blow.cut[1];
      if (shot.w === 0) {
        shot.a.stop();
        shot = null;
      } else {
        const w = THREE.MathUtils.smoothstep(shot.w, 0, 1);
        shot.a.time = shot.time;
        shot.a.setEffectiveWeight(w);
        share = 1 - w;
      }
    } else if (shot) {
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
        const w = shot.loop ? THREE.MathUtils.smoothstep(shot.w, 0, 1) : THREE.MathUtils.smoothstep(shot.w, 0, 1) * (1 - THREE.MathUtils.smoothstep(shot.time, len - 0.3, len));
        shot.a.setEffectiveWeight(w);
        share = 1 - w;
      }
    }
    if (old) {
      old.w -= dt / 0.1;
      const w = Math.max(old.w, 0) * share;
      old.a.setEffectiveWeight(w);
      share -= w;
      if (old.w <= 0) {
        old.a.stop();
        old = null;
      }
    }
    share *= 1 - tumble.update(dt);
    idle.time = idleTime;
    walk.time = phase * length(walk);
    run.time = phase * length(run);
    idle.setEffectiveWeight((1 - move) * share);
    walk.setEffectiveWeight(move * (1 - r) * share);
    run.setEffectiveWeight(move * r * share);
    sword.release();
    mixer.update(0);
    sway(dt);
    if (!sword.trail.parent && root.parent) root.parent.add(sword.trail);
    sword.update(dt, cutting);
  }

  return { root, update, play, show, jump, land, attack, knockDown, standUp: tumble.reset, clips: Object.keys(actions), walkSpeed: 1.5, runSpeed: 4.2 };
}
