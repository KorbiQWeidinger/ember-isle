// The first enemy: public/golem.glb, Korbi's Meshy golem prepared by tools/golem/build.py.
// He guards his spot. When he notices the player he turns, roars, gives chase and slams the ground;
// the wave throws the player back unless she is far enough away or in the air. If she gets away he walks home.
// Dodge, then strike: his ice armour takes most of a hit, except from the moment his fist is down until he
// has caught his breath. Then his glow goes out and every hit counts.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { KNEE_DOWN, kneelClip } from "./kneel.js";
import { createSlam, REACH } from "./slam.js";

export const GOLEM_RADIUS = 0.85;
const HEIGHT = 3.2;
export { IMPACT as SLAM_LANDS };

// Ground speeds the clips were made for and where in the loops his feet land (tools/golem/build.py prints them).
const WALK_PACE = 2.64;
const RUN_PACE = 9.2;
const FOOTFALLS = [0.2, 0.7];

const SIGHT = 9; // m he sees in front of him
const HEARING = 4.5; // m he notices all around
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
const REST = 1.65; // s he needs to catch his breath
export const GOLEM_HEALTH = 18;
const ARMOUR = 0.25; // what gets through while he glows
const STAGGER_AT = 4; // damage within one opening that makes him reel
const RETURN_AFTER = 45; // s after his defeat, once the player is out of his territory
const CALM = 25; // s after a roar before he bothers to roar again

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Lights up the ice and runes in his skin, and one fist while he charges. Wounds are cracks that glow from
// the heat of her blade, while his ice grows dark.
function glowing(material, uniforms, box) {
  uniforms = { ...uniforms, restFrom: { value: box.min }, restSize: { value: Math.max(box.max.y - box.min.y, 1e-6) } };
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlowPos;\nvarying vec3 vRest;\nuniform vec3 restFrom;\nuniform float restSize;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRest = (position - restFrom) / restSize;\nvGlowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", CRACKS + "#include <common>\nvarying vec3 vGlowPos;\nvarying vec3 vRest;\nuniform float wounds;\nuniform float glow;\nuniform vec3 fist;\nuniform float charge;\nuniform float hurt;\nuniform float ember;\nuniform float freed;\nuniform vec3 wound;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 skin = diffuseColor.rgb;
        float light = max(skin.r, max(skin.g, skin.b));
        float ice = smoothstep(0.25, 0.6, (skin.b - skin.r) / max(light, 0.02)) * smoothstep(0.03, 0.25, light);
        float rune = smoothstep(0.55, 0.85, min(skin.r, skin.b));
        float held = charge * (1.0 - smoothstep(0.15, 0.95, distance(vGlowPos, fist)));
        // Freed, his ice is amber, the colour of the crystal he guards.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.36, 0.07) * light * 0.8, freed * max(ice, 0.12));
        totalEmissiveRadiance += mix(vec3(0.10, 0.62, 0.95), vec3(0.9, 0.26, 0.03), freed) * (ice * (0.25 + light) + rune * 0.8) * (glow * (1.0 - 0.75 * wounds) + held * 1.6);
        diffuseColor.rgb *= 1.0 - 0.45 * wounds * ice;
        totalEmissiveRadiance += vec3(0.05, 0.45, 0.80) * held * (0.25 + 2.0 * light);
        if (wounds > 0.0) {
          float here = smoothstep(0.0, 0.12, 0.36 + wounds * 0.46 - cNoise(vRest * 7.0 + 3.0) * 0.9);
          float a = abs(cNoise(vRest * 11.0) + 0.35 * cNoise(vRest * 27.0) - 0.675);
          float line = here * (1.0 - smoothstep(0.004, 0.02 + 0.02 * wounds, a));
          float halo = here * (1.0 - smoothstep(0.0, 0.13, a));
          diffuseColor.rgb *= 1.0 - 0.8 * line;
          totalEmissiveRadiance += vec3(1.0, 0.30, 0.03) * (line * 1.5 + halo * halo * 0.22) * ember;
        }
        totalEmissiveRadiance += vec3(1.0, 0.42, 0.10) * hurt * (0.1 + light) * (0.06 + 1.6 * exp(-3.0 * dot(vGlowPos - wound, vGlowPos - wound)));`,
      );
  };
}

const CRACKS = /* glsl */ `
float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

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
 * home: where he stands guard; the default is left of the cottage, facing the start.
 * territory: m from home; further out he gives up. asleep: he stands dark and still, and nothing can hurt him, until wake().
 * returns: whether he comes back some time after his defeat. rematch: s after his defeat in which he is ready again
 * wherever she is, for trying out the fight. kneels: beaten, he goes down on one knee and stays there,
 * until free() takes the winter out of him, instead of breaking apart. onDefeat(): his last health is gone and he begins to fall.
 */
export async function loadGolem(scene, {
  props, onHit, onShake, onDefeat, url = "./golem.glb",
  home = { x: -6.5, z: -15, heading: 0.35 }, territory = 14, asleep = false, returns = true, kneels = false, rematch = Infinity,
}) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  const uniforms = { glow: { value: 0.5 }, fist: { value: new THREE.Vector3() }, charge: { value: 0 }, hurt: { value: 0 }, wounds: { value: 0 }, ember: { value: 1 }, wound: { value: new THREE.Vector3() }, freed: { value: 0 } };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    if (o.material.map) o.material.map.anisotropy = 4;
    o.geometry.computeBoundingBox();
    glowing(o.material, uniforms, o.geometry.boundingBox);
  });
  const blob = softShadow();
  root.add(blob);
  scene.add(root);
  const slam = await createSlam(scene);
  const bone = (n) => gltf.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName("mixamorig:" + n));
  const rightHand = bone("RightHand");
  const spine = bone("Spine1");
  const smoking = [bone("LeftArm"), bone("RightArm"), bone("Spine2")];

  if (kneels) gltf.animations.push(kneelClip(gltf.scene, gltf.animations, bone));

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

  const pos = new THREE.Vector3(home.x, 0, home.z);
  const p = new THREE.Vector3();
  let heading = home.heading;
  let state = asleep ? "asleep" : "guard"; // asleep, guard, turn, roar, chase, slam, rest, stagger, home, dead, gone, rise, kneel
  let since = 0; // s in this state
  let speed = 0;
  let calm = 0;
  let phase = 0;
  let idleTime = 0;
  let move = 0;
  let shot = null; // the clip that plays over the others: { a, time, rate, end, hold }
  let waveHit = false; // this slam has already met the player
  let detour = 0; // s left of walking around something
  let side = 1;
  let blocked = 0;
  let noWay = 0;
  let mist = 0;
  let glow = asleep ? 0 : 0.5;
  let health = GOLEM_HEALTH;
  let breath = 0;
  let freed = false; // the winter has left him
  let taken = 0; // damage in this opening

  function enter(name) {
    state = name;
    since = 0;
  }

  // end: s into the clip where it blends out. hold: stays in its last pose instead.
  function play(name, { rate = 1, from = 0, end = length(actions[name]), hold = false } = {}) {
    shot?.a.stop();
    const a = actions[name].reset().play();
    a.timeScale = 0;
    shot = { a, time: from, from, rate, end, hold };
  }

  // A blow rocks him on his feet: how far he leans, and how fast that changes, forwards and sideways.
  const lean = { x: 0, z: 0, vx: 0, vz: 0 };
  function rock(dt) {
    for (const [a, v] of [["x", "vx"], ["z", "vz"]]) {
      lean[v] += (-150 * lean[a] - 13 * lean[v]) * dt;
      lean[a] += lean[v] * dt;
    }
    gltf.scene.rotation.set(lean.z, 0, -lean.x);
  }
  let weak = 0; // 0 unhurt, 1 defeated
  const sleeping = () => state === "asleep";
  const fallen = () => state === "dead" || state === "gone" || state === "rise" || state === "kneel";
  const open = () => (state === "slam" && since > IMPACT + 0.12) || state === "rest" || state === "stagger";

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
    const inTerritory = Math.hypot(player.x - home.x, player.z - home.z) < territory;
    const noticed = ready && inTerritory && (dist < HEARING || (dist < SIGHT && Math.abs(wrap(towards - heading)) < 1.25));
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
          play("roar", { rate: ROAR_RATE });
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
      } else if (dist < STRIKE_FROM && straight < 0.4 && ready && since > 0.5) {
        speed = 0;
        waveHit = false;
        taken = 0;
        play("slam");
        enter("slam");
      } else if (dist < STRIKE_FROM - 0.6) {
        speed *= Math.exp(-dt * 8);
        turnTo(towards, 2.2, dt);
      } else walkTo(player.x, player.z, CHASE * (1 - 0.35 * weak), dt);
    } else if (state === "slam") {
      if (since < AIM_UNTIL) turnTo(towards, 1.5, dt);
      const [x, z] = slamPoint();
      if (since < IMPACT) slam.warn(smoothstep(since, 0.25, IMPACT - 0.35), x, z);
      else if (since - dt < IMPACT) {
        slam.strike(x, z);
        shake(1, player);
      }
      if (since > length(actions.slam) - 0.2) enter("rest");
    } else if (state === "rest") {
      // Catches his breath: the moment to run, and later to hit him.
      turnTo(towards, 1, dt);
      if (since > REST) enter("chase");
    } else if (state === "stagger") {
      if (since > 1.2) enter("chase");
    } else if (state === "dead") {
      // He lies there, goes dark and breaks apart.
      if (since > 3.9) {
        slam.shatter(p.set(pos.x - Math.sin(heading) * 1.4, 0.4, pos.z - Math.cos(heading) * 1.4), 46, 1.3);
        root.visible = false;
        enter("gone");
      }
    } else if (state === "kneel") {
      turnTo(towards, since < KNEE_DOWN ? 1.2 : 0, dt);
      if (since >= KNEE_DOWN && since - dt < KNEE_DOWN) {
        shake(0.7, player);
        slam.step(pos.x + Math.sin(heading) * 0.4, pos.z + Math.cos(heading) * 0.4);
      }
      if (since > rematch) {
        // Up again: the clip blends out from where it is.
        Object.assign(shot, { hold: false, rate: 0.6, end: shot.time + 0.6 });
        health = GOLEM_HEALTH;
        enter("home");
      }
    } else if (state === "gone") {
      if (returns && since > RETURN_AFTER && !inTerritory) {
        pos.set(home.x, 0, home.z);
        heading = home.heading;
        health = GOLEM_HEALTH;
        root.visible = true;
        play("rise");
        enter("rise");
      }
    } else if (state === "rise") {
      if (since > length(actions.rise) - 0.3) enter("guard");
    } else if (state === "home") {
      const far = Math.hypot(home.x - pos.x, home.z - pos.z);
      if (noticed && since > 1.5) enter("turn");
      else if (far > 0.35) walkTo(home.x, home.z, Math.min(STROLL, 0.4 + far), dt);
      else {
        speed *= Math.exp(-dt * 6);
        if (turnTo(home.heading, 1.4, dt) < 0.03) {
          health = GOLEM_HEALTH;
          enter("guard");
        }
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

  function slamPoint() {
    return [pos.x + FIST.x * Math.cos(heading) + FIST.z * Math.sin(heading), pos.z - FIST.x * Math.sin(heading) + FIST.z * Math.cos(heading)];
  }

  // Someone else decides what he does, see drive().
  function follow(dt, at, facing, v) {
    pos.set(at.x, 0, at.z);
    heading = facing;
    speed = v;
    since += dt;
    if (state === "slam") {
      const point = slamPoint();
      if (since < IMPACT) slam.warn(smoothstep(since, 0.25, IMPACT - 0.35), ...point);
      else if (since - dt < IMPACT) {
        slam.strike(...point);
        shake(1, pos);
      }
      if (since > length(actions.slam) - 0.2) enter("driven");
    } else if (state === "kneel") {
      if (since >= KNEE_DOWN && since - dt < KNEE_DOWN) slam.step(pos.x + Math.sin(heading) * 0.4, pos.z + Math.cos(heading) * 0.4);
    } else state = "driven";
  }

  function animate(dt, player) {
    // On the spot he shifts his feet while he turns.
    const shuffle = state === "turn" ? 1.1 : 0;
    const v = Math.max(speed, shuffle);
    move += (clamp(v / 0.8, 0, 1) - move) * Math.min(1, dt * 7);
    const r = 0.3 * smoothstep(v, STROLL, CHASE); // only a touch of the run, he is too heavy for it
    const before = phase;
    phase = (phase + (dt * v) / lerp(WALK_PACE, RUN_PACE, r) / lerp(length(walk), length(run), r)) % 1;
    if (!sleeping()) idleTime = (idleTime + dt) % length(idle);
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
      const len = shot.end;
      if (shot.hold) shot.time = Math.min(shot.time, len - 1e-3);
      if (shot.time >= len) {
        shot.a.stop();
        shot = null;
      } else {
        shot.a.time = shot.time;
        const w = smoothstep(shot.time, shot.from, shot.from + 0.25) * (shot.hold ? 1 : 1 - smoothstep(shot.time, len - 0.45, len));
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
    // On his knee he breathes. The mixer leaves a still pose alone, so the last breath is taken back first.
    spine.rotateX(-breath);
    mixer.update(0);
    breath = state === "kneel" ? 0.03 * smoothstep(since, KNEE_DOWN, 3) * Math.sin(since * 1.5) : 0;
    spine.rotateX(breath);
  }

  function light(dt, player) {
    const angry = state !== "guard" && state !== "home" && state !== "driven" && !sleeping();
    let want = angry ? 1.1 : 0.55 + 0.15 * Math.sin(idleTime * 1.6);
    if (state === "roar") want = 1.1 + 1.2 * smoothstep(since, 0.6, ROAR_PEAK / ROAR_RATE);
    weak = 1 - health / GOLEM_HEALTH;
    uniforms.wounds.value += (weak - uniforms.wounds.value) * Math.min(1, dt * (weak > uniforms.wounds.value ? 8 : 0.7));
    uniforms.ember.value = fallen() ? Math.max(0, 1 - since / 3) : 0.85 + 0.15 * Math.sin(idleTime * 5);
    if (open()) want = 0.06;
    if (fallen() || sleeping()) want = freed ? 0.5 + 0.12 * Math.sin(since * 1.5) : 0;
    uniforms.freed.value += ((freed ? 1 : 0) - uniforms.freed.value) * Math.min(1, dt * 0.9);
    uniforms.hurt.value *= Math.exp(-dt * 9);
    glow += (want - glow) * Math.min(1, dt * 5);
    uniforms.glow.value = glow;
    uniforms.charge.value = state === "slam" ? smoothstep(since, 0.3, 1.3) * (1 - smoothstep(since, IMPACT + 0.1, IMPACT + 0.8)) : 0;
    rightHand.getWorldPosition(uniforms.fist.value);
    // His real shadow is only drawn near the player.
    const d = Math.hypot(player.x - pos.x, player.z - pos.z);
    blob.material.opacity = 0.25 + 0.3 * smoothstep(d, 4, 7);
    mist += dt * (fallen() || sleeping() ? 0 : angry ? 9 : 3.5);
    while (mist > 1) {
      mist -= 1;
      slam.mist(smoking[Math.floor(idleTime * 97) % smoking.length].getWorldPosition(p));
    }
  }

  // Shows a hit: a flash and splinters where it landed, and he rocks away from it.
  function feel(at, full, damage) {
    uniforms.hurt.value = full ? 1 : 0.25;
    uniforms.wound.value.copy(at);
    slam.shatter(at, full ? 12 : 4, full ? 0.6 : 0.3);
    const from = Math.atan2(at.x - pos.x, at.z - pos.z) - heading;
    const push = full ? 0.75 + 0.35 * damage : 0.25;
    lean.vx -= Math.sin(from) * push;
    lean.vz -= Math.cos(from) * push;
  }

  function show(dt, player) {
    root.position.copy(pos);
    root.rotation.y = heading;
    rock(dt);
    animate(dt, player);
    root.updateWorldMatrix(true, true);
    light(dt, player);
    slam.update(dt);
  }

  return {
    root,
    pos,
    feel,
    burst: slam.shatter,
    /** Instead of update(): he stands at `at`, faces `facing` and walks at v m/s, as someone else wants. */
    drive(dt, at, facing, v) {
      follow(dt, at, facing, v);
      show(dt, pos);
    },
    /** While he is driven: plays a clip once. "slam" and "kneel" come with all that belongs to them; null ends it. */
    act(name) {
      slam.warn(0);
      if (!name) {
        if (shot) Object.assign(shot, { hold: false, end: Math.min(shot.end, shot.time + 0.45) });
        return enter("driven");
      }
      play(name, { hold: name === "kneel" });
      enter(name === "slam" || name === "kneel" ? name : "driven");
    },
    /** Is a clip playing over his standing and walking? */
    get acting() {
      return shot !== null;
    },
    /** While he is driven: s until his fist comes down, or null. */
    get threat() {
      return state === "slam" && since < IMPACT ? IMPACT - since : null;
    },
    /** 0 unhurt, 1 beaten. */
    set wounds(share) {
      health = GOLEM_HEALTH * (1 - share);
    },
    get state() {
      return state;
    },
    /** True while he is after the player. */
    get engaged() {
      return state !== "guard" && state !== "home" && !fallen() && !sleeping();
    },
    /** He is falling or lies on the ground. */
    get falling() {
      return state === "dead" || (state === "kneel" && since < 3.5);
    },
    /** Every hit counts now. */
    get open() {
      return open();
    },
    get health() {
      return health;
    },
    /** False while he sleeps, and once he has fallen until he is back on his feet. */
    get alive() {
      return !fallen() && !sleeping();
    },
    /** Is he close enough, and in front of someone standing at `from`? */
    inReach(from, facing, reach, around = false) {
      if (fallen() || sleeping()) return false;
      const dx = pos.x - from.x;
      const dz = pos.z - from.z;
      return Math.hypot(dx, dz) < reach + GOLEM_RADIUS && Math.abs(wrap(Math.atan2(dx, dz) - facing)) < (around ? 4 : 1.2);
    },
    /** Takes a hit at a point in the world. Returns what he lost, 0 if he cannot be hurt. */
    hurt(damage, at) {
      if (fallen() || sleeping()) return 0;
      const full = open();
      const loss = Math.min(health, full ? damage : damage * ARMOUR);
      health -= loss;
      feel(at, full, damage);
      if (health <= 0) {
        speed = 0;
        slam.warn(0);
        if (kneels) play("kneel", { hold: true });
        else play("fallback", { from: 0.45, hold: true });
        enter(kneels ? "kneel" : "dead");
        onDefeat?.();
        return loss;
      }
      if (full) {
        taken += loss;
        if (taken >= STAGGER_AT && state !== "stagger") {
          taken = -Infinity; // once in an opening
          play("fallfront", { from: 0.1, end: 1.0, rate: 0.75 });
          enter("stagger");
        }
      } else if (state === "guard" || state === "home") enter("turn");
      return loss;
    },
    /** Wakes him if he was loaded asleep: he turns to the player and roars, wherever she is. */
    wake() {
      if (sleeping()) enter("turn");
    },
    /** On his knee at once, for starting later in the story. */
    kneel() {
      health = 0;
      play("kneel", { from: length(actions.kneel) - 0.3, hold: true });
      enter("kneel");
      since = 10;
    },
    /** Back on guard at home, unhurt. */
    reset() {
      pos.set(home.x, 0, home.z);
      heading = home.heading;
      health = GOLEM_HEALTH;
      speed = 0;
      shot?.a.stop();
      shot = null;
      slam.warn(0);
      freed = false;
      root.visible = true;
      enter("guard");
    },
    /** Beaten and on his knee: his wounds close, and the ice in him turns to amber. */
    free(on = true) {
      freed = on;
      health = GOLEM_HEALTH;
    },
    get freed() {
      return freed;
    },
    /** The player is defeated: he loses interest, and his wounds close. */
    leave() {
      if (fallen() || sleeping()) return;
      health = GOLEM_HEALTH;
      if (state !== "guard") enter("home");
    },
    /**
     * height: of the player above the ground. vulnerable: false while nothing can hurt her.
     * ready: false while he should hold back because she is still on the floor.
     */
    update(dt, player, height, vulnerable, ready) {
      think(dt, player, height, vulnerable, ready);
      show(dt, player);
    },
    /** Keeps the player from walking through him. */
    pushOut(position, radius) {
      if (fallen() && state !== "kneel") return;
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
      if (fallen() && state !== "kneel") return 1;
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
      return t > 0 && t < 1 && from.y + (to.y - from.y) * t < (state === "kneel" ? HEIGHT * 0.62 : HEIGHT) ? t : 1;
    },
  };
}
