// Winter on the island: one front of frost that every material in the world knows about. It spreads from the
// crystal's clearing and is driven back from there again. Far in the north the winter never ends.
import * as THREE from "three";
import { SHRINE } from "./layout.js";
import { SUN_FIELD, sunUniforms } from "./sunlight.js";

export const winterUniforms = {
  uFrostCentre: { value: new THREE.Vector2(SHRINE.x, SHRINE.z) },
  uFrost: { value: -20 }, // m from the centre the frost has reached
  uThaw: { value: -20 }, // m from the centre the warmth has driven it back
  uChill: { value: 1 }, // 0: the light of a golden evening, 1: of deep winter
};

export const winter = {
  /** How far the frost and the warmth have come, in metres from the crystal. Below -5: not at all. */
  frost: -20,
  thaw: -20,
};

export const WINTER_FIELD = /* glsl */ `
  uniform vec2 uFrostCentre;
  uniform float uFrost;
  uniform float uThaw;
  varying vec3 vWinterPos;
  float wHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
  }
  // Wind has drifted the snow. xy: how steep it is, z: how high, about -1 to 1
  float wDrift(vec2 p) {
    float bent = p.y * 3.4 + p.x * 1.1 + wNoise(p * 0.7) * 5.0;
    float ripple = sin(bent) * 0.5 + 0.5;
    return (wNoise(p * 0.8) - 0.5) * 1.1 + (wNoise(p * 2.6) - 0.5) * 0.3 + ripple * ripple * 0.16 * wNoise(p * 0.5 + 30.0) + (wNoise(p * 14.0) - 0.5) * 0.035;
  }
  vec3 snowSlope(vec2 p) {
    float h = wDrift(p);
    return vec3(vec2(wDrift(p + vec2(0.05, 0.0)) - h, wDrift(p + vec2(0.0, 0.05)) - h) / 0.05 * 0.32, h * 1.6);
  }
  // x: how much winter lies here, y: the edge of the creeping frost, z: the edge of the returning warmth
  vec3 winterAt(vec3 p) {
    float ragged = (wNoise(p.xz * 0.45) - 0.5) * 5.0 + (wNoise(p.xz * 2.1) - 0.5) * 1.8 + (wNoise(p.xz * 7.0) - 0.5) * 0.7;
    float d = distance(p.xz, uFrostCentre) + ragged;
    float cold = 1.0 - smoothstep(uFrost - 2.6, uFrost, d);
    float warm = 1.0 - smoothstep(uThaw - 2.0, uThaw, d);
    float north = smoothstep(-54.0, -61.0, p.z + ragged * 0.8);
    float front = exp(-pow((d - uFrost + 0.6) * 1.6, 2.0)) * step(-5.0, uFrost);
    float glow = exp(-pow((d - uThaw + 0.3) * 1.3, 2.0)) * step(-5.0, uThaw);
    return vec3(max(cold * (1.0 - warm), north), front * (1.0 - warm), glow * cold * (1.0 - north));
  }
`;

// The sun is the only light with a shadow; the forest's long shadows are laid over its own.
const REAL = "getShadow( directionalShadowMap[ i ]";
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(REAL, `sunAt(vWinterPos) * ${REAL}`);
if (!LIGHTS.includes("sunAt")) console.warn("winter: three.js changed its light code");

/**
 * Lets snow and frost settle on a material. settle: 0 to 1, how readily snow lies on it.
 * foot: shader code for how high a point is, 0 to 1; snow has gathered around the foot.
 * base: earth, or snow, has gathered around the lowest part of what stands on level ground.
 * leaves: it lies in tufts on the upper leaves and lets the others show.
 * ground: the snow lies deep on it, drifted into ripples by the wind.
 * Call it after any other onBeforeCompile is set; it runs that one first.
 */
export function wintry(material, { settle = 1, ice = false, ground = false, leaves = false, foot = null, base = false } = {}) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, winterUniforms, sunUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWinterPos;")
      .replace(
        "#include <project_vertex>",
        /* glsl */ `#include <project_vertex>
        vec4 winterPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          winterPos = instanceMatrix * winterPos;
        #endif
        vWinterPos = (modelMatrix * winterPos).xyz;`,
      );
    const rough = shader.fragmentShader.includes("roughnessFactor") || shader.fragmentShader.includes("<roughnessmap_fragment>");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uChill;\n${WINTER_FIELD}\n${SUN_FIELD}`)
      .replace("#include <lights_fragment_begin>", LIGHTS)
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        vec3 winterHere = winterAt(vWinterPos);
        ${
          base
            ? /* glsl */ `
        float gathered = 1.0 - smoothstep(0.0, 0.34, vWinterPos.y + (wNoise(vWinterPos.xz * 4.0) - 0.5) * 0.34);
        ${ice ? "" : "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.078, 0.036) * (0.7 + 0.6 * wNoise(vWinterPos.xz * 11.0 + vWinterPos.y * 9.0)), gathered * 0.8);"}
        ${ice ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.61, 0.75), gathered * winterHere.x);" : ""}`
            : ""
        }
        ${
          ice
            ? ""
            : /* glsl */ `
        float facingUp = dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        float grain = wNoise(vWinterPos.xz * 5.0 + vWinterPos.y * 3.0);
        float snow = winterHere.x * smoothstep(0.0, 0.5, facingUp - 0.12 + (grain - 0.5) * 0.35) * ${settle.toFixed(2)};
        ${foot ? `snow = max(snow, winterHere.x * (1.0 - smoothstep(0.02, 0.3, ${foot})));` : ""}
        ${leaves ? "snow *= smoothstep(0.50, 0.78, 0.4 * wNoise(vWinterPos.xz * 1.9 + vWinterPos.y * 1.3) + 0.4 * wNoise(vWinterPos.xy * 3.7 + vWinterPos.z * 2.0) + 0.9 * sqrt(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))));" : ""}
        ${
          ground
            ? /* glsl */ `
        // Deep; only a few tips of the ground look through. area: the map of the ground in terrain.js.
        float depth = wNoise(vWinterPos.xz * 0.42 + 11.0) * 0.6 + wNoise(vWinterPos.xz * 1.7) * 0.4;
        snow = winterHere.x * smoothstep(-0.04, 0.08, depth + (facingUp - 0.9) * 0.8 + (grain - 0.5) * 0.10);
        vec3 lie = snowSlope(vWinterPos.xz);
        // Where the path runs it is trodden down and lumpy.
        float tread = smoothstep(0.35, 0.8, area.r);
        vec2 lumps = vec2(wNoise(vWinterPos.xz * 6.0), wNoise(vWinterPos.xz * 6.0 + 40.0)) - 0.5;
        lie.xy = mix(lie.xy * 1.35, lie.xy * 0.5 + lumps * 0.75, tread);
        vec3 snowNormal = normalize((viewMatrix * vec4(-lie.x, 1.0, -lie.y, 0.0)).xyz);
        normal = normalize(mix(normal, snowNormal, snow));`
            : ""
        }
        ${base && !ice ? "snow = max(snow, winterHere.x * gathered);" : ""}
        // Below the snow everything is rimed: paler, bluer, greyer.
        float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(grey), diffuseColor.rgb, 0.45) * vec3(0.86, 1.0, 1.16) + vec3(0.02, 0.035, 0.05), winterHere.x * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${ground ? "mix(vec3(0.34, 0.45, 0.66), vec3(0.62, 0.69, 0.79), smoothstep(-0.55, 0.55, lie.z + (grain - 0.5) * 0.2))" : "vec3(0.47, 0.57, 0.71) * (0.86 + 0.12 * grain + 0.14 * wNoise(vWinterPos.xz * 0.6))"}, snow);
        ${
          ground
            ? /* glsl */ `
        // Blue shade around everything that stands in it, and in the trodden path.
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.42, 0.52, 0.72), vec3(1.0), smoothstep(0.45, 1.0, area.b)) * (1.0 - 0.14 * tread), snow);
        // Single crystals catch the light.
        vec2 crystal = floor(vWinterPos.xz * 90.0);
        float spark = step(0.9975, wHash(crystal + floor(dot(normalize(vViewPosition), vec3(5.0, 3.0, 4.0)) * 6.0)));
        totalEmissiveRadiance += vec3(0.75, 0.88, 1.0) * spark * snow * smoothstep(9.0, 3.0, length(vViewPosition)) * 0.8;`
            : ""
        }
        // Snow all around throws light into the shade below branches and ledges.
        totalEmissiveRadiance += winterHere.x * (1.0 - snow) * smoothstep(0.7, -0.5, facingUp) * (diffuseColor.rgb * 0.22 + vec3(0.012, 0.018, 0.028));
        ${rough ? "roughnessFactor = mix(roughnessFactor, 0.7, snow);" : ""}`
        }
        totalEmissiveRadiance += vec3(0.16, 0.55, 0.85) * winterHere.y * 0.55 + vec3(1.0, 0.30, 0.05) * winterHere.z * (0.12 + 2.4 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));`,
      );
  };
  // three.js shares programs between materials with the same key.
  material.customProgramCacheKey = () => `${key ? key() : ""}|${before?.toString()}|winter ${settle} ${ice} ${ground} ${leaves} ${foot} ${base}`;
  material.needsUpdate = true;
  return material;
}

/** Everything that hangs in the air: leaves on a warm evening, snow in winter. */
export function createAir(scene) {
  const time = { value: 0 };
  const cold = { value: 0 };
  const eye = { value: new THREE.Vector3() };
  const height = { value: 400 };

  // Snow: points in a box that travels with the camera.
  const COUNT = 1500;
  const BOX = [26, 14, 26];
  const seed = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT * 3; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(seed, 3));
  const flakes = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { uTime: time, uCold: cold, uEye: eye, uHeight: height },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime, uHeight;
        uniform vec3 uEye;
        varying float vFade;
        void main() {
          vec3 box = vec3(${BOX.map((n) => n.toFixed(1)).join(", ")});
          vec3 p = position * box;
          float own = fract(position.x * 71.0 + position.z * 13.0);
          p.y -= uTime * (0.7 + 0.8 * own);
          p.x += uTime * 0.55 + 0.5 * sin(uTime * 0.7 + own * 40.0);
          p.z += 0.5 * cos(uTime * 0.6 + own * 70.0);
          p = mod(p - uEye + box * 0.5, box) - box * 0.5;
          vec4 view = viewMatrix * vec4(p + uEye, 1.0);
          vFade = smoothstep(12.0, 6.0, length(p)) * smoothstep(0.4, 1.5, -view.z);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp((0.014 + 0.018 * own) * projectionMatrix[1][1] * uHeight / gl_Position.w, 1.2, 14.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uCold;
        varying float vFade;
        void main() {
          float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vFade * uCold * 0.85;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.92, 0.96, 1.0, a);
        }`,
    }),
  );
  flakes.frustumCulled = false;
  const size = new THREE.Vector2();
  flakes.onBeforeRender = (r) => {
    height.value = r.getDrawingBufferSize(size).y / 2;
  };
  scene.add(flakes);

  return (dt, now, camera, chill) => {
    winterUniforms.uFrost.value = winter.frost;
    winterUniforms.uThaw.value = winter.thaw;
    time.value = now % 3600;
    cold.value = chill;
    winterUniforms.uChill.value = chill;
    eye.value.copy(camera.position);
    flakes.visible = chill > 0.01;
  };
}
