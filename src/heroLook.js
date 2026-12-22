// Light response of her skin and hair that a standard material lacks:
// skin glows warm where light fades into shadow, hair shines in a band across its strands.
import * as THREE from "three";

function patch(material, key, code) {
  if (material.userData.look) return;
  material.userData.look = key;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      "#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n{" + code + "}\n#endif",
    );
  };
  material.customProgramCacheKey = () => key;
}

const SKIN = /* glsl */ `
  float facing = dot(normal, directionalLights[0].direction);
  float edge = smoothstep(-0.7, 0.05, facing) * (1.0 - smoothstep(0.05, 0.7, facing));
  float rimLight = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * (vec3(0.070, 0.018, 0.012) * edge + vec3(0.05, 0.018, 0.012) * rimLight);
`;

const HAIR = /* glsl */ `
  vec3 strand = vBitangent; // the texture runs root to tip
  float len = length(strand);
  if (len > 1e-4) {
    strand /= len;
    vec3 toEye = normalize(vViewPosition);
    vec3 toSun = directionalLights[0].direction;
    // strands differ a little, which breaks the band up
    strand = normalize(strand + normal * (sampledDiffuseColor.g * 0.5 - 0.20));
    float th = dot(strand, normalize(toSun + toEye));
    float shine = pow(max(0.0, 1.0 - th * th), 36.0);
    float wide = pow(max(0.0, 1.0 - th * th), 7.0);
    float lit = smoothstep(-0.15, 0.6, dot(normal, toSun));
    reflectedLight.directSpecular += directionalLights[0].color * lit * (vec3(0.040, 0.021, 0.012) * shine + diffuseColor.rgb * 0.12 * wide);
  }
`;

export function dressMaterial(material) {
  if (/skin/i.test(material.name)) patch(material, "hero-skin", SKIN);
  if (/hair/i.test(material.name)) {
    patch(material, "hero-hair", HAIR);
    material.defines = { ...material.defines, USE_TANGENT: "" }; // the model stores the way each strand runs
    material.roughness = 0.92; // the band above is its shine
    material.alphaToCoverage = true; // soft strand edges without sorting
    material.side = THREE.DoubleSide;
  }
}
