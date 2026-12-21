// The living part of the campfire: flames, sparks, breathing embers and firelight.
// Stones, logs and coals come from public/props/campfire.glb (see tools/campfire/).
import * as THREE from "three";
import { NOISE, OUTPUT, createSparks, fireMaterial } from "./fire.js";

// Where each flame burns in the concept picture: x, height of the foot, z, width, height, seed.
const FLAMES = [
  [0.02, 0.29, 0.03, 0.32, 0.54, 3.1], // the tall one above the logs
  [-0.01, 0.28, 0.0, 0.28, 0.39, 61.3],
  [0.069, 0.33, 0.03, 0.18, 0.31, 10.8],
  [-0.045, 0.27, 0.02, 0.2, 0.34, 18.5],
  [-0.184, 0.18, -0.03, 0.14, 0.26, 26.2], // on the left log
  [-0.086, 0.2, 0.1, 0.115, 0.22, 33.9],
  [0.096, 0.21, 0.06, 0.13, 0.26, 41.6], // on the right logs
  [0.155, 0.165, 0.1, 0.09, 0.15, 49.3],
  [0.018, 0.05, 0.2, 0.2, 0.27, 57.0], // out of the coals in front, between the logs
  [0.07, 0.05, 0.12, 0.16, 0.2, 72.4],
  [-0.02, 0.05, -0.2, 0.18, 0.28, 88.4], // the far side, not in the picture
  [0.17, 0.06, -0.12, 0.13, 0.2, 95.2],
  [-0.15, 0.06, -0.16, 0.13, 0.18, 101.7],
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
    varying float vFoot;
    void main() {
      vUv = uv;
      vFoot = foot.y < 0.1 ? 0.1 : 0.34; // short fade in the coals, long where it crosses wood
      vSeed = shape.z;
      // Turns to face the camera but stays upright.
      vec3 base = (modelMatrix * vec4(foot, 1.0)).xyz;
      vec2 side = normalize(vec2(cameraPosition.z - base.z, base.x - cameraPosition.x) + 1e-5);
      base.xz += side * position.x * shape.x;
      base.y += position.y * shape.y;
      vec4 mvPosition = viewMatrix * vec4(base, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      // A flat flame cuts through slanted wood where the two meet. A small step towards the
      // camera keeps that line at the flame's faded foot.
      vec4 moved = projectionMatrix * (mvPosition + vec4(0.0, 0.0, 0.06, 0.0));
      gl_Position.z = moved.z / moved.w * gl_Position.w;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    varying vec2 vUv;
    varying float vSeed;
    varying float vFoot;
    void main() {
      float x = vUv.x * 2.0 - 1.0;
      float y = vUv.y;
      float t = uTime + vSeed;
      y /= 0.8 + 0.2 * noise(vec2(t * 2.1, vSeed)); // leaps and ducks
      if (y > 1.0) discard;
      // A slender leaf shape on an S-curve that travels upwards; noise tears its edges and tip.
      float curve = 0.40 * y * sin(y * 8.5 - t * 5.2) + (fbm(vec2(vSeed, y * 2.0 - t * 1.4)) - 0.5) * 0.7 * y;
      float width = 1.05 * pow(y + 0.015, 0.5) * pow(1.0 - y, 0.95);
      float torn = (fbm(vec2(x * 2.6 + vSeed, y * 2.6 - t * 2.3)) - 0.5) * (0.58 + 2.3 * y);
      float f = (width - abs(x - curve)) / 0.42 + torn;
      float a = smoothstep(0.0, 0.24, f) * (1.0 - smoothstep(0.82, 1.0, abs(x))) * smoothstep(0.0, vFoot, y) * (1.0 - smoothstep(0.76, 0.99, y));
      // A soft fringe in the same pass, so light bleeds beyond the core
      // without a full-frame bloom pass or a separate transparent sprite.
      float fringe = 0.14 * pow(max(0.0, 1.0 - x*x), 2.0)
                   * smoothstep(0.0, 0.22, y) * (1.0 - smoothstep(0.26, 0.94, y));
      a = max(a, fringe);
      if (a < 0.005) discard;
      // Deep orange rim, amber body, pale heart low down; the tips thin out to peach.
      float heat = clamp(f * 0.86 + 0.39 - y * 0.64 - 0.6 * (1.0 - smoothstep(0.0, vFoot, y)), 0.0, 1.0);
      vec3 c = mix(mix(vec3(1.0, 0.15, 0.02), vec3(0.94, 0.22, 0.045), y), vec3(1.7, 0.42, 0.05), smoothstep(0.05, 0.45, heat));
      c = mix(c, vec3(3.0, 1.55, 0.39), smoothstep(0.45, 0.95, heat));
      gl_FragColor = vec4(c, a * mix(0.48, 0.98, heat));
      ${OUTPUT}
      // Partly added light: over dark wood a flame must glow, not lie on it like fog.
      // Thin parts keep their red longest, as in a real flame.
      gl_FragColor.rgb *= pow(vec3(gl_FragColor.a), vec3(1.0, 1.35, 1.7));
      gl_FragColor.a *= 0.86;
    }`,
    { side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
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
        // Carbonise the exposed splits near the hot centre. Streaks follow
        // rising heat rather than ending at a perfectly circular boundary.
        float radius = length(vSpot.xz);
        float grain = fireNoise(vSpot.xz * 68.0 + vSpot.y * 22.0);
        float burn = (1.0 - smoothstep(0.06, 0.25, radius + (grain - 0.5) * 0.11))
                   * smoothstep(0.09, 0.15, vSpot.y);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.30, 0.18, 0.14), burn);
        totalEmissiveRadiance *=  0.35 + 1.0 * fireNoise(vSpot.xz * 14.0 + vec2(vSpot.y * 9.0 - uTime * 0.55, uTime * 0.35));`,
      )
      .replace(
        "#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replace(
          "getPointLightInfo( pointLight, geometryPosition, directLight );",
          `$&
          directLight.color *= 1.5 * smoothstep(0.0, 0.55, distance(pointLight.position, geometryPosition)) * mix(0.3, 1.0, smoothstep(0.05, 0.12, vSpot.y));`,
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
  for (const [at, a] of [[0, 0.7], [0.66, 0.66], [0.76, 0.27], [0.87, 0.065], [1, 0]]) fade.addColorStop(at, `rgba(24,17,12,${a})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  // Under each stone, tighten the shadow to its footprint. Coordinates
  // follow the baked ring, with +Z pointing down on the canvas.
  for (const [x, z] of [[.025,.42],[-.22,.35],[-.38,.19],[-.44,-.04],[-.38,-.21],[-.26,-.37],
    [-.02,-.45],[.20,-.40],[.36,-.17],[.42,.11],[.28,.32]]) {
    const shadow = g.createRadialGradient(64+x*92, 64+z*92, 6, 64+x*92, 64+z*92, 13);
    shadow.addColorStop(0, "rgba(22,12,8,.85)");
    shadow.addColorStop(1, "rgba(22,12,8,0)");
    g.fillStyle = shadow;
    g.fillRect(0, 0, 128, 128);
  }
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
    light.intensity = 1.0 * (1 + flicker);
    light.position.set(0.03 * Math.sin(now * 5.3), 0.36 + 0.02 * Math.sin(now * 7.9), 0.03 * Math.sin(now * 6.1 + 2));
    for (const m of embers) m.emissiveIntensity = 1.6 + 0.5 * flicker;
  };
}
