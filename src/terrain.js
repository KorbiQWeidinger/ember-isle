// The ground of the first chapter: autumn grass, the trodden path, tufts and fallen leaves.
// Ground textures are built by tools/terrain/ (branch claude/project-thread-pwsmoq). 1 unit = 1 metre.
//
//   groundHeight(x, z)            height of the ground there: 0 wherever she can walk, hills outside
//   isOpenGround(x, z, clearance) true where something with that radius fits: off the path, clear of everything placed
//   edgeDistance(x, z)            metres to the edge of the walkable ground, negative outside
import * as THREE from "three";
import { CLEARING, COTTAGE as HOUSE, EDGE, HUB as CENTRE, PATHS, SHRINE } from "./layout.js";
import { PROPS } from "./props.js";
import { wintry } from "./winter.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;

const PATH_WIDTH = 0.85; // half
const COTTAGE = { ...HOUSE, hx: 4.1, z0: -2.6, z1: 5.3 };
// Everything else in the props list: grass and stones keep off it, and the ground is shaded around it.
const STANDING = PROPS.filter((p) => p.url && !p.url.includes("cottage")).map(({ position, scale = 1, colliders = [] }) => ({
  x: position[0],
  z: position[2],
  r: scale * Math.max(0.3, ...colliders.map((c) => Math.hypot(c.x, c.z) + (c.type === "box" ? Math.hypot(c.hx, c.hz) : c.r))),
}));

const STEPS = 720;
const EDGE_TABLE = (() => {
  const p = EDGE.map(([x, z]) => [Math.atan2(z - CENTRE.z, x - CENTRE.x), Math.hypot(x - CENTRE.x, z - CENTRE.z)]);
  p.sort((a, b) => a[0] - b[0]);
  const at = (i) => {
    const turns = Math.floor(i / p.length);
    const [a, r] = p[i - turns * p.length];
    return [a + turns * Math.PI * 2, r];
  };
  const slope = (i) => (at(i + 1)[1] - at(i - 1)[1]) / (at(i + 1)[0] - at(i - 1)[0]);
  const table = new Float32Array(STEPS);
  for (let s = 0; s < STEPS; s++) {
    const a = -Math.PI + (s / STEPS) * Math.PI * 2;
    let i = p.findIndex((q) => q[0] > a) - 1;
    if (i === -2) i = p.length - 1;
    const [a0, r0] = at(i);
    const [a1, r1] = at(i + 1);
    const h = a1 - a0;
    const t = (a - a0) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    table[s] = r0 * (2 * t3 - 3 * t2 + 1) + slope(i) * h * (t3 - 2 * t2 + t) + r1 * (3 * t2 - 2 * t3) + slope(i + 1) * h * (t3 - t2);
  }
  return table;
})();

function edgeRadius(a) {
  const f = ((a + Math.PI) / (Math.PI * 2)) * STEPS;
  const i = Math.floor(f);
  return lerp(EDGE_TABLE[((i % STEPS) + STEPS) % STEPS], EDGE_TABLE[(((i + 1) % STEPS) + STEPS) % STEPS], f - i);
}

function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
/** Smooth noise, -1..1. */
function noise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix, 0, 1);
  const fy = smoothstep(y - iy, 0, 1);
  return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), fx), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx), fy) * 2 - 1;
}

function polar(x, z) {
  const a = Math.atan2(z - CENTRE.z, x - CENTRE.x);
  return { a, r: Math.hypot(x - CENTRE.x, z - CENTRE.z), edge: edgeRadius(a) };
}

export function edgeDistance(x, z) {
  const { r, edge } = polar(x, z);
  return edge - r;
}

export function groundHeight(x, z) {
  const out = -edgeDistance(x, z);
  if (out <= 0) return 0;
  const hills = 1.5 + 1.6 * noise(x * 0.075 + 3, z * 0.075) + 0.5 * noise(x * 0.21, z * 0.21 + 8);
  // Low where she looks north to the ice.
  const view = smoothstep(z, -62, -50) * 0.75 + 0.25;
  return smoothstep(out, 0, 13) * hills * view + smoothstep(out, 0, 5) * 0.35;
}

function pathDistance(x, z) {
  let best = Infinity;
  for (const line of PATHS) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1];
      const dx = line[i][0] - ax;
      const dz = line[i][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return best - PATH_WIDTH;
}

function cottageDistance(x, z) {
  const cos = Math.cos(COTTAGE.turn);
  const sin = Math.sin(COTTAGE.turn);
  const lx = (x - COTTAGE.x) * cos - (z - COTTAGE.z) * sin;
  const lz = (x - COTTAGE.x) * sin + (z - COTTAGE.z) * cos;
  const dx = Math.max(Math.abs(lx) - COTTAGE.hx, 0);
  // The porch only reaches out in the middle.
  const front = Math.abs(lx) < 1.9 ? COTTAGE.z1 : 3.2;
  return Math.hypot(dx, Math.max(COTTAGE.z0 - lz, lz - front, 0));
}

export function isOpenGround(x, z, clearance = 0.5) {
  return (
    pathDistance(x, z) > clearance &&
    cottageDistance(x, z) > 0.4 + clearance &&
    Math.hypot(x - SHRINE.x, z - SHRINE.z) > 2.2 + clearance &&
    STANDING.every((p) => Math.hypot(x - p.x, z - p.z) > p.r + clearance)
  );
}

/** Keeps the player on the island. */
function keepInside(position, radius) {
  const { a, r, edge } = polar(position.x, position.z);
  const limit = edge - 0.4 - radius;
  if (r <= limit) return;
  position.x = CENTRE.x + Math.cos(a) * limit;
  position.z = CENTRE.z + Math.sin(a) * limit;
}

/** How far the camera may back away from `from` towards `to` before it is among the trees: 1 = all the way. */
function clearView(from, to) {
  for (let t = 0.3; t <= 1.001; t += 0.1) {
    if (edgeDistance(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t) < -0.5) return t - 0.1;
  }
  return 1;
}

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const MASK = { x: -65, z: -100, size: 130, pixels: 448 };

/** Low-resolution map of the island: R = dirt, G = colour drift of the grass, B = shade. */
function groundMask() {
  const n = MASK.pixels;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = MASK.x + ((i + 0.5) / n) * MASK.size;
      const z = MASK.z + ((j + 0.5) / n) * MASK.size;
      const inside = edgeDistance(x, z);
      const ragged = 0.55 * noise(x * 0.8, z * 0.8) + 0.3 * noise(x * 2.1 + 9, z * 2.1);
      const house = cottageDistance(x, z);
      const shrine = Math.hypot(x - SHRINE.x, z - SHRINE.z);
      let dirt = 0.5 - (pathDistance(x, z) + ragged) * 0.7;
      dirt = Math.max(dirt, 0.75 - house * 0.8 + ragged * 0.5);
      dirt = Math.max(dirt, 0.95 - shrine * 0.17 + ragged * 0.35); // trodden ground around the crystal
      dirt = Math.max(dirt, (noise(x * 0.33 + 40, z * 0.33) - 0.62) * 2 + ragged * 0.3); // bare patches
      dirt = Math.max(dirt, smoothstep(-inside, -0.5, 4) * (0.4 + ragged * 0.6)); // forest floor
      const drift = 0.5 + 0.42 * noise(x * 0.27 + 5, z * 0.27) + 0.3 * noise(x * 0.75, z * 0.75 + 20);
      let shade = 1 - 0.5 * (1 - smoothstep(house, 0, 0.9));
      shade *= 1 - 0.35 * smoothstep(-inside, 0, 5);
      for (const p of STANDING) shade *= 0.55 + 0.45 * smoothstep(Math.hypot(x - p.x, z - p.z), p.r * 0.6, p.r + 0.35);
      const k = (j * n + i) * 4;
      data[k] = clamp(dirt, 0, 1) * 255;
      data[k + 1] = clamp(drift, 0, 1) * 255;
      data[k + 2] = shade * 255;
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function groundMaterial(grass, dirt, normals, mask) {
  const m = new THREE.MeshStandardMaterial({ map: grass, roughness: 1 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uDirt: { value: dirt }, uNormals: { value: normals }, uMask: { value: mask } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz;"); // the mesh stands at the origin
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vGround;
        uniform sampler2D uDirt, uNormals, uMask;
        float gDirt;`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec3 area = texture2D(uMask, (vGround - vec2(${MASK.x.toFixed(1)}, ${MASK.z.toFixed(1)})) / ${MASK.size.toFixed(1)}).rgb;
        vec3 grass = texture2D(map, vMapUv).rgb;
        vec3 dirt = texture2D(uDirt, vMapUv).rgb;
        // Drifts of green, ochre and rust, larger than the texture, so it never looks tiled.
        vec3 tint = mix(vec3(0.62, 0.95, 0.62), vec3(0.98, 1.0, 0.66), smoothstep(0.12, 0.45, area.g));
        tint = mix(tint, vec3(1.04, 0.76, 0.48), smoothstep(0.62, 1.0, area.g));
        grass *= tint;
        grass = mix(vec3(dot(grass, vec3(0.3, 0.6, 0.1))), grass, 0.66);
        // Blades stand over the dirt: bright tips win at the border, dark gaps lose.
        gDirt = smoothstep(0.40, 0.60, area.r + (0.10 - dot(grass, vec3(0.4, 0.5, 0.1))) * 1.5);
        diffuseColor.rgb = mix(grass * 1.18, dirt * 1.2, gDirt) * area.b;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        vec4 bumps = texture2D(uNormals, vMapUv) * 2.0 - 1.0;
        vec2 bump = mix(bumps.xy, bumps.zw * 1.3, gDirt);
        // The ground is nearly level: texture x is world x, texture y is world -z.
        normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, -bump.y, 0.0)).xyz);`,
      );
  };
  wintry(m);
  return m;
}

function groundGeometry() {
  const AROUND = 160;
  const OUT = [0.4, 1.5, 3, 5, 7.5, 10.5, 14, 19, 26, 36, 52]; // m beyond the edge
  const INSIDE = 8;
  const position = [];
  const index = [];
  const w = INSIDE + 1 + OUT.length;
  for (let s = 0; s <= AROUND; s++) {
    const a = -Math.PI + (s / AROUND) * Math.PI * 2;
    const edge = edgeRadius(a);
    const put = (r) => {
      const x = CENTRE.x + Math.cos(a) * r;
      const z = CENTRE.z + Math.sin(a) * r;
      position.push(x, groundHeight(x, z), z);
    };
    for (let k = 0; k <= INSIDE; k++) put((edge * k) / INSIDE);
    for (const out of OUT) put(edge + out);
  }
  for (let s = 0; s < AROUND; s++) {
    for (let k = 0; k < w - 1; k++) {
      const p = s * w + k;
      index.push(p, p + w + 1, p + 1);
      if (k > 0) index.push(p, p + w, p + w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  const uv = [];
  for (let i = 0; i < position.length; i += 3) uv.push(position[i] / 2, -position[i + 2] / 2);
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  // First and last column are the same place; the walkable part is lit as level ground.
  for (let k = 0; k < w; k++) n.setXYZ(AROUND * w + k, n.getX(k), n.getY(k), n.getZ(k));
  for (let s = 0; s <= AROUND; s++) for (let k = 0; k <= INSIDE; k++) n.setXYZ(s * w + k, 0, 1, 0);
  return g;
}

// --- grass, leaves and stones --------------------------------------------------------

/** One tuft of curved blades, about 0.4 m high; colour runs from dark roots to pale tips. */
function tuftGeometry() {
  const rnd = random(5);
  const position = [];
  const color = [];
  const index = [];
  const root = [0.34, 0.27, 0.2];
  const middle = [0.85, 0.8, 0.7];
  const tip = [1.35, 1.3, 1.1];
  for (let b = 0; b < 11; b++) {
    const a = b * 2.4 + rnd();
    const out = 0.01 + 0.1 * Math.sqrt(rnd());
    const high = 0.12 + 0.3 * rnd() ** 1.5;
    const lean = 0.05 + 0.2 * rnd();
    const w = 0.005 + 0.005 * rnd();
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const p = position.length / 3;
    const put = (d, y, side, c) => {
      position.push(dx * d - dz * side, y, dz * d + dx * side);
      color.push(...c);
    };
    put(out, -0.03, -w, root);
    put(out, -0.03, w, root);
    put(out + lean * 0.35, high * 0.62, -w * 0.8, middle);
    put(out + lean * 0.35, high * 0.62, w * 0.8, middle);
    put(out + lean, high, 0, tip);
    index.push(p, p + 1, p + 2, p + 1, p + 3, p + 2, p + 2, p + 3, p + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  // Lit like the ground it grows from.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

/** Both sides of a blade are lit alike. */
function lightBothSides(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <normal_fragment_begin>",
    "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;",
  );
}

function tuftMaterial(time) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        vec2 spot = instanceMatrix[3].xz;
        float far = 1.0 - smoothstep(${(TUFT_RANGE * 0.7).toFixed(1)}, ${TUFT_RANGE.toFixed(1)}, distance(spot, cameraPosition.xz));
        transformed *= far;
        float gust = sin(uTime * 1.3 + spot.x * 0.5 + spot.y * 0.3) + 0.5 * sin(uTime * 3.1 + spot.x * 1.7);
        transformed.x += gust * 0.09 * position.y * position.y / 0.4;`,
      )
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);");
    lightBothSides(shader);
  };
  wintry(m, { settle: 0.75 });
  return m;
}

/** A curled maple leaf, about 0.12 m, lying flat. */
function leafGeometry() {
  const shape = [[0, 1], [0.3, 0.42], [0.62, 0.78], [0.95, 0.4], [1.45, 0.72], [1.95, 0.28], [2.6, 0.34], [Math.PI, 0.16]];
  const rim = [...shape, ...shape.slice(1, -1).reverse().map(([a, r]) => [-a, r])];
  const position = [0, 0.012, 0];
  const index = [];
  rim.forEach(([a, r], i) => {
    position.push(Math.sin(a) * r * 0.075, 0.012 + 0.022 * r * r + 0.01 * Math.sin(a * 2), Math.cos(a) * r * 0.075);
    index.push(0, 1 + i, 1 + ((i + 1) % rim.length));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const TUFT_RANGE = 17;

/** Copies of one shape, grouped by area so that only the areas in view are drawn. */
function scatter(parent, geometry, material, items, range) {
  const areas = new Map();
  for (const it of items) {
    const k = `${Math.floor(it.x / 9)},${Math.floor(it.z / 9)}`;
    if (!areas.has(k)) areas.set(k, []);
    areas.get(k).push(it);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  return [...areas.values()].map((list) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((it, i) => {
      q.setFromEuler(e.set(it.tilt ?? 0, it.turn, 0, "YXZ"));
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.s, it.s, it.s)));
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return { mesh, range };
  });
}

function spread() {
  const rnd = random(2024);
  const pick = (list) => new THREE.Color(list[Math.floor(rnd() * list.length)]).multiplyScalar(0.85 + rnd() * 0.35);
  const spot = (reach) => {
    const a = rnd() * Math.PI * 2 - Math.PI;
    const r = (edgeRadius(a) + reach) * Math.sqrt(rnd());
    return [CENTRE.x + Math.cos(a) * r, CENTRE.z + Math.sin(a) * r];
  };
  const tufts = [];
  for (let tries = 0; tufts.length < 3600 && tries < 90000; tries++) {
    const [x, z] = spot(5);
    if (!isOpenGround(x, z, 0.05)) continue;
    // In clumps, thicker along the path and where the forest begins; thin where the golem walks.
    const beside = pathDistance(x, z);
    const open = Math.hypot(x - SHRINE.x, z - SHRINE.z) < CLEARING - 2;
    const thick = 0.05 + 0.9 * smoothstep(noise(x * 0.5 + 70, z * 0.5), 0.05, 0.5) + (beside < 0.7 ? 0.35 : 0) + (edgeDistance(x, z) < 2 ? 0.4 : 0);
    if (rnd() > thick * (open ? 0.45 : 1)) continue;
    const s = 0.55 + rnd() * 0.75;
    tufts.push({ x, y: groundHeight(x, z), z, turn: rnd() * 6.3, s, color: pick(["#a0682a", "#a87a36", "#8f4c28", "#a2873f", "#7f7a38"]) });
  }
  const leaves = [];
  while (leaves.length < 620) {
    const [x, z] = spot(1);
    if (cottageDistance(x, z) < 0.2) continue;
    leaves.push({ x, y: groundHeight(x, z) + 0.006, z, turn: rnd() * 6.3, tilt: (rnd() - 0.5) * 0.35, s: 0.8 + rnd() * 0.7, color: pick(["#b8402a", "#c9542c", "#cf7a30", "#c99a3a"]) });
  }
  return { tufts, leaves };
}

export async function createTerrain(scene) {
  const textures = new THREE.TextureLoader();
  const load = async (name, srgb) => {
    const t = await textures.loadAsync(`./ground/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const time = { value: 0 };
  const { tufts, leaves } = spread();
  const areas = [
    ...scatter(scene, tuftGeometry(), tuftMaterial(time), tufts, TUFT_RANGE),
    ...scatter(scene, leafGeometry(), wintry(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { settle: 0.95 }), leaves, 18),
  ];
  const [grass, dirt, normals] = await Promise.all([load("grass_color", true), load("dirt_color", true), load("ground_normal", false)]);
  const mesh = new THREE.Mesh(groundGeometry(), groundMaterial(grass, dirt, normals, groundMask()));
  mesh.receiveShadow = true;
  scene.add(mesh);

  return {
    keepInside,
    clearView,
    update(now, camera) {
      time.value = now % 1000; // keeps shader precision on phones
      for (const { mesh: m, range } of areas) {
        const s = m.boundingSphere;
        m.visible = s.center.distanceTo(camera.position) - s.radius < range;
      }
    },
  };
}
