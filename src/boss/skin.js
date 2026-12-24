// The bodies are the health bars. One patch for every character's material:
// ember 0..1  fire takes over an enemy: orange spreads from the feet up, blue things turn to embers
// frost 0..1  ice takes over the player in the same way
// gone  0..1  the body burns (or freezes) away, or comes back, when it changes form
// flash       the moment of a hit
import * as THREE from "three";

export const NOISE = /* glsl */ `
float bHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash(i), bHash(i + vec3(1,0,0)), f.x), mix(bHash(i + vec3(0,1,0)), bHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bHash(i + vec3(0,0,1)), bHash(i + vec3(1,0,1)), f.x), mix(bHash(i + vec3(0,1,1)), bHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const PARS = /* glsl */ `#include <common>
varying vec3 vRest;
uniform float stoneFire, ember, frost, gone, flash, glow, skinTime;
uniform vec3 goneColor;
uniform sampler2D emberMap;
${NOISE}`;

const COLOR = /* glsl */ `#include <map_fragment>
float skinFine = bNoise(vRest * 34.0);
float skinN = bNoise(vRest * 6.0) * 0.6 + bNoise(vRest * 15.0) * 0.28 + skinFine * 0.12;
vec3 skinLight = vec3(0.0);
if (gone > 0.0) {
  float d = (1.0 - vRest.y) * 0.72 + skinN * 0.42 - gone * 1.2;
  if (d < 0.0) discard;
  skinLight += goneColor * (1.0 - smoothstep(0.0, 0.09, d)) * 3.0;
}
{
  // Ice: turquoise and blue, bright and coloured
  vec3 c = diffuseColor.rgb;
  float top = max(c.r, max(c.g, c.b));
  float blue = smoothstep(0.02, 0.16, (c.b - c.r) / max(top, 0.05) * 0.5);
  float crystal = smoothstep(0.45, 0.85, (c.b - c.r) / max(top, 0.02)) * smoothstep(0.12, 0.45, c.g);
  skinLight += vec3(0.05, 0.42, 0.62) * crystal * glow;
  if (ember > 0.0) {
    float at = ember * 1.25 - (skinN * 0.62 + vRest.y * 0.5);
    float m = smoothstep(-0.03, 0.05, at);
    #ifdef EMBER_MAP
      vec3 warm = texture2D(emberMap, vMapUv).rgb;
    #else
      vec3 warm = mix(mix(c * vec3(1.35, 0.80, 0.52), dot(c, vec3(0.3, 0.6, 0.1)) * vec3(3.1, 1.05, 0.22), stoneFire), vec3(c.b * 1.05, mix(c.g * 0.42, c.g * 0.50, crystal), c.r * 0.55), blue);
    #endif
    diffuseColor.rgb = mix(c, warm, m);
    float front = smoothstep(-0.10, 0.0, at) * (1.0 - smoothstep(0.0, 0.10, at)) * (1.0 - smoothstep(0.96, 1.0, ember));
    float veins = 1.0 - smoothstep(0.0, 0.045, abs(bNoise(vRest * 17.0) - 0.5));
    skinLight += vec3(1.0, 0.27, 0.03) * (front * 0.75 + m * crystal * 0.9 * (0.75 + 0.25 * sin(skinTime * 2.0)) + m * veins * 0.22 * ember);
    skinLight -= vec3(0.05, 0.42, 0.62) * crystal * glow * m;
  }
}
float skinIce = 0.0;
if (frost > 0.0) {
  vec3 c = diffuseColor.rgb;
  float needles = 1.0 - abs(2.0 * bNoise(vRest * vec3(90.0, 34.0, 90.0)) - 1.0);
  float at = frost * 1.3 - (skinN * 0.5 + vRest.y * 0.72);
  skinIce = max(smoothstep(-0.02, 0.09, at), smoothstep(0.72, 0.95, needles) * smoothstep(-0.14, -0.02, at) * 0.5);
  float lum = dot(c, vec3(0.3, 0.6, 0.1));
  vec3 rime = mix(vec3(0.03, 0.17, 0.36), vec3(0.62, 0.88, 1.0), clamp(sqrt(lum) * 0.95 + needles * needles * 0.22 + skinFine * 0.16 - 0.16, 0.0, 1.0));
  vec3 cold = mix(c, vec3(lum) * vec3(0.55, 0.95, 1.45), frost * 0.55); // all of her pales a little
  diffuseColor.rgb = mix(cold, rime, skinIce * 0.9);
  skinLight += vec3(0.06, 0.30, 0.46) * skinIce * (0.18 + 0.5 * smoothstep(0.08, 0.0, abs(at)));
}`;

const LIGHT = /* glsl */ `#include <emissivemap_fragment>
{
  float edgeOn = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  diffuseColor.rgb *= 1.18;
  totalEmissiveRadiance += diffuseColor.rgb * 0.10 + vec3(0.30, 0.26, 0.42) * pow(edgeOn, 3.0) * 0.45; // stands out from the dark stone
  totalEmissiveRadiance += skinLight + vec3(0.10, 0.36, 0.55) * skinIce * edgeOn * edgeOn;
  totalEmissiveRadiance += goneColor * flash * (0.05 + 0.55 * edgeOn);
}`;

/** stone: how strongly brown rock, too, turns orange. root: the model, still in its bind pose. emberMap: how it looks when fire has won, on the same UVs. Returns the uniforms. */
export function createSkin(root, { emberMap = null, glow = 0.35, color = 0xff6a1a, stone = 0 } = {}) {
  const uniforms = {
    stoneFire: { value: stone }, ember: { value: 0 }, frost: { value: 0 }, gone: { value: 0 }, flash: { value: 0 }, glow: { value: glow }, skinTime: { value: 0 },
    goneColor: { value: new THREE.Color(color) }, emberMap: { value: emberMap },
  };
  const meshes = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox);
    meshes.push(o);
  });
  const rest = { restFrom: { value: box.min.clone() }, restSize: { value: Math.max(box.max.y - box.min.y, 1e-6) } };
  const seen = new Set();
  for (const mesh of meshes) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; // its box does not follow the moves
    for (const material of [mesh.material].flat()) {
      if (seen.has(material) || !material.isMeshStandardMaterial) continue;
      seen.add(material);
      if (material.map) material.map.anisotropy = 8;
      if (emberMap && material.map) material.defines = { ...material.defines, EMBER_MAP: "" };
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, rest);
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vRest;\nuniform vec3 restFrom;\nuniform float restSize;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = (position - restFrom) / restSize;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", PARS)
          .replace("#include <map_fragment>", COLOR)
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, skinIce);")
          .replace("#include <emissivemap_fragment>", LIGHT);
      };
      material.customProgramCacheKey = () => (emberMap ? "skin-map" : "skin");
      material.needsUpdate = true;
    }
  }
  return uniforms;
}
