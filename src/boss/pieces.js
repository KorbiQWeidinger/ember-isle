// Fire and ice as things: every flame, ember, shard and lump of snow dust is a 3D model, drawn many times at once.
// Whoever wants to show one says so again in every frame with put(); emit() lets one fly by itself.
import { Color3, Matrix, Mesh, Quaternion, Vector3, VertexData } from "../core/babylon.js";
import { between, clamp, colour, lerp, smoothstep } from "../core/numbers.js";
import { shade, twin, uniform } from "../core/shade.js";

const rand = (a = 1, b) => (b === undefined ? between(0, a) : between(a, b));

/** name -> how many at most, and what stands in while the file is missing. */
const KINDS = {
  "flame-tall": { most: 40, fire: true },
  "flame-curl": { most: 60, fire: true },
  "flame-small": { most: 260, fire: true },
  "ember-crystal": { most: 60, fire: true, still: true },
  "ember-shard-a": { most: 300, fire: true, still: true },
  "ember-shard-b": { most: 300, fire: true, still: true },
  "ice-shell": { most: 40 },
  "ice-blade": { most: 700 },
  "ice-cluster": { most: 200 },
  "ice-shard-a": { most: 300 },
  "ice-shard-b": { most: 300 },
  "ice-shard-c": { most: 300 },
  "frost-puff": { most: 200, puff: true },
  smoke: { most: 60, puff: true, as: "frost-puff" },
};
export const PIECES = Object.keys(KINDS).filter((name) => !KINDS[name].as);

/** One mesh with everything baked in: 1 m high (or long, whichever way it lies), its origin where the model has it. */
export function bake(scene, { meshes: [source] }, long = false) {
  const data = VertexData.ExtractFromMesh(source, true, true);
  data.transform(source.computeWorldMatrix(true));
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  data.positions.forEach((v, i) => ((low[i % 3] = Math.min(low[i % 3], v)), (high[i % 3] = Math.max(high[i % 3], v))));
  const [x, y, z] = high.map((v, i) => v - low[i]);
  const one = 1 / (long ? Math.max(x, y, z) : y);
  data.positions = data.positions.map((v) => v * one);
  const mesh = new Mesh(source.name, scene);
  data.applyToMesh(mesh);
  mesh.material = source.material;
  return mesh;
}

export function createPieces(scene, models, light) {
  const time = uniform(0);
  const sets = {};
  for (const [name, { most, fire, still, puff, as }] of Object.entries(KINDS)) {
    const mesh = bake(scene, models[as ?? name], name.includes("shard"));
    const material = (mesh.material = twin(mesh.material, name));
    if (fire && !still) {
      // A flame is its own light. The lamp of a fire bowl stands in the middle of its flames and would burn their tips white
      Object.assign(material, { unlit: true, emissiveTexture: null, albedoColor: new Color3(1.4, 1.4, 1.4) });
      shade(material, "flame", {
        uniforms: { pieceTime: time },
        vertex: {
          position: /* glsl */ `{
            float seed = world3.x * 3.0 + world3.z * 5.0;
            float lick = position.y * position.y;
            positionUpdated.x += (sin(pieceTime * 9.0 + position.y * 5.0 + seed) + 0.5 * sin(pieceTime * 17.0 + position.y * 9.0 + seed)) * 0.075 * lick;
            positionUpdated.z += sin(pieceTime * 11.0 + position.y * 6.0 + seed * 1.7) * 0.07 * lick;
            positionUpdated.y *= 1.0 + 0.12 * sin(pieceTime * 13.0 + seed * 2.3);
          }`,
        },
      });
    } else if (fire) {
      // Embers: the colours of their picture, brighter than anything the evening lights
      material.emissiveTexture ??= material.albedoTexture;
      material.emissiveColor = new Color3(0.9, 0.9, 0.9);
      material.albedoColor.scaleInPlace?.(0.8);
    } else if (name === "smoke") material.albedoColor = colour(0x57504e);
    else if (puff) material.emissiveColor = colour(0x9fc4e0, 0.3); // stays the white of snow in violet light
    else if (!material.emissiveTexture) material.emissiveColor = colour(0x0c4a66);
    if (!fire && !puff) light.shadow.addShadowCaster(mesh);
    mesh.alwaysSelectAsActiveMesh = true;
    const places = new Float32Array(most * 16);
    mesh.thinInstanceSetBuffer("matrix", places, 16, false);
    mesh.thinInstanceCount = 0;
    mesh.isVisible = false;
    sets[name] = { mesh, most, places, n: 0 };
  }

  const [matrix, at, size, turned] = [new Matrix(), new Vector3(), new Vector3(), new Quaternion()];

  const pieces = {
    /** How high the ground is there. y is counted from it, see docs/town.md, "Heights". */
    floor: () => 0,
    /** Shows one in this frame. turn: round its own height, lean: then forwards, roll: to its side. wide: how much broader than high. fixed: y is not counted from the ground. */
    put(name, x, y, z, high, { turn = 0, lean = 0, roll = 0, wide = 1, fixed = false } = {}) {
      const set = sets[name];
      if (set.n >= set.most || high <= 0.002) return;
      Quaternion.RotationYawPitchRollToRef(turn, lean, roll, turned);
      Matrix.ComposeToRef(size.set(high * wide, high, high * wide), turned, at.set(x, fixed ? y : y + pieces.floor(x, z), z), matrix);
      matrix.copyToArray(set.places, 16 * set.n++);
    },
    /** Everything that was put since the last time goes on the screen. */
    flush(dt) {
      time.value += dt;
      for (const set of Object.values(sets)) {
        set.mesh.isVisible = set.n > 0;
        set.mesh.thinInstanceCount = set.n;
        if (set.n) set.mesh.thinInstancePartialBufferUpdate("matrix", set.n, 0);
        set.n = 0;
      }
    },
  };
  return pieces;
}

// ---- Pieces that fly by themselves
const FLYING = 700;
export function createFlying(pieces) {
  const pool = Array.from({ length: FLYING }, () => ({ age: 1, life: 0 }));
  let next = 0;
  return {
    /** size: its height in m. fall: m/s². spin: how fast it tumbles. swell: grows before it shrinks. rises: stays upright. */
    emit(name, x, y, z, vx, vy, vz, size, life, { fall = 0, drag = 1.6, spin = 6, swell = false, upright = false, fixed = false } = {}) {
      const p = pool[next];
      next = (next + 1) % FLYING;
      const ground = pieces.floor(x, z); // the one it started from
      Object.assign(p, { name, ground, x, y: fixed ? y - ground : y, z, vx, vy, vz, size, life, fall, drag, swell, upright, age: 0, a: rand(6.28), b: upright ? 0 : rand(6.28), sa: rand(-spin, spin), sb: upright ? 0 : rand(-spin, spin) });
    },
    clear: () => pool.forEach((p) => (p.age = p.life = 1)),
    update(dt) {
      for (const p of pool) {
        if (p.age >= p.life) continue;
        p.age += dt;
        const k = clamp(p.age / p.life, 0, 1);
        const drag = Math.exp(-dt * p.drag);
        p.vx *= drag;
        p.vy = p.vy * drag - p.fall * dt;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const floor = p.swell ? p.size * 0.25 : p.size * 0.2;
        if (p.fall && p.y < floor && p.vy < 0) {
          // It bounces once or twice and lies still
          p.vy *= -0.35;
          p.vx *= 0.6;
          p.vz *= 0.6;
          p.sa *= 0.5;
          p.sb *= 0.5;
        }
        p.a += p.sa * dt;
        p.b += p.sb * dt;
        const high = p.size * (p.swell ? Math.min(1, 0.35 + 2.2 * k) * (1 - smoothstep(k, 0.45, 1)) : Math.min(1, k * 12) * (1 - smoothstep(k, 0.6, 1)));
        pieces.put(p.name, p.x, p.ground + Math.max(p.y, floor * 0.5), p.z, high, { turn: p.a, lean: p.b, fixed: true });
      }
    },
  };
}

// ---- Changes of form
/** Flames that whirl up around a body and close over it, then embers fly apart. high and wide may change to `to` on the way. */
function* whirl(pieces, flying, at, { high, wide, to = { high, wide }, seconds = 0.6 }, tick) {
  const flames = 24;
  const from = rand(6.28);
  let burst = false;
  for (let t = 0; t < seconds; t += yield) {
    const k = t / seconds;
    const h = lerp(high, to.high, smoothstep(k, 0, 1));
    const w = lerp(wide, to.wide, smoothstep(k, 0, 1));
    const up = Math.min(1, k * 5) * (1 - smoothstep(k, 0.62, 1)); // how strongly it burns
    const y = Math.max(at.y, 0);
    // A rising spiral, two and a half times around
    for (let i = 0; i < flames; i++) {
      const level = i / flames;
      const a = from + level * 15.7 + t * 10;
      const r = w * lerp(1.15, 0.75, level) * (0.92 + 0.08 * Math.sin(t * 11 + i));
      const lick = up * (0.85 + 0.2 * Math.sin(t * 15 + i * 2.1));
      const [name, size] = [["flame-tall", 0.42], ["flame-curl", 0.36], ["flame-small", 0.3]][i % 3];
      pieces.put(name, at.x + Math.sin(a) * r, y + level * h * 0.95 - 0.05, at.z + Math.cos(a) * r, h * size * lick, { turn: a + (name === "flame-curl" ? 0 : t * 3), roll: name === "flame-curl" ? 0.15 : 0 });
    }
    // For a moment they close over the body
    const over = smoothstep(k, 0.12, 0.28) * (1 - smoothstep(k, 0.42, 0.62));
    for (let i = 0; i < 8; i++) {
      const a = from - i * 0.785 - t * 5;
      const r = w * (i % 2 ? 0.55 : 0.3);
      pieces.put("flame-tall", at.x + Math.sin(a) * r, y - 0.05, at.z + Math.cos(a) * r, h * (i % 2 ? 0.95 : 1.25) * (1 + 0.12 * Math.sin(i * 5 + t * 14)) * over, { turn: a * 2, wide: 0.85 });
    }
    for (let i = 0; i < 9; i++) {
      const a = from + (i / 9) * 6.283 + t * 13;
      const r = w * (1.15 + 0.5 * k);
      pieces.put("ember-crystal", at.x + Math.sin(a) * r, y + h * ((i * 0.37 + t * 1.6) % 1), at.z + Math.cos(a) * r, 0.11 * h * up, { turn: a * 3, lean: t * 8 + i });
    }
    if (!burst && k > 0.55) {
      burst = true;
      for (let i = 0; i < 36; i++) {
        const a = rand(6.28);
        const v = rand(1.2, 3.6) * Math.sqrt(h);
        flying.emit(i % 4 ? (i % 2 ? "ember-shard-a" : "ember-shard-b") : "flame-small", at.x + Math.sin(a) * w * 0.6, y + rand(0.2, 1) * h, at.z + Math.cos(a) * w * 0.6, Math.sin(a) * v, rand(0.5, 3), Math.cos(a) * v, rand(0.05, 0.11) * h, rand(0.5, 1.1), { fall: i % 4 ? 6 : -1, drag: 1.2, spin: 12 });
      }
    }
    tick?.(k);
  }
}

/** Ice that closes around a body like a bud, grows with it and breaks open. */
function* cocoon(pieces, flying, at, { high, wide, to = { high, wide }, close = 0.45, seconds = 1.4 }) {
  const plates = [];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 8; i++) plates.push({ row, a: ((i + row * 0.5) / 8) * 6.283, late: rand(0.35) });
  const blades = Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * 6.283 + rand(-0.15, 0.15), long: rand(0.55, 1), late: rand(0.3) }));
  let h = high;
  let w = wide;
  const plate = ({ row, a }, r, size) => {
    const level = [-0.02, 0.33, 0.66][row] * h;
    pieces.put("ice-shell", at.x + Math.sin(a) * r, at.y + level + size * 0.5, at.z + Math.cos(a) * r, size, { turn: a, lean: [0.16, 0, -0.42][row] });
  };
  for (let t = 0; t < seconds; t += yield) {
    const grown = smoothstep(t, close, seconds - 0.1);
    h = lerp(high, to.high, grown);
    w = lerp(wide, to.wide, grown);
    // Snow dust around its foot
    if (Math.random() < 0.5) flying.emit("frost-puff", at.x + rand(-w, w), at.y, at.z + rand(-w, w), rand(-0.5, 0.5), rand(-0.6, 0), rand(-0.5, 0.5), 0.14 * h, 0.7, { swell: true, spin: 1 });
    const shiver = smoothstep(t, seconds - 0.35, seconds) * 0.03 * w;
    const round = t * lerp(4, 0.4, smoothstep(t, 0, close));
    for (const p of plates) {
      const k = smoothstep(t / close, p.late, p.late + 0.65);
      plate({ row: p.row, a: p.a + round }, w * lerp(3.2, [0.92, 1, 0.72][p.row], k) + rand(-shiver, shiver), Math.max(h * 0.46, w * 0.95) * Math.min(1, k * 1.6));
    }
    for (const b of blades) {
      const k = smoothstep(t / close, b.late + 0.2, b.late + 0.8);
      const a = b.a + round;
      pieces.put("ice-blade", at.x + Math.sin(a) * w * 0.85, at.y - 0.05 * h, at.z + Math.cos(a) * w * 0.85, h * 0.75 * b.long * k, { turn: a, lean: 0.5, wide: 0.8 });
    }
  }
  // It breaks open
  for (let i = 0; i < 70; i++) {
    const a = rand(6.28);
    const v = rand(2, 6) * Math.sqrt(w);
    flying.emit(["ice-shard-a", "ice-shard-b", "ice-shard-c"][i % 3], at.x + Math.sin(a) * w * 0.8, at.y + rand(h), at.z + Math.cos(a) * w * 0.8, Math.sin(a) * v, rand(-0.5, 4), Math.cos(a) * v, rand(0.07, 0.17) * h, rand(0.8, 1.7), { fall: 9, drag: 0.6, spin: 9 });
  }
  for (const p of plates) {
    const a = p.a + rand(0.4);
    const v = rand(3, 5.5) * Math.sqrt(w);
    flying.emit("ice-shell", at.x + Math.sin(a) * w, at.y + (0.15 + p.row * 0.33) * h, at.z + Math.cos(a) * w, Math.sin(a) * v, rand(1, 4), Math.cos(a) * v, h * 0.34, rand(0.7, 1.2), { fall: 9, drag: 0.5, spin: 7 });
  }
}

export function createChanges(pieces, flying) {
  const running = [];
  const run = (routine) => {
    routine.next();
    running.push(routine);
  };
  return {
    /** at: a vector that may move on. */
    whirl: (at, how) => run(whirl(pieces, flying, at, how)),
    cocoon: (at, how) => run(cocoon(pieces, flying, at, how)),
    clear: () => (running.length = 0),
    update(dt) {
      for (let i = running.length - 1; i >= 0; i--) if (running[i].next(dt).done) running.splice(i, 1);
    },
  };
}
