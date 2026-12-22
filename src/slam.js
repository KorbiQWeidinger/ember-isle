// The golem's ground slam: the frost warning on the ground, the wave that runs outwards,
// ice bursting out of the ground along its cracks, and the dust. One slam at a time.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { winter } from "./winter.js";

export const REACH = 4.6; // metres from the fist to where the wave dies
export const WAVE_SPEED = 8; // m/s
const RAYS = 8; // cracks along which the ice breaks out
const STEPS = 4; // shards along each of them
const PUFFS = 90;
const LINGER = 3.2; // s until the last crack has faded

const { clamp, smoothstep } = THREE.MathUtils;

function randomizer(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n + 7.1)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}`;

function createGround() {
  const uniforms = {
    warn: { value: 0 }, // 0 to 1 while he winds up
    front: { value: -1 }, // radius of the wave
    age: { value: 99 }, // s since the impact
    seed: { value: 0 },
    reach: { value: REACH },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).scale(REACH + 0.6, 1, REACH + 0.6),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float warn, front, age, seed, reach;
        varying vec2 vP;
        ${NOISE}
        // Distance to the nearest border between cells: these are the cracks.
        float cracks(vec2 p) {
          vec2 c = floor(p), f = fract(p), nearest = vec2(0.0), offset = vec2(0.0);
          float best = 9.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(x, y), r = g + h22(c + g + seed) - f;
            float d = dot(r, r);
            if (d < best) { best = d; nearest = r; offset = g; }
          }
          best = 9.0;
          for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
            vec2 g = offset + vec2(x, y), r = g + h22(c + g + seed) - f;
            if (dot(nearest - r, nearest - r) > 1e-4) best = min(best, dot(0.5 * (nearest + r), normalize(r - nearest)));
          }
          return best;
        }
        void main() {
          float d = length(vP);
          float n = vnoise(vP * 2.3 + seed) * 0.65 + vnoise(vP * 7.0 - seed) * 0.35;
          float edge = d + (n - 0.5) * 0.7 + (vnoise(vP * 3.7 + 11.0) - 0.5) * 0.5;
          vec4 c = vec4(0.0);
          if (warn > 0.0) {
            // Frost creeps outwards while the fist goes up, as far as the wave will reach.
            float fill = 1.0 - smoothstep(reach * warn - 0.5, reach * warn, edge);
            c = vec4(vec3(0.30, 0.66, 0.84), fill * (0.22 + 0.40 * smoothstep(0.40, 0.7, n)) * smoothstep(0.0, 0.3, warn));
            // hoarfrost along its ragged edge
            float rime = smoothstep(reach * warn - 0.55, reach * warn - 0.1, edge) * fill * smoothstep(0.3, 0.6, vnoise(vP * 11.0));
            c = mix(c, vec4(0.80, 0.94, 1.0, 0.95), rime * 1.6 * step(0.05, warn));
          }
          if (front >= 0.0) {
            float reached = 1.0 - smoothstep(front - 0.5, front + 0.1, edge);
            float away = 1.0 - smoothstep(reach * 0.55, reach, edge);
            float old = 1.0 - smoothstep(1.2, ${LINGER.toFixed(1)}, age + d * 0.15);
            // Wide cracks that split up into fine ones, jagged like broken earth.
            vec2 jag = vec2(vnoise(vP * 5.0 + 3.0), vnoise(vP * 5.0 + 41.0)) - 0.5;
            float k = cracks(vP * 0.85 + jag * 0.09);
            float fine = cracks(vP * 2.3 + jag * 0.12 + 17.0);
            float width = (0.012 + 0.034 * away) * (0.45 + 1.1 * vnoise(vP * 3.1 + 9.0)) * reached * away;
            float dark = 1.0 - smoothstep(width * 0.8, width * 1.6 + 0.008, k);
            dark = max(dark, 0.6 * (1.0 - smoothstep(0.012, 0.045, fine)) * smoothstep(0.42, 0.62, n) * reached * away);
            float core = 1.0 - smoothstep(0.0, width * 0.6 + 0.002, k);
            vec3 col = mix(vec3(0.07, 0.09, 0.12), vec3(0.26, 0.62, 0.82), core * 0.8 * (1.0 - smoothstep(0.3, 1.8, age)));
            float frost = reached * away * (0.25 + 0.55 * smoothstep(0.35, 0.8, n));
            c = vec4(mix(vec3(0.66, 0.78, 0.86), col, dark * step(0.001, width)), max(frost * 0.5, dark * reached * away) * old);
            // the wave itself
            float crest = smoothstep(front - 1.3, front - 0.2, edge) * (1.0 - smoothstep(front - 0.2, front + 0.35, edge)) * (0.35 + 0.65 * smoothstep(0.3, 0.6, vnoise(vP * 9.0)));
            crest *= 1.0 - smoothstep(reach - 0.4, reach + 0.4, front);
            c = mix(c, vec4(mix(vec3(0.20, 0.58, 0.80), vec3(0.85, 0.97, 1.0), crest), 1.0), crest * 0.65);
          }
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.renderOrder = 1;
  mesh.visible = false;
  return { mesh, uniforms };
}

// Soft lumps of dust and frost, as quads that face the camera.
function createPuffs() {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4); // x, y, z, size
  const look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3); // life 0 to 1, frost 0 to 1, seed
  for (const a of [place, look]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("place", place);
  geo.setAttribute("look", look);
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 place; attribute vec3 look;
        varying vec2 vUv; varying vec3 vLook; varying float vNear;
        void main() {
          vUv = position.xy; vLook = look;
          vec4 mv = viewMatrix * vec4(place.xyz, 1.0);
          vNear = smoothstep(0.6, 2.0, -mv.z);
          mv.xy += position.xy * place.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vLook; varying float vNear;
        ${NOISE}
        void main() {
          float n = vnoise(vUv * 1.7 + vLook.z * 37.0) * 0.6 + vnoise(vUv * 4.1 - vLook.z * 19.0) * 0.4;
          float a = smoothstep(0.0, 0.75, 1.0 - length(vUv) + (n - 0.5) * 0.7);
          a *= smoothstep(0.0, 0.1, vLook.x) * (1.0 - vLook.x) * (1.0 - vLook.x) * vNear;
          vec3 dust = mix(vec3(0.36, 0.33, 0.30), vec3(0.60, 0.56, 0.51), n);
          vec3 frost = mix(vec3(0.36, 0.68, 0.84), vec3(0.88, 0.97, 1.0), n);
          gl_FragColor = vec4(mix(dust, frost, vLook.y), a * 0.8);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  const pool = Array.from({ length: PUFFS }, () => ({ age: 1, life: 0 }));
  let next = 0;
  return {
    mesh,
    emit(x, y, z, vx, vy, vz, size, life, frost, seed) {
      Object.assign(pool[next], { x, y, z, vx, vy, vz, size, life, frost, seed, age: 0 });
      next = (next + 1) % PUFFS;
    },
    update(dt) {
      let n = 0;
      for (const p of pool) {
        if (p.age >= p.life) continue;
        p.age += dt;
        const drag = Math.exp(-dt * 2.6);
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const k = Math.min(1, p.age / p.life);
        place.setXYZW(n, p.x, p.y, p.z, p.size * (0.5 + 0.9 * Math.sqrt(k)));
        look.setXYZ(n++, k, p.frost, p.seed);
      }
      geo.instanceCount = n;
      mesh.visible = n > 0;
      if (n) place.needsUpdate = look.needsUpdate = true;
    },
  };
}

// The shards of ice: public/props/slam.glb (tools/world/README.md). Each stands on the origin, 1 m high.
let shards;
export function loadShards() {
  shards ??= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync("./props/slam.glb")
    .then(({ scene }) => {
      scene.updateMatrixWorld(true);
      return ["slam_spike_0", "slam_needles_0"].map((name) => {
        const mesh = scene.getObjectByName(name);
        // The single spike leans over to -x by itself; turned so that it leans towards +z.
        const base = new THREE.Matrix4().makeRotationY(name === "slam_spike_0" ? Math.PI / 2 : 0).multiply(mesh.matrixWorld);
        const material = mesh.material;
        material.roughness = 0.3;
        material.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vUp;")
            .replace("#include <project_vertex>", `#include <project_vertex>\nvUp = (instanceMatrix * vec4(transformed, 1.0)).y;`);
          shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vUp;").replace(
            "#include <emissivemap_fragment>",
            /* glsl */ `#include <emissivemap_fragment>
            // Rimed white where it broke out of the ground, clear and glowing from inside towards the point.
            float rime = 1.0 - smoothstep(0.02, 0.24, vUp);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.74, 0.84), rime * 0.7);
            float through = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
            totalEmissiveRadiance += (diffuseColor.rgb * 0.16 + vec3(0.06, 0.24, 0.40) * through * 0.7) * (1.0 - rime);`,
          );
        };
        return { geometry: mesh.geometry, material, base };
      });
    })
    .catch((err) => {
      shards = null;
      throw err;
    });
  return shards;
}

async function createSpikes() {
  const kinds = await loadShards();
  const group = new THREE.Group();
  group.visible = false;
  const count = RAYS * STEPS;
  const meshes = kinds.map(({ geometry, material }) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const list = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  return {
    mesh: group,
    // They stand along crooked cracks that run away from the fist, and lean the way the wave runs.
    scatter(x, z, rnd) {
      list.length = 0;
      const turn = rnd() * 6.28;
      for (let i = 0; i < count; i++) {
        const ray = i % RAYS;
        const step = Math.floor(i / RAYS);
        const r = 1.05 + step * 0.92 + rnd() * 0.5;
        const a = turn + (ray / RAYS) * 6.283 + (rnd() - 0.5) * 0.34 + Math.sin(step * 1.7 + ray * 2.1) * 0.13;
        const needles = rnd() < 0.45;
        const h = (needles ? 0.95 : 1.3) * (1 - 0.17 * step) * (0.6 + rnd() * 0.65);
        list.push({
          kind: needles ? 1 : 0, x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, r, h, w: h * (0.8 + rnd() * 0.35),
          turn: a + (rnd() - 0.5) * (needles ? 6.28 : 0.8), lean: (rnd() - 0.4) * 0.35, stays: rnd() * 0.35,
        });
      }
    },
    update(age) {
      let any = false;
      const n = [0, 0];
      for (const s of list) {
        const t = age - s.r / WAVE_SPEED;
        any ||= t <= 0;
        if (t <= 0) continue;
        const pop = t < 0.09 ? (t / 0.09) * 1.12 : 1 + 0.12 * Math.exp(-(t - 0.09) * 18);
        const k = pop * (1 - smoothstep(t, 0.85 + s.stays, 1.5 + s.stays));
        if (k <= 0) continue;
        any = true;
        const w = s.w * Math.min(k * 1.5, 1);
        m.compose(at.set(s.x, -0.03, s.z), q.setFromEuler(e.set(s.lean, s.turn, 0, "YXZ")), size.set(w, s.h * k, w));
        meshes[s.kind].setMatrixAt(n[s.kind]++, m.multiply(kinds[s.kind].base));
      }
      meshes.forEach((mesh, i) => {
        mesh.count = n[i];
        mesh.visible = n[i] > 0;
        mesh.instanceMatrix.needsUpdate = true;
      });
      group.visible = any;
    },
  };
}

/** An uneven splinter with sharp ends. */
function splinterGeometry() {
  const g = new THREE.OctahedronGeometry(1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    p.setXYZ(i, x * (x > 0 ? 0.75 : 0.45) + y * 0.2, y * (y > 0 ? 1.15 : 0.7), z * (z > 0 ? 0.4 : 0.6));
  }
  return g;
}

// Chips of ice and stone that fly off him, bounce once and vanish.
const CHIPS = 64;
function createChips() {
  const mesh = new THREE.InstancedMesh(
    splinterGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.35, flatShading: true }),
    CHIPS,
  );
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.visible = false;
  const list = Array.from({ length: CHIPS }, () => ({ life: 0 }));
  const ice = new THREE.Color(0x9fdcf2);
  const stone = new THREE.Color(0x55504a);
  for (let i = 0; i < CHIPS; i++) mesh.setColorAt(i, i % 5 < 3 ? ice : stone);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  let next = 0;
  return {
    mesh,
    throw(p, count, spread, rnd) {
      for (let i = 0; i < count; i++) {
        const a = rnd() * 6.283;
        const v = 1 + rnd() * 2.6;
        Object.assign(list[next], {
          x: p.x + (rnd() - 0.5) * spread, y: p.y + (rnd() - 0.3) * spread * 0.7, z: p.z + (rnd() - 0.5) * spread,
          vx: Math.sin(a) * v, vy: 1.2 + rnd() * 3, vz: Math.cos(a) * v,
          size: 0.025 + rnd() * rnd() * 0.13, spin: (rnd() - 0.5) * 20, turn: rnd() * 6, life: 0.9 + rnd() * 0.8,
        });
        next = (next + 1) % CHIPS;
      }
    },
    update(dt) {
      let any = false;
      list.forEach((c, i) => {
        c.life -= dt;
        if (c.life > 0) {
          any = true;
          c.vy -= 11 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          if (c.y < c.size * 0.4) {
            c.y = c.size * 0.4;
            c.vy *= -0.3;
            c.vx *= 0.5;
            c.vz *= 0.5;
            c.spin *= 0.4;
          }
          c.turn += c.spin * dt;
        }
        const k = c.life > 0 ? c.size * Math.min(1, c.life * 4) : 0;
        m.compose(at.set(c.x ?? 0, c.y ?? 0, c.z ?? 0), q.setFromEuler(e.set(c.turn ?? 0, i, (c.turn ?? 0) * 0.7)), size.set(k, k * 1.7, k * 0.8));
        mesh.setMatrixAt(i, m);
      });
      mesh.visible = any;
      if (any) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export async function createSlam(scene) {
  const rnd = randomizer(11);
  const ground = createGround();
  const puffs = createPuffs();
  const spikes = await createSpikes();
  const chips = createChips();
  scene.add(ground.mesh, puffs.mesh, spikes.mesh, chips.mesh);
  const u = ground.uniforms;
  const centre = new THREE.Vector3();
  let age = Infinity;

  /** frost: the share of the lumps that is frost instead of earth; over snow all of them are. */
  function dust(x, z, count, spread, size, frost) {
    if (winter.frost > 0 && winter.thaw < 0) frost = 1;
    for (let i = 0; i < count; i++) {
      const a = rnd() * 6.283;
      const v = spread * (0.5 + rnd());
      puffs.emit(x + Math.sin(a) * 0.25, 0.12 + rnd() * 0.12, z + Math.cos(a) * 0.25, Math.sin(a) * v, 0.3 + rnd() * 0.9, Math.cos(a) * v, size * (0.6 + rnd() * 0.8), 0.7 + rnd() * 0.8, rnd() < frost ? 1 : 0, rnd());
    }
  }

  return {
    centre,
    /** Radius of the wave while it runs, otherwise null. */
    get front() {
      const r = age * WAVE_SPEED;
      return r <= REACH ? r : null;
    },
    /** Shows where the next slam will land; k goes from 0 to 1, 0 hides it. */
    warn(k, x, z) {
      u.warn.value = k;
      if (k <= 0) return;
      centre.set(x, 0, z);
      u.front.value = -1;
      age = Infinity;
    },
    strike(x, z) {
      centre.set(x, 0, z);
      age = 0;
      u.warn.value = 0;
      u.seed.value = Math.floor(rnd() * 90);
      spikes.scatter(x, z, rnd);
      dust(x, z, 26, 4.2, 0.55, 0.75);
    },
    /** A little dust under a heavy step. */
    step(x, z) {
      dust(x, z, 4, 0.9, 0.22, 0);
    },
    /** Ice and stone breaking off at a point. */
    shatter(p, count, spread) {
      chips.throw(p, count, spread, rnd);
      dust(p.x, p.z, Math.ceil(count / 5), spread, 0.2 + spread * 0.25, 0.7);
    },
    /** Cold mist drifting off him. */
    mist(p) {
      puffs.emit(p.x + (rnd() - 0.5) * 0.3, p.y, p.z + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 0.45 + rnd() * 0.4, (rnd() - 0.5) * 0.3, 0.16 + rnd() * 0.14, 1.1 + rnd() * 0.7, 1, rnd());
    },
    update(dt) {
      if (age < LINGER) {
        age += dt;
        u.age.value = age;
        u.front.value = Math.min(age * WAVE_SPEED, REACH + 0.5);
        spikes.update(age);
      } else {
        u.front.value = -1;
        spikes.mesh.visible = false;
      }
      ground.mesh.visible = u.warn.value > 0 || u.front.value >= 0;
      ground.mesh.position.set(centre.x, 0.012, centre.z);
      puffs.update(dt);
      chips.update(dt);
    },
  };
}
