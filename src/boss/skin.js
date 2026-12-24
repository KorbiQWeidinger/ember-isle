// The bodies are the health bars. One patch for every character's material. Nothing is laid over them: the colours of their
// own crystals, gems and signs turn, lights and shades stay.
// ember 0..1  an enemy's ice (crystals, glowing lines) turns to fire, from the feet up; stone and scales stay
// frost 0..1  the player's embers (gems, signs, trimmings) turn to ice in the same way; skin, hair and leather stay
// gone  0..1  hidden inside flames or ice while it changes form (read by the game, not by the shader)
// flash       the moment of a hit: its own colours light up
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
uniform float all, burns, tail, ember, frost, flash, glow;
uniform sampler2D emberMap;
/** How far a colour has turned at this height: soft and wide, so that no edge shows. */
float turned(float k, float y) { return smoothstep(0.0, 0.55, k * 1.55 - y); }`;

const COLOR = /* glsl */ `#include <map_fragment>
vec3 skinLight = vec3(0.0);
float skinIce = 0.0;
{
  vec3 c = diffuseColor.rgb;
  float top = max(max(c.r, max(c.g, c.b)), 0.02);
  // Frozen parts: crystals, glowing lines and signs. all = 1 takes every trace of blue, 0 only the bright ones
  float cool = (c.b - c.r) / top;
  float crystal = smoothstep(0.45, 0.85, cool) * smoothstep(0.12, 0.45, c.g);
  vec3 lit = vec3(0.05, 0.42, 0.62) * crystal * glow;
  if (ember > 0.0) {
    float m = turned(ember, vRest.y);
    #ifdef EMBER_MAP
      vec3 warm = texture2D(emberMap, vMapUv).rgb;
      float part = 1.0;
    #else
      vec3 warm = vec3(c.b * 1.1, c.g * 0.33, c.r * 0.2);
      float part = mix(smoothstep(0.42, 0.62, cool) * smoothstep(0.05, 0.22, c.g), smoothstep(0.05, 0.3, cool), all);
    #endif
    diffuseColor.rgb = mix(c, warm, m * part);
    lit = mix(lit, vec3(0.80, 0.17, 0.01) * crystal, m);
  }
  skinLight += lit;
  if (frost > 0.0) {
    // Burning parts: gems, signs and trimmings in strong red, orange or gold. Leather, cream, hair and skin stay
    float part = smoothstep(0.87, 0.94, (c.r - c.b) / top) * smoothstep(0.07, 0.2, c.r) * burns;
    // An orange coat is no fire: of the fox only the whole tail and the gem burn
    if (tail > 0.0) part = max((1.0 - smoothstep(tail * 0.7, tail, vRest.z)) * smoothstep(0.34, 0.46, vRest.y), part * smoothstep(0.24, 0.32, c.g / top));
    skinIce = turned(frost, vRest.y) * part;
    diffuseColor.rgb = mix(c, vec3(0.05, 0.42, 0.86) * (0.2 + c.r * 1.1) + vec3(0.25, 0.3, 0.12) * c.g, skinIce);
    skinLight += vec3(0.02, 0.22, 0.42) * skinIce;
  }
}`;

const LIGHT = /* glsl */ `#include <emissivemap_fragment>
totalEmissiveRadiance = mix(totalEmissiveRadiance, totalEmissiveRadiance.bgr, skinIce); // a gem's own light
{
  float edgeOn = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  diffuseColor.rgb *= 1.18;
  totalEmissiveRadiance += diffuseColor.rgb * 0.10 + vec3(0.30, 0.26, 0.42) * pow(edgeOn, 3.0) * 0.45; // stands out from the dark stone
  totalEmissiveRadiance += skinLight + diffuseColor.rgb * (flash * 0.7);
}`;

/** all: 1 if every blue spot is ice, 0 if the body itself is blue. bare: names of materials that never freeze. tail: where it ends, in body heights from behind. root: the model, still in its bind pose. emberMap: how it looks when fire has won, on the same UVs. Returns the uniforms. */
export function createSkin(root, { emberMap = null, glow = 0.35, all = 0, bare = [], tail = 0 } = {}) {
  const uniforms = {
    all: { value: all }, tail: { value: tail }, ember: { value: 0 }, frost: { value: 0 }, gone: { value: 0 }, flash: { value: 0 }, glow: { value: glow },
    emberMap: { value: emberMap },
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
        Object.assign(shader.uniforms, uniforms, rest, { burns: { value: bare.includes(material.name) ? 0 : 1 } });
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vRest;\nuniform vec3 restFrom;\nuniform float restSize;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = (position - restFrom) / restSize;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", PARS)
          .replace("#include <map_fragment>", COLOR)
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, skinIce);")
          .replace("#include <emissivemap_fragment>", LIGHT);
      };
      material.customProgramCacheKey = () => (emberMap ? "skin-map" : "skin");
      material.needsUpdate = true;
    }
  }
  return uniforms;
}
