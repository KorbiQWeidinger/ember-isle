// The living part of the campfire: flames, sparks, breathing embers and firelight.
// Stones, logs and coals come from public/props/campfire.glb (see tools/campfire/).
import * as THREE from "three";
import { NOISE, OUTPUT, createSparks, fireMaterial } from "./fire.js";

// x, height of the foot, z, width, height, seed: one tall flame above the logs, small ones licking around them.
const FLAMES = [
  [0.0, 0.1, -0.05, 0.54, 0.66, 3.1],
  [-0.02, 0.06, 0.09, 0.3, 0.32, 23.7],
  [-0.17, 0.09, -0.02, 0.2, 0.31, 9.7],
  [0.13, 0.09, -0.08, 0.24, 0.4, 17.3],
  [0.2, 0.06, 0.0, 0.15, 0.25, 31.9],
  [-0.06, 0.07, -0.2, 0.26, 0.34, 41.3],
];

function createFlames(time) {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  geo.index = quad.index;
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("uv", quad.attributes.uv);
  geo.setAttribute("foot", new THREE.InstancedBufferAttribute(new Float32Array(FLAMES.flatMap((f) => f.slice(0, 3))), 3));
  geo.setAttribute("shape", new THREE.InstancedBufferAttribute(new Float32Array(FLAMES.flatMap((f) => f.slice(3))), 3));
  const mat = fireMaterial(
    time,
    /* glsl */ `
    attribute vec3 foot;
    attribute vec3 shape;
    varying vec2 vUv;
    varying float vSeed;
    void main() {
      vUv = uv;
      vSeed = shape.z;
      // Turns to face the camera but stays upright.
      vec3 base = (modelMatrix * vec4(foot, 1.0)).xyz;
      vec2 side = normalize(vec2(cameraPosition.z - base.z, base.x - cameraPosition.x) + 1e-5);
      base.xz += side * position.x * shape.x;
      base.y += position.y * shape.y;
      vec4 mvPosition = viewMatrix * vec4(base, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      // A flat flame would cut straight through the slanted logs, so its depth is moved back
      // behind the wood on the camera's side: it burns between the logs, not across them.
      float back = shape.y > 0.5 ? -0.22 : -0.15;
      vec4 moved = projectionMatrix * (mvPosition + vec4(0.0, 0.0, back, 0.0));
      gl_Position.z = moved.z / moved.w * gl_Position.w;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    varying vec2 vUv;
    varying float vSeed;
    float tongue(vec2 p, float seed, float width, float height) {
      float h = p.y / height;
      float sway = (fbm(vec2(seed, p.y * 2.4 - uTime * 1.3)) - 0.5) * 0.9 * h;
      float rag = (fbm(vec2(p.x * 3.6 + seed, p.y * 3.4 - uTime * 2.2)) - 0.5) * (0.2 + 1.1 * h);
      float w = width * pow(max(1.0 - h, 0.0001), 0.8) * smoothstep(-0.1, 0.28, h);
      return (w - abs(p.x + sway)) / width + rag * 1.15;
    }
    void main() {
      vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
      float t = uTime + vSeed;
      float breathe = 0.80 + 0.20 * noise(vec2(t * 1.9, vSeed));
      float f = tongue(p, vSeed, 0.42, breathe);
      f = max(f, tongue(p - vec2(0.34, 0.0), vSeed + 6.6, 0.24, 0.60 * breathe));
      f = max(f, tongue(p + vec2(0.36, 0.0), vSeed + 14.2, 0.22, 0.48 * breathe));
      float edge = smoothstep(1.0, 0.72, abs(p.x)) * smoothstep(1.0, 0.8, vUv.y) * smoothstep(0.0, 0.22, vUv.y);
      float a = smoothstep(0.02, 0.30, f) * edge;
      if (a < 0.01) discard;
      // Deep orange rim, amber body, pale yellow heart; the tips thin out to peach.
      float heat = clamp(f * 1.0 + 0.28 - vUv.y * 0.55, 0.0, 1.0);
      vec3 c = mix(vec3(0.95, 0.12, 0.01), vec3(1.7, 0.38, 0.03), smoothstep(0.05, 0.4, heat));
      c = mix(c, vec3(2.6, 1.25, 0.22), smoothstep(0.42, 0.95, heat));
      gl_FragColor = vec4(c, a * mix(0.62, 0.95, heat));
      ${OUTPUT}
    }`,
    { side: THREE.DoubleSide },
  );
  const flames = new THREE.Mesh(geo, mat);
  flames.frustumCulled = false;
  return flames;
}

// Embers glow in slow waves, and the fire's light is softened right next to it: a real
// fire is a large source, while a point light would burn white spots into the nearest log.
function animateEmbers(material, time) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vSpot;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec3 vSpot;\nuniform float uTime;\n${NOISE.replaceAll("noise(", "fireNoise(")}\nvoid main() {`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= 0.55 + 0.9 * fireNoise(vSpot.xz * 14.0 + vec2(vSpot.y * 9.0 - uTime * 0.55, uTime * 0.35));`,
      )
      .replace(
        "#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replace(
          "getPointLightInfo( pointLight, geometryPosition, directLight );",
          `$&
          directLight.color *= 1.5 * smoothstep(0.0, 0.55, distance(pointLight.position, geometryPosition));`,
        ),
      );
  };
}

// Soot and contact shadow on the ground around the stones, so the ring sits in the floor.
function createScorch() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 0.7], [0.66, 0.66], [0.76, 0.36], [0.87, 0.1], [1, 0]]) fade.addColorStop(at, `rgba(24,17,12,${a})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(0.68, 32).rotateX(-Math.PI / 2), mat);
  scorch.position.y = 0.004;
  scorch.renderOrder = -1; // before the flames
  return scorch;
}

export function setupCampfire(model) {
  const time = { value: 0 };
  const embers = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    animateEmbers(o.material, time);
    embers.push(o.material);
  });
  const light = new THREE.PointLight(0xff8436, 1, 6, 2);
  const sparks = createSparks(time, { count: 26, rise: 0.95, spread: [0.05, 0.3], size: 0.011, speed: 0.75 });
  sparks.position.y = 0.12;
  model.add(createScorch(), createFlames(time), sparks, light);

  return (dt, now) => {
    time.value = now % 1000; // keeps shader precision on phones
    // Irregular flicker from unrelated waves; the light also moves a little, so shading dances.
    const flicker = 0.12 * Math.sin(now * 9.7) + 0.09 * Math.sin(now * 16.3 + 1.1) + 0.12 * Math.sin(now * 3.7 + 0.4);
    light.intensity = 1.5 * (1 + flicker);
    light.position.set(0.03 * Math.sin(now * 5.3), 0.36 + 0.02 * Math.sin(now * 7.9), 0.03 * Math.sin(now * 6.1 + 2));
    for (const m of embers) m.emissiveIntensity = 1.6 + 0.5 * flicker;
  };
}
