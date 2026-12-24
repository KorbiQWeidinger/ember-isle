// Fire and frost in the fight: sparks, dust, the warnings on the floor, ice that breaks out of it and the streak behind the sword. The things themselves: pieces.js.
import * as THREE from "three";
import { bake, createChanges, createFlying, createPieces } from "./pieces.js";
import { NOISE } from "./skin.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

// Premultiplied: alpha 0 only adds light, alpha 1 covers.
const GLOWING = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export const FIRE = new THREE.Color(1.0, 0.33, 0.05);
export const ICE = new THREE.Color(0.22, 0.72, 1.0);

// ---- Sparks (0), flames (1) and lumps of snow dust (2), each a small model
const SPARKS = { fire: ["ember-shard-a", "ember-shard-b"], ice: ["ice-shard-a", "ice-shard-b", "ice-shard-c"] };
function createParticles(flying) {
  return {
    emit(kind, x, y, z, vx, vy, vz, size, life, color, { drag = 1.6, fall = 0 } = {}) {
      const list = color === ICE ? SPARKS.ice : SPARKS.fire;
      if (kind === 2) flying.emit("frost-puff", x, y, z, vx, vy, vz, size * 1.3, life, { drag, spin: 1.5, swell: true });
      else if (kind === 1 && color !== ICE) flying.emit("flame-small", x, y, z, vx, vy, vz, size * 2.4, life, { drag, spin: 2, upright: true });
      else flying.emit(list[Math.floor(rand(list.length))], x, y, z, vx, vy, vz, size * 3.2, life, { drag, fall });
    },
  };
}

// ---- What an attack will hit: small ice that sprouts from the floor there, and shoots up when it strikes
const ZONES = 20;
const SPROUTS = 170; // at most in one zone
function createZones(pieces) {
  /** Points of the shape in m, x to the left and z ahead: spread evenly, closer together along its edge. */
  function points(shape, reach, wide) {
    const list = [];
    const add = (x, z, edge) => list.push({ x: x + rand(-0.12, 0.12), z: z + rand(-0.12, 0.12), d: shape === "line" ? z : Math.hypot(x, z), edge, turn: rand(6.28), lean: rand(-0.35, 0.35), high: rand(0.7, 1.25) });
    if (shape === "line") {
      for (let z = 0.4; z < reach; z += 0.42) {
        add(-wide, z, true);
        add(wide, z + 0.2, true);
        if (rand() < 0.7) add(rand(-wide, wide) * 0.7, z, false);
      }
      return list;
    }
    const half = shape === "fan" ? wide : Math.PI;
    const rim = Math.min(54, Math.ceil((2 * half * reach) / 0.5));
    for (let i = 0; i < rim; i++) {
      const a = lerp(-half, half, (i + 0.5) / rim);
      add(Math.sin(a) * (reach - 0.15), Math.cos(a) * (reach - 0.15), true);
    }
    if (shape === "fan") for (let r = 0.8; r < reach - 0.3; r += 0.5) for (const a of [-half, half]) add(Math.sin(a) * r, Math.cos(a) * r, true);
    const inner = Math.min(SPROUTS - list.length, Math.round(reach * reach * half * 0.8));
    for (let i = 0; i < inner; i++) {
      const r = (reach - 0.4) * Math.sqrt((i + 0.5) / inner);
      const turn = i * 2.39996;
      const a = shape === "fan" ? (((turn / 6.28318) % 1) * 2 - 1) * half * 0.95 : turn;
      add(Math.sin(a) * r, Math.cos(a) * r, false);
    }
    return list;
  }
  const zones = Array.from({ length: ZONES }, () => ({ free: true, points: [] }));

  return {
    /**
     * shape: "ring", "line" (wide: half its width) or "fan" (wide: half its angle). turn: where a line or fan points.
     * Returns the zone: set warn 0..1 while it is announced, then strike(speed, stays), or end().
     */
    open({ shape = "ring", x, z, turn = 0, reach, wide = 1 }) {
      const zone = zones.find((o) => o.free) ?? zones[0];
      Object.assign(zone, { free: false, x, z, turn, reach, wide, shape, age: -1, speed: 0, stays: 0, told: 0, closing: -1, points: points(shape, reach, wide) });
      zone.move = (px, pz, t = zone.turn) => Object.assign(zone, { x: px, z: pz, turn: t });
      zone.warn = (k) => (zone.told = clamp(k, 0, 1));
      zone.strike = (speed = 9, stays = 1.6) => Object.assign(zone, { age: 0, speed, stays });
      zone.end = () => !zone.free && zone.closing < 0 && (zone.closing = 0);
      return zone;
    },
    clear() {
      for (const zone of zones) zone.free = true;
    },
    update(dt) {
      for (const zone of zones) {
        if (zone.free) continue;
        const { x, z, turn, reach, speed, stays, told } = zone;
        const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
        let sinks = 1;
        if (zone.closing >= 0) {
          zone.closing += dt;
          sinks = 1 - zone.closing / 0.16;
          if (sinks <= 0) {
            zone.free = true;
            continue;
          }
        }
        if (zone.age >= 0) zone.age += dt;
        const over = reach / Math.max(speed, 1) + stays;
        for (const p of zone.points) {
          let high = 0;
          if (zone.age < 0) {
            // It creeps outwards, and gets taller the closer the blow is
            const k = smoothstep(reach * told * 1.08 - p.d, 0, 0.7);
            high = k * (p.edge ? 0.26 + 0.26 * told : 0.12 + 0.14 * told);
          } else {
            const since = zone.age - p.d / speed;
            const before = p.edge ? 0.52 : 0.26;
            if (since < 0) high = before * smoothstep(told, 0, 0.2);
            else high = 0.17 + (0.75 - 0.45 * (p.d / reach)) * smoothstep(since, 0, 0.06) * (1 - smoothstep(since, 0.12, 0.45));
            high *= 1 - smoothstep(zone.age, over - 0.7, over);
          }
          high *= p.high * sinks;
          if (high > 0.01) pieces.put("ice-blade", x + p.x * cos + p.z * sin, -0.02, z - p.x * sin + p.z * cos, high, { turn: p.turn, lean: p.lean, wide: zone.age < 0 ? 1.1 : 0.85 });
        }
        if (zone.age > over) zone.free = true;
      }
    },
  };
}

// ---- Ice out of the floor and through the air: many copies of one crystal model
function crystals(scene, model, count) {
  const { geometry, material } = bake(model);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

const matrix = new THREE.Matrix4();
const turnQ = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const at = new THREE.Vector3();
const size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function createSpikes(scene, model) {
  const mesh = crystals(scene, model, 90);
  mesh.material.emissive = new THREE.Color(0x0a4a66);
  const list = [];
  return {
    /** Breaks out of the floor after `wait` seconds and melts `stays` seconds later. */
    grow(x, z, high, { wait = 0, stays = 1.1, turn = rand(6.28), lean = rand(-0.2, 0.3) } = {}) {
      list.push({ x, z, high, turn, lean, wide: rand(0.8, 1.25), stays, age: -wait });
      if (list.length > 90) list.shift();
    },
    clear: () => (list.length = 0),
    update(dt) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.age += dt;
        if (s.age <= 0) continue;
        const pop = s.age < 0.09 ? (s.age / 0.09) * 1.12 : 1 + 0.12 * Math.exp(-(s.age - 0.09) * 18);
        const k = pop * (1 - smoothstep(s.age, s.stays, s.stays + 0.6));
        if (s.age > s.stays + 0.6) {
          list.splice(i, 1);
          continue;
        }
        const w = s.high * s.wide * Math.min(1, k * 1.5);
        matrix.compose(at.set(s.x, -0.05, s.z), turnQ.setFromEuler(euler.set(s.lean, s.turn, 0)), size.set(w, s.high * k, w));
        mesh.setMatrixAt(n++, matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function createShards(scene, model) {
  const mesh = crystals(scene, model, 40);
  mesh.material.emissive = new THREE.Color(0x0c5a7a);
  mesh.geometry.computeBoundingBox();
  mesh.geometry.translate(0, -mesh.geometry.boundingBox.min.y - 0.5, 0); // middle on the origin, the tip points down
  const list = [];
  const down = new THREE.Vector3(0, -1, 0);
  return {
    list,
    /** dir: the way its tip points. The owner moves and removes it. */
    add(shard) {
      list.push(Object.assign({ pos: new THREE.Vector3(), dir: new THREE.Vector3(0, -1, 0), long: 0.7, grown: 0 }, shard));
      return list.at(-1);
    },
    remove: (shard) => list.splice(list.indexOf(shard), 1),
    clear: () => (list.length = 0),
    update(dt) {
      let n = 0;
      for (const s of list.slice(0, 40)) {
        s.grown = Math.min(1, s.grown + dt * 4);
        const k = s.long * s.grown;
        matrix.compose(s.pos, turnQ.setFromUnitVectors(down, s.dir), size.set(k, k, k));
        mesh.setMatrixAt(n++, matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- The streak behind a weapon
const PAST = 22;
const LASTS = 0.17;
export function createStreak(scene, color = FIRE) {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(PAST * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.BufferAttribute(new Float32Array(PAST * 4), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", pos);
  geo.setAttribute("look", look);
  const index = [];
  for (let i = 0; i < PAST - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    ...GLOWING,
    side: THREE.DoubleSide,
    uniforms: { tint: { value: color } },
    vertexShader: "attribute vec2 look; varying vec2 vLook; void main() { vLook = look; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec2 vLook; uniform vec3 tint;
      ${NOISE}
      void main() {
        float n = bNoise(vec3(vLook.x * 5.0, vLook.y * 7.0, 3.0));
        float a = smoothstep(0.0, 0.5, vLook.y) * (1.0 - vLook.x) * (1.0 - vLook.x) * (0.5 + 0.7 * n);
        vec3 col = mix(tint, vec3(1.0, 0.9, 0.72), smoothstep(0.75, 1.0, vLook.y) * (1.0 - vLook.x));
        gl_FragColor = vec4(col * a * 1.5, a * 0.4);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  scene.add(mesh);
  const past = [];
  return {
    update(dt, base, tip, on) {
      for (const s of past) s.age += dt / LASTS;
      while (past.length && past.at(-1).age >= 1) past.pop();
      if (on) past.unshift({ base: base.clone(), tip: tip.clone(), age: 0 });
      if (past.length > PAST) past.length = PAST;
      mesh.visible = past.length > 1;
      if (!mesh.visible) return;
      for (let i = 0; i < PAST; i++) {
        const s = past[Math.min(i, past.length - 1)];
        pos.setXYZ(i * 2, s.base.x, s.base.y, s.base.z);
        pos.setXYZ(i * 2 + 1, s.tip.x, s.tip.y, s.tip.z);
        look.setXY(i * 2, Math.min(s.age, 1), 0);
        look.setXY(i * 2 + 1, Math.min(s.age, 1), 1);
      }
      pos.needsUpdate = look.needsUpdate = true;
    },
  };
}

/** models: spike, icicle and those named in PIECES, loaded scenes. */
export function createEffects(scene, models) {
  const pieces = createPieces(scene, models);
  const flying = createFlying(pieces);
  const changes = createChanges(pieces, flying);
  const particles = createParticles(flying);
  const zones = createZones(pieces);
  const spikes = createSpikes(scene, models.spike);
  const shards = createShards(scene, models.icicle);
  // One light for blows and changes of form. It stays in the scene, because adding a light compiles every shader again.
  const light = new THREE.PointLight(0xffffff, 0, 9, 1.6);
  scene.add(light);
  let lit = 0;

  const fx = {
    pieces,
    changes,
    particles,
    zones,
    spikes,
    shards,
    flash(p, color, power = 12) {
      light.color.copy(color);
      light.position.set(p.x, p.y + 0.3, p.z);
      lit = power;
    },
    /** Sparks from a blow. */
    burst(p, count, speed, color = FIRE) {
      for (let i = 0; i < count; i++) {
        const a = rand(6.28);
        const v = speed * rand(0.3, 1);
        particles.emit(i % 5 === 4 ? 1 : 0, p.x, p.y, p.z, Math.sin(a) * v, rand(-0.2, 0.9) * speed, Math.cos(a) * v, i % 5 === 4 ? rand(0.06, 0.14) : rand(0.012, 0.035), rand(0.3, 0.9), color, { fall: 5, drag: 2.2 });
      }
    },
    /** Snow dust from the floor. */
    mist(p, count, spread, size = 0.5) {
      const from = rand(6.28);
      const n = Math.ceil(count * 0.6);
      for (let i = 0; i < n; i++) {
        const a = from + (i / n) * 6.283 + rand(-0.3, 0.3);
        const v = spread * rand(0.6, 1.2);
        flying.emit("frost-puff", p.x + Math.sin(a) * 0.2, p.y + rand(0.05, 0.2), p.z + Math.cos(a) * 0.2, Math.sin(a) * v, rand(0.1, 0.7), Math.cos(a) * v, size * rand(0.5, 1.1), rand(0.4, 0.9), { drag: 2.6, spin: 1.5, swell: true });
      }
    },
    /** A few flames or shards that circle upwards around a body. */
    swirl(p, high, wide, count, color) {
      for (let i = 0; i < count; i++) {
        const a = rand(6.28);
        const r = wide * rand(0.6, 1);
        particles.emit(color === ICE || i % 3 ? 0 : 1, p.x + Math.sin(a) * r, p.y + rand(high), p.z + Math.cos(a) * r, Math.cos(a) * 2, rand(0.8, 2.4), -Math.sin(a) * 2, rand(0.02, 0.045) * Math.sqrt(high), rand(0.4, 0.9), color, { drag: 1 });
      }
    },
    /** Spikes along a line that runs away from (x, z). */
    row(x, z, turn, reach, speed) {
      for (let d = 1; d < reach; d += 0.62) {
        const s = rand(-0.35, 0.35);
        spikes.grow(x + Math.sin(turn) * d + Math.cos(turn) * s, z + Math.cos(turn) * d - Math.sin(turn) * s, rand(0.75, 1.35), { wait: d / speed, turn: turn + rand(-0.5, 0.5), lean: rand(0.05, 0.4) });
      }
    },
    /** Spikes that stand where a wave runs through. */
    crown(x, z, reach, speed, count = 22) {
      const from = rand(6.28);
      for (let i = 0; i < count; i++) {
        const ray = i % 8;
        const d = 1.1 + Math.floor(i / 8) * (reach / (count / 8 + 0.6)) + rand(0.5);
        const a = from + (ray / 8) * 6.283 + rand(-0.17, 0.17);
        spikes.grow(x + Math.sin(a) * d, z + Math.cos(a) * d, rand(0.6, 1.25) * (1.15 - (0.5 * d) / reach), { wait: d / speed, turn: a + rand(-0.4, 0.4), lean: rand(-0.05, 0.4), stays: 0.8 });
      }
    },
    clear() {
      zones.clear();
      changes.clear();
      spikes.clear();
      shards.clear();
    },
    update(dt) {
      flying.update(dt);
      changes.update(dt);
      zones.update(dt);
      spikes.update(dt);
      shards.update(dt);
      lit *= Math.exp(-dt * 7);
      light.intensity = lit;
    },
  };
  return fx;
}
