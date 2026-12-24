// The bodies are the health bars. One patch for every character's material. Nothing is laid over them: the colours of their
// own crystals, gems and signs turn, lights and shades stay.
// ember 0..1  an enemy's ice (crystals, glowing lines) turns to fire, patch by patch from the feet up; stone and scales stay
// frost 0..1  the player's embers (gems, signs, trimmings) turn to ice in the same way; skin, hair and leather stay
// gone  0..1  hidden inside flames or ice while it changes form (read by the game, not by the shader)
// flash       the moment of a hit: its own colours light up
import * as THREE from "three";
import { whenSeen } from "./stock.js";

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
uniform float all, burns, tail, even, ember, frost, flash, glow;
uniform sampler2D emberMap, emberGlow, iceMap, frozenMap;
uniform float solid;
uniform float order[17];
${NOISE}
/**
 * How far a spot has turned. It creeps upwards in patches; even = 1: they appear all over and blend slowly. order says which share of all the spots that can turn comes
 * before this one, so every hit turns the same amount, and the last hit the last spot.
 */
float turned(float k, vec3 rest) {
  float at = clamp(mix(rest.y * 0.65 + bNoise(rest * 6.0) * 0.35, bNoise(rest * 9.0), even), 0.0, 0.9999) * 16.0;
  int i = int(at);
  float before = mix(order[i], order[i + 1], at - float(i));
  float soft = mix(0.07, 0.45, even);
  return smoothstep(before, before + soft, k * (1.0 + soft));
}
/** How far the ice has closed over a spot of a frozen body, from the feet up. */
float closed(vec3 rest) { return smoothstep(0.0, 0.25, solid * 1.6 - rest.y - bNoise(rest * 7.0) * 0.35); }`;

const COLOR = /* glsl */ `#include <map_fragment>
vec3 skinLight = vec3(0.0);
float skinIce = 0.0;
float skinRough = 0.38;
{
  vec3 c = diffuseColor.rgb;
  float top = max(max(c.r, max(c.g, c.b)), 0.02);
  // Frozen parts: crystals, glowing lines and signs. all = 1 takes every trace of blue, 0 only the bright ones
  float cool = (c.b - c.r) / top;
  float crystal = smoothstep(0.45, 0.85, cool) * smoothstep(0.12, 0.45, c.g);
  vec3 lit = vec3(0.05, 0.42, 0.62) * crystal * glow;
  if (ember > 0.0) {
    float m = turned(ember, vRest);
    #ifdef EMBER_MAP
      vec3 warm = texture2D(emberMap, vMapUv).rgb;
      float part = 1.0;
    #else
      vec3 warm = vec3(c.b * 1.1, c.g * 0.33, c.r * 0.2);
      float part = mix(smoothstep(0.42, 0.62, cool) * smoothstep(0.05, 0.22, c.g), smoothstep(0.05, 0.3, cool), all);
    #endif
    diffuseColor.rgb = mix(c, warm, m * part) + vec3(0.45, 0.22, 0.0) * (m * (1.0 - m) * part * top); // by way of gold, not of grey
    #ifdef EMBER_GLOW
      lit = mix(lit, texture2D(emberGlow, vMapUv).rgb * 1.1, m);
    #else
      lit = mix(lit, vec3(0.80, 0.17, 0.01) * crystal, m);
    #endif
  }
  skinLight += lit;
  #ifdef ICE_MAP
  if (frost > 0.0) {
    // A second picture of her in the cold, and a third one once she is nothing but ice and snow
    vec3 cold = texture2D(iceMap, vMapUv).rgb;
    skinIce = turned(frost, vRest);
    diffuseColor.rgb = mix(c, cold, skinIce);
    skinRough = 0.6;
    if (solid > 0.0) {
      vec3 ice = texture2D(frozenMap, vMapUv).rgb;
      float over = closed(vRest);
      diffuseColor.rgb = mix(diffuseColor.rgb, ice, over);
      skinRough = mix(skinRough, mix(0.13, 0.7, smoothstep(0.25, 0.7, dot(ice, vec3(0.33)))), over);
      skinIce = max(skinIce, over);
    }
  }
  #else
  if (frost > 0.0) {
    // Burning parts: gems, signs and trimmings in strong red, orange or gold. Leather, cream, hair and skin stay
    float part = smoothstep(0.87, 0.94, (c.r - c.b) / top) * smoothstep(0.07, 0.2, c.r) * burns;
    // An orange coat is no fire: of the fox only the whole tail and the gem burn
    if (tail > 0.0) part = max((1.0 - smoothstep(tail * 0.7, tail, vRest.z)) * smoothstep(0.34, 0.46, vRest.y), part * smoothstep(0.24, 0.32, c.g / top));
    skinIce = turned(frost, vRest) * part;
    diffuseColor.rgb = mix(c, vec3(0.13, 0.22, 0.36) * (0.25 + c.r) + vec3(0.3, 0.34, 0.36) * c.g, skinIce);
    if (solid > 0.0) {
      float over = closed(vRest);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.07, 0.13) + vec3(0.5, 0.75, 0.9) * dot(c, vec3(0.33)) * 0.6, over);
      skinRough = mix(skinRough, 0.15, over);
      skinIce = max(skinIce, over);
    }
  }
  #endif
}`;

const LIGHT = /* glsl */ `#include <emissivemap_fragment>
totalEmissiveRadiance = mix(totalEmissiveRadiance, totalEmissiveRadiance.bgr, skinIce); // a gem's own light
{
  if (solid > 0.0) {
    // Snow lies on everything that faces the sky
    float up = inverseTransformDirection(normal, viewMatrix).y;
    float snow = smoothstep(0.4, 0.72, up + (bNoise(vRest * 26.0) - 0.5) * 0.45) * smoothstep(0.55, 1.0, solid) * closed(vRest);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.86, 0.95), snow);
    roughnessFactor = mix(roughnessFactor, 0.92, snow);
  }
  float edgeOn = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  diffuseColor.rgb *= 1.18;
  totalEmissiveRadiance += diffuseColor.rgb * 0.10 + vec3(0.30, 0.26, 0.42) * pow(edgeOn, 3.0) * 0.45; // stands out from the dark stone
  totalEmissiveRadiance += skinLight + diffuseColor.rgb * (flash * 0.4);
}`;

// The same sums as in the shader, for one spot
const fract = (x) => x - Math.floor(x);
const step = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
function hash(x, y, z) {
  const [a, b, c] = [x, y, z].map((v) => fract(v * 0.3183099 + 0.1) * 17);
  return fract(a * b * c * (a + b + c));
}
function noise(x, y, z) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [x - i, y - j, z - k].map((f) => f * f * (3 - 2 * f));
  let sum = 0;
  for (let n = 0; n < 8; n++) sum += hash(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2)) * (n & 1 ? u : 1 - u) * ((n >> 1) & 1 ? v : 1 - v) * (n >> 2 ? w : 1 - w);
  return sum;
}
const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

const PIXELS = 512;
const SPOTS = 30;
/**
 * Fills order, 17 steps through turned()'s patches: which share of the area that can turn lies before each of them.
 * Every mesh adds its part as soon as its picture is there.
 */
function share(meshes, { order, restFrom, restSize }, { frozen, whole, looks, all, bare, tail, even }, spots) {
  const bins = new Float64Array(16);
  function add(mesh, picture) {
    const { geometry } = mesh;
    const canvas = Object.assign(document.createElement("canvas"), { width: PIXELS, height: PIXELS });
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    pen.drawImage(picture, 0, 0, PIXELS, PIXELS);
    const { data } = pen.getImageData(0, 0, PIXELS, PIXELS);
    canvas.width = canvas.height = 0; // some browsers keep its memory for long otherwise
    const { index } = geometry;
    const { position, uv } = geometry.attributes;
    const count = index ? index.count : position.count;
    const corner = (i) => (index ? index.getX(i) : i);
    const [a, b, c, mid] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < count; i += 3) {
      const [p, q, r] = [corner(i), corner(i + 1), corner(i + 2)];
      const u = fract((uv.getX(p) + uv.getX(q) + uv.getX(r)) / 3);
      const v = fract((uv.getY(p) + uv.getY(q) + uv.getY(r)) / 3);
      const at = (Math.floor(v * PIXELS) * PIXELS + Math.floor(u * PIXELS)) * 4;
      const [red, green, blue] = [linear[data[at]], linear[data[at + 1]], linear[data[at + 2]]];
      const top = Math.max(red, green, blue, 0.02);
      a.fromBufferAttribute(position, p);
      b.fromBufferAttribute(position, q);
      c.fromBufferAttribute(position, r);
      mid.copy(a).add(b).add(c).divideScalar(3).sub(restFrom.value).divideScalar(restSize.value);
      let part = 1;
      if (!whole && !looks && frozen) {
        const cool = (blue - red) / top;
        part = THREE.MathUtils.lerp(step(0.42, 0.62, cool) * step(0.05, 0.22, green), step(0.05, 0.3, cool), all);
      } else if (!whole && !looks) {
        part = step(0.87, 0.94, (red - blue) / top) * step(0.07, 0.2, red);
        if (tail) part = Math.max((1 - step(tail * 0.7, tail, mid.z)) * step(0.34, 0.46, mid.y), part * step(0.24, 0.32, green / top));
      }
      if (part < 0.05) continue;
      const area = b.sub(a).cross(c.sub(a)).length();
      const place = THREE.MathUtils.clamp(THREE.MathUtils.lerp(mid.y * 0.65 + noise(mid.x * 6, mid.y * 6, mid.z * 6) * 0.35, noise(mid.x * 9, mid.y * 9, mid.z * 9), even), 0, 0.9999);
      // A few spots, spread by area, on which something can grow
      if (part > 0.6 && !bare.includes([mesh.material].flat()[0].name)) {
        const luck = Math.random() ** (1 / area);
        if (spots.length < SPOTS || luck > spots.at(-1).luck) {
          spots.push({ mesh, vertex: p, place, luck });
          spots.sort((x, y) => y.luck - x.luck);
          spots.length = Math.min(spots.length, SPOTS);
        }
      }
      bins[Math.floor(place * 16)] += area * part;
    }
    const sum = bins.reduce((x, y) => x + y, 0);
    if (sum) for (let i = 0; i < 16; i++) order.value[i + 1] = order.value[i] + bins[i] / sum;
  }
  for (const mesh of meshes) {
    const { map, name } = [mesh.material].flat()[0]; // the heroine's body is one skin in several regions
    if (map && (looks || !bare.includes(name))) whenSeen(map, (picture) => add(mesh, picture));
  }
}

/** all: 1 if every blue spot is ice, 0 if the body itself is blue. bare: names of materials that never freeze. tail: where it ends, in body heights from behind. root: the model, still in its bind pose. looks: material name -> { ice, frozen }, how it looks in the cold and as solid ice. emberGlow: its light then. emberMap: how it looks when fire has won, on the same UVs. Returns the uniforms. */
export function createSkin(root, { emberMap = null, emberGlow = null, looks = null, glow = 0.35, all = 0, bare = [], tail = 0, even = 0 } = {}) {
  const uniforms = {
    all: { value: all }, tail: { value: tail }, even: { value: even }, ember: { value: 0 }, frost: { value: 0 }, gone: { value: 0 }, flash: { value: 0 }, glow: { value: glow },
    emberMap: { value: emberMap }, emberGlow: { value: emberGlow }, solid: { value: 0 },
  };
  const meshes = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox);
    meshes.push(o);
  });
  const order = { value: new Float32Array(17).map((_, i) => i / 16) };
  const rest = { order, restFrom: { value: box.min.clone() }, restSize: { value: Math.max(box.max.y - box.min.y, 1e-6) } };
  const spots = [];
  share(meshes, rest, { frozen: glow > 0, whole: Boolean(emberMap), looks, all, bare, tail, even }, spots);
  const seen = new Set();
  for (const mesh of meshes) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; // its box does not follow the moves
    for (const material of [mesh.material].flat()) {
      if (seen.has(material) || !material.isMeshStandardMaterial) continue;
      seen.add(material);
      if (material.map) material.map.anisotropy = 8;
      if (emberMap && material.map) material.defines = { ...material.defines, EMBER_MAP: "", ...(emberGlow && { EMBER_GLOW: "" }) };
      const look = looks?.[material.name];
      if (look) material.defines = { ...material.defines, ICE_MAP: "" };
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, rest, { burns: { value: bare.includes(material.name) ? 0 : 1 }, iceMap: { value: look?.ice ?? null }, frozenMap: { value: look?.frozen ?? null } });
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vRest;\nuniform vec3 restFrom;\nuniform float restSize;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = (position - restFrom) / restSize;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", PARS)
          .replace("#include <map_fragment>", COLOR)
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, skinRough, skinIce);")
          .replace("#include <emissivemap_fragment>", LIGHT);
      };
      material.customProgramCacheKey = () => `skin ${Boolean(emberMap)} ${Boolean(emberGlow)} ${Boolean(look)}`;
      material.needsUpdate = true;
    }
  }
  const at = new THREE.Vector3();
  return {
    ...uniforms,
    /** Calls each(point in the world, how far it has grown 0..1, number) for the spots that have turned at k. Returns how many. */
    rime(k, each) {
      let n = 0;
      root.updateWorldMatrix(true, true);
      for (const mesh of meshes) mesh.bindMatrixInverse?.copy(mesh.matrixWorld).invert(); // three does this only when it draws
      spots.forEach(({ mesh, vertex, place }, i) => {
        const bin = Math.floor(place * 16);
        const before = THREE.MathUtils.lerp(order.value[bin], order.value[bin + 1], place * 16 - bin);
        const grown = step(before, before + 0.12, k * 1.12);
        if (grown < 0.02 || !mesh.visible) return;
        n++;
        each(mesh.localToWorld(mesh.getVertexPosition(vertex, at)), grown, i);
      });
      return n;
    },
  };
}
