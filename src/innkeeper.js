// Ferenc the innkeeper: public/innkeeper.glb and public/props/innkeeper-tools.glb, made on Meshy and prepared by
// tools/innkeeper/. Hammer, fighting spoon and ladle hang in rings on his belt; he takes one into his right hand.
// His mouth follows `voice`, the loudness of what he says (src/voice.js); while he has none, his gestures move it.
// { root, update(dt, speed, { voice }), play(name), show(name), take(tool), nextTool(), attack(step), knockDown(forGood), standUp(), tool, busy }
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { murmur } from "./voice.js";

const MOUTH = 0.17; // rad, his jaw at the loudest
const GESTURES = ["talkhands", "talkright", "talklong"];

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

const WALK = 1.42; // m/s at which his feet don't slide in the clips
const RUN = 4.7;
const RUN_SPEED = 3.9; // m/s he really runs, with calmer steps
const CALM = [2.95, 3.9]; // s of `talkhands` in which he only stands and breathes, played to and fro
const FADE = 0.22; // s from one clip to the next
const LIES = 0.25; // s on the ground before he gets up
const GET_UP = 1.2; // how fast
const REACH_FOR = 0.42; // s from his belt into his hand

const UP = new THREE.Vector3(0, 1, 0);
export const TOOLS = ["hammer", "spoon", "ladle"];
// How far up the handle he grips, in metres.
const GRIP = { hammer: 0.17, spoon: 0.17, ladle: 0.13 };
// On his belt: degrees around him (0 in front, 90 on his left), m from his middle to the belt there, and the place on the
// tool that hangs in the ring. lean: rad its upper end leans outwards.
const BELT = {
  hammer: { angle: 128, belt: 0.158, at: 0.575, lean: 0.06, turn: Math.PI / 2 },
  spoon: { angle: -138, belt: 0.15, at: 0.5, lean: 0.1, turn: 0 },
  ladle: { angle: 44, belt: 0.163, at: 0.027, lean: -0.16, turn: 3.87, hook: 0.011 }, // upside down, hooked over the ring
};
const FOOT = 0.912; // m, height of the holders' feet

// His sip, in s of the clip `drink`: he lifts the mug, and puts it down again.
const SIP = [2.35, 3.2, 4.75, 5.6];
const RIM = new THREE.Vector3(0, 0.086, 0.073); // on the mug, seen from its handle: the middle of the rim, and its radius
const RIM_RADIUS = 0.05;
const MOUTH_AT = new THREE.Vector3(0.002, 1.584, 0.133); // on him as he was modelled
const ELBOW = new THREE.Vector3(0.75, -0.6, 0.15); // the way his left elbow points while he drinks

// from, to: s of the clip that are used. pace: how fast. The rest is what fight.js asks for, in seconds as played.
const BLOWS = {
  smash: { clip: "smash", from: 0.35, to: 1.83, pace: 1.25, hit: 1.53, reach: 1.5, damage: 2, speed: 1.2 },
  spin: { clip: "spin", from: 0.2, to: 2.1, pace: 1.2, hit: 0.95, reach: 1.5, damage: 2, speed: 1.4, around: true },
  sweep: { clip: "slash", from: 0, to: 1.4, pace: 0.95, hit: 0.56, reach: 1.5, damage: 2, speed: 1.4 },
  slash: { clip: "slash", from: 0.1, to: 1.35, pace: 1.15, hit: 0.56, reach: 1.4, damage: 1, speed: 1.6 },
  whirl: { clip: "combo", from: 1.1, to: 2.0, pace: 1.1, hit: 1.52, reach: 1.4, damage: 1, speed: 1.6 },
  finish: { clip: "combo", from: 1.9, to: 3.3, pace: 1.1, hit: 2.25, reach: 1.4, damage: 2, speed: 1.6 },
};
const COMBOS = { hammer: ["smash", "sweep", "spin"], spoon: ["slash", "whirl", "finish"], ladle: ["slash", "whirl", "finish"] };

const CURL = [1.15, 1.25, 0.75]; // rad at the three joints of a finger around a handle

const RING = 0.029; // m, radius of the rings his tools hang in
const RING_AT = 0.034; // m above the foot of a holder
const THICK = 0.026; // m from his belt to the middle of a holder's front

/**
 * A leather holder that sits on his belt, with a brass ring for a handle. Its foot is at the origin, its back at z = 0.
 * tilt: rad the ring stands out from the leather. Returns also where the wire is that is furthest out.
 */
function createHolder(leather, tilt) {
  const holder = new THREE.Group().add(leather);
  const brass = new THREE.MeshStandardMaterial({ color: 0xa07a3a, roughness: 0.38, metalness: 0.65 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(RING, 0.0055, 10, 32), brass);
  ring.rotation.x = -tilt;
  ring.position.set(0, RING_AT - RING * Math.cos(tilt), THICK + RING * Math.sin(tilt));
  holder.add(ring);
  return { holder, middle: ring.position, wire: new THREE.Vector3(0, RING_AT - 2 * RING * Math.cos(tilt), THICK + 2 * RING * Math.sin(tilt)) };
}

/** Keeps him on his spot: takes out where a clip starts and how far it carries him. */
function onTheSpot(clip) {
  for (const track of clip.tracks) {
    if (!track.name.endsWith("Hips.position")) continue;
    const { times, values: v } = track;
    const n = times.length;
    const [x0, z0, x1, z1] = [v[0], v[2], v[n * 3 - 3], v[n * 3 - 1]];
    for (let i = 0; i < n; i++) {
      const t = times[i] / (times[n - 1] || 1);
      v[i * 3] -= lerp(x0, x1, t);
      v[i * 3 + 2] -= lerp(z0, z1, t);
    }
  }
}

export async function loadInnkeeper(url = "./innkeeper.glb", toolsUrl = "./props/innkeeper-tools.glb") {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, props] = await Promise.all([loader.loadAsync(url), loader.loadAsync(toolsUrl)]);
  const root = new THREE.Group();
  const model = gltf.scene;
  root.add(model);
  // The file keeps a scale on each mesh, so everything gets a node of its own to be moved by.
  const part = (name) => new THREE.Group().add(props.scene.getObjectByName(name).clone());
  const tools = { hammer: part("hammer"), spoon: part("spoon"), ladle: part("ladle") };
  let skin;
  model.traverse((o) => {
    if (!o.isMesh) return;
    skin ??= o.isSkinnedMesh ? o : undefined;
    o.frustumCulled = false;
    o.castShadow = o.receiveShadow = true;
    o.material.color.setScalar(1.12);
  });
  const bone = (name) => model.getObjectByName(name);
  const hips = bone("mixamorigHips");
  const jaw = bone("jaw");
  const jawClosed = jaw.quaternion.clone();
  const hinge = new THREE.Vector3(1, 0, 0);

  // Everything below is measured on the skeleton as it was modelled: standing, with open hands.
  root.updateMatrixWorld(true);
  const at = (o) => o.getWorldPosition(new THREE.Vector3());
  const turn = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  /** One hand: where a handle goes, which way it points, and how the fingers close around it. */
  function measureHand(side) {
    const hand = bone(`mixamorig${side}Hand`);
    const joints = (finger) => [1, 2, 3].map((i) => bone(`mixamorig${side}Hand${finger}${i}`));
    const fingers = ["Index", "Middle", "Ring", "Pinky"].map(joints);
    const wrist = at(hand);
    const knuckles = fingers.map((f) => at(f[0]));
    const across = knuckles[0].clone().sub(knuckles[3]).normalize(); // little finger to first finger: up the handle
    const along = knuckles[1].clone().add(knuckles[2]).multiplyScalar(0.5).sub(wrist);
    const reach = along.length();
    along.normalize();
    const palm = new THREE.Vector3().crossVectors(across, along).normalize(); // out of the palm
    across.crossVectors(along, palm).normalize();
    if (side === "Left") palm.negate();
    const hinge = new THREE.Vector3().crossVectors(along, palm);
    const closed = new Map(); // finger bones around a handle, relative to their parents
    const curl = (b, angle) => {
      const axis = hinge.clone().applyQuaternion(turn(b).invert());
      closed.set(b, b.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle)));
    };
    for (const f of fingers) f.forEach((b, i) => curl(b, CURL[i]));
    joints("Thumb").forEach((b, i) => curl(b, [-0.1, 0.4, 0.55][i]));
    const fist = wrist.clone().addScaledVector(palm, 0.036).addScaledVector(along, reach * 0.95);
    return { hand, across, along, palm, closed, fist };
  }
  const right = measureHand("Right");
  const left = measureHand("Left");
  const basisOf = (up, front) => new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, front), up, front);

  // Two places for each tool, as children of a bone: in his fist and on his belt.
  const place = (parent, position, basis) => {
    const socket = new THREE.Object3D();
    const world = new THREE.Matrix4().copy(basis).setPosition(position);
    parent.updateWorldMatrix(true, false);
    socket.applyMatrix4(parent.matrixWorld.clone().invert().multiply(world));
    parent.add(socket);
    return socket;
  };
  const mug = part("mug");
  mug.traverse((o) => (o.castShadow = o.receiveShadow = true));
  const mugSocket = place(left.hand, left.fist, basisOf(left.across, left.palm));
  mugSocket.add(mug);
  const head = bone("mixamorigHead");
  const mouthPoint = head.worldToLocal(MOUTH_AT.clone());
  const inFist = {};
  const onBelt = {};
  for (const name of TOOLS) {
    const tool = tools[name];
    tool.traverse((o) => (o.castShadow = o.receiveShadow = true));
    // Its broad side faces where his knuckles point, so that a blow lands with it.
    const front = name === "hammer" ? right.palm : right.along;
    inFist[name] = place(right.hand, right.fist.clone().addScaledVector(right.across, -GRIP[name]), basisOf(right.across, front));

    const b = BELT[name];
    const a = THREE.MathUtils.degToRad(b.angle);
    const outward = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const upright = new THREE.Matrix4().makeBasis(new THREE.Vector3(outward.z, 0, -outward.x), new THREE.Vector3(0, 1, 0), outward);
    const { holder, middle, wire } = createHolder(part("holder"), b.hook ? 0.6 : 1.45);
    holder.traverse((o) => (o.castShadow = o.receiveShadow = true));
    const foot = outward.clone().multiplyScalar(b.belt).setY(FOOT);
    place(hips, foot, upright).add(holder);
    const ringAt = (b.hook ? wire : middle).clone().applyMatrix4(upright).add(foot).addScaledVector(outward, b.hook ?? 0);
    const hang = upright.clone().multiply(new THREE.Matrix4().makeRotationX(b.lean)).multiply(new THREE.Matrix4().makeRotationY(b.turn));
    if (b.hook) hang.multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
    const down = new THREE.Vector3(0, -b.at, 0).applyMatrix4(new THREE.Matrix4().extractRotation(hang));
    onBelt[name] = place(hips, ringAt.add(down), hang);
    root.add(tool);
  }

  const calm = gltf.animations.find((c) => c.name === "talkhands").clone();
  calm.name = "stand";
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const weights = {};
  for (const clip of [calm, ...gltf.animations]) {
    onTheSpot(clip);
    const a = (actions[clip.name] = mixer.clipAction(clip));
    a.play();
    a.timeScale = 0;
    weights[clip.name] = clip.name === "stand" ? 1 : 0;
  }
  const length = (name) => actions[name].getClip().duration;

  let shot = null; // the clip over standing and walking: { name, time, end, pace, loop, stay }
  let held = null; // the tool in his hand
  const drawn = { hammer: 0, spoon: 0, ladle: 0 }; // 0 on his belt, 1 in his hand
  let grip = 0;
  let mouth = 0;
  let idleTime = 0;
  let phase = 0;
  let move = 0;
  let gait = 0; // 0 walking, 1 running

  function start(name, { from = 0, to = length(name) - FADE, pace = 1, loop = false, stay = false } = {}) {
    shot = { name, time: from, from, to, pace, loop, stay };
  }
  /** Does one movement and goes on standing. Returns the s it takes. */
  function play(name) {
    start(name);
    return length(name);
  }
  /** Repeats one movement until show(null). */
  function show(name) {
    if (!name) shot = null;
    else if (shot?.name !== name || !shot.loop) start(name, { loop: true, to: length(name) });
  }
  /** One of TOOLS into his hand, or null: all of them on his belt. at once: without reaching for it. */
  function take(name, atOnce = false) {
    held = name;
    if (atOnce) for (const t of TOOLS) drawn[t] = t === name ? 1 : 0;
  }
  function attack(step) {
    if (!held) take("hammer", true);
    const combo = COMBOS[held];
    const { clip, from, to, pace, hit, ...blow } = BLOWS[combo[step % combo.length]];
    start(clip, { from, to, pace });
    const seconds = (t) => (t - from) / pace;
    return { ...blow, hit: seconds(hit), next: seconds(lerp(hit, to, 0.55)), length: seconds(to), until: seconds(hit) };
  }
  /** Thrown to the ground. Returns the s until he stands again; forGood: he stays there until standUp(). */
  function knockDown(forGood) {
    start("fall", { from: 0.1, to: length("fall") - 0.02, pace: 1.5, stay: true });
    shot.rise = !forGood;
    return (shot.to - shot.from) / shot.pace + LIES + length("rise") / GET_UP;
  }
  function standUp() {
    if (shot?.name === "fall") start("rise", { pace: GET_UP });
    else shot = null;
  }

  /** Turns a bone by q, given in the world. */
  function rotate(o, q) {
    const parent = turn(o.parent);
    o.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
    o.updateMatrixWorld(true);
  }
  /** Bends his left arm so that the rim of the mug meets his lips. The clip alone holds it beside them. w: 0 to 1 */
  function drink(w) {
    const body = turn(root);
    const [shoulder, forearm] = [bone("mixamorigLeftArm"), bone("mixamorigLeftForeArm")];
    const free = [shoulder, forearm, left.hand].map((o) => [o, o.quaternion.clone()]);
    // The mug tips towards him, its handle on his left.
    const up = new THREE.Vector3(-0.1, 0.42, -0.9).normalize();
    const away = new THREE.Vector3(-1, -0.12, 0.15);
    away.addScaledVector(up, -away.dot(up)).normalize();
    const wanted = body.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(basisOf(up, away)));
    const lip = UP.clone().applyQuaternion(wanted.clone().invert()).setY(0).normalize().multiplyScalar(-RIM_RADIUS).add(RIM);
    const mugAt = head.localToWorld(mouthPoint.clone()).sub(lip.applyQuaternion(wanted));
    const handTurn = wanted.clone().multiply(mugSocket.quaternion.clone().invert());
    const socketAt = mugSocket.position.clone().multiply(left.hand.getWorldScale(new THREE.Vector3()));
    const goal = mugAt.sub(socketAt.applyQuaternion(handTurn));

    const s = at(shoulder);
    const [upper, lower] = [s.distanceTo(at(forearm)), at(forearm).distanceTo(at(left.hand))];
    const line = goal.clone().sub(s);
    const d = Math.min(line.length(), (upper + lower) * 0.999);
    line.normalize();
    const cos = clamp((upper * upper + d * d - lower * lower) / (2 * upper * d), -1, 1);
    const pole = ELBOW.clone().applyQuaternion(body);
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    const elbow = line.multiplyScalar(cos).addScaledVector(pole, Math.sqrt(1 - cos * cos));
    const aim = (o, end, direction) => rotate(o, new THREE.Quaternion().setFromUnitVectors(at(end).sub(at(o)).normalize(), direction));
    aim(shoulder, forearm, elbow);
    aim(forearm, left.hand, goal.sub(at(forearm)).normalize());
    left.hand.quaternion.copy(turn(forearm).invert().multiply(handTurn));
    for (const [o, was] of free) o.quaternion.copy(was.slerp(o.quaternion, w));
    shoulder.updateMatrixWorld(true);
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const s = new THREE.Vector3();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const mine = new THREE.Matrix4();
  const plumb = new THREE.Quaternion();
  const hipsUp = UP.clone().applyQuaternion(turn(hips).invert());

  function update(dt, speed = 0, { voice = null } = {}) {
    if (shot) {
      shot.time += dt * shot.pace;
      if (shot.time >= shot.to) {
        if (shot.loop) shot.time = shot.from + ((shot.time - shot.from) % (shot.to - shot.from));
        else if (!shot.stay) shot = null;
        else {
          shot.time = shot.to;
          shot.lies = (shot.lies ?? 0) + dt;
          if (shot.rise && shot.lies > LIES) standUp();
        }
      }
    }
    idleTime += dt;
    move = damp(move, clamp(speed / 0.5, 0, 1), 8, dt);
    gait = damp(gait, smoothstep(speed, WALK * 1.1, RUN_SPEED * 0.8), 8, dt);
    const stride = lerp(WALK * length("walk"), RUN * length("run"), gait); // m in one round of both clips
    phase = (phase + (dt * speed) / stride) % 1;

    let rest = 1;
    for (const name in actions) {
      if (name === "stand" || name === "walk" || name === "run") continue;
      const on = shot?.name === name;
      weights[name] = clamp(weights[name] + (on ? dt : -dt) / FADE, 0, 1);
      if (on) actions[name].time = Math.min(shot.time, length(name) - 1e-3);
    }
    // The movement he is in lies over those that fade out.
    for (const name of Object.keys(actions).sort((p, q) => (q === shot?.name) - (p === shot?.name))) {
      if (name === "stand" || name === "walk" || name === "run") continue;
      const w = Math.min(rest, smoothstep(weights[name], 0, 1));
      actions[name].setEffectiveWeight(w);
      rest -= w;
    }
    actions.stand.time = lerp(...CALM, 0.5 - 0.5 * Math.cos(idleTime * 1.6));
    actions.walk.time = phase * length("walk");
    actions.run.time = phase * length("run");
    actions.stand.setEffectiveWeight(rest * (1 - move));
    actions.walk.setEffectiveWeight(rest * move * (1 - gait));
    actions.run.setEffectiveWeight(rest * move * gait);
    mixer.update(0);

    // It opens faster than it closes. A gesture ends with his mouth in its grin.
    const talking = GESTURES.includes(shot?.name) && shot.time > 0.25 && shot.time < length(shot.name) - 2 * FADE;
    const wanted = voice ?? (talking ? murmur(shot.time) : shot?.name === "cheer" ? 0.7 : 0);
    mouth = damp(mouth, wanted, wanted > mouth ? 28 : 16, dt);
    jaw.quaternion.copy(jawClosed).multiply(qa.setFromAxisAngle(hinge, mouth * MOUTH));

    grip = damp(grip, held ? 1 : 0, 14, dt);
    if (grip > 0.01) for (const [o, shape] of right.closed) o.quaternion.slerp(shape, grip);
    mug.visible = weights.drink > 0.5;
    if (weights.drink > 0) for (const [o, shape] of left.closed) o.quaternion.slerp(shape, weights.drink);
    root.updateMatrixWorld(true);
    if (weights.drink > 0) {
      const t = actions.drink.time;
      const sip = smoothstep(t, SIP[0], SIP[1]) * (1 - smoothstep(t, SIP[2], SIP[3])) * weights.drink;
      if (sip > 0) drink(sip);
    }
    for (const name of TOOLS) {
      drawn[name] = clamp(drawn[name] + (name === held ? dt : -dt) / REACH_FOR, 0, 1);
      const w = smoothstep(drawn[name], 0, 1);
      onBelt[name].matrixWorld.decompose(a, qa, s);
      if (name === "ladle") {
        // It only hangs by its hook, so it stays nearly upright when he leans.
        b.copy(hipsUp).transformDirection(hips.matrixWorld);
        plumb.setFromUnitVectors(b, UP);
        qa.premultiply(plumb.slerp(qb.identity(), 0.35));
      }
      inFist[name].matrixWorld.decompose(b, qb, s);
      a.lerp(b, w);
      a.y += Math.sin(w * Math.PI) * 0.12; // over his arm
      mine.compose(a, qa.slerp(qb, w), s.setScalar(1)).premultiply(root.matrixWorld.clone().invert());
      mine.decompose(tools[name].position, tools[name].quaternion, s);
      tools[name].updateMatrixWorld(true);
    }
  }

  update(0);
  return {
    root, update, play, show, take, attack, knockDown, standUp, walkSpeed: WALK, runSpeed: RUN_SPEED,
    clips: Object.keys(actions),
    /** The next one from his belt, after the last one his bare hands. */
    nextTool() {
      take([...TOOLS, null][(TOOLS.indexOf(held) + 1) % (TOOLS.length + 1)]);
    },
    get tool() {
      return held;
    },
    get busy() {
      return shot !== null;
    },
  };
}
