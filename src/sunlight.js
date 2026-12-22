// Where the low sun reaches the ground. The real shadow map only covers the surroundings of the player; the long
// shadows of the forest beyond, and the shafts of light between them, are worked out once and kept as a small picture.
import * as THREE from "three";
import { SUN } from "./sky.js";

const AREA = { x: -65, z: -100, size: 130, pixels: 512 };
const open = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat);
open.needsUpdate = true;
export const sunUniforms = { uSunMap: { value: open } };

export const SUN_FIELD = /* glsl */ `
  uniform sampler2D uSunMap;
  // 0 in the shade of the forest, 1 in the sun. What stands high is above these shadows.
  float sunAt(vec3 p) {
    vec2 foot = p.xz - vec2(${(SUN.x / SUN.y).toFixed(4)}, ${(SUN.z / SUN.y).toFixed(4)}) * p.y;
    float lit = texture2D(uSunMap, (foot - vec2(${AREA.x.toFixed(1)}, ${AREA.z.toFixed(1)})) / ${AREA.size.toFixed(1)}).r;
    return mix(lit, 1.0, smoothstep(1.6, 4.5, p.y));
  }`;

const flat = Math.hypot(SUN.x, SUN.z);
const [ax, az] = [SUN.x / flat, SUN.z / flat]; // towards the sun
const { clamp, smoothstep } = THREE.MathUtils;

/** trees: { x, z, s, oak }; noise(x, y): -1 to 1; bright(x, z): 0 to 1, how much of the shade is held back there. */
export function castForest(trees, noise, bright) {
  const n = AREA.pixels;
  const pixel = AREA.size / n;
  const thick = new Float32Array(n * n);
  for (const { x, z, s, oak } of trees) {
    const [wide, low, high] = oak ? [3.6 * s, 3.2 * s, 9.5 * s] : [2.2 * s, 1.5 * s, 12 * s];
    const slope = flat / SUN.y;
    const [from, to] = [low * slope - wide * 0.6, high * slope];
    const reach = to + wide;
    const [ci, cj] = [(x - AREA.x) / pixel, (z - AREA.z) / pixel];
    const w = Math.ceil(reach / pixel);
    for (let j = Math.max(0, Math.floor(cj - w)); j < Math.min(n, cj + w); j++) {
      for (let i = Math.max(0, Math.floor(ci - w)); i < Math.min(n, ci + w); i++) {
        const [dx, dz] = [(i - ci) * pixel, (j - cj) * pixel];
        const along = -(dx * ax + dz * az);
        if (along < -0.3 || along > to) continue;
        const beside = Math.abs(dx * az - dz * ax);
        const t = clamp((along - from) / (to - from), 0, 1);
        // Round for a leaf tree, pointed for a pine; below the crown only the trunk.
        const half = along < from ? 0.3 * s : wide * (oak ? Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) : 1 - t);
        const soft = 0.2 + along * 0.06;
        thick[j * n + i] += (1 - smoothstep(beside, half - soft, half + soft)) * (along < from ? 1 : smoothstep(along, from - 0.4, from + 1.6));
      }
    }
  }
  const data = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (!thick[k]) {
        data[k] = 255;
        continue;
      }
      const [x, z] = [AREA.x + (i + 0.5) * pixel, AREA.z + (j + 0.5) * pixel];
      const [u, v] = [x * ax + z * az, x * az - z * ax];
      // Gaps between the crowns, drawn out along the light, and small ones between the leaves.
      const gap = noise(u * 0.07 + 9, v * 0.3) * 0.75 + noise(u * 0.45, v * 0.95 + 5) * 0.35 + noise(u * 1.1, v * 1.9) * 0.2;
      const shade = Math.min(1, thick[k]) * smoothstep(gap, bright(x, z) * 0.65 - 0.12, bright(x, z) * 0.65 + 0.16);
      data[k] = 255 * (1 - shade);
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  sunUniforms.uSunMap.value = t;
}
