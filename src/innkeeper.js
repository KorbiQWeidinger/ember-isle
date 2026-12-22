// Ferenc the innkeeper: public/innkeeper.glb, made on Meshy and prepared by tools/innkeeper/. His hammer and his fighting
// spoon (public/props/innkeeper-tools.glb) and an iron ladle hang in loops on his belt; he takes one into his right hand.
// His mouth follows `voice`, the loudness of what he says (src/voice.js); while he has none, his gestures move it.
// { root, update(dt, speed, { voice }), play(name), show(name), take(tool), nextTool(), attack(step), knockDown(forGood), standUp(), tool, busy }
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { murmur } from "./voice.js";

const MOUTH = 0.17; // rad, his jaw at the loudest
const GESTURES = ["talkhands", "talkright", "talklong"];

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

const WALK = 1.35; // m/s his clips were made for
const RUN = 3.4;
const CALM = [2.95, 3.9]; // s of `talkhands` in which he only stands and breathes, played to and fro
const FADE = 0.22; // s from one clip to the next
const REACH_FOR = 0.42; // s from his belt into his hand

export const TOOLS = ["hammer", "spoon", "ladle"];
// How far up the handle he grips, in metres.
const GRIP = { hammer: 0.17, spoon: 0.17, ladle: 0.13 };
// On his belt: degrees around him (0 in front, 90 on his left), height of the loop, the place on the tool that hangs in it.
const BELT = {
  hammer: { angle: 128, out: 0.2, y: 1.0, at: 0.52, lean: 0.16, turn: Math.PI / 2 },
  spoon: { angle: -138, out: 0.18, y: 1.0, at: 0.5, lean: 0.12, turn: 0 },
  ladle: { angle: -66, out: 0.2, y: 1.0, at: 0.02, lean: -0.2, turn: 0, upsideDown: true },
};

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

const leather = () => new THREE.MeshStandardMaterial({ color: 0x4a2a17, roughness: 0.85 });

/** The ladle: a deep bowl of dark iron on a long handle that ends in a hook. Its hook is at the origin, the bowl up. */
function createLadle() {
  const iron = new THREE.MeshStandardMaterial({ color: 0x5b5a5c, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide });
  const ladle = new THREE.Group();
  const at = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const handle = new THREE.Mesh(new THREE.TubeGeometry(at([[0, 0.025, -0.032], [0, 0.002, -0.036], [0, -0.012, -0.018], [0, 0, 0], [0, 0.05, 0.002], [0, 0.2, 0], [0, 0.36, -0.004], [0, 0.42, 0.004]]), 48, 0.0075, 8), iron);
  const flat = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.2, 0.009), iron);
  flat.position.set(0, 0.15, 0.001);
  const profile = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 0.5;
    profile.push(new THREE.Vector2(Math.sin(a) * 0.058, -Math.cos(a) * 0.048));
  }
  profile.push(new THREE.Vector2(0.063, 0.001), new THREE.Vector2(0.063, 0.005), new THREE.Vector2(0.055, 0.005));
  for (let i = 12; i >= 0; i--) {
    const a = (i / 12) * Math.PI * 0.5;
    profile.push(new THREE.Vector2(Math.sin(a) * 0.053, -Math.cos(a) * 0.043));
  }
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), iron);
  // The bowl opens forwards and a little towards the hook, as it does on a real one.
  bowl.position.set(0, 0.425, 0.06);
  bowl.rotation.x = -1.15;
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.1, 10), leather());
  wrap.position.set(0, 0.12, 0.001);
  ladle.add(handle, flat, bowl, wrap);
  return ladle;
}

/** A wooden mug with iron hoops, only there while he drinks. The handle is at the origin, the mug beside it (+Z). */
function createMug() {
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.8, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ color: 0x4a4a4c, roughness: 0.45, metalness: 0.5 });
  const mug = new THREE.Group();
  const [R, H] = [0.052, 0.14];
  const cup = new THREE.Group();
  const profile = [[0, 0], [R, 0], [R * 0.93, H], [R * 0.8, H], [R * 0.84, H * 0.8]].map((p) => new THREE.Vector2(...p));
  const beer = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.86, R * 0.86, 0.004, 24), new THREE.MeshStandardMaterial({ color: 0xf1e3c0, roughness: 0.9 }));
  beer.position.y = H * 0.86;
  cup.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 28), wood), beer);
  for (const y of [0.18, 0.8]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(R * (1.05 - 0.07 * y), R * (1.06 - 0.07 * y), 0.014, 28, 1, true), iron);
    hoop.position.y = H * y;
    cup.add(hoop);
  }
  cup.position.set(0, -H / 2, 0.085);
  const curve = new THREE.CatmullRomCurve3([[0, 0.045, 0.04], [0, 0.043, 0.008], [0, 0, 0], [0, -0.043, 0.008], [0, -0.045, 0.04]].map((p) => new THREE.Vector3(...p)));
  mug.add(cup, new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.009, 8), wood));
  return mug;
}

/** A loop of leather around a handle, with the strap that holds it on the belt. */
function createLoop(radius) {
  const loop = new THREE.Group();
  const skin = leather();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.007, 8, 20).scale(1, 1, 2.6), skin);
  ring.rotation.x = Math.PI / 2;
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.085, 0.012), skin);
  strap.position.set(0, 0.012, -radius - 0.006);
  const stud = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.4, metalness: 0.6 }));
  stud.position.set(0, 0.038, -radius + 0.002);
  loop.add(ring, strap, stud);
  return loop;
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
  // The files keep a scale on each mesh, so the tools get a node of their own to be moved by.
  const tools = { hammer: new THREE.Group().add(props.scene.getObjectByName("hammer")), spoon: new THREE.Group().add(props.scene.getObjectByName("spoon")), ladle: createLadle() };
  let skin;
  model.traverse((o) => {
    if (!o.isMesh) return;
    skin ??= o.isSkinnedMesh ? o : undefined;
    o.frustumCulled = false;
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
  const mug = createMug();
  mug.traverse((o) => (o.castShadow = o.receiveShadow = true));
  place(left.hand, left.fist, basisOf(left.across, left.palm)).add(mug);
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
    const loopAt = outward.clone().multiplyScalar(b.out).setY(b.y);
    const upright = new THREE.Matrix4().makeBasis(new THREE.Vector3(outward.z, 0, -outward.x), new THREE.Vector3(0, 1, 0), outward);
    const loop = createLoop(name === "ladle" ? 0.016 : 0.026);
    loop.traverse((o) => (o.castShadow = o.receiveShadow = true));
    place(hips, loopAt, upright).add(loop);
    const hang = upright.clone().multiply(new THREE.Matrix4().makeRotationX(b.lean)).multiply(new THREE.Matrix4().makeRotationY(b.turn));
    if (b.upsideDown) hang.multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
    const down = new THREE.Vector3(0, -b.at, 0).applyMatrix4(new THREE.Matrix4().extractRotation(hang));
    onBelt[name] = place(hips, loopAt.clone().add(down), hang);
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
    start("fall", { from: 0.1, to: length("fall") - 0.02, pace: 1.3, stay: true });
    shot.rise = !forGood;
    return 3;
  }
  function standUp() {
    shot = null;
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const s = new THREE.Vector3();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const mine = new THREE.Matrix4();
  const up = new THREE.Vector3();
  const plumb = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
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
          if (shot.rise && shot.lies > 0.55) shot = null;
        }
      }
    }
    idleTime += dt;
    move = damp(move, clamp(speed / 0.5, 0, 1), 8, dt);
    gait = damp(gait, smoothstep(speed, WALK * 1.1, RUN * 0.8), 8, dt);
    const stride = lerp(WALK * length("walk"), RUN * length("run"), gait); // m in one round of both clips
    phase = (phase + (dt * speed) / stride) % 1;

    let rest = 1;
    for (const name in actions) {
      if (name === "stand" || name === "walk" || name === "run") continue;
      const on = shot?.name === name;
      const fade = weights.fall > 0 && !on ? 0.6 : FADE; // getting up takes him longer
      weights[name] = clamp(weights[name] + (on ? dt : -dt) / fade, 0, 1);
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
    for (const name of TOOLS) {
      drawn[name] = clamp(drawn[name] + (name === held ? dt : -dt) / REACH_FOR, 0, 1);
      const w = smoothstep(drawn[name], 0, 1);
      onBelt[name].matrixWorld.decompose(a, qa, s);
      if (name === "ladle") {
        // It only hangs by its hook, so it stays nearly upright when he leans.
        up.copy(hipsUp).transformDirection(hips.matrixWorld);
        plumb.setFromUnitVectors(up, UP);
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
    root, update, play, show, take, attack, knockDown, standUp, walkSpeed: WALK, runSpeed: RUN,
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
