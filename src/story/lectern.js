// The lectern: a round altar of ice from the time of the first keepers, with a top that leans towards the reader.
// The model (public/props/guide.glb) is made in tools/world/.
import * as THREE from "three";
import { loadGuide } from "./parts.js";

const TILT = 0.42; // rad, of the top; altar_shape() in tools/world/pieces.py bends the model by as much
const REST = new THREE.Vector3(0, 1.0, 0); // the middle of the top

/** Light runs along the edges of the ice and through its thin parts. */
function iceMaterial(original) {
  const material = original.clone();
  material.roughness = 0.42;
  material.emissive.set(0x9fd8ff);
  material.emissiveMap = material.map;
  material.emissiveIntensity = 0.16;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
      float edge = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 3.0);
      totalEmissiveRadiance += vec3(0.16, 0.42, 0.60) * edge * 0.45;
      // The runes and crystals, its brightest parts, glow by themselves.
      float bright = smoothstep(0.50, 0.85, diffuseColor.g);
      totalEmissiveRadiance += diffuseColor.rgb * bright * 0.35;`,
    );
  };
  return material;
}

/** Returns { root, rest } with rest = where the book lies. */
export async function createLectern() {
  const { altar } = await loadGuide();
  const root = new THREE.Group();
  const body = new THREE.Mesh(altar.geometry, iceMaterial(altar.material));
  body.applyMatrix4(altar.matrixWorld);
  body.castShadow = body.receiveShadow = true;
  root.add(body);

  // Snow that drifted against its foot.
  const drift = new THREE.SphereGeometry(1, 48, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = drift.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const wave = 1 + 0.08 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7);
    p.setXYZ(i, p.getX(i) * 1.05 * wave, p.getY(i) ** 1.6 * 0.11, p.getZ(i) * 0.98 * wave);
  }
  drift.computeVertexNormals();
  const snow = new THREE.Mesh(drift, new THREE.MeshStandardMaterial({ color: 0xa9bfdc, roughness: 0.9 }));
  snow.receiveShadow = true;
  root.add(snow);

  return { root, rest: { position: REST.clone(), tilt: TILT } };
}
