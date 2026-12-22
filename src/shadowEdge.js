// The sun's shadow map only covers the ground near the player. Without this, tall things such
// as trees show a hard line where it ends. Import before any material is drawn.
import * as THREE from "three";

const RESULT = "return mix( 1.0, shadow, shadowIntensity );";
const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
if (!chunk.includes(RESULT)) console.warn("shadowEdge: three.js changed its shadow code");
THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(
  RESULT,
  `vec2 toEdge = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
  return mix( 1.0, shadow, shadowIntensity * smoothstep( 0.0, 0.14, min( toEdge.x, toEdge.y ) ) );`,
);
