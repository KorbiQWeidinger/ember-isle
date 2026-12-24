// Trees, stones and tufts of grass. Every kind is one model in up to three levels of detail, chosen by distance.
import * as THREE from "three";
import { CLEARING, PATH, TOWN } from "./plan.js";

const NEAR = 15; // m with every leaf
const FAR = 42; // m from which a tree is a picture of itself
const CASTING = 17; // m around her within which things throw a shadow
const EVERY = 0.2; // s between two choices of detail

/** The same woods every time. */
function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const { hypot, abs, max, min, PI } = Math;

/** m to the edge of the way through the woods; below 0 is on it. */
export function offPath(x, z) {
  let best = hypot(x - CLEARING.x, z - CLEARING.z) - CLEARING.r;
  for (let i = 1; i < PATH.length; i++) {
    const [ax, az, ar] = PATH[i - 1];
    const [bx, bz, br] = PATH[i];
    const k = min(1, max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    best = min(best, hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k) - (ar + (br - ar) * k));
  }
  return best;
}
/** m to the town wall; below 0 is in the town. */
export function offTown(x, z) {
  const qx = abs(x - TOWN.x) - TOWN.halfX + TOWN.round;
  const qz = abs(z - TOWN.z) - TOWN.halfZ + TOWN.round;
  return hypot(max(qx, 0), max(qz, 0)) + min(max(qx, qz), 0) - TOWN.round;
}

/** Every plant and stone: { kind, x, z, turn, size, r }, r being the radius nobody walks through. */
export function planWoods() {
  const rnd = random(4711);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const items = [];
  const put = (kind, x, z, size, r) => items.push({ kind, x, z, size, r, turn: rnd() * PI * 2 });
  // Trees: thick beside the way, thinner further out, none in front of the town
  for (let tries = 0, n = 0; n < 420 && tries < 30000; tries++) {
    const [x, z] = [(rnd() - 0.5) * 150, -58 + rnd() * 185];
    const path = offPath(x, z);
    const town = offTown(x, z);
    if (path < 1.2 || town < 4) continue;
    if (z < 50 && abs(x) < 9 + (z - 30) * 0.4 && z > 28) continue; // the view of the gate
    if (rnd() > (path < 10 ? 1 : path < 26 ? 0.4 : 0.16) + (town < 14 ? 0.2 : 0)) continue;
    const golden = rnd() < 0.5 + (z - 30) * 0.004;
    const space = golden ? 3.8 : 2.7;
    if (items.some((p) => hypot(p.x - x, p.z - z) < space)) continue;
    put(golden ? pick(["oak_golden", "oak_red", "oak_great"]) : pick(["pine_spire", "pine_fir", "pine_tall", "pine_cedar"]), x, z, 0.8 + rnd() * 0.5, 0.55);
    n++;
  }
  for (let tries = 0, n = 0; n < 46 && tries < 4000; tries++) {
    const [x, z] = [-32 + rnd() * 62, 36 + rnd() * 74];
    const path = offPath(x, z);
    if (path < -0.4 || path > 3 || items.some((p) => hypot(p.x - x, p.z - z) < 1.7)) continue;
    put(pick(["rock_mossy", "rock_heap", "stump", "rock_mossy", "log"]), x, z, 0.6 + rnd() * 0.7, 0.75);
    n++;
  }
  return items;
}

function tufts(ground) {
  const rnd = random(99);
  const items = [];
  for (let i = 0; i < 14000 && items.length < 2600; i++) {
    const [x, z] = [-34 + rnd() * 68, -28 + rnd() * 136];
    const inTown = offTown(x, z) < 0;
    if (!inTown && offPath(x, z) > 7) continue;
    if (ground.bare(x, z) > 0.25 || (inTown && rnd() < 0.55)) continue;
    items.push({ kind: rnd() < 0.9 ? "grass" : "fern", x, z, turn: rnd() * PI * 2, size: 0.7 + rnd() * 0.7, r: 0 });
  }
  return items;
}

/** Leaves cut out of a picture, lit from both sides. */
function leaves(material, time, snow) {
  material.alphaTest = 0.45;
  material.alphaToCoverage = true;
  material.side = THREE.DoubleSide;
  material.roughness = 1;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = time;
    shader.uniforms.snow = snow;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float wind;").replace("#include <project_vertex>", /* glsl */ `
      #ifdef USE_INSTANCING
        vec3 rooted = (instanceMatrix * vec4(transformed, 1.0)).xyz - instanceMatrix[3].xyz;
        float gust = sin(wind * 0.7 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.13) + 0.5 * sin(wind * 1.7 + instanceMatrix[3].z);
        transformed.x += rooted.y * rooted.y * 0.0007 * gust / length(instanceMatrix[1].xyz);
      #endif
      #include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float snow;")
      .replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.45, 0.52), snow * 0.7 * smoothstep(-0.1, 0.8, dot(normalize(vNormal), normalize(viewMatrix[1].xyz))));")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.0);\nmaterial.specularF90 = 0.0;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.12;");
  };
  material.customProgramCacheKey = () => "town leaves";
}

/** models: loaded glTF scenes with nodes named kind_0 (finest) to kind_2. */
export function createWoods(scene, models, ground) {
  const time = { value: 0 };
  const items = planWoods();
  const parts = new Map();
  for (const model of models) {
    model.updateMatrixWorld(true);
    model.traverse((o) => o.isMesh && parts.set(o.name, { geometry: o.geometry, material: o.material, base: o.matrixWorld.clone() }));
  }
  const prepared = new Set();
  const kinds = new Map();
  for (const item of [...items, ...tufts(ground)]) kinds.set(item.kind, [...(kinds.get(item.kind) ?? []), item]);

  const sets = [];
  for (const [kind, list] of kinds) {
    const levels = [0, 1, 2].map((i) => parts.get(`${kind}_${i}`)).filter(Boolean);
    if (!levels.length) continue;
    const small = /^(grass|fern)/.test(kind);
    for (const { material } of levels) {
      if (prepared.has(material)) continue;
      prepared.add(material);
      if (small || /^(oak|pine)/.test(kind)) leaves(material, time, ground.snow);
    }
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
      const at = new THREE.Matrix4().compose(new THREE.Vector3(item.x, item.r > 0.6 ? -0.12 : -0.04, item.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.turn), new THREE.Vector3().setScalar(item.size));
      return { item, at: levels.map((level) => at.clone().multiply(level.base)) };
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
    update(dt, camera, her) {
      time.value = (time.value + dt) % 1000;
      wait -= dt;
      if (wait > 0) return;
      wait = EVERY;
      camera.getWorldDirection(view);
      for (const { meshes, spots, caster, small } of sets) {
        const n = meshes.map(() => 0);
        let casting = 0;
        for (const { item, at } of spots) {
          const [dx, dz] = [item.x - camera.position.x, item.z - camera.position.z];
          const far = hypot(dx, dz);
          if (caster && casting < spots.length && hypot(item.x - her.x, item.z - her.z) < CASTING) caster.setMatrixAt(casting++, at[min(1, at.length - 1)]);
          if (small ? far > 34 : far > 130) continue;
          if (far > 9 && dx * view.x + dz * view.z < far * 0.25) continue; // behind the camera
          const level = min(meshes.length - 1, far < NEAR ? 0 : far < FAR ? 1 : 2);
          meshes[level].setMatrixAt(n[level]++, at[level]);
        }
        meshes.forEach((mesh, i) => {
          mesh.count = n[i];
          mesh.visible = n[i] > 0;
          mesh.instanceMatrix.needsUpdate = true;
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
