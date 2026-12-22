// The first enemy: public/golem.glb, Korbi's Meshy golem prepared by tools/golem/build.py.
// He guards his spot. When he notices the player he turns, roars, gives chase and slams the ground;
// the wave throws the player back unless she is far enough away or in the air. If she gets away he walks home.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createSlam, REACH } from "./slam.js";

const HOME = { x: -6.5, z: -15, heading: 0.35 }; // left of the cottage, facing the start
export const GOLEM_RADIUS = 0.85;
const HEIGHT = 3.2;

// Ground speeds the clips were made for and where in the loops his feet land (tools/golem/build.py prints them).
const WALK_PACE = 2.64;
const RUN_PACE = 9.2;
const FOOTFALLS = [0.2, 0.7];

const SIGHT = 9; // m he sees in front of him
const HEARING = 4.5; // m he notices all around
const TERRITORY = 14; // m from home: further out he gives up
const STROLL = 1.6; // m/s, on the way home
const CHASE = 3.4; // slower than she runs (4.2), faster than she walks (1.5)
const STRIKE_FROM = 3.0; // m to the player at which he starts a slam
const ROAR_RATE = 1.2;
const ROAR_PEAK = 1.9; // s into the clip
const IMPACT = 1.84; // s into the slam clip when the fist meets the ground
const AIM_UNTIL = 1.25; // until then he still turns after her
const FIST = { x: -0.31, z: 0.75 }; // where it lands, in his own metres
const CRUSH = 1.1; // m around the fist where jumping does not help
const CLEARANCE = 0.3; // m off the ground is enough to let the wave pass below
const CALM = 25; // s after a roar before he bothers to roar again

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Lights up the ice and runes in his skin, and one fist while he charges.
function glowing(material, uniforms) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlowPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvGlowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlowPos;\nuniform float glow;\nuniform vec3 fist;\nuniform float charge;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 skin = diffuseColor.rgb;
        float light = max(skin.r, max(skin.g, skin.b));
        float ice = smoothstep(0.25, 0.6, (skin.b - skin.r) / max(light, 0.02)) * smoothstep(0.03, 0.25, light);
        float rune = smoothstep(0.55, 0.85, min(skin.r, skin.b));
        float held = charge * (1.0 - smoothstep(0.15, 0.95, distance(vGlowPos, fist)));
        totalEmissiveRadiance += vec3(0.10, 0.62, 0.95) * (ice * (0.25 + light) + rune * 0.8) * (glow + held * 1.6);
        totalEmissiveRadiance += vec3(0.05, 0.45, 0.80) * held * (0.25 + 2.0 * light);`,
      );
  };
}

function softShadow() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, "rgba(40,32,26,1)");
  grad.addColorStop(1, "rgba(40,32,26,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.5 }),
  );
  mesh.position.y = 0.008;
  return mesh;
}

/**
 * props: from loadProps(), for walls. onHit(dx, dz): the wave has caught the player, thrown in that direction.
 * onShake(power): 0 to 1, already weakened by distance.
 */
export async function loadGolem(scene, { props, onHit, onShake, url = "./golem.glb" }) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  const uniforms = { glow: { value: 0.5 }, fist: { value: new THREE.Vector3() }, charge: { value: 0 } };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    if (o.material.map) o.material.map.anisotropy = 4;
    glowing(o.material, uniforms);
  });
  const blob = softShadow();
  root.add(blob);
  scene.add(root);
  const slam = createSlam(scene);
  const bone = (n) => gltf.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName("mixamorig:" + n));
  const rightHand = bone("RightHand");
  const smoking = [bone("LeftArm"), bone("RightArm"), bone("Spine2")];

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

  const pos = new THREE.Vector3(HOME.x, 0, HOME.z);
  const p = new THREE.Vector3();
  let heading = HOME.heading;
  let state = "guard"; // guard, turn, roar, chase, slam, rest, home
  let since = 0; // s in this state
  let speed = 0;
  let calm = 0;
  let phase = 0;
  let idleTime = 0;
  let move = 0;
  let shot = null; // the clip that plays over the others: { a, time, rate }
  let waveHit = false; // this slam has already met the player
  let detour = 0; // s left of walking around something
  let side = 1;
  let blocked = 0;
  let noWay = 0;
  let mist = 0;
  let glow = 0.5;

  function enter(name) {
    state = name;
    since = 0;
  }

  function play(name, rate = 1) {
    shot?.a.stop();
    const a = actions[name].reset().play();
    a.timeScale = 0;
    shot = { a, time: 0, rate };
  }

  function turnTo(want, rate, dt) {
    const diff = wrap(want - heading);
    heading += clamp(diff, -rate * dt, rate * dt);
    return Math.abs(diff);
  }

  // Walks towards a point, around whatever is in the way. Returns how far off his heading still is.
  function walkTo(x, z, pace, dt) {
    const want = Math.atan2(x - pos.x, z - pos.z) + (detour > 0 ? side * 1.3 : 0);
    const off = turnTo(want, 2.6, dt);
    detour -= dt;
    speed += (pace * clamp(1.3 - off, 0.15, 1) - speed) * Math.min(1, dt * 3.5);
    p.copy(pos);
    pos.x += Math.sin(heading) * speed * dt;
    pos.z += Math.cos(heading) * speed * dt;
    props.resolveCollisions(pos, GOLEM_RADIUS);
    const progress = ((pos.x - p.x) * Math.sin(heading) + (pos.z - p.z) * Math.cos(heading)) / Math.max(speed * dt, 1e-6);
    blocked = progress < 0.6 ? blocked + dt : 0;
    if (blocked > 0.3) {
      if (detour > 0) side = -side;
      detour = 1.4;
      blocked = 0;
    }
    return off;
  }

  function shake(power, player) {
    const d = Math.hypot(player.x - pos.x, player.z - pos.z);
    onShake(power * (1 - smoothstep(d, 3, 13)));
  }

  function think(dt, player, height, vulnerable, ready) {
    const dx = player.x - pos.x;
    const dz = player.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const towards = Math.atan2(dx, dz);
    const inTerritory = Math.hypot(player.x - HOME.x, player.z - HOME.z) < TERRITORY;
    const noticed = inTerritory && (dist < HEARING || (dist < SIGHT && Math.abs(wrap(towards - heading)) < 1.25));
    since += dt;
    calm -= dt;

    if (state === "guard") {
      speed = 0;
      if (noticed) enter("turn");
    } else if (state === "turn") {
      speed = 0;
      if (turnTo(towards, 2.4, dt) < 0.2) {
        if (calm > 0) enter("chase");
        else {
          play("roar", ROAR_RATE);
          calm = CALM;
          enter("roar");
        }
      }
    } else if (state === "roar") {
      turnTo(towards, 0.8, dt);
      if (since > (ROAR_PEAK - 0.2) / ROAR_RATE && since < (ROAR_PEAK + 0.9) / ROAR_RATE) shake(0.9 * dt * 4, player);
      if (since > (length(actions.roar) - 0.45) / ROAR_RATE) enter("chase");
    } else if (state === "chase") {
      const straight = Math.abs(wrap(towards - heading));
      noWay = blocked > 0 || detour > 0 ? noWay + dt : 0;
      if (!inTerritory || noWay > 6) {
        noWay = 0;
        enter("home");
      } else if (dist < STRIKE_FROM && straight < 0.4 && ready) {
        speed = 0;
        waveHit = false;
        play("slam");
        enter("slam");
      } else if (dist < STRIKE_FROM - 0.6) {
        speed *= Math.exp(-dt * 8);
        turnTo(towards, 2.2, dt);
      } else walkTo(player.x, player.z, CHASE, dt);
    } else if (state === "slam") {
      if (since < AIM_UNTIL) turnTo(towards, 1.5, dt);
      const x = pos.x + FIST.x * Math.cos(heading) + FIST.z * Math.sin(heading);
      const z = pos.z - FIST.x * Math.sin(heading) + FIST.z * Math.cos(heading);
      if (since < IMPACT) slam.warn(smoothstep(since, 0.25, IMPACT - 0.35), x, z);
      else if (since - dt < IMPACT) {
        slam.strike(x, z);
        shake(1, player);
      }
      if (since > length(actions.slam) - 0.2) enter("rest");
    } else if (state === "rest") {
      // Catches his breath: the moment to run, and later to hit him.
      turnTo(towards, 1, dt);
      if (since > 0.9) enter("chase");
    } else if (state === "home") {
      const far = Math.hypot(HOME.x - pos.x, HOME.z - pos.z);
      if (noticed && since > 1.5) enter("turn");
      else if (far > 0.35) walkTo(HOME.x, HOME.z, Math.min(STROLL, 0.4 + far), dt);
      else {
        speed *= Math.exp(-dt * 6);
        if (turnTo(HOME.heading, 1.4, dt) < 0.03) enter("guard");
      }
    }

    // The wave meets the player once, when its edge passes under her.
    const front = slam.front;
    if (front !== null && !waveHit) {
      const wx = player.x - slam.centre.x;
      const wz = player.z - slam.centre.z;
      const d = Math.hypot(wx, wz);
      if (d <= Math.max(front, CRUSH) && d < REACH) {
        waveHit = true;
        const away = Math.hypot(wx, wz) || 1;
        if (vulnerable && (height < CLEARANCE || d < CRUSH)) onHit(wx / away, wz / away);
      }
    }
  }

  function animate(dt, player) {
    // On the spot he shifts his feet while he turns.
    const shuffle = state === "turn" ? 1.1 : 0;
    const v = Math.max(speed, shuffle);
    move += (clamp(v / 0.8, 0, 1) - move) * Math.min(1, dt * 7);
    const r = 0.3 * smoothstep(v, STROLL, CHASE); // only a touch of the run, he is too heavy for it
    const before = phase;
    phase = (phase + (dt * v) / lerp(WALK_PACE, RUN_PACE, r) / lerp(length(walk), length(run), r)) % 1;
    idleTime = (idleTime + dt) % length(idle);
    if (move > 0.5 && speed > 1) {
      FOOTFALLS.forEach((f, i) => {
        if (!(before < f && phase >= f)) return;
        const s = i ? -0.3 : 0.3;
        slam.step(pos.x + Math.cos(heading) * s + Math.sin(heading) * 0.5, pos.z - Math.sin(heading) * s + Math.cos(heading) * 0.5);
        shake(speed > 2.4 ? 0.3 : 0.16, player);
      });
    }

    let share = 1;
    if (shot) {
      shot.time += dt * shot.rate;
      const len = length(shot.a);
      if (shot.time >= len) {
        shot.a.stop();
        shot = null;
      } else {
        shot.a.time = shot.time;
        const w = smoothstep(shot.time, 0, 0.25) * (1 - smoothstep(shot.time, len - 0.45, len));
        shot.a.setEffectiveWeight(w);
        share = 1 - w;
      }
    }
    idle.time = idleTime;
    walk.time = phase * length(walk);
    run.time = phase * length(run);
    idle.setEffectiveWeight((1 - move) * share);
    walk.setEffectiveWeight(move * (1 - r) * share);
    run.setEffectiveWeight(move * r * share);
    mixer.update(0);
  }

  function light(dt, player) {
    const angry = state !== "guard" && state !== "home";
    let want = angry ? 1.1 : 0.55 + 0.15 * Math.sin(idleTime * 1.6);
    if (state === "roar") want = 1.1 + 1.2 * smoothstep(since, 0.6, ROAR_PEAK / ROAR_RATE);
    if (state === "rest") want = 0.4;
    glow += (want - glow) * Math.min(1, dt * 5);
    uniforms.glow.value = glow;
    uniforms.charge.value = state === "slam" ? smoothstep(since, 0.3, 1.3) * (1 - smoothstep(since, IMPACT + 0.1, IMPACT + 0.8)) : 0;
    rightHand.getWorldPosition(uniforms.fist.value);
    // His real shadow is only drawn near the player.
    const d = Math.hypot(player.x - pos.x, player.z - pos.z);
    blob.material.opacity = 0.25 + 0.3 * smoothstep(d, 4, 7);
    mist += dt * (angry ? 9 : 3.5);
    while (mist > 1) {
      mist -= 1;
      slam.mist(smoking[Math.floor(idleTime * 97) % smoking.length].getWorldPosition(p));
    }
  }

  return {
    root,
    pos,
    get state() {
      return state;
    },
    /** True while he is after the player. */
    get engaged() {
      return state !== "guard" && state !== "home";
    },
    /**
     * height: of the player above the ground. vulnerable: false while nothing can hurt her.
     * ready: false while he should hold back because she is still on the floor.
     */
    update(dt, player, height, vulnerable, ready) {
      think(dt, player, height, vulnerable, ready);
      root.position.copy(pos);
      root.rotation.y = heading;
      animate(dt, player);
      root.updateWorldMatrix(true, true);
      light(dt, player);
      slam.update(dt);
    },
    /** Keeps the player from walking through him. */
    pushOut(position, radius) {
      const dx = position.x - pos.x;
      const dz = position.z - pos.z;
      const d = Math.hypot(dx, dz);
      const reach = GOLEM_RADIUS + radius;
      if (d >= reach) return;
      position.x = pos.x + (d > 1e-4 ? dx / d : Math.sin(heading)) * reach;
      position.z = pos.z + (d > 1e-4 ? dz / d : Math.cos(heading)) * reach;
    },
    /** How far one can see from `from` towards `to` before he is in the way: 1 = all the way. */
    clearView(from, to) {
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const ox = from.x - pos.x;
      const oz = from.z - pos.z;
      const a = dx * dx + dz * dz;
      const b = ox * dx + oz * dz;
      const c = ox * ox + oz * oz - 1.25 * 1.25;
      const disc = b * b - a * c;
      if (a < 1e-6 || c <= 0 || disc <= 0) return 1;
      const t = (-b - Math.sqrt(disc)) / a;
      return t > 0 && t < 1 && from.y + (to.y - from.y) * t < HEIGHT ? t : 1;
    },
  };
}
