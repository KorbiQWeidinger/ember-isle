// The ice wolf: public/wolf.glb (built by tools/wolf) roaming its own patch of ground.
// It wanders, rests and howls; when the player comes close it turns and snarls. No fighting yet.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Ground speed each clip was made for (tools/wolf/rig.py), so paws do not slide.
const GAITS = { walk: 0.9, trot: 2.3, run: 6 };
const RADIUS = 0.45; // of its body, for walls and for the player
const NOTICE = 5; // metres at which it starts to snarl ...
const FORGET = 7; // ... and at which it calms down

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const between = (a, b) => a + Math.random() * (b - a);

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`;

// Thin curls of dark smoke that peel off the stone and flecks of ice, left behind in the
// world as the wolf moves. One draw call; `aData` = age 0..1, seed, size, 0 smoke / 1 ice.
function createWisps(emitters, smokeCount = 9, iceCount = 12) {
  const count = smokeCount + iceCount;
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const aData = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aPos", aPos);
  geo.setAttribute("aData", aData);
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: /* glsl */ `
      attribute vec3 aPos;
      attribute vec4 aData;
      varying vec2 vUv;
      varying vec4 vData;
      #include <fog_pars_vertex>
      void main() {
        vUv = position.xy + 0.5;
        vData = aData;
        float a = aData.w > 0.5 ? 0.0 : (aData.y - 0.5) * 2.2;
        vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * aData.z;
        vec4 mvPosition = viewMatrix * vec4(aPos, 1.0);
        mvPosition.xy += p;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vData;
      #include <fog_pars_fragment>
      ${NOISE}
      void main() {
        float fade = smoothstep(0.0, 0.18, vData.x) * smoothstep(1.0, 0.45, vData.x);
        vec2 p = vUv * 2.0 - 1.0;
        vec3 c;
        float a;
        if (vData.w > 0.5) {
          float d = length(p);
          a = (smoothstep(0.45, 0.0, d) + 0.35 * smoothstep(1.0, 0.0, d)) * fade;
          c = vec3(0.62, 0.95, 1.0) * 1.5;
        } else {
          // a winding thread that frays as it ages
          float s = vData.y * 40.0;
          float bend = (noise(vec2(p.x * 1.5 + s, vData.x * 1.6)) - 0.5) * 1.5 + (noise(vec2(p.x * 4.0 - s, vData.x * 2.5)) - 0.5) * 0.45;
          float wide = mix(0.10, 0.26, vData.x) * (0.35 + noise(vec2(p.x * 3.0 + s, 7.0 + vData.x)));
          float d = abs(p.y - bend * (1.0 - 0.3 * abs(p.x)));
          a = smoothstep(wide, 0.0, d) * smoothstep(1.0, 0.35, abs(p.x)) * smoothstep(1.0, 0.8, abs(p.y));
          a *= (0.55 + 0.45 * noise(p * 5.0 + s)) * fade * 0.55;
          c = vec3(0.025, 0.027, 0.032);
        }
        if (a < 0.004) discard;
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const bits = Array.from({ length: count }, (_, i) => ({
    ice: i >= smokeCount,
    age: Math.random(),
    life: 1,
    pos: new THREE.Vector3(0, -10, 0),
    vel: new THREE.Vector3(),
    size: 0,
    seed: 0,
  }));
  function update(dt) {
    bits.forEach((b, i) => {
      b.age += dt / b.life;
      if (b.age >= 1) {
        b.age = 0;
        b.seed = Math.random();
        b.life = b.ice ? between(0.9, 2) : between(1.6, 3);
        b.size = b.ice ? between(0.018, 0.04) : between(0.4, 0.75);
        emitters[Math.floor(Math.random() * emitters.length)].getWorldPosition(b.pos);
        b.pos.x += between(-0.14, 0.14);
        b.pos.y += between(0, 0.14);
        b.pos.z += between(-0.14, 0.14);
        b.vel.set(between(-0.08, 0.08), b.ice ? between(-0.04, 0.12) : between(0.08, 0.2), between(-0.08, 0.08));
      }
      b.pos.addScaledVector(b.vel, dt);
      aPos.setXYZ(i, b.pos.x, b.pos.y, b.pos.z);
      aData.setXYZW(i, b.age, b.seed, b.size * (b.ice ? 1 : 0.7 + 0.6 * b.age), b.ice ? 1 : 0);
    });
    aPos.needsUpdate = aData.needsUpdate = true;
  }
  return { mesh, update };
}

/** The model with its clips: { root, update(dt, speed, turnRate, lookYaw), mood(name), play(name) }. */
export async function loadWolfModel(url = "./wolf.glb") {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  const root = new THREE.Group();
  root.add(model);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.material.side = THREE.FrontSide;
    // Skipped when out of sight; roomy enough for every pose, the leap included.
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.6);
  });
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const c of gltf.animations) {
    const a = mixer.clipAction(c);
    a.timeScale = 0; // times are set by hand below
    a.setEffectiveWeight(0);
    a.play();
    actions[c.name] = { a, len: c.duration, w: 0, time: 0 };
  }
  const bone = (n) => model.getObjectByName(n);
  const neck = ["neck1", "neck2", "head"].map(bone);
  const tail = [1, 2, 3, 4, 5].map((i) => bone("tail" + i));
  const turned = [...neck, ...tail];
  const clean = turned.map((b) => b.quaternion.clone());
  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const pq = new THREE.Quaternion();
  function yaw(b, angle) {
    b.parent.getWorldQuaternion(pq).invert();
    b.quaternion.premultiply(q.setFromAxisAngle(axis.set(0, 1, 0).applyQuaternion(pq), angle));
    b.updateMatrixWorld(true);
  }

  let resting = "idle";
  let shot = null;
  let phase = 0;
  let look = 0;
  let swing = 0;
  let swingV = 0;
  const target = {};

  function update(dt, speed = 0, turnRate = 0, lookYaw = 0) {
    // Turning on the spot still takes steps.
    const v = Math.max(speed, Math.min(Math.abs(turnRate) * 0.45, 0.9));
    for (const n in actions) target[n] = 0;
    let len = actions.walk.len;
    let pace = GAITS.walk;
    if (v <= GAITS.walk) {
      const k = smoothstep(v, 0.05, 0.6);
      target[resting] = 1 - k;
      target.walk = k;
    } else {
      const [slow, fast] = v < GAITS.trot ? ["walk", "trot"] : ["trot", "run"];
      const k = smoothstep(v, GAITS[slow], GAITS[fast]);
      target[slow] = 1 - k;
      target[fast] = k;
      len = lerp(actions[slow].len, actions[fast].len, k);
      pace = lerp(GAITS[slow], GAITS[fast], k);
    }
    phase = (phase + (dt * v) / pace / len) % 1;
    if (shot) {
      shot.time += dt;
      if (shot.time >= shot.len) shot = null;
    }
    const share = shot ? smoothstep(shot.time, 0, 0.15) * (1 - smoothstep(shot.time, shot.len - 0.25, shot.len)) : 0;
    let sum = 0;
    for (const n in actions) {
      const s = actions[n];
      s.w += (target[n] - s.w) * Math.min(1, dt * 7);
      if (s.w < 0.002) s.w = 0;
      sum += s.w;
    }
    turned.forEach((b, i) => b.quaternion.copy(clean[i])); // the mixer skips bones that did not change
    for (const n in actions) {
      const s = actions[n];
      if (n in GAITS) s.a.time = phase * s.len;
      else if (s === shot) s.a.time = Math.min(s.time, s.len - 1e-4);
      else s.a.time = s.time = (s.time + dt) % s.len;
      s.a.setEffectiveWeight((s.w / (sum || 1)) * (1 - share) + (s === shot ? share : 0));
    }
    mixer.update(0);
    turned.forEach((b, i) => clean[i].copy(b.quaternion));

    look += (clamp(lookYaw, -1, 1) - look) * Math.min(1, dt * 4);
    const lag = clamp(turnRate * 0.14, -0.5, 0.5); // the tail trails behind on a spring
    swingV += ((lag - swing) * 70 - swingV * 10) * dt;
    swing += swingV * dt;
    root.updateWorldMatrix(true, true);
    if (Math.abs(look) > 1e-3) neck.forEach((b) => yaw(b, look / 3));
    if (Math.abs(swing) > 1e-3) tail.forEach((b) => yaw(b, swing * 0.3));
  }

  return {
    root,
    bone,
    update,
    mood: (name) => (resting = name),
    play(name) {
      shot = actions[name];
      shot.time = 0;
      return shot.len;
    },
    get busy() {
      return shot !== null;
    },
  };
}

/**
 * Puts the wolf in the scene. `home` is the middle of its patch, `range` how far it strays.
 * `ground(x, z)` is the height it stands on.
 * `show` (for checking the model) keeps it on the spot with one clip, facing the camera side.
 */
export async function loadWolf(scene, props, { home = [-3, -9], range = 3.5, ground = props.floorHeight, show = null } = {}) {
  const wolf = await loadWolfModel();
  const pos = wolf.root.position.set(home[0] - 1.6, 0, home[1] + 1.5);
  let heading = 0.9;
  wolf.root.rotation.y = heading;
  scene.add(wolf.root);
  const wisps = createWisps(["chest", "neck2", "hips", "tail4", "upperarmL", "upperarmR", "forearmL", "forearmR"].map(wolf.bone));
  scene.add(wisps.mesh);

  let state = "rest";
  let left = 3; // seconds until it thinks of something else
  let speed = 0;
  let goalSpeed = 0;
  let stuck = 0;
  const goal = new THREE.Vector3();
  const before = new THREE.Vector3();

  function wander() {
    const a = Math.random() * Math.PI * 2;
    const r = range * Math.sqrt(Math.random());
    goal.set(home[0] + Math.sin(a) * r, 0, home[1] + Math.cos(a) * r);
    const far = goal.distanceTo(pos);
    goalSpeed = far > 3.5 && Math.random() < 0.4 ? 4.2 : far > 2 && Math.random() < 0.5 ? GAITS.trot : GAITS.walk;
    state = "roam";
    left = 9;
    stuck = 0;
  }
  function rest() {
    state = "rest";
    wolf.mood("idle");
    left = between(3, 7);
    if (Math.random() < 0.3) left = Math.max(left, wolf.play("howl") + 1);
  }

  function update(dt, player) {
    if (show) {
      if (show in GAITS) speed = GAITS[show];
      else if (show === "howl" || show === "leap") wolf.busy || wolf.play(show);
      else wolf.mood(show);
      wolf.update(dt, speed);
      wisps.update(dt);
      return;
    }
    const dx = player.x - pos.x;
    const dz = player.z - pos.z;
    const near = Math.hypot(dx, dz);
    const toPlayer = wrap(Math.atan2(dx, dz) - heading);
    if (state !== "watch" && near < NOTICE) {
      state = "watch";
      wolf.mood("alert");
    } else if (state === "watch" && near > FORGET) rest();

    left -= dt;
    let want = heading;
    let targetSpeed = 0;
    if (state === "watch") {
      if (Math.abs(toPlayer) > 0.35 || left > 0) want = heading + toPlayer;
    } else if (state === "roam") {
      want = Math.atan2(goal.x - pos.x, goal.z - pos.z);
      const far = Math.hypot(goal.x - pos.x, goal.z - pos.z);
      const ahead = Math.abs(wrap(want - heading));
      targetSpeed = goalSpeed * clamp(far / (goalSpeed * 0.45), 0.25, 1) * (1 - smoothstep(ahead, 0.5, 1.6));
      if (goalSpeed > 4 && speed > 3.4 && far > 2.2 && !wolf.busy) wolf.play("leap");
      if (far < 0.3 || left < 0 || stuck > 0.6) rest();
    } else if (left < 0) wander();

    const turn = clamp(wrap(want - heading) * 3.5, -2.4, 2.4);
    heading += turn * dt;
    speed += (targetSpeed - speed) * Math.min(1, dt * 4);
    pos.x += Math.sin(heading) * speed * dt;
    pos.z += Math.cos(heading) * speed * dt;
    before.copy(pos);
    props.resolveCollisions(pos, RADIUS);
    stuck = before.distanceToSquared(pos) > 1e-8 ? stuck + dt : 0;
    pos.y += (ground(pos.x, pos.z) - pos.y) * Math.min(1, dt * 10);
    wolf.root.rotation.y = heading;
    const looks = near < 9 && Math.abs(toPlayer) < 2 && !wolf.busy;
    wolf.update(dt, speed, turn, looks ? toPlayer : 0);
    wisps.update(dt);
  }

  /** Keeps the player from walking through it: a body-long capsule along its spine. */
  function block(player, radius) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const along = clamp((player.x - pos.x) * fx + (player.z - pos.z) * fz, -0.45, 0.6);
    const dx = player.x - pos.x - fx * along;
    const dz = player.z - pos.z - fz * along;
    const d = Math.hypot(dx, dz);
    const reach = radius + 0.3;
    if (d >= reach || d < 1e-5) return;
    player.x += (dx / d) * (reach - d);
    player.z += (dz / d) * (reach - d);
  }

  return { root: wolf.root, update, block };
}
