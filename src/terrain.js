// The ground of the first chapter: dry grass, moss, the trodden path and fallen leaves, with grass, ferns and mushrooms
// on it. The pictures of the ground (public/ground/) and public/plants.glb are built by tools/ground/. 1 unit = 1 metre.
//
//   groundHeight(x, z)            height of the ground there: 0 wherever she can walk, hills outside
//   isOpenGround(x, z, clearance) true where something with that radius fits: off the path, clear of everything placed
//   edgeDistance(x, z)            metres to the edge of the walkable ground, negative outside
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CLEARING, COTTAGE as HOUSE, EDGE, HUB as CENTRE, PATHS, SHRINE, TERRITORY } from "./layout.js";
import { pebbleGeometry, tuftGeometry, tuftMaterial, twigGeometry } from "./blades.js";
import { PROPS } from "./props.js";
import { castForest } from "./sunlight.js";
import { cutOut } from "./trees.js";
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

/** The ground beside the path is a hand's breadth higher and uneven. Only for the eye: she walks on groundHeight. */
function relief(x, z) {
  const free = Math.min(smoothstep(pathDistance(x, z), -0.35, 0.95), smoothstep(cottageDistance(x, z), 0.2, 1.6));
  const level = smoothstep(Math.hypot(x - SHRINE.x, z - SHRINE.z), TERRITORY + 1, TERRITORY + 5); // the fight needs level ground
  return free * level * (0.075 + 0.05 * noise(x * 0.55 + 7, z * 0.55) + 0.025 * noise(x * 1.4, z * 1.4 + 3));
}
const seenHeight = (x, z) => groundHeight(x, z) + relief(x, z);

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

// How much ground each picture shows, as in tools/ground/bake.py.
const METRES = { grass: 2.4, moss: 1.6, path: 2.4, litter: 2.4 };
const MASK = { x: -65, z: -100, size: 130, pixels: 448 };

/** Low-resolution map of the island: R = path, G = moss, B = shade, A = fallen leaves. items: what stands on it (scenery.js). */
function groundMask(items) {
  const n = MASK.pixels;
  const data = new Uint8Array(n * n * 4);
  const pixel = MASK.size / n;
  // Under each leaf tree lies a carpet of its leaves, around everything it is a little darker.
  const fallen = new Float32Array(n * n);
  const contact = new Float32Array(n * n).fill(1);
  for (const it of items) {
    const oak = it.kind.startsWith("oak");
    const pine = it.kind.startsWith("pine");
    const reach = (oak ? 5.2 : pine ? 3 : it.wall ? 1.5 : 1.6) * it.s;
    const [ci, cj] = [(it.x - MASK.x) / pixel - 0.5, (it.z - MASK.z) / pixel - 0.5];
    const w = Math.ceil(reach / pixel);
    for (let j = Math.max(0, Math.floor(cj - w)); j <= Math.min(n - 1, cj + w); j++) {
      for (let i = Math.max(0, Math.floor(ci - w)); i <= Math.min(n - 1, ci + w); i++) {
        const d = (Math.hypot(i - ci, j - cj) * pixel) / reach;
        if (d >= 1) continue;
        const k = j * n + i;
        fallen[k] = Math.max(fallen[k], (1 - d) * (oak ? 1.25 : pine ? 1 : 0.9));
        if (it.kind !== "gate") contact[k] = Math.min(contact[k], 0.6 + 0.4 * smoothstep(d, oak || pine ? 0.08 : 0.25, oak || pine ? 0.45 : 0.85));
      }
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = MASK.x + (i + 0.5) * pixel;
      const z = MASK.z + (j + 0.5) * pixel;
      const inside = edgeDistance(x, z);
      const ragged = 0.55 * noise(x * 0.8, z * 0.8) + 0.3 * noise(x * 2.1 + 9, z * 2.1);
      const house = cottageDistance(x, z);
      const shrine = Math.hypot(x - SHRINE.x, z - SHRINE.z);
      const beside = pathDistance(x, z);
      const k = j * n + i;
      let path = 0.5 - (beside + ragged) * 0.7;
      path = Math.max(path, 0.75 - house * 0.8 + ragged * 0.5);
      path = Math.max(path, 0.95 - shrine * 0.17 + ragged * 0.35); // trodden ground around the crystal
      let leaves = fallen[k] + ragged * 0.55 - 0.1;
      leaves = Math.max(leaves, smoothstep(-inside, -1, 5) * (0.55 + ragged * 0.8)); // forest floor
      leaves = Math.max(leaves, 0.42 - Math.abs(beside - 0.35) * 0.9 + ragged * 0.7); // blown to the sides of the path
      leaves = Math.max(leaves, (noise(x * 0.33 + 40, z * 0.33) - 0.35) * 1.3 + ragged * 0.4);
      const moss = 0.5 + 0.75 * noise(x * 0.23 + 5, z * 0.23) + 0.35 * noise(x * 0.75, z * 0.75 + 20) + 0.25 * smoothstep(-inside, -3, 3);
      let shade = 1 - 0.5 * (1 - smoothstep(house, 0, 0.9));
      shade *= (1 - 0.25 * smoothstep(-inside, 0, 5)) * contact[k];
      for (const p of STANDING) shade *= 0.55 + 0.45 * smoothstep(Math.hypot(x - p.x, z - p.z), p.r * 0.6, p.r + 0.35);
      data.set([clamp(path, 0, 1) * 255, clamp(moss, 0, 1) * 255, shade * 255, clamp(leaves, 0, 1) * 255], k * 4);
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** t: the pictures. Each has its height in the alpha channel: where two kinds of ground meet, the higher one wins. */
function groundMaterial(t, mask) {
  const m = new THREE.MeshStandardMaterial({ map: t.grass, roughness: 1 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uMoss: { value: t.moss }, uPath: { value: t.path }, uLitter: { value: t.litter },
      uGrassMoss: { value: t.grass_moss_slope }, uPathLitter: { value: t.path_litter_slope }, uMask: { value: mask },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz;"); // the mesh stands at the origin
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying vec2 vGround;
        uniform sampler2D uMoss, uPath, uLitter, uGrassMoss, uPathLitter, uMask;
        vec4 gShare; // grass, moss, path, litter
        vec2 gTurned; // the grass a second time, turned, so that no pattern repeats
        float gOther;
        const mat2 TURN = mat2(0.755, 0.656, -0.656, 0.755);`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        // The borders wander, so that no straight line shows.
        vec2 wander = (vec2(texture2D(uMoss, vGround * 0.21).a, texture2D(uMoss, vGround.yx * 0.17 + 0.4).a) - 0.62) * 3.2;
        vec4 area = texture2D(uMask, (vGround + wander - vec2(${MASK.x.toFixed(1)}, ${MASK.z.toFixed(1)})) / ${MASK.size.toFixed(1)});
        vec2 level = vec2(vGround.x, -vGround.y);
        gTurned = TURN * level * ${(1 / (METRES.grass * 1.23)).toFixed(4)};
        vec4 grass = texture2D(map, level * ${(1 / METRES.grass).toFixed(4)});
        vec4 grassToo = texture2D(map, gTurned);
        vec4 broad = texture2D(uMoss, level * 0.047); // slow drifts of light and dark
        gOther = smoothstep(-0.12, 0.12, grassToo.a - grass.a + (broad.a - 0.62) * 1.6);
        grass = mix(grass, grassToo, gOther);
        vec4 moss = texture2D(uMoss, level * ${(1 / METRES.moss).toFixed(4)});
        vec4 path = texture2D(uPath, level * ${(1 / METRES.path).toFixed(4)});
        vec4 litter = texture2D(uLitter, TURN * level * ${(1 / METRES.litter).toFixed(4)});
        vec4 want = vec4(0.36, smoothstep(0.2, 1.0, area.g) * 0.8, area.r, area.a + 0.10);
        want.xyw *= 1.0 - smoothstep(0.55, 0.8, area.r); // the middle of the path is bare
        want += (vec4(grass.a, moss.a, path.a, litter.a) - 0.6) * vec4(0.5, 0.5, 0.35, 0.55);
        float top = max(max(want.x, want.y), max(want.z, want.w)) - 0.20;
        gShare = max(want - top, 0.0);
        gShare /= dot(gShare, vec4(1.0));
        grass.rgb *= mix(vec3(0.80, 0.88, 0.86), vec3(0.98, 0.98, 0.98), smoothstep(0.45, 0.8, broad.a));
        grass.rgb = mix(vec3(dot(grass.rgb, vec3(0.3, 0.6, 0.1))), grass.rgb, 0.82);
        diffuseColor.rgb = (grass.rgb * gShare.x + moss.rgb * gShare.y + path.rgb * gShare.z + litter.rgb * gShare.w) * 1.30 * area.b;
        // Hollows lie in shade, whatever stands out catches the light.
        float stands = dot(vec4(grass.a, moss.a, path.a, litter.a), gShare);
        diffuseColor.rgb *= mix(0.68, 1.30, smoothstep(0.34, 0.76, stands));`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        vec4 slopes = texture2D(uGrassMoss, level * ${(1 / METRES.grass).toFixed(4)}) * 2.0 - 1.0;
        vec2 turned = (texture2D(uGrassMoss, gTurned).xy * 2.0 - 1.0) * TURN;
        vec2 soft = texture2D(uGrassMoss, level * ${(1 / METRES.moss).toFixed(4)}).zw * 2.0 - 1.0;
        vec2 trodden = texture2D(uPathLitter, level * ${(1 / METRES.path).toFixed(4)}).xy * 2.0 - 1.0;
        vec2 fallen = (texture2D(uPathLitter, TURN * level * ${(1 / METRES.litter).toFixed(4)}).zw * 2.0 - 1.0) * TURN;
        vec2 bump = mix(slopes.xy, turned, gOther) * gShare.x * 0.6 + soft * gShare.y * 0.8 + trodden * gShare.z + fallen * gShare.w * 0.8;
        // The ground is nearly level: texture x is world x, texture y is world -z.
        normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, -bump.y, 0.0)).xyz * 1.05);`,
      );
  };
  wintry(m, { ground: true });
  return m;
}

function groundGeometry() {
  const AROUND = 256;
  const OUT = [0.4, 1.5, 3, 5, 7.5, 10.5, 14, 19, 26, 36, 52]; // m beyond the edge
  const INSIDE = 36;
  const position = [];
  const index = [];
  const w = INSIDE + 1 + OUT.length;
  for (let s = 0; s <= AROUND; s++) {
    const a = -Math.PI + (s / AROUND) * Math.PI * 2;
    const edge = edgeRadius(a);
    const put = (r) => {
      const x = CENTRE.x + Math.cos(a) * r;
      const z = CENTRE.z + Math.sin(a) * r;
      position.push(x, seenHeight(x, z), z);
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
  // First and last column are the same place.
  for (let k = 0; k < w; k++) n.setXYZ(AROUND * w + k, n.getX(k), n.getY(k), n.getZ(k));
  return g;
}

// --- grass, leaves and stones --------------------------------------------------------

export const TINT = { grass: [1.04, 0.9, 0.68], fern: [1.05, 0.92, 0.8] };
const BLADES = 12; // m from the camera up to which grass has real blades
const SWAP = 2.5; // m over which one model of a plant turns into the other
const RANGE = { grass: 22, fern: 20, mushrooms: 11, leaves: 17, stones: 14 }; // m from which they are not drawn

/**
 * Lets copies dissolve into fine grain instead of popping up: gone beyond `range`, and nearer than `from` or beyond `to`,
 * where a finer or a coarser model stands in the same place. m from the camera.
 */
function dissolve(shader, { range, from = 0, to = 0 }) {
  const f = (n) => n.toFixed(2);
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vShow;").replace(
    "#include <project_vertex>",
    /* glsl */ `
    float away = distance(instanceMatrix[3].xz, cameraPosition.xz);
    vShow = vec2(${from ? `smoothstep(${f(from - SWAP)}, ${f(from)}, away)` : "1.0"}, 1.0 - ${to ? `smoothstep(${f(to - SWAP)}, ${f(to)}, away)` : `smoothstep(${f(range * 0.8)}, ${f(range)}, away)`});
    if (min(vShow.x, vShow.y) <= 0.0) transformed *= 0.0;
    #include <project_vertex>`,
  );
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vShow;").replace(
    "#include <clipping_planes_fragment>",
    /* glsl */ `
    float speck = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (speck >= vShow.x || 1.0 - speck > vShow.y) discard;
    #include <clipping_planes_fragment>`,
  );
}

/** Prepares the material of a plant: wind, dissolves in the distance (see above), lit like the ground it grows from. */
export function plantMaterial(material, { range, from = 0, to = 0, high, time, tint = [1, 1, 1] }) {
  material.side = THREE.DoubleSide;
  material.roughness = 1;
  const cut = material.alphaTest > 0;
  if (cut) {
    material.alphaTest = 0.4;
    material.alphaToCoverage = true;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;\nvarying float vHigh;").replace(
      "#include <project_vertex>",
      /* glsl */ `
      vec2 spot = instanceMatrix[3].xz;
      vec3 up = (instanceMatrix * vec4(transformed, 0.0)).xyz;
      vHigh = clamp(up.y / ${high.toFixed(2)}, 0.0, 1.0);
      float gust = sin(uTime * 1.3 + spot.x * 0.5 + spot.y * 0.3) + 0.5 * sin(uTime * 3.1 + spot.x * 1.7);
      transformed.x += gust * 0.06 * vHigh * vHigh;
      #include <project_vertex>`,
    );
    dissolve(shader, { range, from, to });
    if (cut) cutOut(shader, "false", "0.02, 0.14");
    else shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(normal + (viewMatrix * vec4(0.0, 1.2, 0.0, 0.0)).xyz);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHigh;").replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      diffuseColor.rgb *= mix(0.4, 1.05, smoothstep(0.0, 0.6, vHigh)) * vec3(${tint.map((c) => c.toFixed(2)).join(", ")}); // dark between the stems`,
    );
  };
  // three.js compares only the text of the function above. Without this, ferns got the shader of the grass.
  material.customProgramCacheKey = () => `plant ${range} ${from} ${to} ${high} ${tint} ${cut}`;
  return wintry(material, { settle: 0.4, foot: "vHigh" });
}

/** A curled leaf on a small bent card. Each copy picks one of the four leaves of the picture. */
function leafGeometry() {
  const g = new THREE.PlaneGeometry(0.15, 0.15, 2, 2).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.008 + 2.4 * p.getX(i) ** 2 + 1.2 * p.getZ(i) * p.getX(i) + 1.0 * p.getZ(i) ** 2);
  g.computeVertexNormals();
  return g;
}

function leafMaterial(map) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      /* glsl */ `#include <uv_vertex>
      float which = floor(fract(instanceMatrix[3].x * 7.31 + instanceMatrix[3].z * 3.17) * 4.0);
      vMapUv = (vMapUv + vec2(mod(which, 2.0), floor(which / 2.0))) * 0.5;`,
    );
    dissolve(shader, { range: RANGE.leaves });
    cutOut(shader);
  };
  return wintry(m, { settle: 0.95 });
}

/** Copies of one shape, grouped by area so that only the areas in view are drawn. */
function scatter(parent, geometry, material, items, range, cell = 9) {
  const areas = new Map();
  for (const it of items) {
    const k = `${Math.floor(it.x / cell)},${Math.floor(it.z / cell)}`;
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
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.s, it.s * (it.high ?? 1), it.s)));
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return { mesh, range };
  });
}

/** Where grass, ferns, mushrooms and leaves are. items: what stands on the ground (scenery.js). */
function spread(items) {
  const rnd = random(2024);
  const tint = (dark, light) => {
    const [l, warm] = [dark + rnd() * (light - dark), (rnd() - 0.5) * 0.24];
    return new THREE.Color(l * (1 + warm), l, l * (1 - warm));
  };
  const spot = (reach) => {
    const a = rnd() * Math.PI * 2 - Math.PI;
    const r = (edgeRadius(a) + reach) * Math.sqrt(rnd());
    return [CENTRE.x + Math.cos(a) * r, CENTRE.z + Math.sin(a) * r];
  };
  const trees = items.filter((it) => /^(oak|pine)/.test(it.kind));
  const oaks = trees.filter((it) => it.kind.startsWith("oak"));
  const solid = items.filter((it) => it.kind !== "gate" && !it.kind.startsWith("ice"));
  const near = (list, x, z) => list.reduce((best, it) => Math.min(best, Math.hypot(it.x - x, it.z - z)), Infinity);
  const clear = (x, z) => solid.every((it) => Math.hypot(it.x - x, it.z - z) > (it.wall ? 0.45 : /^(rock|log|stump)/.test(it.kind) ? 0.75 * it.s : 0.55 * it.s));
  const golem = (x, z) => Math.hypot(x - SHRINE.x, z - SHRINE.z) < CLEARING - 2;
  const put = (x, z, s, more) => ({ x, y: seenHeight(x, z) - 0.02 * s, z, turn: rnd() * 6.3, s, ...more });

  const grass = [];
  for (let tries = 0; grass.length < 5200 && tries < 90000; tries++) {
    const [x, z] = spot(7);
    if (!isOpenGround(x, z, 0.12) || !clear(x, z)) continue;
    // In drifts, thicker where nobody walks: beside the path, along the wall and where the forest begins.
    const beside = pathDistance(x, z);
    const thick = 0.04 + 0.95 * smoothstep(noise(x * 0.32 + 70, z * 0.32) + 0.4 * noise(x * 1.1, z * 1.1 + 30), 0.05, 0.6) + (beside < 0.8 ? 0.3 : 0) + (edgeDistance(x, z) < 2 ? 0.3 : 0);
    if (rnd() > thick * (golem(x, z) ? 0.3 : 1)) continue;
    const s = 0.5 + rnd() * 0.6;
    grass.push(put(x, z, s * (golem(x, z) ? 0.75 : 1), { high: 0.75 + rnd() * 0.5, color: tint(0.62, 0.92) }));
  }
  // Short tufts fill the gaps around the tall ones.
  for (const g of grass.slice(0, 2600)) {
    const [x, z] = [g.x + (rnd() - 0.5) * 1.3, g.z + (rnd() - 0.5) * 1.3];
    if (isOpenGround(x, z, 0.05) && clear(x, z)) grass.push(put(x, z, 0.24 + rnd() * 0.24, { high: 0.7 + rnd() * 0.4, color: tint(0.55, 0.85) }));
  }
  const fern = [];
  const mushrooms = [];
  for (let tries = 0; fern.length < 130 && tries < 30000; tries++) {
    const [x, z] = spot(8);
    if (golem(x, z) || !isOpenGround(x, z, 0.6) || !clear(x, z)) continue;
    const shelter = near(trees, x, z);
    const stone = near(solid, x, z);
    if (rnd() > (shelter < 2.6 ? 0.8 : 0) + (stone < 1.5 ? 0.6 : 0) + 0.015 || fern.some((f) => Math.hypot(f.x - x, f.z - z) < 0.7)) continue;
    fern.push(put(x, z, 0.8 + rnd() * 0.6, { color: tint(0.8, 1.1) }));
  }
  for (const it of [...items.filter((i) => /^(stump|log)/.test(i.kind)), ...trees.filter(() => rnd() < 0.3)]) {
    if (edgeDistance(it.x, it.z) < -9) continue;
    const a = rnd() * 6.3;
    const r = (it.kind === "log" ? 1.0 : it.kind === "stump" ? 0.85 : 0.95) * it.s;
    const [x, z] = [it.x + Math.cos(a) * r, it.z + Math.sin(a) * r];
    if (isOpenGround(x, z, 0.3)) mushrooms.push(put(x, z, 0.8 + rnd() * 0.7));
  }
  const leaves = [];
  for (let tries = 0; leaves.length < 3200 && tries < 130000; tries++) {
    const [x, z] = spot(4);
    if (cottageDistance(x, z) < 0.2) continue;
    const under = near(oaks, x, z);
    if (rnd() > 0.10 + 0.9 * (1 - smoothstep(under, 2, 6.5)) + (Math.abs(pathDistance(x, z)) < 0.5 ? 0.25 : 0)) continue;
    leaves.push(put(x, z, 0.65 + rnd() * 0.55, { tilt: (rnd() - 0.5) * 0.4, color: tint(0.55, 0.95) }));
  }
  // Pebbles and twigs, mostly along the path.
  const pebbles = [];
  const twigs = [];
  for (let tries = 0; pebbles.length < 900 && tries < 60000; tries++) {
    const [x, z] = spot(1);
    const beside = Math.abs(pathDistance(x, z) - 0.1);
    if (cottageDistance(x, z) < 0.3 || !clear(x, z) || rnd() > 0.05 + 0.8 * (1 - smoothstep(beside, 0.1, 0.9))) continue;
    const s = 0.014 + 0.045 * rnd() ** 2.5;
    const l = 0.5 + rnd() * 0.5;
    pebbles.push({ x, y: seenHeight(x, z) + s * 0.1, z, turn: rnd() * 6.3, s, color: new THREE.Color(0.13 * l, 0.115 * l, 0.095 * l) });
  }
  for (let tries = 0; twigs.length < 420 && tries < 60000; tries++) {
    const [x, z] = spot(3);
    if (cottageDistance(x, z) < 0.3 || rnd() > 0.06 + 0.9 * (1 - smoothstep(near(trees, x, z), 1.5, 5))) continue;
    const l = 0.6 + rnd() * 0.6;
    twigs.push({ x, y: seenHeight(x, z), z, turn: rnd() * 6.3, s: 0.6 + rnd() * 0.9, color: new THREE.Color(0.13 * l, 0.085 * l, 0.05 * l) });
  }
  return { grass, fern, mushrooms, leaves, pebbles, twigs };
}

/** Returns plant(kind): { geometry in metres, material, high } of "grass", "fern" or "mushrooms". */
export async function loadPlants(url = "./plants.glb") {
  const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  model.updateMatrixWorld(true);
  return (kind) => {
    const { geometry: packed, material, matrixWorld } = model.getObjectByName(`${kind}_0`);
    // Out of meshopt's small whole numbers, so that the wind can bend it in metres.
    const geometry = new THREE.BufferGeometry().setIndex(packed.index);
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]]) {
      const from = packed.attributes[name];
      const to = new THREE.BufferAttribute(new Float32Array(from.count * size), size);
      for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) to.setComponent(i, k, from.getComponent(i, k));
      geometry.setAttribute(name, to);
    }
    geometry.applyMatrix4(matrixWorld);
    geometry.computeBoundingBox();
    if (material.map) material.map.anisotropy = 4;
    return { geometry, material, high: geometry.boundingBox.max.y };
  };
}

/** items: everything scenery.js puts on the ground. */
export async function createTerrain(scene, items) {
  const textures = new THREE.TextureLoader();
  const load = async (name, srgb) => {
    const t = await textures.loadAsync(`./ground/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return [name, t];
  };
  const time = { value: 0 };
  const [plants, ...pictures] = await Promise.all([
    loadPlants(),
    ...["grass", "moss", "path", "litter", "leaves"].map((name) => load(name, true)),
    ...["grass_moss_slope", "path_litter_slope"].map((name) => load(name, false)),
  ]);
  const t = Object.fromEntries(pictures);
  const spots = spread(items);
  const areas = scatter(scene, leafGeometry(), leafMaterial(t.leaves), spots.leaves, RANGE.leaves);
  const stone = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  stone.onBeforeCompile = (shader) => dissolve(shader, { range: RANGE.stones });
  const stony = wintry(stone, { settle: 0.9, foot: "0.0" }); // snowed under in winter
  areas.push(...scatter(scene, pebbleGeometry(), stony, spots.pebbles, RANGE.stones, 5), ...scatter(scene, twigGeometry(), stony, spots.twigs, RANGE.stones, 8));
  const { high: tall } = plants("grass");
  const blade = plantMaterial(tuftMaterial(), { range: BLADES, to: BLADES, high: tall, time });
  areas.push(...scatter(scene, tuftGeometry(tall), blade, spots.grass.filter((g) => g.s >= 0.5), BLADES, 5));
  areas.push(...scatter(scene, tuftGeometry(tall, 26), blade, spots.grass.filter((g) => g.s < 0.5), BLADES, 7));
  for (const kind of ["grass", "fern", "mushrooms"]) {
    const { geometry, material, high } = plants(kind);
    areas.push(...scatter(scene, geometry, plantMaterial(material, { range: RANGE[kind], from: kind === "grass" ? BLADES : 0, high, time, tint: TINT[kind] }), spots[kind], RANGE[kind], kind === "grass" ? 9 : 7));
  }
  castForest(
    items.filter((it) => /^(oak|pine)/.test(it.kind)).map((it) => ({ x: it.x, z: it.z, s: it.s, oak: it.kind.startsWith("oak") })),
    noise,
    // Shafts of light fall on the path and into the clearing.
    (x, z) => Math.max(1 - smoothstep(pathDistance(x, z), 2, 7), (1 - smoothstep(Math.hypot(x - SHRINE.x, z - SHRINE.z), 7, 14)) * 1.2),
  );
  const mesh = new THREE.Mesh(groundGeometry(), groundMaterial(t, groundMask(items)));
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
