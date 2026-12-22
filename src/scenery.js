// The forest (public/trees.glb, see trees.js), and rocks, village gate, walls and ice (public/world.glb, tools/world/).
// Every kind is drawn as copies of one model in up to three levels of detail, chosen for each copy by its distance.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CLEARING, EDGE, GATE, HUB, PATHS, SHRINE } from "./layout.js";
import { SUN } from "./sky.js";
import { edgeDistance, groundHeight, isOpenGround } from "./terrain.js";
import { isTree, leafy, OAKS, PINES } from "./trees.js";
import { wintry } from "./winter.js";

const ROCKS = ["rock_heap", "rock_mossy", "rock_mossy", "stump", "log"];

const NEAR = 12; // m within which a copy is drawn in full detail
const FAR = 30; // m from which trees are drawn with the fewest triangles
const CASTING = 15; // m around the player within which it throws a shadow

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// --- where things stand ----------------------------------------------------------

/** Every copy: { kind, x, y, z, turn, s, color, r } where r is the radius she cannot enter. */
function plan() {
  const rnd = random(4711);
  const items = [];
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  // No two trees quite alike: a little lighter or darker, warmer or cooler.
  const color = () => {
    const [light, warm] = [0.86 + rnd() * 0.26, (rnd() - 0.5) * 0.14];
    return new THREE.Color(light * (1 + warm), light, light * (1 - warm));
  };
  const put = (kind, x, z, { s = 1, turn = rnd() * 6.3, r = 0, sink = 0, y = groundHeight(x, z) } = {}) =>
    items.push({ kind, x, y: y - sink, z, turn, s, r, color: isTree(kind) ? color() : null });

  // Placed by hand, because she walks past them.
  put("gate", GATE.x, GATE.z, { turn: GATE.turn });
  put("oak_great", -7.6, -7.4, { s: 1.0, turn: 0.4, r: 0.75, sink: 0.08 });
  put("oak_golden", 13.0, 1.6, { s: 1.0, turn: 2, r: 0.6, sink: 0.05 });
  put("oak_red", -8.6, -25.4, { s: 1.05, turn: 2.6, r: 0.6, sink: 0.08 });
  put("pine_cedar", 5.9, -27.6, { s: 0.9, turn: 1.2, r: 0.7, sink: 0.05 });
  put("pine_fir", -13.4, -44, { s: 1.0, turn: 4, r: 0.5, sink: 0.05 });
  put("rock_standing", 3.7, -26, { s: 1.1, turn: 0.4, r: 0.7, sink: 0.3 });
  put("rock_mossy", -5.3, -11.4, { s: 0.8, turn: 1.4, r: 0.95, sink: 0.24 });
  put("stump", -10.6, -1.5, { s: 0.9, turn: 1, r: 0.7, sink: 0.04 });
  put("rock_heap", 6.7, -34, { s: 1.1, turn: 2.2, r: 1.0, sink: 0.06 });
  put("log", -9.6, -13.6, { s: 1.0, turn: 0.5, r: 0.9, sink: 0.06 });

  // A ring of old standing stones around the clearing, open towards the path.
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.5 + ((i + 1.15) / 10.3) * Math.PI * 2;
    const [x, z] = [SHRINE.x + Math.cos(a) * (CLEARING - 0.6), SHRINE.z + Math.sin(a) * (CLEARING - 0.6)];
    if (edgeDistance(x, z) > 0.4) put("rock_standing", x, z, { s: 1.15 + rnd() * 0.5, turn: -a - Math.PI / 2 + (rnd() - 0.5) * 0.6, r: 0.75, sink: 0.42 });
  }

  // The village wall, to both sides of the gate and out into the trees.
  const LENGTH = 2.3;
  for (const side of [-1, 1]) {
    let x = GATE.x + side * 1.95;
    let z = GATE.z + 0.05;
    let a = side < 0 ? Math.PI : 0;
    for (let i = 0; i < 6; i++) {
      a += side * (i ? -0.045 - 0.05 * rnd() : 0.02);
      const [dx, dz] = [Math.cos(a), -Math.sin(a) * side];
      const [mx, mz] = [x + (dx * LENGTH) / 2, z + (dz * LENGTH) / 2];
      put("stone_wall", mx, mz, { turn: -Math.atan2(dz, dx) + (i % 2) * Math.PI, s: 1 + 0.06 * rnd(), sink: 0.05 });
      items.at(-1).wall = LENGTH / 2;
      x += dx * LENGTH;
      z += dz * LENGTH;
    }
  }

  const free = (x, z, r) => items.every((p) => Math.hypot(p.x - x, p.z - z) > r + (p.wall ? 1.2 : p.space ?? p.r));
  // Rocks and stumps along the edge she can reach.
  for (let tries = 0, n = 0; n < 26 && tries < 4000; tries++) {
    const a = rnd() * Math.PI * 2;
    const [x, z] = [HUB.x + Math.cos(a) * rnd() * 38, HUB.z + Math.sin(a) * rnd() * 38];
    const e = edgeDistance(x, z);
    if (e > 0.6 || e < -1 || z < -52 || !isOpenGround(x, z, 1.2) || !free(x, z, 2.6)) continue;
    const kind = pick(ROCKS);
    put(kind, x, z, { s: 0.75 + rnd() * 0.7, r: 0.8, sink: kind === "rock_mossy" ? 0.28 : 0.1 });
    n++;
  }
  // The forest: golden leaf trees around the village, dark pines towards the ice.
  const far = [];
  for (let tries = 0; far.length < 235 && tries < 30000; tries++) {
    const [x, z] = [-48 + rnd() * 94, -76 + rnd() * 108];
    const out = -edgeDistance(x, z);
    if (out < 0.8 || out > 32) continue;
    if (rnd() > (out < 9 ? 1 : out < 18 ? 0.45 : 0.2)) continue;
    // Free view over the clearing to the ice.
    if (z < -50 && Math.abs(x - SHRINE.x - (z + 50) * 0.1) < 9 + (-50 - z) * 0.35) continue;
    const north = THREE.MathUtils.clamp((-z - 6) / 34, 0, 1);
    const kind = rnd() < 0.72 - 0.6 * north ? pick(OAKS) : pick(PINES);
    const space = kind.startsWith("oak") ? 3.6 : 2.5;
    if (!isOpenGround(x, z, 1.5) || !free(x, z, space)) continue;
    put(kind, x, z, { s: 0.75 + rnd() * 0.5, sink: 0.15 + (kind.startsWith("oak") ? 0.12 : 0) });
    items.at(-1).space = space * 0.8;
    items.at(-1).r = 0;
    far.push(items.at(-1));
  }
  // The wall of ice behind the clearing: this is where winter stands today.
  for (let i = 0; i < 9; i++) {
    const a = -2.35 + (i / 8) * 1.62;
    const d = 41 + rnd() * 4;
    const x = SHRINE.x + Math.cos(a) * d * 1.1;
    const z = -38 + Math.sin(a) * d;
    put("ice_wall", x, z, { s: 1.0 + rnd() * 0.55, turn: -a - Math.PI / 2 + (rnd() - 0.5) * 0.5 + (i % 2) * Math.PI, sink: 1.5 });
  }
  for (const [x, z, s, turn] of [[-12.5, -61, 0.9, 1], [-6, -64, 1.25, 2.4], [2.5, -62.5, 1.0, 4], [9.5, -60, 0.8, 5.2], [-17.5, -57, 0.7, 0.3], [5.5, -56.8, 0.45, 2]])
    put("ice_block", x, z, { s, turn, sink: 0.4 });
  for (const [x, z, s, turn, r] of [[-7.2, -54.6, 1.5, 2.2, 0], [0.8, -55.6, 1.9, 0.6, 0], [3.4, -53.6, 1.1, 5, 0], [-10.2, -53, 1.2, 3.4, 0], [-2.4, -57.5, 2.4, 1.7, 0]]) put("ice_spike", x, z, { s, turn, r, sink: 0.12 });
  for (const [x, z, s, turn] of [[-13.5, -66, 1.0, 0.5], [5.8, -67, 1.15, -0.35]]) put("ice_fall", x, z, { s, turn, sink: 0.4 });
  return items;
}

export const ITEMS = plan();

/** The evening sun falls through gaps in the forest onto the path: trees that would shade it throw no shadow. */
const flat = Math.hypot(SUN.x, SUN.z);
const [toSunX, toSunZ, rise] = [SUN.x / flat, SUN.z / flat, SUN.y / flat];
const onPath = PATHS.flatMap((line) =>
  line.slice(1).flatMap(([x, z], i) => [0, 0.25, 0.5, 0.75].map((k) => [THREE.MathUtils.lerp(line[i][0], x, k), THREE.MathUtils.lerp(line[i][1], z, k)])),
);
function shadesPath({ kind, x, z, s }) {
  if (!isTree(kind)) return false;
  const [wide, high] = kind.startsWith("oak") ? [4.4 * s, 10 * s] : [2.8 * s, 13 * s];
  return onPath.some(([px, pz]) => {
    const ahead = (x - px) * toSunX + (z - pz) * toSunZ;
    const beside = Math.abs((x - px) * toSunZ - (z - pz) * toSunX);
    return ahead > 0 && beside < wide + 1 && (ahead - wide) * rise < high;
  });
}

// Heights in metres that keep the camera from looking through things.
const TALL = { rock_standing: 2, rock_heap: 1.6, rock_mossy: 1.2, stump: 0.9, log: 0.9 };

const GATE_POSTS = [-1.68, 1.68].map((x) => ({ type: "circle", x, z: 0, r: 0.72, h: 4 }));
/** What stands in her way, for loadProps(). */
export const SOLIDS = ITEMS.filter((p) => p.r > 0 || p.wall || p.kind === "gate").map((p) => ({
  position: [p.x, 0, p.z],
  rotationY: p.turn,
  colliders:
    p.kind === "gate"
      ? GATE_POSTS
      : p.wall
        ? [{ type: "box", x: 0, z: 0, hx: p.wall, hz: 0.26, h: 0.9 }]
        : [{ type: "circle", x: 0, z: 0, r: p.r * p.s, h: (TALL[p.kind] ?? 4) * p.s }],
}));

// --- drawing them ------------------------------------------------------------------

function iceLight(material) {
  material.roughness = 0.32;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
      diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.02, 0.12, 0.22)); // no black in its cracks
      diffuseColor.rgb = mix(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.72) * vec3(1.02, 0.86, 0.80), diffuseColor.rgb, uChill); // the evening colours it too
      // Light travels through ice: it never turns quite dark, and its edges shine.
      float through = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);
      totalEmissiveRadiance += diffuseColor.rgb * mix(0.08, 0.16, uChill) + vec3(0.10, 0.28, 0.42) * through * 0.4;`,
    );
  };
}

/** Returns part(name), which gives the { geometry, material, base } of a piece; names end in _0 for the finest detail. */
export async function loadPieces(urls = ["./world.glb", "./trees.glb"]) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const models = await Promise.all([urls].flat().map(async (url) => (await loader.loadAsync(url)).scene));
  for (const model of models) model.updateMatrixWorld(true);
  return (name) => {
    const mesh = models.map((model) => model.getObjectByName(name)).find(Boolean);
    if (!mesh) return null;
    // meshopt stores positions in small whole numbers and puts the size into the node.
    const material = mesh.material;
    if (material.map) material.map.anisotropy = 4;
    const kind = name.slice(0, -2);
    const ice = kind.startsWith("ice");
    if (isTree(kind)) leafy(material, kind);
    else {
      if (ice) iceLight(material);
      else material.color.setScalar(1.2);
      wintry(material, { ice, settle: 0.95, base: true });
    }
    return { geometry: mesh.geometry, material, base: mesh.matrixWorld.clone() };
  };
}

export async function loadScenery(scene) {
  const part = await loadPieces();
  const kinds = new Map();
  const up = new THREE.Vector3(0, 1, 0);
  for (const it of ITEMS) {
    if (!kinds.has(it.kind)) kinds.set(it.kind, { near: part(`${it.kind}_0`), far: part(`${it.kind}_1`), least: part(`${it.kind}_2`), items: [] });
    kinds.get(it.kind).items.push(it);
  }
  const sets = [];
  for (const [kind, { near, far, least, items }] of kinds) {
    near.geometry.computeBoundingSphere();
    const reach = near.geometry.boundingSphere.clone().applyMatrix4(near.base);
    const make = (p, colored = true) => {
      const m = new THREE.InstancedMesh(p.geometry, p.material, items.length);
      m.frustumCulled = false; // done per copy below
      m.count = 0;
      if (colored && items[0].color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
      scene.add(m);
      return m;
    };
    const levels = [near, far ?? near, least ?? far ?? near].map((p) => {
      const m = make(p);
      m.receiveShadow = true;
      return m;
    });
    // Shadows need what stands around the player, in view or not: this one is only drawn for the shadow map.
    const caster = make(far ?? near, false);
    caster.castShadow = true;
    caster.userData.casting = 0;
    caster.onBeforeShadow = () => (caster.count = caster.userData.casting);
    caster.onBeforeRender = caster.onAfterRender = () => (caster.count = 0);
    const copies = items.map((it) => {
      const place = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion().setFromAxisAngle(up, it.turn), new THREE.Vector3(it.s, it.s, it.s));
      return {
        it,
        casts: !shadesPath(it),
        at: [near, far ?? near, least ?? far ?? near].map((p) => new THREE.Matrix4().multiplyMatrices(place, p.base)),
        sphere: reach.clone().applyMatrix4(place),
        close: false,
      };
    });
    const big = /^(ice_wall|gate)/.test(kind) ? 1.7 : /^(rock|stump|log|stone)/.test(kind) ? 0.7 : 1;
    sets.push({ levels, caster, copies, near: NEAR * big });
  }

  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();
  function update(camera, player) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const fog = scene.fog.far;
    for (const { levels, caster, copies, near } of sets) {
      const n = [0, 0, 0];
      let casting = 0;
      for (const c of copies) {
        const { it, sphere } = c;
        const away = Math.hypot(it.x - camera.position.x, it.z - camera.position.z);
        if (c.casts && Math.hypot(it.x - player.x, it.z - player.z) < CASTING) caster.setMatrixAt(casting++, c.at[1]);
        if (away > fog + sphere.radius || !frustum.intersectsSphere(sphere)) continue;
        c.close = away < near * (c.close ? 1.08 : 1);
        const l = c.close ? 0 : away < FAR ? 1 : 2;
        levels[l].setMatrixAt(n[l], c.at[l]);
        if (it.color) levels[l].instanceColor.setXYZ(n[l], it.color.r, it.color.g, it.color.b);
        n[l]++;
      }
      levels.forEach((m, l) => {
        m.count = n[l];
        m.visible = n[l] > 0;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      });
      caster.visible = casting > 0;
      caster.count = casting; // the shadow pass skips meshes without instances
      caster.userData.casting = casting;
      caster.instanceMatrix.needsUpdate = true;
    }
  }

  // The crown of ice that breaks out of the ground around the crystal.
  const p = part("ice_crown_0");
  const crown = new THREE.Group();
  const body = new THREE.Mesh(p.geometry, p.material);
  body.applyMatrix4(p.base);
  body.castShadow = body.receiveShadow = true;
  crown.add(body);
  crown.position.set(SHRINE.x, -5, SHRINE.z);
  crown.rotation.y = 0.2;
  crown.visible = false;
  scene.add(crown);

  return { update, crown };
}
