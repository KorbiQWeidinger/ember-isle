// Trees, stones and tufts of grass. Every kind is one model in up to three levels of detail, chosen by distance.
import * as THREE from "three";
import { inCrag, onStairs, planCrags } from "./gorge.js";
import { topAt, offGround, offStream, STREAM } from "./levels.js";
import { GATE, RIDGE } from "./plan.js";

const NEAR = 11; // m with every leaf
const FAR = 32;
const CLOSE = [4, 10]; // the same two for grass and flowers
const CASTING = 17; // m around her within which things throw a shadow
const EVERY = 0.2; // s between two choices of detail

/** The same woods every time. */
function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const { hypot, abs, min, PI } = Math;

/** Every plant and stone: { kind, x, z, turn, size, r }, r being the radius nobody walks through. */
export function planWoods() {
  const rnd = random(4711);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const items = [];
  const put = (kind, x, z, size, r) => items.push({ kind, x, z, size, r, turn: rnd() * PI * 2 });
  const crags = planCrags();
  const inRock = (x, z) => crags.some((crag) => inCrag(crag, x, z, 0.4));
  // Trees on the slopes on both sides, thick near the houses, thinner towards the mountains
  for (let tries = 0, n = 0; n < 700 && tries < 60000; tries++) {
    const [x, z] = [(rnd() - 0.5) * 160, -88 + rnd() * 160];
    const off = offGround(x, z);
    const water = offStream(x, z);
    if (off < 4.4 || water < 5) continue; // the camera behind her needs the room
    if (z < -31 && abs(hypot(x - STREAM[0][0], z - STREAM[0][1] - 7) - 11) < 2.6) continue; // the rock at the head of the gorge
    if (hypot(x - GATE.x, z - GATE.z) < 9) continue; // nothing hangs over the gate
    if (z > 20 && abs(x - GATE.x) < 5.5 + (z - 20) * 0.12) continue; // the view along the road
    if (z < -30 && z > RIDGE.z - 3 && abs(x - RIDGE.x) < (z < RIDGE.z + 7 ? 6 : 3)) continue; // and of the ridge
    if (rnd() > (off < 16 ? 0.95 : off < 34 ? 0.75 : 0.5) || inRock(x, z)) continue;
    const golden = off > 6 && rnd() < (off < 18 ? 0.58 : 0.22) + z * 0.006;
    const space = golden ? 3.4 : 2.3;
    if (items.some((p) => hypot(p.x - x, p.z - z) < space)) continue;
    put(golden ? (rnd() < 0.35 ? "maple" : "golden") : "conifer", x, z, golden ? 0.8 + rnd() * 0.45 : 0.75 + rnd() * 0.65, 0.6);
    n++;
  }
  for (let tries = 0, n = 0; n < 80 && tries < 4000; tries++) {
    const [x, z] = [(rnd() - 0.5) * 60, -30 + rnd() * 74];
    const off = offGround(x, z);
    if (off < 0.9 || off > 7 || offStream(x, z) < 3.4 || items.some((p) => hypot(p.x - x, p.z - z) < 1.7)) continue;
    const kind = pick(["boulders", "bush", "bush", "bush-green", "bush"]);
    put(kind, x, z, 0.6 + rnd() * 0.6, 0.7);
    n++;
  }
  return items;
}

/** Grass, flowers, ferns and fallen leaves, thicker where they grow together. */
function plants(ground, trees, houses) {
  const rnd = random(99);
  const items = [];
  const put = (kind, x, z, size) => items.push({ kind, x, z, turn: rnd() * PI * 2, size, r: 0 });
  const patch = (x, z) => Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) + Math.sin(z * 0.37 + x * 0.11) * 0.9; // -2 to 2
  for (let i = 0; i < 40000 && items.length < 5200; i++) {
    const [x, z] = [-30 + rnd() * 60, -32 + rnd() * 78];
    if (offGround(x, z) > 9 || offStream(x, z) < 2.8) continue;
    const bare = ground.bare(x, z);
    if (bare > 0.42 || onStairs(x, z) || houses.covers(x, z, 0.25)) continue;
    const thick = patch(x, z);
    if (rnd() > 0.55 + thick * 0.22) continue;
    const kind = rnd();
    const edge = bare > 0.08;
    if (kind < 0.72) put("grass", x, z, 0.75 + rnd() * 0.7);
    else if (kind < 0.84) put("grass-tall", x, z, 0.6 + rnd() * 0.6);
    else if (kind < 0.93) put(thick > 0.3 || edge ? "flowers" : "grass", x, z, 0.7 + rnd() * 0.5);
    else if (kind < 0.965) put("fern", x, z, 0.8 + rnd() * 0.7);
    else put("leaves", x, z, 0.7 + rnd() * 0.7);
  }
  // Under the maples and golden trees, and blown over the ledges
  for (const tree of trees) if (["maple", "golden"].includes(tree.kind) && offGround(tree.x, tree.z) < 8) for (let i = 0; i < 4; i++) put("leaves", tree.x + (rnd() - 0.5) * 5, tree.z + (rnd() - 0.5) * 5, 0.8 + rnd() * 0.8);
  for (let i = 0; i < 46; i++) {
    const [x, z] = [(rnd() - 0.5) * 40, -24 + rnd() * 44];
    if (offGround(x, z) < -0.3 && !houses.covers(x, z, 0.3)) put("leaves", x, z, 0.5 + rnd() * 0.4);
  }
  return items;
}

/** Leaves and grass move in the wind, and snow lies on what looks up. */
export function outdoors(material, time, snow) {
  if (material.userData.outdoors) return;
  material.userData.outdoors = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = time;
    shader.uniforms.snow = snow;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float wind;").replace("#include <project_vertex>", /* glsl */ `
      #ifdef USE_INSTANCING
        vec3 rooted = (instanceMatrix * vec4(transformed, 1.0)).xyz - instanceMatrix[3].xyz;
        float gust = sin(wind * 0.7 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.13) + 0.5 * sin(wind * 1.7 + instanceMatrix[3].z);
        transformed.x += min(rooted.y * rooted.y, 60.0) * WINDY * gust / length(instanceMatrix[1].xyz);
      #endif
      #include <project_vertex>`).replace("WINDY", (material.name.includes("plants") ? 0.05 : material.name.includes("trees") ? 0.0007 : 0).toFixed(4));
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float snow;")
      .replace("#include <emissivemap_fragment>", "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.54, 0.62), snow * 0.85 * smoothstep(0.25, 0.75, dot(normal, normalize(viewMatrix[1].xyz))));\n#include <emissivemap_fragment>");
  };
  material.customProgramCacheKey = () => `town outdoors ${material.name}`;
}

/** kit: piece -> its levels of detail, the finest first. */
export function createWoods(scene, kit, ground, houses) {
  const time = { value: 0 };
  const items = planWoods();
  const tints = { maple: [0xffffff, 0xffe0c8, 0xf0d0d0], golden: [0xffffff, 0xffd8a8, 0xffc498], conifer: [0xffffff, 0xd8e8d0, 0xc4dcea], bush: [0xffffff, 0xffe0c0] };
  const kinds = new Map();
  for (const item of [...items, ...plants(ground, items, houses)]) kinds.set(item.kind, [...(kinds.get(item.kind) ?? []), item]);

  const sets = [];
  for (const [kind, list] of kinds) {
    const levels = kit[kind];
    const small = levels[0].material.name.includes("plants");
    outdoors(levels[0].material, time, ground.snow);
    const make = (level, caster) => {
      const mesh = new THREE.InstancedMesh(level.geometry, level.material, list.length);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = !caster;
      scene.add(mesh);
      return mesh;
    };
    const meshes = levels.map((level) => make(level));
    const spots = list.map((item) => {
      const at = new THREE.Matrix4().compose(new THREE.Vector3(item.x, topAt(item.x, item.z) - (item.r > 0.6 ? 0.12 : item.r ? 0.2 : 0.02), item.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.turn), new THREE.Vector3().setScalar(item.size));
      const shades = tints[item.kind];
      return { item, at, tint: shades && new THREE.Color(shades[Math.floor(item.turn * 97) % shades.length]) };
    });
    // What throws a shadow is not always in the picture, so shadows have a mesh of their own.
    let caster = null;
    if (!small) {
      caster = make(levels[min(1, levels.length - 1)], true);
      caster.castShadow = true;
      caster.userData.casting = 0;
      caster.onBeforeShadow = () => (caster.count = caster.userData.casting);
      caster.onBeforeRender = caster.onAfterRender = () => (caster.count = 0);
    }
    sets.push({ meshes, spots, caster, small });
  }

  const view = new THREE.Vector3();
  let wait = 0;
  return {
    items,
    time,
    update(dt, camera, her) {
      time.value = (time.value + dt) % 1000;
      wait -= dt;
      if (wait > 0) return;
      wait = EVERY;
      camera.getWorldDirection(view);
      for (const { meshes, spots, caster, small } of sets) {
        const n = meshes.map(() => 0);
        let casting = 0;
        const [near, middle] = small ? CLOSE : [NEAR, FAR];
        for (const { item, at, tint } of spots) {
          const [dx, dz] = [item.x - camera.position.x, item.z - camera.position.z];
          const far = hypot(dx, dz);
          if (caster && casting < spots.length && hypot(item.x - her.x, item.z - her.z) < CASTING) caster.setMatrixAt(casting++, at);
          if (small ? far > 30 : far > 130) continue;
          if (far > 9 && dx * view.x + dz * view.z < far * 0.25) continue; // behind the camera
          const level = min(meshes.length - 1, far < near ? 0 : far < middle ? 1 : 2);
          if (tint) meshes[level].setColorAt(n[level], tint);
          meshes[level].setMatrixAt(n[level]++, at);
        }
        meshes.forEach((mesh, i) => {
          mesh.count = n[i];
          mesh.visible = n[i] > 0;
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        });
        if (caster) {
          caster.visible = casting > 0;
          caster.count = caster.userData.casting = casting;
          caster.instanceMatrix.needsUpdate = true;
        }
      }
    },
  };
}
