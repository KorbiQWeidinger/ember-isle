// Fire and frost in the fight: sparks, dust, the warnings on the floor, ice that breaks out of it and the trail of a weapon. The things themselves: pieces.js.
import { Color3, Matrix, PointLight, Quaternion, Vector3 } from "../core/babylon.js";
import { between, clamp, colour, lerp, smoothstep } from "../core/numbers.js";
import { twin } from "../core/shade.js";
import { bake, createChanges, createFlying, createPieces } from "./pieces.js";

const rand = (a = 1, b) => (b === undefined ? between(0, a) : between(a, b));

export const FIRE = new Color3(1.0, 0.33, 0.05);
export const ICE = new Color3(0.22, 0.72, 1.0);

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

// ---- What an attack will hit: ice that is pushed up out of the floor when it strikes. Before that only a few tips break through
const ZONES = 20;
const BURIED = 0.3; // of a piece of ice stays below the floor
function createZones(pieces, flying) {
  /** Points of the shape in m, x to the left and z ahead: rows across the way the ice runs. out: the way it leans. */
  function points(shape, reach, wide) {
    const list = [];
    const add = (x, z, out) => {
      const big = rand() < 0.3;
      list.push({
        x: x + rand(-0.17, 0.17), z: z + rand(-0.17, 0.17), d: shape === "line" ? z : Math.hypot(x, z), out: out + rand(-0.5, 0.5), lean: rand(0.1, 0.6),
        name: big ? "ice-cluster" : "ice-blade", high: (big ? 0.95 : 1.3) * (0.5 + 0.65 * rand() ** 1.6), late: rand(0.07), tip: rand() < 0.13,
      });
    };
    if (shape === "line") {
      for (let z = 0.5; z < reach; z += 0.36) for (const side of [-0.75, 0, 0.75]) if (rand() < 0.8) add(side * wide, z, side * 0.9);
      return list;
    }
    const half = shape === "fan" ? wide : Math.PI;
    for (let r = 0.75; r < reach; r += 0.68) {
      const count = Math.max(3, Math.round((2 * half * r) / 0.8));
      const from = rand(6.28);
      for (let i = 0; i < count; i++) {
        const a = shape === "fan" ? lerp(-half, half, (i + 0.5) / count) : from + (i / count) * 6.283;
        add(Math.sin(a) * r, Math.cos(a) * r, a);
      }
    }
    return list;
  }
  const zones = Array.from({ length: ZONES }, () => ({ free: true, points: [] }));

  return {
    /**
     * shape: "ring", "line" (wide: half its width) or "fan" (wide: half its angle). turn: where a line or fan points.
     * loose: it does not belong to a blow that can be broken off, such as falling ice.
     * Returns the zone: set warn 0..1 while it is announced, then strike(speed, stays), or end(). stays: s the ice stands.
     */
    open({ shape = "ring", x, z, turn = 0, reach, wide = 1, loose = false }) {
      const zone = zones.find((o) => o.free) ?? zones[0];
      Object.assign(zone, { free: false, loose, x, z, turn, reach, wide, shape, age: -1, speed: 0, stays: 0, told: 0, closing: -1, points: points(shape, reach, wide) });
      zone.move = (px, pz, t = zone.turn) => Object.assign(zone, { x: px, z: pz, turn: t });
      zone.warn = (k) => (zone.told = clamp(k, 0, 1));
      zone.strike = (speed = 9, stays = 0.35) => Object.assign(zone, { age: 0, speed, stays });
      zone.end = () => !zone.free && zone.closing < 0 && (zone.closing = 0);
      return zone;
    },
    /** The blow that was announced does not come. */
    callOff() {
      for (const zone of zones) if (!zone.loose && zone.age < 0) zone.end?.();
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
        const before = zone.age;
        if (zone.age >= 0) zone.age += dt;
        const low = stays > 2 ? 0.45 : 1; // ice that is there to stay is flatter
        for (const p of zone.points) {
          const px = x + p.x * cos + p.z * sin;
          const pz = z - p.x * sin + p.z * cos;
          const due = p.d / speed + p.late;
          const high = p.high * low * (1.1 - 0.35 * (p.d / reach));
          let up; // 0 below the floor, 1 all the way out
          if (zone.age < due) {
            if (!p.tip) continue;
            up = 0.2 * smoothstep(told, 0.35, 0.95) * sinks;
          } else {
            const since = zone.age - due;
            up = (since < 0.07 ? since / 0.07 : 1 + 0.14 * Math.exp((0.07 - since) * 16)) * (1 - smoothstep(since, stays, stays + 0.55));
            if (before < due && rand() < 0.22) {
              flying.emit("frost-puff", px, 0.1, pz, rand(-0.6, 0.6), rand(0.4, 1.4), rand(-0.6, 0.6), rand(0.18, 0.34), rand(0.4, 0.8), { drag: 2.4, spin: 1.5, swell: true });
              flying.emit(SPARKS.ice[Math.floor(rand(3))], px, 0.3, pz, rand(-1.6, 1.6), rand(1.5, 4), rand(-1.6, 1.6), rand(0.05, 0.12), rand(0.6, 1.1), { fall: 10, drag: 0.6, spin: 11 });
            }
          }
          // It is pushed out in one piece, along the way it leans
          if (up > 0.01) {
            const deep = high * (BURIED + (1 - up) * (1 - BURIED));
            const slant = Math.sin(p.lean) * deep;
            pieces.put(p.name, px - Math.sin(turn + p.out) * slant, -deep * Math.cos(p.lean), pz - Math.cos(turn + p.out) * slant, high, { turn: turn + p.out, lean: p.lean, wide: p.name === "ice-blade" ? 1.25 : 1 });
          }
        }
        if (zone.age > reach / Math.max(speed, 1) + stays + 0.7) zone.free = true;
      }
    },
  };
}

// ---- Ice out of the floor and through the air: many copies of one crystal model
function crystals(scene, model, light, most, shine) {
  const mesh = bake(scene, model);
  mesh.material = twin(mesh.material, "crystals");
  mesh.material.emissiveColor = colour(shine);
  mesh.alwaysSelectAsActiveMesh = true;
  light.shadow.addShadowCaster(mesh);
  const places = new Float32Array(most * 16);
  mesh.thinInstanceSetBuffer("matrix", places, 16, false);
  let n = 0;
  return {
    mesh,
    /** One more in this picture. */
    put: () => n < most && matrix.copyToArray(places, 16 * n++),
    flush() {
      mesh.isVisible = n > 0;
      mesh.thinInstanceCount = n;
      if (n) mesh.thinInstancePartialBufferUpdate("matrix", n, 0);
      n = 0;
    },
  };
}

const matrix = new Matrix();
const turnQ = new Quaternion();
const at = new Vector3();
const size = new Vector3();

const SPIKES = 160;
function createSpikes(scene, model, light) {
  const crystal = crystals(scene, model, light, SPIKES, 0x0a4a66);
  const list = [];
  return {
    /** Breaks out of the floor after `wait` seconds and melts `stays` seconds later. */
    grow(x, z, high, { wait = 0, stays = 1.1, turn = rand(6.28), lean = rand(-0.2, 0.3) } = {}) {
      list.push({ x, z, high, turn, lean, wide: rand(0.8, 1.25), stays, age: -wait });
      if (list.length > SPIKES) list.shift();
    },
    clear: () => (list.length = 0),
    update(dt) {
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
        const w = s.high * s.wide;
        Quaternion.RotationYawPitchRollToRef(s.turn, s.lean, 0, turnQ);
        Matrix.ComposeToRef(size.set(w, s.high, w), turnQ, at.set(s.x, -0.05 - s.high * (1 - k), s.z), matrix); // pushed up from below
        crystal.put();
      }
      crystal.flush();
    },
  };
}

function createShards(scene, model, light) {
  const crystal = crystals(scene, model, light, 40, 0x0c5a7a);
  const middle = -crystal.mesh.getBoundingInfo().minimum.y - 0.5; // on the origin, the tip points down
  crystal.mesh.bakeTransformIntoVertices(Matrix.Translation(0, middle, 0));
  const list = [];
  const down = Vector3.Down();
  return {
    list,
    /** dir: the way its tip points. The owner moves and removes it. */
    add(shard) {
      list.push(Object.assign({ pos: new Vector3(), dir: Vector3.Down(), long: 0.7, grown: 0 }, shard));
      return list.at(-1);
    },
    remove: (shard) => list.splice(list.indexOf(shard), 1),
    clear: () => (list.length = 0),
    update(dt) {
      for (const s of list) {
        s.grown = Math.min(1, s.grown + dt * 4);
        const k = s.long * s.grown;
        Quaternion.FromUnitVectorsToRef(down, s.dir, turnQ);
        Matrix.ComposeToRef(size.setAll(k), turnQ, s.pos, matrix);
        crystal.put();
      }
      crystal.flush();
    },
  };
}

/** models: spike, icicle and those named in PIECES, loaded. sky: the light of the place, from createLight(). */
export function createEffects(scene, models, sky) {
  const pieces = createPieces(scene, models, sky);
  const flying = createFlying(pieces);
  const changes = createChanges(pieces, flying);
  const particles = createParticles(flying);
  const zones = createZones(pieces, flying);
  const spikes = createSpikes(scene, models.spike, sky);
  const shards = createShards(scene, models.icicle, sky);
  // One light for blows and changes of form. It stays in the scene, because adding a light compiles every shader again.
  const light = new PointLight("blow", Vector3.Zero(), scene);
  light.range = 9;
  let lit = 0;

  const fx = {
    pieces,
    changes,
    particles,
    zones,
    spikes,
    shards,
    flash(p, color, power = 12) {
      light.diffuse.copyFrom(color);
      light.position.set(p.x, p.y + 0.3 + pieces.floor(p.x, p.z), p.z);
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
    /** Fire or ice that comes off a blade while it swings. edge: { base, tip, on, color }, base and tip in the world. */
    trail(edge) {
      const last = (edge.last ??= { base: edge.base.clone(), tip: edge.tip.clone(), on: false });
      if (edge.on && last.on) {
        const n = Math.min(12, Math.ceil(Vector3.Distance(last.tip, edge.tip) / 0.11));
        for (let i = 0; i < n; i++) {
          const k = (i + rand()) / n;
          Vector3.LerpToRef(last.base, last.tip, 0.35 + 0.65 * Math.sqrt(rand()), at);
          Vector3.LerpToRef(edge.base, edge.tip, 0.35 + 0.65 * Math.sqrt(rand()), size);
          Vector3.LerpToRef(at, size, k, at);
          if (edge.color === ICE) flying.emit(i % 3 ? SPARKS.ice[i % 2] : "frost-puff", at.x, at.y, at.z, rand(-0.5, 0.5), rand(-0.2, 0.6), rand(-0.5, 0.5), i % 3 ? rand(0.07, 0.15) : rand(0.14, 0.24), rand(0.25, 0.5), { drag: 2, fall: i % 3 ? 3 : 0, swell: i % 3 === 0, fixed: true });
          else flying.emit("flame-small", at.x, at.y - 0.08, at.z, rand(-0.3, 0.3), rand(0.2, 0.9), rand(-0.3, 0.3), rand(0.17, 0.3), rand(0.2, 0.36), { drag: 2, spin: 2, swell: true, upright: true, fixed: true });
        }
      }
      last.base.copyFrom(edge.base);
      last.tip.copyFrom(edge.tip);
      last.on = edge.on;
    },
    /** Where her blade lands: a few tiny flames and embers and a breath of smoke. away: { x, z } from the enemy to her, length 1. power 0..1 */
    scorch(p, away, power = 1) {
      const from = Math.atan2(away.x, away.z);
      const fly = (name, speed, up, high, life, how) => {
        const a = from + rand(-1.2, 1.2);
        const v = rand(0.4, 1) * speed;
        flying.emit(name, p.x + rand(-0.06, 0.06), p.y + rand(-0.08, 0.08), p.z + rand(-0.06, 0.06), Math.sin(a) * v, rand(0.3, 1) * up, Math.cos(a) * v, rand(0.6, 1) * high, rand(0.6, 1) * life, how);
      };
      for (let i = 0; i < 1 + 3 * power; i++) fly("flame-small", 0.7, 0.9, 0.09, 0.35, { drag: 2.5, spin: 2, swell: true, upright: true });
      for (let i = 0; i < 2 + 7 * power; i++) fly(SPARKS.fire[i % 2], 2.6, 2.4, 0.035, 0.7, { fall: 7, drag: 1, spin: 12 });
      for (let i = 0; i < 1 + 2 * power; i++) fly("smoke", 0.35, 0.7, 0.15, 1.1, { drag: 1.2, spin: 0.8, swell: true });
    },
    /** Ice where she is hit: splinters that fly on past her, and snow. away: { x, z } from the enemy to her, length 1. */
    shatter(p, away) {
      const from = Math.atan2(away.x, away.z);
      for (let i = 0; i < 34; i++) {
        const a = i % 3 ? from + rand(-1.2, 1.2) : rand(6.28);
        const v = rand(1.2, 4.6);
        flying.emit(SPARKS.ice[i % 3], p.x, p.y + rand(-0.25, 0.3), p.z, Math.sin(a) * v, rand(0.3, 3.6), Math.cos(a) * v, i % 6 ? rand(0.07, 0.15) : rand(0.2, 0.3), rand(0.6, 1.3), { fall: 9, drag: 0.9, spin: 11 });
      }
      for (let i = 0; i < 9; i++) {
        const a = rand(6.28);
        flying.emit("frost-puff", p.x, p.y, p.z, Math.sin(a) * 1.7, rand(-0.3, 1), Math.cos(a) * 1.7, rand(0.16, 0.3), rand(0.35, 0.7), { drag: 2.8, spin: 1.5, swell: true });
      }
    },
    /** A flake that comes off something frozen and floats down. */
    drift(p) {
      flying.emit(SPARKS.ice[Math.floor(rand(3))], p.x, p.y, p.z, rand(-0.25, 0.25), rand(-0.1, 0.2), rand(-0.25, 0.25), rand(0.012, 0.028), rand(0.9, 1.6), { fall: 0.5, drag: 1, spin: 4, fixed: true });
    },
    /** Snow and splinters that come down before something bigger does. */
    trickle(x, y, z) {
      const puff = rand() < 0.4;
      flying.emit(puff ? "frost-puff" : SPARKS.ice[Math.floor(rand(3))], x + rand(-0.4, 0.4), y, z + rand(-0.4, 0.4), 0, puff ? -5 : -3, 0, puff ? rand(0.12, 0.22) : rand(0.05, 0.12), 1.3, puff ? { drag: 0.1, spin: 1, swell: true } : { fall: 9, drag: 0.1 });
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
