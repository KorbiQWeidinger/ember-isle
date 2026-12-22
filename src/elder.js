// The elder: public/elder.glb, made on Meshy from Korbi's picture and prepared by tools/elder/. He calls his staff out
// of the ground, leans on it with his right hand while he stands, walks and talks, and lets it burn away again.
// His mouth follows `voice`, the loudness of what he says (src/voice.js); while he has none, his gestures move it.
// { root, embers, update(dt, speed, { watch, ground, voice }), summon(), dismiss(), arm(on), talk(name), show(name), armed, busy, walkSpeed }
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { loadStaff } from "./staff.js";

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

const WALK_PACE = 0.6; // m/s his walk was made for
const GATHER = [0.45, 1.5]; // s into the clip `cast` in which embers gather; he goes down for them at 0.8
const GROW = [1.15, 1.95]; // and in which the staff grows, with his rising hand
const GRIP = [1.95, 2.55]; // and in which he reaches for it
const CAST_END = 2.62;
const BURN_AWAY = 1.3; // s
const FADE = 0.35; // s from one clip to the next
const CALM = [2.95, 3.9]; // s of the clip `talkhands` in which he only stands and breathes, played to and fro
const PATIENCE = 8; // s alone before he looks around, which is the clip `idle`

const STAND = new THREE.Vector3(-0.47, 0, 0.3); // where the staff stands beside him, in his own metres
const GRIP_HEIGHT = 1.13;
const ELBOW = new THREE.Vector3(-0.55, -0.75, -0.35); // the way his elbow points
const NECK = 1.15; // rad, how far he turns his head

const MOUTH = 0.21; // rad, his jaw at the loudest
const GESTURES = ["talkhands", "talkright", "talklong"];

const SIDE = "mixamorigRight";
const CURL = [1.1, 1.15, 0.7]; // rad at the three joints of a finger around the staff

/** The loudness of someone talking, without the words: syllables, stressed ones, and pauses between the phrases. */
function murmur(t) {
  const phrase = smoothstep(Math.sin(t * 1.9) + 0.45 * Math.sin(t * 0.83 + 1), -0.55, -0.2);
  const syllable = 0.5 - 0.5 * Math.cos(t * 26 + 2.2 * Math.sin(t * 3.1));
  return phrase * syllable * (0.62 + 0.38 * Math.sin(t * 7.3 + Math.sin(t * 2.3)));
}

export async function loadElder(url = "./elder.glb") {
  const [gltf, staff] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url), loadStaff()]);
  const root = new THREE.Group();
  const model = gltf.scene;
  root.add(model, staff.root);
  staff.root.position.copy(STAND);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.material.color.setScalar(1.15); // as for the hero
    if (o.material.map) o.material.map.anisotropy = 4;
  });
  const bone = (name) => model.getObjectByName(name);
  const shoulder = bone(`${SIDE}Arm`);
  const forearm = bone(`${SIDE}ForeArm`);
  const hand = bone(`${SIDE}Hand`);
  const head = bone("mixamorigHead");
  const neck = bone("mixamorigNeck");
  const jaw = bone("jaw");
  const jawClosed = jaw.quaternion.clone();

  // The skeleton as it was modelled, standing with open hands: gives the shape of his grip.
  let skin;
  model.traverse((o) => (skin ??= o.isSkinnedMesh ? o : undefined));
  skin.skeleton.pose();
  root.updateMatrixWorld(true);
  const at = (o) => o.getWorldPosition(new THREE.Vector3());
  const turn = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  const fingers = ["Index", "Middle", "Ring", "Pinky"].map((f) => [1, 2, 3].map((i) => bone(`${SIDE}Hand${f}${i}`)));
  const thumb = [1, 2, 3].map((i) => bone(`${SIDE}HandThumb${i}`));
  const wrist = at(hand);
  const knuckles = fingers.map((f) => at(f[0]));
  const across = knuckles[0].clone().sub(knuckles[3]).normalize(); // little finger to first finger: up the staff
  const along = knuckles[1].clone().add(knuckles[2]).multiplyScalar(0.5).sub(wrist);
  const reach = along.length();
  along.normalize();
  const palm = new THREE.Vector3().crossVectors(across, along).normalize(); // out of the palm of a right hand
  across.crossVectors(along, palm).normalize();
  const restHand = turn(hand);
  // From the hand of the skeleton to one whose fingers point to +Z with the thumb side up.
  const handBasis = new THREE.Matrix4().makeBasis(palm, across, along);
  const toGrip = new THREE.Quaternion().setFromRotationMatrix(handBasis).invert().multiply(restHand);
  const wood = new THREE.Vector3(0.036, 0, reach * 0.93); // the staff in that hand, seen from the wrist
  const closed = new Map(); // finger bones around the staff, relative to their parents
  for (const f of fingers) f.forEach((b, i) => {
    const axis = across.clone().applyQuaternion(turn(b).invert());
    closed.set(b, b.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, CURL[i])));
  });
  thumb.forEach((b, i) => {
    const axis = across.clone().applyQuaternion(turn(b).invert());
    closed.set(b, b.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, [-0.1, 0.35, 0.5][i])));
  });
  const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(turn(head).invert()); // out of his face, in the head bone

  const standing = gltf.animations.find((c) => c.name === "talkhands").clone();
  standing.name = "stand";
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const weights = {};
  for (const clip of [standing, ...gltf.animations]) {
    const a = (actions[clip.name] = mixer.clipAction(clip));
    a.play();
    a.timeScale = 0;
    weights[clip.name] = clip.name === "stand" ? 1 : 0;
  }
  const length = (name) => actions[name].getClip().duration;

  let shot = null; // the clip over standing and walking: { name, time, loop }
  let casting = false;
  let burning = 0; // s left of the staff burning away
  let grip = 0; // 0 his arm is free, 1 his hand is on the staff
  let move = 0;
  let idleTime = 0;
  let phase = 0;
  let look = 0;
  let yaw = 0;
  let mouth = 0; // 0 closed, 1 wide open
  let alone = 0; // s without anyone to watch
  staff.grow(0);

  function play(name, loop = false) {
    if (!actions[name]) return;
    shot = { name, time: 0, loop };
    actions[name].time = 0;
  }
  function summon() {
    if (casting || staff.share > 0) return;
    staff.root.position.copy(STAND);
    casting = true;
    play("cast");
  }
  /** Puts the staff into his hand, or takes it away, at once. */
  function arm(on) {
    casting = false;
    shot = null;
    burning = 0;
    grip = on ? 1 : 0;
    staff.grow(grip);
  }
  function dismiss() {
    if (!casting && staff.share >= 1) burning = BURN_AWAY;
  }
  /** One gesture: "talkhands", "talkright" or "talklong". */
  function talk(name) {
    if (!casting) play(name);
  }
  /** Model check: repeats one clip for as long as this is called every frame. */
  function show(name) {
    if (shot?.name !== name) play(name, true);
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const hinge = new THREE.Vector3(1, 0, 0);

  /** Turns bone `o` by the world rotation `by`. */
  function rotate(o, by) {
    o.parent.getWorldQuaternion(q2);
    o.quaternion.premultiply(q2.clone().invert().multiply(by).multiply(q2));
    o.updateMatrixWorld(true);
  }
  function aim(o, from, to, dir) {
    rotate(o, q.setFromUnitVectors(from.clone().sub(to).negate().normalize(), dir));
  }

  // Shoulder, elbow and wrist so that the hand closes around the staff.
  function hold(w) {
    if (w <= 0) return;
    const free = [shoulder, forearm, hand, ...closed.keys()].map((o) => [o, o.quaternion.clone()]);
    const body = turn(root);
    // Fingers forward and a little inward, the thumb side up along the staff.
    const wanted = turn(staff.root).multiply(q.setFromAxisAngle(up, 0.5)).clone();
    goal.set(0, GRIP_HEIGHT, 0);
    staff.root.localToWorld(goal);
    goal.sub(a.copy(wood).applyQuaternion(wanted));
    const s = at(shoulder);
    const l1 = at(forearm).distanceTo(s);
    const l2 = at(hand).distanceTo(at(forearm));
    const line = goal.clone().sub(s);
    const d = clamp(line.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
    line.normalize();
    const cos = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    pole.copy(ELBOW).applyQuaternion(body);
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    const upper = line.clone().multiplyScalar(cos).addScaledVector(pole, Math.sqrt(1 - cos * cos));
    aim(shoulder, s, at(forearm), upper);
    aim(forearm, at(forearm), at(hand), goal.clone().sub(at(forearm)).normalize());
    forearm.getWorldQuaternion(q2);
    hand.quaternion.copy(q2.invert().multiply(wanted).multiply(toGrip));
    for (const [o, shape] of closed) o.quaternion.copy(shape);
    if (w < 1) for (const [o, was] of free) o.quaternion.copy(was.slerp(o.quaternion, w));
    shoulder.updateMatrixWorld(true);
  }

  // His face follows `point`, as far as his neck allows; his chest stays as it is.
  function face(point, w, dt) {
    if (w <= 0.001) return;
    const from = at(head);
    b.copy(facing).applyQuaternion(turn(head)).normalize();
    c.copy(point).sub(from);
    root.worldToLocal(a.copy(from).add(c)).sub(root.worldToLocal(from.clone()));
    const side = Math.atan2(a.x, a.z);
    // Behind his back he gives up and looks ahead.
    yaw = damp(yaw, clamp(side, -NECK, NECK) * (1 - smoothstep(Math.abs(side), 1.9, 2.5)), 5, dt);
    const pitch = clamp(Math.atan2(a.y, Math.hypot(a.x, a.z)), -0.35, 0.35);
    c.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(turn(root));
    const whole = new THREE.Quaternion().setFromUnitVectors(b, c);
    rotate(neck, new THREE.Quaternion().slerp(whole, 0.4 * w));
    b.copy(facing).applyQuaternion(turn(head)).normalize();
    rotate(head, new THREE.Quaternion().slerp(whole.setFromUnitVectors(b, c), w));
  }

  function update(dt, speed = 0, { watch = null, ground = 0, voice = null } = {}) {
    if (shot) {
      shot.time += dt;
      const end = shot.name === "cast" ? CAST_END : length(shot.name) - FADE;
      if (shot.loop) shot.time %= length(shot.name);
      else if (shot.time >= end) {
        if (casting) casting = false;
        shot = null;
      }
    }
    if (casting) {
      const t = shot.time;
      if (t > GATHER[0] && t < GATHER[1]) staff.gather(dt, smoothstep(t, GATHER[0], 0.9));
      if (t > GROW[0]) staff.grow(clamp((t - GROW[0]) / (GROW[1] - GROW[0]), 0.001, 1));
    }
    if (burning > 0) {
      burning = Math.max(0, burning - dt);
      staff.grow(Math.min(0.999, burning / BURN_AWAY));
      if (burning === 0) staff.grow(0);
    }

    move = damp(move, clamp(speed / 0.4, 0, 1), 6, dt);
    idleTime += dt;
    alone = watch || speed > 0.05 || shot || grip > 0 ? 0 : alone + dt;
    if (alone > PATIENCE) play("idle");
    phase = (phase + (dt * speed) / WALK_PACE / length("walk")) % 1;
    let left = 1;
    for (const name in actions) {
      if (name === "stand" || name === "walk") continue;
      const on = shot?.name === name;
      weights[name] = on && shot.loop ? 1 : clamp(weights[name] + (on ? dt : -dt) / FADE, 0, 1);
      if (on) actions[name].time = Math.min(shot.time, length(name) - 1e-3);
      const w = Math.min(left, smoothstep(weights[name], 0, 1));
      actions[name].setEffectiveWeight(w);
      left -= w;
    }
    actions.stand.time = lerp(...CALM, 0.5 - 0.5 * Math.cos(idleTime * 1.6));
    actions.walk.time = phase * length("walk");
    actions.stand.setEffectiveWeight(left * (1 - move));
    actions.walk.setEffectiveWeight(left * move);
    mixer.update(0);
    // It opens faster than it closes. A gesture ends with his mouth shut.
    const talking = GESTURES.includes(shot?.name) && shot.time > 0.25 && shot.time < length(shot.name) - 2 * FADE;
    const wanted = voice ?? (talking ? murmur(shot.time) : 0);
    mouth = damp(mouth, wanted, wanted > mouth ? 28 : 16, dt);
    jaw.quaternion.copy(jawClosed).multiply(q.setFromAxisAngle(hinge, mouth * MOUTH));
    root.updateMatrixWorld(true);

    look = damp(look, watch && !casting ? 0.9 : 0, 4, dt);
    if (watch) face(watch, look, dt);

    const ready = casting ? smoothstep(shot.time, ...GRIP) : staff.share >= 1 ? 1 : 0;
    grip = casting ? ready : damp(grip, ready, 7, dt);
    // Walking he sets it down with every other step: it swings forward in the air and stays behind on the ground.
    const swing = phase * Math.PI * 2 * 2;
    staff.root.position.set(STAND.x, Math.max(0, Math.sin(swing)) * 0.07 * move, STAND.z - Math.cos(swing) * 0.14 * move);
    staff.root.rotation.x = lerp(0, -Math.cos(swing) * 0.05, move);
    staff.root.updateMatrixWorld(true);
    hold(grip);
    staff.update(dt, ground);
  }

  update(0);
  return {
    root, update, summon, dismiss, arm, talk, show, embers: staff.embers, walkSpeed: WALK_PACE,
    clips: Object.keys(actions),
    get armed() { return staff.share >= 1 && !casting && burning === 0; },
    get busy() { return casting || shot !== null; },
  };
}
