// The trees: public/trees.glb, made from Meshy's community models by tools/trees/. Close up a tree is a wooden trunk
// with clumps of leaves on flat cards, farther away fewer of them, and in the distance three crossed pictures of itself.
import * as THREE from "three";
import { wintry } from "./winter.js";

export const PINES = ["pine_spire", "pine_tall", "pine_cedar", "pine_fir"];
export const OAKS = ["oak_great", "oak_golden", "oak_red"];

export const isTree = (kind) => /^(oak|pine)/.test(kind);

const time = { value: 0 };
/** Wind. now: s */
export const blow = (now) => (time.value = now % 1000); // keeps shader precision on phones

/**
 * Leaves cut out of their picture that stay as dense in the distance as they are close up. Also for grass and ferns.
 * edge: from which angle on a card seen from its side fades.
 */
export function cutOut(shader, whole = "false", edge = "0.08, 0.42") {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <map_fragment>",
      /* glsl */ `#include <map_fragment>
      // Smaller versions of the picture blur thin leaves away; this brings them back.
      vec2 texel = vMapUv * vec2(textureSize(map, 0));
      float level = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
      diffuseColor.a = clamp(diffuseColor.a * (1.0 + level * 0.22), 0.0, 1.0);`,
    )
    // A card seen from its edge would be a streak.
    .replace("#include <alphatest_fragment>", `{
        vec3 flatSide = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        diffuseColor.a *= ${whole} ? 1.0 : smoothstep(${edge}, abs(dot(flatSide, normalize(vViewPosition))));
      }
      #include <alphatest_fragment>`)
    // Both sides are lit alike, by normals that follow the shape of the whole crown.
    .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;")
    // Such a normal often points away from the eye, where a surface would shine like glass: leaves do not.
    .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.0);\nmaterial.specularF90 = 0.0;");
}

/** Prepares the material of one level of a tree. */
export function leafy(material, kind) {
  const level = Number(material.name.at(-1));
  const wood = [0.656, 0.75, 2][level]; // where the bark begins in the picture (LEVELS in tools/trees/cards.py)
  material.alphaTest = 0.45;
  material.alphaToCoverage = true;
  material.side = THREE.DoubleSide;
  material.roughness = 1;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace(
      "#include <project_vertex>",
      /* glsl */ `
      #ifdef USE_INSTANCING
        // The crown sways slowly, its outer twigs tremble.
        vec3 rooted = (instanceMatrix * vec4(transformed, 1.0)).xyz - instanceMatrix[3].xyz;
        float gust = sin(uTime * 0.7 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.13) + 0.5 * sin(uTime * 1.7 + instanceMatrix[3].z);
        float bend = rooted.y * rooted.y * 0.0007 * gust;
        float twig = ${level === 0 ? "0.012 * smoothstep(0.4, 2.0, length(rooted.xz)) * sin(uTime * 3.3 + dot(rooted, vec3(2.1, 1.3, 1.7)))" : "0.0"};
        transformed.xz += vec2(bend + twig, bend * 0.4 - twig) / length(instanceMatrix[1].xyz) / length(modelMatrix[1].xyz);
      #endif
      #include <project_vertex>`,
    );
    // Nobody looks into the cut ends of the branches.
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `if (!gl_FrontFacing && min(vMapUv.x, vMapUv.y) > ${wood.toFixed(3)}) discard;\n#include <map_fragment>`);
    cutOut(shader, `min(vMapUv.x, vMapUv.y) > ${wood.toFixed(3)}`);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
      // Sunlight that comes through the leaves from behind.
      totalEmissiveRadiance += diffuseColor.rgb * ${kind.startsWith("oak") ? "vec3(0.20, 0.15, 0.10)" : "vec3(0.10, 0.11, 0.08)"};`,
    );
  };
  // The code above differs by these two, which three.js cannot see: without a key of its own the shaders get mixed up.
  material.customProgramCacheKey = () => `leafy ${level} ${kind.startsWith("oak")}`;
  return wintry(material, { settle: kind.startsWith("oak") ? 0.55 : 0.85, leaves: true, base: true });
}
