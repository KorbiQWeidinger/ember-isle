// The menu in 3D: the heroine as she is right now, her health as ember crystals, and the four carved stones with
// what they lead to. Everything stands in a scene of its own. Distances are in heights of the window: (0, 0) is its middle.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createSway } from "../sway.js";
import { gemMaterial, metalSurroundings } from "../crystal.js";
import { NOISE } from "../transform.js";
import { createBackdrop } from "./backdrop.js";

const FOV = 26;
const DEPTH = 10;
export const HEIGHT = 2 * DEPTH * Math.tan(THREE.MathUtils.degToRad(FOV / 2)); // of the window, at that depth
const { lerp, damp, clamp } = THREE.MathUtils;

/** Where the things of the menu lie, and what they are. ice: not in the game yet. */
export const STONES = {
  map: { at: [0, 1], thing: "map", ice: true, size: 1.14, turn: [0.55, 0.16, 0.5], twist: 0, block: [0.78, 0.56, 0.44] },
  items: { at: [1, 0], thing: "satchel", ice: true, size: 0.68, turn: [0.08, -0.35, 0.06], twist: 0.79, block: [1.26, 1.22, 0.74] },
  controls: { at: [0, -1], thing: "controller", size: 0.86, turn: [-0.3, 0.18, -0.12], twist: 1.57 },
  story: { at: [-1, 0], thing: "tome", size: 0.74, turn: [0.06, 0.5, -0.12], twist: 2.36 },
};

// How she is shown: the height of her that fills the window, and what of her is in its middle. In metres.
const PORTRAIT = {
  hero: { tall: 1.7, see: 1.16, middle: 1.24, turn: 0.42, clip: "idle", stands: [[0, 0, 1.1, 0.8, 0.6], [0.14, 0.03, 0.34, 0.5, 0.9], [-0.14, 0.03, 0.34, 0.5, 0.9]] }, // on an upright phone only down to her belt, where she fades away
  fox: { tall: 1.02, most: 0.49, turn: 0.62, clip: "idle", stands: [[0, 0, 0.75, 1.6, 0.75], [0, 0.3, 0.5, 0.45, 0.8], [0, -0.35, 0.45, 0.45, 0.8]] },
};

/** Frost over a material, and fire in its carving. */
function enchant(material, uniforms, glow) {
  const m = material.clone();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { glowMap: { value: glow ?? null } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nvarying vec2 vGlowUv;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;\nvGlowUv = uv;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vAt;\nvarying vec2 vGlowUv;\nuniform float ice;\nuniform float fire;\nuniform float cold;\nuniform float time;\nuniform sampler2D glowMap;\n${NOISE}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (ice > 0.0) {
          float n = bNoise(vAt * 5.0) * 0.55 + bNoise(vAt * 13.0) * 0.3 + bNoise(vAt * 41.0) * 0.15;
          float cover = smoothstep(0.0, 0.25, ice * 1.4 - n);
          float light = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          vec3 frozen = mix(vec3(0.015, 0.07, 0.13), vec3(0.34, 0.60, 0.76), clamp(light * 1.5 / (0.35 + light * 1.6) + n * 0.35 - 0.16, 0.0, 1.0));
          ${glow ? "frozen *= 0.42 + 0.2 * cold;" : "frozen = mix(pow(diffuseColor.rgb, vec3(0.8)) * 2.2, frozen, 0.1);"}
          diffuseColor.rgb = mix(diffuseColor.rgb, frozen, cover * 0.97);
          // Rime lies on everything that looks up.
          float rime = smoothstep(0.38, 0.72, normal.y * 0.8 + n * 0.5) * cover;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.86, 0.95), rime * ${glow ? 0.8 : 0.25});
          roughnessFactor = mix(roughnessFactor, 0.6 + 0.3 * n, cover);
          float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          totalEmissiveRadiance += vec3(0.10, 0.36, 0.52) * cover * (0.05 + 0.75 * rim * rim * rim);
        }
        ${glow ? `
        float frozenSeam = texture2D(glowMap, vGlowUv).r * cold;
        totalEmissiveRadiance += vec3(0.09, 0.38, 0.62) * frozenSeam * (0.45 + 0.7 * bNoise(vec3(vAt.xy * 6.0, time * 0.3)));
        float seam = texture2D(glowMap, vGlowUv).r * fire;
        if (seam > 0.0) {
          float flow = bNoise(vec3(vAt.xy * 4.5, time * 0.35)) * 0.65 + bNoise(vec3(vAt.xy * 13.0, time * 0.6)) * 0.35;
          totalEmissiveRadiance += mix(vec3(0.9, 0.10, 0.01), vec3(2.4, 0.95, 0.16), smoothstep(0.32, 0.72, flow)) * seam * (0.55 + 0.75 * flow);
          diffuseColor.rgb *= 1.0 - 0.7 * seam;
        }` : ""}`,
      )
      // Its light is so close that a few points would be endlessly bright, and the ice in front would smear them into blocks.
      .replace("#include <opaque_fragment>", "outgoingLight = min(outgoingLight, vec3(ice > 0.0 ? 0.9 : 6.0));\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => `menu${glow ? "-glow" : ""}`;
  return m;
}

/** Clear ice that bends what is behind it, milky in places, with rime on what looks up. milk: how much of it is milky. */
function iceMaterial(milk, thickness) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xe4f4ff, roughness: 0.1, transmission: 1, thickness, ior: 1.3, attenuationColor: 0x7cc4e6, attenuationDistance: 1.5,
    envMapIntensity: 2.6, specularIntensity: 0.45,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vAt;\nfloat milky;\n${NOISE}`)
      .replace("#include <normal_fragment_maps>", `
        vec3 bent = vec3(bNoise(vAt * 7.0), bNoise(vAt * 7.0 + 9.0), 0.5) - 0.5;
        normal = normalize(normal + bent * 0.30);`)
      .replace("#include <emissivemap_fragment>", `
        float cloud = bNoise(vAt * 3.1 + 2.0) * 0.6 + bNoise(vAt * 8.0) * 0.25 + bNoise(vAt * 23.0) * 0.15;
        float turned = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        float rime = smoothstep(0.55, 1.05, normal.y * 0.85 + cloud * 0.55);
        milky = clamp(${milk.toFixed(2)} * smoothstep(0.40, 0.72, cloud) + rime * 0.85 + turned * turned * 0.35, 0.0, 0.92);
        diffuseColor.rgb = mix(vec3(0.26, 0.56, 0.78), vec3(0.60, 0.84, 0.98), clamp(rime + cloud * 0.4, 0.0, 1.0));
        roughnessFactor = mix(roughnessFactor, 0.7, milky);
        totalEmissiveRadiance += vec3(0.03, 0.12, 0.19) * turned;`)
      .replace("#include <aomap_fragment>", "reflectedLight.directSpecular *= 0.12; reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.32, 0.38, 0.42));") // or lamps show as white dots
      .replace("#include <transmission_fragment>", THREE.ShaderChunk.transmission_fragment.replace("material.transmission = transmission;", "material.transmission = transmission * (1.0 - milky);").replace("mix( totalDiffuse, transmitted.rgb,", "mix( totalDiffuse, min(transmitted.rgb, vec3(0.9)),"));
  };
  m.customProgramCacheKey = () => `menu-ice-${milk}`;
  return m;
}

const chance = (i, seed) => Math.abs((Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453) % 1);

/** The block of ice that something is frozen into: flat sides, broken corners. */
function createBlock(material, [w, h, d], seed) {
  // Every point of a fine ball is pulled out to the nearest of a few planes.
  const planes = [];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (2 * (i + 0.5)) / 26;
    const a = i * 2.39996 + chance(i, seed) * 0.5;
    const r = Math.sqrt(1 - y * y);
    planes.push(new THREE.Vector4(r * Math.cos(a), y, r * Math.sin(a), 0.86 + 0.14 * chance(i, seed + 3)));
  }
  const geometry = new THREE.IcosahedronGeometry(1, 14);
  const at = geometry.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).normalize();
    let far = 9;
    for (const q of planes) {
      const along = p.x * q.x + p.y * q.y + p.z * q.z;
      if (along > 0.05) far = Math.min(far, q.w / along);
    }
    // squarer than a ball
    const square = (Math.abs(p.x) ** 5 + Math.abs(p.y) ** 5 + Math.abs(p.z) ** 5) ** -0.2;
    p.multiplyScalar(Math.min(far, 1.25) * square * 0.86);
    at.setXYZ(i, p.x * w, p.y * h, p.z * d);
  }
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

/** A lip of ice along the lower rim of a stone of radius 1, with icicles grown out of it. The word below stays free. */
function createIcicles(material, seed) {
  const R = 0.965;
  const parts = [];
  const lip = new THREE.SphereGeometry(1, 14, 90);
  const at = lip.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) { // a long drop, bent along the rim
    p.fromBufferAttribute(at, i);
    const a = p.y * 1.28;
    const thick = 0.085 * (1 + 0.3 * Math.sin(p.y * 9 + seed * 5) + 0.16 * Math.sin(p.y * 23 + seed));
    const r = R + p.x * thick * 0.9;
    at.setXYZ(i, Math.sin(a) * r, -Math.cos(a) * r, 0.06 + p.z * thick * 1.7);
  }
  lip.computeVertexNormals();
  parts.push(lip);
  [-1.12, -0.86, -0.6, 0.5, 0.74, 0.95, 1.2].forEach((angle, i) => {
    const a = angle + 0.08 * (chance(i, seed) - 0.5);
    const long = 0.17 + 0.23 * chance(i, seed + 1);
    const wide = 0.04 + 0.09 * long;
    const outline = [];
    for (let k = 0; k <= 10; k++) {
      const down = k / 10;
      outline.push(new THREE.Vector2(wide * (1 - down) ** 0.8 * (1 + 0.12 * Math.sin(down * 19 + i)) * (1 + 1.6 * Math.max(0, 0.22 - down)), -down * long));
    }
    outline[10].x = 0.0001;
    parts.push(new THREE.LatheGeometry(outline.reverse(), 12).translate(Math.sin(a) * R, -Math.cos(a) * R, 0.07));
  });
  const group = new THREE.Group();
  for (const g of parts) group.add(new THREE.Mesh(g, material));
  return group;
}

function softSpot() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) fade.addColorStop(i / 8, `rgba(255,255,255,${(1 - i / 8) ** 2.2})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// What is on the controller: name, middle and size, in its own units. The same places as in tools/menu/controller.py.
const PAD = [
  ["Y", 0.481, 0.469, 0.15], ["X", 0.36, 0.351, 0.15], ["B", 0.621, 0.34, 0.15], ["A", 0.499, 0.221, 0.15], ["Menu", 0.14, 0.36, 0.11],
  ["L", -0.497, 0.391, 0.2], ["R", 0.261, 0.101, 0.2],
];
function picture(draw) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.translate(64, 64);
  g.fillStyle = g.strokeStyle = "#fff";
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
const letter = (text) =>
  picture((g) => {
    g.font = '88px Marcellus, "Alegreya Sans", serif';
    g.textAlign = "center";
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = g.measureText(text);
    g.fillText(text, 0, (up - down) / 2);
  });
const ring = () =>
  picture((g) => {
    g.lineWidth = 7;
    g.beginPath();
    g.arc(0, 0, 44, 0, 7);
    g.stroke();
  });

// The stamina: a thread of molten gold between two bronze ends.
function createBar() {
  const uniforms = { time: { value: 0 }, full: { value: 1 } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 0.075),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform float time; uniform float full; varying vec2 vP;
        ${NOISE}
        void main() {
          // A long blade: straight in the middle, pointed at both ends.
          float half_ = 0.0125 * smoothstep(0.5, 0.455, abs(vP.x));
          float d = abs(vP.y) - half_;
          float px = fwidth(vP.y);
          float rim = smoothstep(0.0055 + px, 0.0055, d) * step(abs(vP.x), 0.498);
          float inside = smoothstep(px, 0.0, d + 0.0015);
          float x = vP.x + 0.47;
          float lit = smoothstep(0.006, -0.006, x - full * 0.94);
          float flow = bNoise(vec3(vP.x * 22.0 - time * 0.9, vP.y * 60.0, time * 0.25));
          vec3 gold = mix(vec3(0.42, 0.24, 0.05), vec3(1.0, 0.74, 0.32), flow * 0.75 + 0.35 * (1.0 - abs(vP.y) / 0.0125));
          gold += vec3(1.0, 0.8, 0.4) * smoothstep(0.02, 0.0, abs(x - full * 0.94)) * lit * step(full, 0.995);
          vec3 bronze = vec3(0.16, 0.085, 0.035) * (0.75 + 45.0 * max(vP.y, 0.0));
          vec3 c = mix(bronze, mix(vec3(0.030, 0.021, 0.016) * (0.35 + 1.3 * smoothstep(0.0125, -0.0125, vP.y)), gold * (0.62 + 0.6 * smoothstep(-0.0125, 0.008, vP.y)), lit), inside);
          float halo = exp(-max(d, 0.0) * 95.0) * 0.22 * smoothstep(0.02, -0.02, x - full * 0.94) * smoothstep(0.5, 0.42, abs(vP.x));
          gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.16), c, rim), max(rim, halo));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  return { mesh, uniforms };
}

// Embers that rise on her side of the picture, and snow that falls on the other.
function createEmbers(count = 46) {
  const seeds = new Float32Array(count * 3).map((_, i) => ((i + 1) * [0.6180339, 0.7548776, 0.5698402][i % 3]) % 1);
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const uniforms = { time: { value: 0 }, wide: { value: 1 }, size: { value: 1 } };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        uniform float time; uniform float wide; uniform float size; varying float vGlow; varying float vSnow;
        void main() {
          vSnow = step(0.62, position.x); // on the cold side it snows
          float life = fract(position.y + time * (0.018 + 0.03 * position.z) * mix(1.0, -0.8, vSnow));
          vec3 p = vec3((position.x - 0.5) * wide * 1.1 + 0.05 * sin(time * 0.4 + position.z * 30.0), life * 1.2 - 0.6, 0.0) * ${HEIGHT.toFixed(3)};
          p.z = position.z * 4.0 - 2.5;
          vGlow = smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.45, life) * (0.6 + 0.4 * sin(time * 3.0 + position.x * 60.0));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = size * (0.004 + 0.007 * position.x * position.z) * (1.0 + position.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vGlow; varying float vSnow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(mix(mix(vec3(1.0, 0.32, 0.06), vec3(1.0, 0.82, 0.5), smoothstep(0.4, 0.1, d)), vec3(0.5, 0.72, 0.9), vSnow), (smoothstep(0.4, 0.15, d) + 0.3 * smoothstep(1.0, 0.1, d)) * vGlow * 0.8);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}

export async function createStage(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 40);
  const surroundings = metalSurroundings();
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromEquirectangular(surroundings).texture;
  scene.environmentIntensity = 0.34;
  maker.dispose();
  surroundings.dispose();
  renderer.transmissionResolutionScale = 0.6; // for the ice, plenty behind its blur
  const backdrop = createBackdrop();
  const embers = createEmbers();
  // Firelight from the front and from her side, winter from the other.
  const key = new THREE.DirectionalLight(0xffe2c4, 1.9);
  key.position.set(3.2, 3, 5);
  const rim = new THREE.DirectionalLight(0xff9c5a, 3.2);
  rim.position.set(-5, 3, -4.5);
  const winter = new THREE.DirectionalLight(0x7fbaff, 6);
  winter.position.set(5, 2.6, -3.2);
  const glowBelow = new THREE.PointLight(0xff7a2a, 9, 3.6, 1.6);
  scene.add(...backdrop.layers, embers.points, key, rim, winter, glowBelow);

  await document.fonts.load('88px Marcellus').catch(() => {});
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [things, shrine, glow] = await Promise.all([
    loader.loadAsync("/menu/things.glb"),
    loader.loadAsync("/props/crystal.glb"),
    new THREE.TextureLoader().loadAsync("/menu/seal-glow.webp"),
  ]);
  glow.flipY = false;
  const model = (name) => things.scene.getObjectByName(`${name}_0`);
  for (const name of ["seal", "satchel", "tome", "map", "controller"]) {
    const { material } = model(name);
    material.map.anisotropy = material.normalMap.anisotropy = 4;
    material.roughness = { seal: 0.92, satchel: 0.62, tome: 0.55, map: 1, controller: 0.78 }[name];
  }

  const time = { value: 0 };
  const spot = softSpot();
  const stones = {};
  for (const [id, spec] of Object.entries(STONES)) {
    const uniforms = { ice: { value: spec.ice ? 1 : 0 }, fire: { value: 0 }, cold: { value: 0 }, time };
    const make = (name, map) => {
      const from = model(name);
      const mesh = new THREE.Mesh(from.geometry, enchant(from.material, uniforms, map));
      mesh.quaternion.copy(from.quaternion);
      mesh.scale.copy(from.scale);
      if (name === "map") mesh.scale.multiply({ x: 1, y: 1.9, z: 1.9 }); // a thicker roll reads better
      mesh.position.copy(from.position);
      const group = new THREE.Group();
      group.add(mesh);
      if (spec.block && !map) group.add(createBlock(iceMaterial(0.2, 0.3), spec.block, spec.twist + 2));
      return group;
    };
    const group = new THREE.Group();
    const seal = make("seal", glow);
    const thing = make(spec.thing);
    thing.scale.setScalar(spec.size);
    thing.position.z = 0.62;
    const light = new THREE.PointLight(0xff8434, 0, 3.4, 1.8);
    light.position.z = 0.34; // between the stone and what stands before it
    // what it throws onto the stone behind it
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: spot, color: 0x000000, transparent: true, opacity: 0.8, depthWrite: false }));
    shade.position.set(0.06, -0.1, 0.24);
    shade.renderOrder = -1;
    group.add(seal, shade, thing, light);
    if (spec.ice) group.add(createIcicles(iceMaterial(0.8, 0.3), spec.twist + 1));
    scene.add(group);
    stones[id] = { group, seal, thing, light, uniforms, spec, chosen: 0 };
  }

  // Health
  const halo = new THREE.SpriteMaterial({ map: spot, color: 0xff6a1c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const vitals = new THREE.Group();
  const cut = shrine.scene.getObjectByName("Crystal").geometry;
  cut.computeBoundingBox();
  const tall = cut.boundingBox.max.y - cut.boundingBox.min.y;
  const pulse = { value: 0 };
  const gems = [];
  const bronze = new THREE.MeshStandardMaterial({ color: 0x565240, metalness: 0.8, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 4 });
  // what each crystal sits in, in heights of the crystal
  const low = cut.boundingBox.min.y / tall;
  const CUP = new THREE.LatheGeometry([[0.0001, -0.05], [0.03, -0.045], [0.022, -0.015], [0.05, 0.01], [0.105, 0.1], [0.135, 0.155], [0.128, 0.165], [0.1, 0.11]].map(([r, y]) => new THREE.Vector2(r * 1.75, low + y * 1.3)), 8);
  const bar = createBar();
  vitals.add(bar.mesh);
  scene.add(vitals);
  function setGems(count) {
    while (gems.length < count) {
      const power = { value: 1 };
      const mesh = new THREE.Mesh(cut, gemMaterial(cut, { uTime: time, uPulse: pulse, uPower: power, uShine: { value: 0.22 }, uDeep: { value: 1 } }));
      const cup = new THREE.Mesh(CUP, bronze);
      cup.scale.setScalar(tall);
      mesh.add(cup);
      const shine = new THREE.Sprite(halo.clone());
      gems.push({ mesh, power, shine });
      vitals.add(shine, mesh);
    }
    gems.forEach((g, i) => (g.mesh.visible = g.shine.visible = i < count));
  }

  // Her
  let figure = null; // { group, mixer }
  function show(form, root) {
    if (figure) scene.remove(figure.group);
    const group = new THREE.Group();
    const body = clone(root);
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    body.visible = true;
    body.traverse((o) => {
      o.castShadow = false;
      if (o.isMesh) o.renderOrder = -9; // before the veil; on a group it would count for more than the backdrop's
    });
    group.add(body);
    const under = new THREE.Group();
    const ledge = new THREE.Group(); // both stand on a stone
    const slab = new THREE.Mesh(model("seal").geometry, model("seal").material);
    slab.quaternion.copy(model("seal").quaternion);
    slab.scale.copy(model("seal").scale);
    slab.renderOrder = -9;
    ledge.add(slab);
    ledge.rotation.x = -Math.PI / 2 + 0.06;
    for (const [x, z, w, h, dark] of PORTRAIT[form].stands) {
      const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: spot, color: 0x000000, transparent: true, opacity: dark, depthWrite: false }));
      shade.rotation.x = -Math.PI / 2;
      shade.position.set(x, 0.012, z);
      shade.scale.set(w, h, 1);
      under.add(shade);
    }
    under.add(ledge);
    group.add(under);
    const mixer = new THREE.AnimationMixer(body.children[0] ?? body);
    const clip = root.animations.find((c) => c.name === PORTRAIT[form].clip);
    if (clip) mixer.clipAction(clip).play();
    mixer.update(0);
    scene.add(group);
    figure = { group, under, ledge, mixer, form, sway: createSway(body.children[0] ?? body) };
  }

  // A band of bronze holds the four stones together.
  const towards = { value: new THREE.Vector3(0, -1, 0) }; // the chosen stone, and 1 in z when it is a frozen one
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.02, 10, 160).scale(1, 1, 1.6),
    new THREE.MeshStandardMaterial({ color: 0x8a5a30, metalness: 1, roughness: 0.5 }),
  );
  band.material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { towards, time });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vAt;\nuniform vec3 towards;\nuniform float time;\n${NOISE}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        vec2 way = normalize(vAt.xy);
        float beaten = bNoise(vAt * 16.0);
        diffuseColor.rgb *= 0.65 + 0.6 * beaten;
        roughnessFactor = 0.36 + 0.4 * beaten;
        float frost = smoothstep(-0.05, 0.75, way.x + way.y + (beaten - 0.5) * 0.9); // towards the frozen stones
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.62, 0.74), frost * 0.85);
        metalnessFactor *= 1.0 - 0.8 * frost;
        float lit = smoothstep(0.55, 0.92, dot(way, towards.xy)) * (0.7 + 0.5 * bNoise(vec3(vAt.xy * 7.0, time * 0.8)));
        totalEmissiveRadiance += mix(vec3(1.3, 0.34, 0.04), vec3(0.12, 0.5, 0.8), towards.z) * lit * 0.7;`);
  };
  scene.add(band);

  const place = (o, x, y, z = 0) => o.position.set(x * HEIGHT, y * HEIGHT, z - DEPTH);
  const aim = new THREE.Vector3();
  let layout = null;
  let chosen = null;
  let entered = 0;

  /** short: a phone held sideways. */
  function resize(aspect, short = false) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const wide = aspect > 1.15;
    // One hand's width of stones, and her beside or above them.
    const reach = wide ? Math.min(short ? 0.275 : 0.258, (aspect - 0.62) * 0.3) : Math.min(0.16, aspect * 0.292);
    layout = {
      wide,
      short,
      whole: wide && !short,
      reach,
      stone: reach * 0.5,
      wheel: wide ? [aspect * 0.5 - reach * 1.72 - (aspect - 1.15) * 0.1, 0.03] : [0, -0.24],
      her: wide ? [-aspect * 0.5 + Math.min(0.46, aspect * 0.27), 0] : [0, 0.243],
      see: wide ? 1 : 0.67, // of the window's height
      vitals: wide ? [-aspect * 0.5 + Math.min(0.46, aspect * 0.27), -0.4, short ? 0.56 : 0.46] : [0, 0.075, Math.min(0.36, aspect * 0.72)],
    };
  }

  // The controller of the controls page: buttons and sticks that light up with the real ones
  const pad = new THREE.Group();
  const pressed = {}; // name -> { spot, light, at }
  {
    const from = model("controller");
    const body = new THREE.Mesh(from.geometry, from.material);
    body.position.copy(from.position);
    body.quaternion.copy(from.quaternion);
    body.scale.copy(from.scale);
    pad.add(body);
    pad.updateMatrixWorld(true);
    const down = new THREE.Raycaster();
    for (const [name, x, y, size] of PAD) {
      down.set(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1));
      const z = down.intersectObject(body)[0]?.point.z ?? 0;
      const lit = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: name.length === 1 && !"LR".includes(name) ? letter(name) : name === "Menu" ? letter("≡") : ring(), transparent: true, depthWrite: false, toneMapped: false }));
      const glow = new THREE.Sprite(halo.clone());
      glow.scale.setScalar(size * 2.6);
      glow.position.z = 0.02;
      lit.position.set(x, y, z + 0.012);
      lit.add(glow);
      pad.add(lit);
      pressed[name] = { lit, glow, x, y, size, light: 0 };
    }
    pad.visible = false;
    scene.add(pad);
  }
  const buttons = {};
  const HOT = new THREE.Color(0xfff0c8);
  const WARM = new THREE.Color(0xffa850);
  function showPad(dt, t, { x, y, width }, input) {
    pad.scale.setScalar((width * HEIGHT) / 2);
    place(pad, x, y);
    const { x: lx, y: ly, right, held, device } = input;
    const left = device === "pad" ? { x: lx, y: ly } : { x: 0, y: 0 };
    pad.rotation.x = damp(pad.rotation.x, -0.1 + left.y * 0.08, 6, dt);
    pad.rotation.y = damp(pad.rotation.y, 0.03 * Math.sin(t * 0.6) + left.x * 0.1, 6, dt);
    pad.updateMatrixWorld();
    for (const [name, b] of Object.entries(pressed)) {
      const stick = name === "L" ? left : name === "R" ? right : null;
      const push = stick ? Math.min(1, Math.hypot(stick.x, stick.y)) : held.has(name) ? 1 : 0;
      b.light = damp(b.light, push, 18, dt);
      if (stick) b.lit.position.set(b.x + stick.x * 0.035, b.y - stick.y * 0.035, b.lit.position.z);
      b.lit.material.color.lerpColors(WARM, HOT, b.light);
      b.lit.material.opacity = 0.8 + 0.2 * b.light;
      b.glow.material.opacity = 0.9 * b.light;
      b.lit.getWorldPosition(aim).project(camera);
      buttons[name] = [(aim.x / 2) * camera.aspect, aim.y / 2, (b.size * width) / 4];
    }
  }

  return {
    scene,
    camera,
    backdrop,
    show,
    resize,
    get layout() {
      return layout;
    },
    choose(id) {
      chosen = id;
    },
    /** A push against what is still frozen. */
    knock(id) {
      stones[id].shake = 1;
    },
    /** open: 0 to 1, how far the menu has come in. page: see controls-page.js. Returns where the controller's buttons are: [x, y, radius]. */
    update(dt, open, { health, full, stamina }, { reading = false, place: at = null, input = null } = {}) {
      band.visible = vitals.visible = !reading;
      if (figure) figure.group.visible = !reading;
      for (const s of Object.values(stones)) s.group.visible = !reading;
      pad.visible = !!at;
      if (at) showPad(dt, time.value, at, input);
      entered = open;
      time.value = (time.value + dt) % 3600;
      const t = time.value;
      pulse.value = 0.5 + 0.5 * Math.sin(t * 1.3) * Math.cos(t * 0.37);
      const come = 1 - open;
      const { reach, stone, wheel, her, vitals: v, see, wide } = layout;

      const [vx, vy, width] = v;
      const whole = layout.whole || figure?.form !== "hero";
      if (figure) {
        const look = PORTRAIT[figure.form];
        const foot = vy + 0.158;
        const size = whole ? Math.min(look.most ?? 9, (0.46 - foot) / look.tall) : see / look.see; // of a metre
        const far = (DEPTH + 0.6) / DEPTH; // it stands a little behind
        figure.group.scale.setScalar(HEIGHT * size * far);
        place(figure.group, her[0] - come * 0.06, whole ? foot : her[1] - look.middle * size, -0.6);
        figure.group.position.x *= far;
        figure.group.position.y *= far;
        figure.ledge.scale.set(0.215 / size, 0.215 / size, 0.07 / size);
        figure.ledge.position.y = -0.012 / size;
        figure.under.visible = whole;
        backdrop.veil.visible = !whole && !reading;
        figure.group.rotation.y = look.turn + 0.05 * Math.sin(t * 0.23) - come * 0.5;
        figure.mixer.update(dt);
        figure.sway(dt);
      }

      place(band, wheel[0], wheel[1], -0.25);
      band.scale.setScalar(reach * HEIGHT * 1.02 * (1 + come * 0.25));

      setGems(full);
      place(vitals, vx, vy, 2);
      const near = (DEPTH - 2) / DEPTH; // it hangs closer to the eye
      vitals.position.x *= near;
      vitals.position.y *= near;
      vitals.scale.setScalar(near * HEIGHT);
      const gap = Math.min(0.074, (width / full) * 0.9);
      for (let i = 0; i < full; i++) {
        const { mesh, power, shine } = gems[i];
        const want = i < health ? 1 : 0;
        power.value = damp(power.value, want, 4, dt);
        mesh.position.set((i - (full - 1) / 2) * gap, 0.034 + 0.003 * Math.sin(t * 1.1 + i), 0);
        mesh.rotation.y = t * 0.35 + i * 1.3;
        mesh.scale.setScalar(((gap * 1.25) / tall) * (0.9 + 0.1 * power.value));
        shine.position.copy(mesh.position).z -= 0.03;
        shine.scale.set(gap * 1.9, gap * 2.6, 1);
        shine.material.opacity = power.value * (0.42 + 0.1 * pulse.value);
      }
      bar.mesh.position.set(0, -0.045, 0);
      bar.mesh.scale.set(width, width * (layout.short ? 1.7 : 1.35), 1);
      bar.uniforms.time.value = t;
      bar.uniforms.full.value = stamina;
      glowBelow.position.set(vx * HEIGHT * 0.86, vy * HEIGHT * 0.7, 2.4 - DEPTH);
      glowBelow.intensity = (1 + 5 * (health / full)) * (0.92 + 0.08 * pulse.value) * see * see * (reading ? 0.35 : 1);

      for (const [id, s] of Object.entries(stones)) {
        const { spec } = s;
        s.chosen = damp(s.chosen, id === chosen ? 1 : 0, 9, dt);
        s.shake = damp(s.shake ?? 0, 0, 5, dt);
        const k = s.chosen;
        const [dx, dy] = spec.at;
        place(s.group, wheel[0] + dx * reach * (1 + come * 0.25), wheel[1] + dy * reach * (1 + come * 0.25), k * 0.5);
        s.group.position.x *= 1 - (k * 0.5) / DEPTH; // closer to the eye, yet in the same spot of the window
        s.group.position.y *= 1 - (k * 0.5) / DEPTH;
        s.group.position.x += s.shake * 0.05 * Math.sin(t * 70);
        s.group.scale.setScalar(stone * HEIGHT * (1 + (spec.ice ? 0.035 : 0.07) * k) * lerp(0.86, 1, open));
        s.seal.rotation.set(-0.1 + dy * 0.05, dx * -0.05, spec.twist);
        const [rx, ry, rz] = spec.turn;
        s.thing.rotation.set(rx, ry + (spec.ice ? 0 : k * 0.3 * Math.sin(t * 0.8)), rz);
        s.thing.position.y = spec.ice ? 0 : 0.03 * Math.sin(t * 1.4 + dx) + 0.04 * k;
        s.uniforms.fire.value = spec.ice ? 0 : 0.10 + 0.9 * k;
        s.uniforms.cold.value = spec.ice ? k : 0;
        s.light.color.set(spec.ice ? 0x8fd4ff : 0xff8434);
        s.light.intensity = (spec.ice ? 1.2 : 0.7 + 4.2 * (0.9 + 0.1 * pulse.value)) * (0.12 + 0.88 * k);
      }
      embers.uniforms.time.value = t;
      embers.uniforms.wide.value = camera.aspect;
      embers.uniforms.size.value = renderer.domElement.height;
      const [cx, cy] = [wheel[0] + reach * 0.9, wheel[1] + reach * 0.7];
      backdrop.update(t, camera.aspect, vx, vy + 0.1, whole || reading ? [-1, -2] : [vy + 0.5 + (wide ? 0.36 : 0.16), vy + 0.5 + (wide ? 0.16 : 0.09)], [cx, cy]);
      if (chosen) {
        const [dx, dy] = STONES[chosen].at;
        const ease = 1 - Math.exp(-9 * dt);
        towards.value.lerp(aim.set(dx, dy, STONES[chosen].ice ? 1 : 0), ease);
      }
      return buttons;
    },
  };
}
