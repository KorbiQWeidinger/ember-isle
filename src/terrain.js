// The island: autumn ground with a dirt path, the cliff wall behind the cottage, the rocky
// edge that drops into the mist, and what lies about (grass, stones, leaves).
// Rock and ground textures are built by tools/terrain/. 1 unit = 1 metre.
//
// For placing things:
//   groundHeight(x, z)            height of the ground there (0 around the start, path and cottage)
//   isOpenGround(x, z, clearance) true where something with that radius fits: inside the edge, off
//                                 the path and clear of everything in the props list (or on the terrace
//                                 above the cliff wall, which the player cannot reach)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { PROPS } from "./props.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;

// --- layout ------------------------------------------------------------------

const CENTRE = { x: 1, z: -8 };
// The edge of the walkable ground. Must be visible from CENTRE in every direction.
const EDGE = [
  [-7, 10], [0, 11.5], [7, 10.5], [12, 6], [14.5, 0], [15, -6], [14.5, -13], [14, -20], [10.5, -25.5],
  [4, -27], [-3, -26], [-9, -23.5], [-13.5, -18], [-14, -12], [-7.5, -8.5], [-12.5, -4], [-13, 4],
];
// The cliff wall stands along the edge between these directions (radians, 0 = east, -PI/2 = north).
const WALL_FROM = -2.35;
const WALL_TO = 0.2;
const WALL_HEIGHT = 2.9;
const TERRACE = 8; // metres of grass above the wall
const MOUNDS = [
  { x: -9, z: -17.5, r: 4.5, h: 0.45 },
  { x: -9.6, z: 1.5, r: 3.8, h: 0.38 },
  { x: 10.8, z: 3, r: 4, h: 0.4 },
];
const PATHS = [
  [[0.3, 9], [0.1, 3], [0.6, -2.5], [1, -6], [3.2, -9.4], [5.4, -11.6]],
  [[1, -6], [-2.4, -7.2], [-5.6, -8.2]], // to the cove
];
const PATH_WIDTH = 0.8; // half
const COTTAGE = { x: 4, z: -17, turn: 0.3, hx: 4.1, z0: -2.6, z1: 5.3 };
// Everything else in the props list: grass and stones keep off it, and the ground is shaded around it.
const STANDING = PROPS.filter((p) => p.url && !p.url.includes("cottage")).map(({ position, scale = 1, colliders = [] }) => ({
  x: position[0],
  z: position[2],
  r: scale * Math.max(0.3, ...colliders.map((c) => Math.hypot(c.x, c.z) + (c.type === "box" ? Math.hypot(c.hx, c.hz) : c.r))),
}));

const STEPS = 256;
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

/** 1 where the cliff wall stands, 0 where the ground drops away. */
const wallAt = (a) => smoothstep(a, WALL_FROM, WALL_FROM + 0.22) * (1 - smoothstep(a, WALL_TO - 0.22, WALL_TO));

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
  return { a, r: Math.hypot(x - CENTRE.x, z - CENTRE.z), edge: edgeRadius(a), wall: wallAt(a) };
}

const terraceHeight = (x, z, wall) => lerp(-0.4, WALL_HEIGHT + 0.25 * noise(x * 0.23, z * 0.23), wall);

function walkHeight(x, z, inside, wall) {
  let y = 0.45 * wall * (1 - smoothstep(inside, 0.8, 3.4));
  for (const m of MOUNDS) {
    const d = ((x - m.x) ** 2 + (z - m.z) ** 2) / (m.r * m.r);
    if (d < 1) y += m.h * (1 - d) ** 2;
  }
  return y;
}

export function groundHeight(x, z) {
  const { r, edge, wall } = polar(x, z);
  if (r > edge + 0.9 && wall > 0.5) return terraceHeight(x, z, wall) - 1.2 * (1 - smoothstep(r - edge, 1.2, 2.4));
  return walkHeight(x, z, Math.max(0, edge - r), wall);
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
  const { r, edge, wall } = polar(x, z);
  if (r > edge) return wall > 0.95 && r > edge + 2.2 + clearance * 0.5 && r < edge + TERRACE - clearance;
  return (
    edge - r > 0.9 + clearance &&
    pathDistance(x, z) > clearance &&
    cottageDistance(x, z) > 0.4 + clearance &&
    STANDING.every((p) => Math.hypot(x - p.x, z - p.z) > p.r + clearance)
  );
}

/** Keeps the player on the island. */
function keepInside(position, radius) {
  const { a, r, edge, wall } = polar(position.x, position.z);
  const limit = edge - 0.5 - 0.35 * wall - radius;
  if (r <= limit) return;
  position.x = CENTRE.x + Math.cos(a) * limit;
  position.z = CENTRE.z + Math.sin(a) * limit;
}

// --- rocks: where they stand ---------------------------------------------------

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const ROCKS = (() => {
  const rnd = random(77);
  const rocks = [];
  const add = (x, y, z, turn, sx, sy = sx, kind = "wall") => rocks.push({ x, y, z, turn, sx, sy, kind });
  // One block after the other along the edge, every other one showing the side from the picture.
  const edgeAt = (a) => [CENTRE.x + Math.cos(a) * edgeRadius(a), CENTRE.z + Math.sin(a) * edgeRadius(a)];
  const walkAlong = (a, metres) => {
    let [x, z] = edgeAt(a);
    for (let left = metres; left > 0; ) {
      a += 0.004;
      const [nx, nz] = edgeAt(a);
      left -= Math.hypot(nx - x, nz - z);
      [x, z] = [nx, nz];
    }
    return a;
  };
  let a = -Math.PI;
  let i = 0;
  while (a < Math.PI - 0.03) {
    const s = 1.12 + rnd() * 0.22;
    const next = walkAlong(a, 2.5 * s);
    const mid = (a + next) / 2;
    const wall = wallAt(mid);
    const standing = wall > 0.12;
    const [x0, z0] = edgeAt(mid - 0.03);
    const [x1, z1] = edgeAt(mid + 0.03);
    const along = Math.hypot(x1 - x0, z1 - z0);
    const [nx, nz] = [(z1 - z0) / along, (x0 - x1) / along]; // straight out over the edge
    const out = (standing ? 1.4 : 1.5) + rnd() * 0.25;
    const face = Math.atan2(nx, nz) + (standing ? Math.PI : 0);
    const turn = face + [0, 3, 0, 1][i++ % 4] * (Math.PI / 2) + (rnd() - 0.5) * 0.5;
    const high = standing ? s * lerp(0.4, 1.04, wall) : s;
    // The rim is low at the cove, to look down the cliffs there.
    const cove = 1 - smoothstep(Math.abs(Math.abs(mid) - 3.08), 0.1, 0.4);
    const y = standing ? -0.12 : -2.42 * s + 0.2 + rnd() * 0.45 - 0.55 * cove;
    const [x, z] = edgeAt(mid);
    add(x + nx * out, y, z + nz * out, turn, s, high, standing ? "wall" : "drop");
    a = next;
  }
  // Fallen pieces at the foot of the wall, and where it ends.
  for (const [x, z, s] of [[12.6, -2.6, 0.42], [12.4, -9.5, 0.36], [11.6, -21.6, 0.5], [-1.6, -24, 0.38], [-9.4, -21, 0.52], [-11.6, -15.2, 0.34], [-10.9, -1.6, 0.4], [9.6, 6.6, 0.34]])
    add(x, groundHeight(x, z) - s * 0.8, z, rnd() * 6.3, s, s, "fallen");
  // Rocks standing out in the mist.
  for (const [x, y, z, s] of [[-21, -3.6, -9, 1.3], [-18.5, -4, 0, 1], [-17, -2.6, -14.5, 1.15], [-20, -3.2, 9, 1.4], [21, -3.4, 7, 1.35], [6, -4, 18.5, 1.2], [-8, -3.5, 17, 1.4]])
    add(x, y, z, rnd() * 6.3, s, s * 1.15, "sea");
  return rocks;
})();

/** Rocks as entries for the props list: they stop the player and the camera. */
export const ROCK_SOLIDS = ROCKS.filter((r) => r.kind === "wall" || r.kind === "fallen").map((r) => ({
  position: [r.x, 0, r.z],
  rotationY: r.turn,
  scale: r.sx,
  colliders: [
    r.kind === "wall"
      ? { type: "box", x: 0, z: 0, hx: 1.45, hz: 1.45, h: (2.4 * r.sy) / r.sx }
      : { type: "circle", x: 0, z: 0, r: 1.5 },
  ],
}));

// --- materials -------------------------------------------------------------------

// Everything sinks into the mist (the fog colour) below the edge of the island.
function addMist(shader) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vMistY;")
    .replace(
      "#include <fog_vertex>",
      `#include <fog_vertex>
      vec4 mistPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mistPosition = instanceMatrix * mistPosition;
      #endif
      vMistY = (modelMatrix * mistPosition).y;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vMistY;")
    .replace(
      "#include <fog_fragment>",
      `#include <fog_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - smoothstep(-3.3, -0.5, vMistY));`,
    );
}

const MASK = { x: -27, z: -41, size: 58, pixels: 256 };

/** Low-resolution map of the island: R = dirt, G = colour drift of the grass, B = shade. */
function groundMask() {
  const n = MASK.pixels;
  const data = new Uint8Array(n * n * 4);
  const shaded = ROCKS.filter((r) => r.kind === "fallen");
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = MASK.x + ((i + 0.5) / n) * MASK.size;
      const z = MASK.z + ((j + 0.5) / n) * MASK.size;
      const { r, edge, wall } = polar(x, z);
      const inside = edge - r;
      const ragged = 0.55 * noise(x * 0.8, z * 0.8) + 0.3 * noise(x * 2.1 + 9, z * 2.1);
      const house = cottageDistance(x, z);
      let dirt = 0.5 - (pathDistance(x, z) + ragged) * 0.7;
      dirt = Math.max(dirt, 0.62 - Math.hypot(x, z) * 0.18 + ragged * 0.4); // trodden ground at the start
      dirt = Math.max(dirt, 0.75 - house * 0.8 + ragged * 0.5);
      dirt = Math.max(dirt, (noise(x * 0.33 + 40, z * 0.33) - 0.62) * 2 + ragged * 0.3); // bare patches
      if (inside < -0.4) dirt = Math.max(dirt, 1 - smoothstep(-inside, 1.5, 2.6)); // earth behind the rocks
      const drift = 0.5 + 0.42 * noise(x * 0.27 + 5, z * 0.27) + 0.3 * noise(x * 0.75, z * 0.75 + 20);
      let shade = 1 - 0.5 * (1 - smoothstep(house, 0, 0.9));
      if (inside > -0.9) shade *= 1 - 0.5 * wall * (1 - smoothstep(inside, 0.3, 1.7));
      for (const p of STANDING) shade *= 0.55 + 0.45 * smoothstep(Math.hypot(x - p.x, z - p.z), p.r * 0.6, p.r + 0.35);
      for (const q of shaded) shade *= 0.5 + 0.5 * smoothstep(Math.hypot(x - q.x, z - q.z), q.sx * 1.2, q.sx * 1.2 + 0.7);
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
    addMist(shader);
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
        vec3 tint = mix(vec3(0.62, 0.95, 0.62), vec3(1.10, 0.92, 0.68), smoothstep(0.12, 0.45, area.g));
        tint = mix(tint, vec3(1.02, 0.56, 0.42), smoothstep(0.5, 0.9, area.g));
        grass *= tint;
        grass = mix(vec3(dot(grass, vec3(0.3, 0.6, 0.1))), grass, 0.86);
        // Blades stand over the dirt: bright tips win at the border, dark gaps lose.
        gDirt = smoothstep(0.40, 0.60, area.r + (0.10 - dot(grass, vec3(0.4, 0.5, 0.1))) * 1.5);
        diffuseColor.rgb = mix(grass, dirt * 1.2, gDirt) * area.b;`,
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
  return m;
}

function groundGeometry() {
  const AROUND = 112;
  const RINGS = 13;
  const position = [];
  const index = [];
  const row = [];
  for (let s = 0; s <= AROUND; s++) {
    const a = -Math.PI + (s / AROUND) * Math.PI * 2;
    const edge = edgeRadius(a);
    const wall = wallAt(a);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const put = (r, y) => position.push(CENTRE.x + cos * r, y, CENTRE.z + sin * r);
    const start = position.length;
    for (let k = 0; k <= RINGS; k++) {
      const r = edge * (k / RINGS) ** 0.85;
      put(r, walkHeight(CENTRE.x + cos * r, CENTRE.z + sin * r, edge - r, wall));
    }
    // Then up behind the wall and out over the terrace, or down behind the rocks of the edge.
    const top = (r) => lerp(-3.6, terraceHeight(CENTRE.x + cos * r, CENTRE.z + sin * r, 1), wall);
    put(edge + 0.7, walkHeight(0, 1e4, 0, wall));
    put(edge + lerp(0.8, 1.2, wall), top(edge) - 1.2 * wall);
    for (const out of [2.4, 3.6, 5.8, TERRACE + 0.6]) put(edge + lerp(0.8, out, wall), top(edge + out));
    row.push((position.length - start) / 3);
  }
  const w = row[0];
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
  // First and last column are the same place; the walkable part is lit as level ground.
  const n = g.attributes.normal;
  for (let k = 0; k < w; k++) n.setXYZ(AROUND * w + k, n.getX(k), n.getY(k), n.getZ(k));
  for (let s = 0; s <= AROUND; s++) n.setXYZ(s * w, 0, 1, 0);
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
  for (let b = 0; b < 16; b++) {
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

const TUFT_RANGE = 20;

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
    const r = edgeRadius(a) * Math.sqrt(rnd()) + reach * wallAt(a) * rnd();
    return [CENTRE.x + Math.cos(a) * r, CENTRE.z + Math.sin(a) * r];
  };
  const tufts = [];
  const nearRock = (x, z) => ROCKS.some((r) => r.kind === "fallen" && Math.hypot(x - r.x, z - r.z) < r.sx * 1.35);
  for (let tries = 0; tufts.length < 560 && tries < 20000; tries++) {
    const [x, z] = spot(3.5);
    const { r, edge, wall } = polar(x, z);
    const above = r > edge;
    if (above ? r < edge + 1.5 : !isOpenGround(x, z, 0.05) || nearRock(x, z)) continue;
    // In clumps, thicker along the path and at the foot of the wall.
    const beside = pathDistance(x, z);
    const thick = 0.05 + 0.9 * smoothstep(noise(x * 0.5 + 70, z * 0.5), 0.1, 0.5) + (beside < 0.7 ? 0.3 : 0) + 0.35 * wall * (edge - r < 2 ? 1 : 0);
    if (rnd() > thick) continue;
    const s = 0.55 + rnd() * 0.65;
    tufts.push({ x, y: groundHeight(x, z), z, turn: rnd() * 6.3, s, color: pick(["#a0682a", "#a87a36", "#8f4c28", "#a2873f", "#7f7a38"]) });
  }
  const leaves = [];
  while (leaves.length < 260) {
    const [x, z] = spot(0);
    const { r, edge } = polar(x, z);
    if (edge - r < 0.8 || cottageDistance(x, z) < 0.2) continue;
    leaves.push({ x, y: groundHeight(x, z) + 0.006, z, turn: rnd() * 6.3, tilt: (rnd() - 0.5) * 0.35, s: 0.8 + rnd() * 0.7, color: pick(["#b8402a", "#c9542c", "#cf7a30", "#c99a3a"]) });
  }
  const stones = [];
  for (let tries = 0; stones.length < 64 && tries < 4000; tries++) {
    const [x, z] = spot(0);
    if (!isOpenGround(x, z, 0.1) || (pathDistance(x, z) > 1.2 && rnd() < 0.6)) continue;
    const s = 0.12 + 0.36 * rnd() ** 3;
    stones.push({ x, y: groundHeight(x, z) - 0.04 * s, z, turn: rnd() * 6.3, tilt: (rnd() - 0.5) * 0.4, s });
  }
  return { tufts, leaves, stones };
}

// --- putting it together ---------------------------------------------------------------

const NEAR = 9.5; // metres within which a rock is drawn in full detail
const CASTING = 7.5; // and within which it throws a shadow
const ROCK_SIZE = 2.45; // radius of a sphere around a rock of scale 1

/** Draws each rock in view once, light or detailed by distance, from three instanced meshes. */
function createRocks(scene, near, far, moss) {
  const make = (mesh) => {
    mesh.material.onBeforeCompile = addMist;
    mesh.material.color.set(0xfffaf3); // the sky light alone would turn the grey stone blue
    const m = new THREE.InstancedMesh(mesh.geometry, mesh.material, ROCKS.length);
    m.frustumCulled = false; // done per rock below
    m.receiveShadow = true;
    m.count = 0;
    scene.add(m);
    return m;
  };
  const detailed = make(near);
  const light = make(far);
  // Blades and leaves on the rocks close by.
  const cover = make(moss);
  cover.material.side = THREE.DoubleSide;
  cover.material.onBeforeCompile = (shader) => {
    addMist(shader);
    lightBothSides(shader);
  };
  cover.instanceMatrix = detailed.instanceMatrix;
  // Shadows need the rocks around the player, in view or not: this one is only drawn for the shadow map.
  const casters = make(near);
  let casting = 0;
  casters.castShadow = true;
  casters.receiveShadow = false;
  casters.onBeforeShadow = () => (casters.count = casting);
  casters.onBeforeRender = casters.onAfterRender = () => (casters.count = 0);

  const up = new THREE.Vector3(0, 1, 0);
  const placed = ROCKS.map((r) => ({
    ...r,
    matrix: new THREE.Matrix4().compose(
      new THREE.Vector3(r.x, r.y, r.z),
      new THREE.Quaternion().setFromAxisAngle(up, r.turn),
      new THREE.Vector3(r.sx, r.sy, r.sx),
    ),
    sphere: new THREE.Sphere(new THREE.Vector3(r.x, r.y + 1.2 * r.sy, r.z), ROCK_SIZE * Math.max(r.sx, r.sy)),
  }));
  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();

  return (camera, player, fogEnd) => {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let d = 0;
    let l = 0;
    casting = 0;
    for (const r of placed) {
      const away = r.sphere.center.distanceTo(camera.position);
      if (away < fogEnd + r.sphere.radius && frustum.intersectsSphere(r.sphere)) {
        if (away < NEAR) detailed.setMatrixAt(d++, r.matrix);
        else light.setMatrixAt(l++, r.matrix);
      }
      if (r.kind !== "drop" && r.kind !== "sea" && Math.hypot(r.x - player.x, r.z - player.z) < CASTING) casters.setMatrixAt(casting++, r.matrix);
    }
    detailed.count = cover.count = d;
    light.count = l;
    casters.count = casting; // the shadow pass skips meshes without instances
    for (const m of [detailed, light, casters]) m.instanceMatrix.needsUpdate = true;
  };
}

export function createTerrain(scene) {
  const textures = new THREE.TextureLoader();
  const load = async (name, srgb) => {
    const t = await textures.loadAsync(`./ground/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const time = { value: 0 };
  const { tufts, leaves, stones } = spread();
  const areas = [
    ...scatter(scene, tuftGeometry(), tuftMaterial(time), tufts, TUFT_RANGE),
    ...scatter(scene, leafGeometry(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), leaves, 18),
  ];
  let drawRocks = null;

  const ground = Promise.all([load("grass_color", true), load("dirt_color", true), load("ground_normal", false)]).then(([grass, dirt, normals]) => {
    const mesh = new THREE.Mesh(groundGeometry(), groundMaterial(grass, dirt, normals, groundMask()));
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
  const rocks = new GLTFLoader().loadAsync("./props/cliff.glb").then(({ scene: model }) => {
    const part = (name) => model.getObjectByName(name);
    for (const t of [part("cliff_near").material.map, part("cliff_near").material.normalMap]) t.anisotropy = 4;
    drawRocks = createRocks(scene, part("cliff_near"), part("cliff_far"), part("cliff_moss"));
    areas.push(...scatter(scene, part("boulder").geometry, part("boulder").material, stones, 22));
  });

  return {
    /** The ground can be seen; rocks and stones follow by themselves. */
    ready: ground.catch((err) => console.error("Could not load the ground", err)),
    rocks: rocks.catch((err) => console.error("Could not load the cliffs", err)),
    groundHeight,
    keepInside,
    update(now, camera, player) {
      time.value = now % 1000; // keeps shader precision on phones
      for (const { mesh, range } of areas) {
        const s = mesh.boundingSphere;
        mesh.visible = s.center.distanceTo(camera.position) - s.radius < range;
      }
      drawRocks?.(camera, player, scene.fog?.far ?? camera.far);
    },
  };
}
