// The bodies are the health bars. One patch for every character's material. Nothing is laid over them: the colours of their
// own cloth, hair, stone and scales turn, lights and shades stay.
// ember 0..1  an enemy turns to the colours of fire, from the feet up
// frost 0..1  the player turns to the colours of ice in the same way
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
uniform float stoneFire, ember, frost, flash, glow;
uniform sampler2D emberMap;
/** How far a colour has turned at this height: soft and wide, so that no edge shows. */
float turned(float k, float y) { return smoothstep(0.0, 0.55, k * 1.55 - y); }`;

const COLOR = /* glsl */ `#include <map_fragment>
vec3 skinLight = vec3(0.0);
{
  // Ice: turquoise and blue, bright and coloured
  vec3 c = diffuseColor.rgb;
  float top = max(c.r, max(c.g, c.b));
  float blue = smoothstep(0.02, 0.16, (c.b - c.r) / max(top, 0.05) * 0.5);
  float crystal = smoothstep(0.45, 0.85, (c.b - c.r) / max(top, 0.02)) * smoothstep(0.12, 0.45, c.g);
  vec3 lit = vec3(0.05, 0.42, 0.62) * crystal * glow;
  if (ember > 0.0) {
    #ifdef EMBER_MAP
      vec3 warm = texture2D(emberMap, vMapUv).rgb;
    #else
      vec3 warm = mix(mix(c * vec3(1.35, 0.80, 0.52), dot(c, vec3(0.3, 0.6, 0.1)) * vec3(4.6, 1.05, 0.10), stoneFire), vec3(c.b * 1.05, mix(c.g * 0.42, c.g * 0.50, crystal), c.r * 0.55), blue);
    #endif
    float m = turned(ember, vRest.y);
    diffuseColor.rgb = mix(c, warm, m);
    lit = mix(lit, vec3(0.95, 0.27, 0.03) * crystal * 0.7, m);
  }
  skinLight += lit;
}
float skinIce = 0.0;
if (frost > 0.0) {
  vec3 c = diffuseColor.rgb;
  skinIce = turned(frost, vRest.y);
  // Red turns to blue and cream to pale blue; the weave, the seams and the strands of hair stay
  float lum = dot(c, vec3(0.3, 0.6, 0.1));
  vec3 cold = mix(vec3(c.b * 0.9, mix(c.g, (c.r + c.b) * 0.5, 0.6), c.r * 1.1), mix(vec3(0.02, 0.09, 0.22), vec3(0.72, 0.93, 1.05), sqrt(lum)), 0.4);
  diffuseColor.rgb = mix(c, cold, skinIce);
}`;

const LIGHT = /* glsl */ `#include <emissivemap_fragment>
{
  float edgeOn = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  diffuseColor.rgb *= 1.18;
  totalEmissiveRadiance += diffuseColor.rgb * 0.10 + vec3(0.30, 0.26, 0.42) * pow(edgeOn, 3.0) * 0.45; // stands out from the dark stone
  totalEmissiveRadiance += skinLight + diffuseColor.rgb * (skinIce * 0.12 + flash * 0.7);
}`;

/** stone: how strongly brown rock, too, turns orange. root: the model, still in its bind pose. emberMap: how it looks when fire has won, on the same UVs. Returns the uniforms. */
export function createSkin(root, { emberMap = null, glow = 0.35, stone = 0 } = {}) {
  const uniforms = {
    stoneFire: { value: stone }, ember: { value: 0 }, frost: { value: 0 }, gone: { value: 0 }, flash: { value: 0 }, glow: { value: glow },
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
        Object.assign(shader.uniforms, uniforms, rest);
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
