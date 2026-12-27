// The bodies are the health bars. One patch for every character's material. Nothing is laid over them: the colours of their
// own crystals, gems and signs turn, lights and shades stay.
// ember 0..1  an enemy's ice (crystals, glowing lines) turns to fire, patch by patch from the feet up; stone and scales stay
// frost 0..1  the player's embers (gems, signs, trimmings) turn to ice in the same way; skin, hair and leather stay
// gone  0..1  hidden inside flames or ice while it changes form (read by the game, not by the shader)
// flash       the moment of a hit: its own colours light up
import { Matrix, Vector3 } from "../core/babylon.js";
import { clamp, lerp, smoothstep } from "../core/numbers.js";
import { shade, uniform } from "../core/shade.js";
import { inWorld, meshesOf, settle } from "../core/space.js";
import { whenSeen } from "./stock.js";

export const NOISE = /* glsl */ `
float bHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash(i), bHash(i + vec3(1,0,0)), f.x), mix(bHash(i + vec3(0,1,0)), bHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bHash(i + vec3(0,0,1)), bHash(i + vec3(1,0,1)), f.x), mix(bHash(i + vec3(0,1,1)), bHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const PARS = /* glsl */ `
varying vec3 vRest;
vec3 skinLight;
float skinIce, skinRough;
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

const COLOR = /* glsl */ `
skinLight = vec3(0.0);
skinIce = 0.0;
skinRough = 0.38;
{
  vec3 c = surfaceAlbedo;
  float top = max(max(c.r, max(c.g, c.b)), 0.02);
  // Frozen parts: crystals, glowing lines and signs. all = 1 takes every trace of blue, 0 only the bright ones
  float cool = (c.b - c.r) / top;
  float crystal = smoothstep(0.45, 0.85, cool) * smoothstep(0.12, 0.45, c.g);
  vec3 lit = vec3(0.05, 0.42, 0.62) * crystal * glow;
  if (ember > 0.0) {
    float m = turned(ember, vRest);
    #ifdef EMBER_MAP
      vec3 warm = texture2D(emberMap, vAlbedoUV).rgb;
      float part = 1.0;
    #else
      vec3 warm = vec3(c.b * 1.1, c.g * 0.33, c.r * 0.2);
      float part = mix(smoothstep(0.42, 0.62, cool) * smoothstep(0.05, 0.22, c.g), smoothstep(0.05, 0.3, cool), all);
    #endif
    surfaceAlbedo = mix(c, warm, m * part) + vec3(0.45, 0.22, 0.0) * (m * (1.0 - m) * part * top); // by way of gold, not of grey
    #ifdef EMBER_GLOW
      lit = mix(lit, texture2D(emberGlow, vAlbedoUV).rgb * 1.1, m);
    #else
      lit = mix(lit, vec3(0.80, 0.17, 0.01) * crystal, m);
    #endif
  }
  skinLight += lit;
  #ifdef ICE_MAP
  if (frost > 0.0) {
    // A second picture of her in the cold, and a third one once she is nothing but ice and snow
    vec3 cold = texture2D(iceMap, vAlbedoUV).rgb;
    skinIce = turned(frost, vRest);
    surfaceAlbedo = mix(c, cold, skinIce);
    skinRough = 0.6;
    if (solid > 0.0) {
      vec3 ice = texture2D(frozenMap, vAlbedoUV).rgb;
      float over = closed(vRest);
      surfaceAlbedo = mix(surfaceAlbedo, ice, over);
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
    surfaceAlbedo = mix(c, vec3(0.13, 0.22, 0.36) * (0.25 + c.r) + vec3(0.3, 0.34, 0.36) * c.g, skinIce);
    if (solid > 0.0) {
      float over = closed(vRest);
      surfaceAlbedo = mix(surfaceAlbedo, vec3(0.02, 0.07, 0.13) + vec3(0.5, 0.75, 0.9) * dot(c, vec3(0.33)) * 0.6, over);
      skinRough = mix(skinRough, 0.15, over);
      skinIce = max(skinIce, over);
    }
  }
  #endif
}
surfaceAlbedo *= 1.18;`;

const LIGHT = /* glsl */ `
finalEmissive = mix(finalEmissive, finalEmissive.bgr, skinIce); // a gem's own light
{
  float edgeOn = 1.0 - abs(dot(normalW, viewDirectionW));
  finalEmissive += surfaceAlbedo * 0.10 + vec3(0.30, 0.26, 0.42) * pow(edgeOn, 3.0) * 0.45; // stands out from the dark stone
  finalEmissive += skinLight + surfaceAlbedo * (flash * 0.4);
}`;

// The same sums as in the shader, for one spot
const fract = (x) => x - Math.floor(x);
const step = (a, b, x) => smoothstep(x, a, b);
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
    const canvas = Object.assign(document.createElement("canvas"), { width: PIXELS, height: PIXELS });
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    pen.drawImage(picture, 0, 0, PIXELS, PIXELS);
    const { data } = pen.getImageData(0, 0, PIXELS, PIXELS);
    canvas.width = canvas.height = 0; // some browsers keep its memory for long otherwise
    const index = mesh.getIndices();
    const [position, uv] = [mesh.getVerticesData("position"), mesh.getVerticesData("uv")];
    const [a, b, c, mid] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < index.length; i += 3) {
      const [p, q, r] = [index[i], index[i + 1], index[i + 2]];
      const u = fract((uv[2 * p] + uv[2 * q] + uv[2 * r]) / 3);
      const v = fract((uv[2 * p + 1] + uv[2 * q + 1] + uv[2 * r + 1]) / 3);
      const at = (Math.floor(v * PIXELS) * PIXELS + Math.floor(u * PIXELS)) * 4;
      const [red, green, blue] = [linear[data[at]], linear[data[at + 1]], linear[data[at + 2]]];
      const top = Math.max(red, green, blue, 0.02);
      Vector3.FromArrayToRef(position, 3 * p, a);
      Vector3.FromArrayToRef(position, 3 * q, b);
      Vector3.FromArrayToRef(position, 3 * r, c);
      mid.copyFrom(a).addInPlace(b).addInPlace(c).scaleInPlace(1 / 3).subtractInPlace(restFrom.value).scaleInPlace(1 / restSize.value);
      let part = 1;
      if (!whole && !looks && frozen) {
        const cool = (blue - red) / top;
        part = lerp(step(0.42, 0.62, cool) * step(0.05, 0.22, green), step(0.05, 0.3, cool), all);
      } else if (!whole && !looks) {
        part = step(0.87, 0.94, (red - blue) / top) * step(0.07, 0.2, red);
        if (tail) part = Math.max((1 - step(tail * 0.7, tail, mid.z)) * step(0.34, 0.46, mid.y), part * step(0.24, 0.32, green / top));
      }
      if (part < 0.05) continue;
      const area = b.subtractInPlace(a).cross(c.subtractInPlace(a)).length();
      const place = clamp(lerp(mid.y * 0.65 + noise(mid.x * 6, mid.y * 6, mid.z * 6) * 0.35, noise(mid.x * 9, mid.y * 9, mid.z * 9), even), 0, 0.9999);
      // A few spots, spread by area, on which something can grow
      if (part > 0.6 && !bare.includes(mesh.material.name)) {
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
    const { albedoTexture: map, name } = mesh.material;
    if (map && (looks || !bare.includes(name))) whenSeen(map, (picture) => add(mesh, picture));
  }
}

/** all: 1 if every blue spot is ice, 0 if the body itself is blue. bare: names of materials that never freeze. tail: where it ends, in body heights from behind. root: the model, still in its bind pose. looks: material name -> { ice, frozen }, how it looks in the cold and as solid ice. emberGlow: its light then. emberMap: how it looks when fire has won, on the same UVs. Returns the uniforms. */
export function createSkin(root, { emberMap = null, emberGlow = null, looks = null, glow = 0.35, all = 0, bare = [], tail = 0, even = 0 } = {}) {
  const uniforms = Object.fromEntries(Object.entries({ all, tail, even, ember: 0, frost: 0, flash: 0, glow, solid: 0 }).map(([name, value]) => [name, uniform(value)]));
  const meshes = meshesOf(root).filter((mesh) => mesh.material.name !== "mouth"); // teeth and tongue keep their own colours
  const [low, high] = [new Vector3().setAll(Infinity), new Vector3().setAll(-Infinity)];
  for (const mesh of meshes) {
    const { minimum, maximum } = mesh.getBoundingInfo();
    low.minimizeInPlace(minimum);
    high.maximizeInPlace(maximum);
  }
  const rest = {
    order: uniform(new Float32Array(17).map((_, i) => i / 16), "float", 17),
    restFrom: uniform(low),
    restSize: uniform(Math.max(high.y - low.y, 1e-6)),
  };
  const { order } = rest;
  const spots = [];
  share(meshes.filter((mesh) => mesh.isEnabled(false)), rest, { frozen: glow > 0, whole: Boolean(emberMap), looks, all, bare, tail, even }, spots);
  for (const material of new Set(meshes.map((mesh) => mesh.material))) {
    if (material.albedoTexture) material.albedoTexture.anisotropicFilteringLevel = 8;
    const look = looks?.[material.name];
    const painted = emberMap && material.albedoTexture;
    shade(material, "skin", {
      uniforms: { ...uniforms, ...rest, burns: uniform(bare.includes(material.name) ? 0 : 1) },
      pictures: { ...(painted && { emberMap: { value: emberMap } }), ...(painted && emberGlow && { emberGlow: { value: emberGlow } }), ...(look && { iceMap: { value: look.ice }, frozenMap: { value: look.frozen } }) },
      defines: { EMBER_MAP: Boolean(painted), EMBER_GLOW: Boolean(painted && emberGlow), ICE_MAP: Boolean(look) },
      vertex: { pars: "varying vec3 vRest;", end: "vRest = (position - restFrom) / restSize;" },
      fragment: {
        pars: `${PARS}
#ifdef EMBER_MAP
uniform sampler2D emberMap;
#endif
#ifdef EMBER_GLOW
uniform sampler2D emberGlow;
#endif
#ifdef ICE_MAP
uniform sampler2D iceMap, frozenMap;
#endif`,
        albedo: COLOR, rough: "metallicRoughness.g = mix(metallicRoughness.g, skinRough, skinIce);", light: LIGHT,
      },
    });
  }
  const at = new Vector3();
  return {
    ...uniforms,
    gone: { value: 0 },
    meshes,
    /** Calls each(point in the world, how far it has grown 0..1, number) for the spots that have turned at k. Returns how many. */
    rime(k, each) {
      let n = 0;
      settle(root);
      for (const { skeleton } of meshes) skeleton?.prepare(true);
      spots.forEach(({ mesh, vertex, place }, i) => {
        const bin = Math.floor(place * 16);
        const before = lerp(order.value[bin], order.value[bin + 1], place * 16 - bin);
        const grown = step(before, before + 0.12, k * 1.12);
        if (grown < 0.02 || !mesh.isEnabled()) return;
        n++;
        each(skinned(mesh, vertex, at), grown, i);
      });
      return n;
    },
  };
}

const [part, sum] = [new Matrix(), new Vector3()];
/** Where a point of the skin is in the world, with the joints as they are now. */
function skinned(mesh, vertex, into) {
  const { position, joints, weights } = (mesh.metadata ??= {}).corners ??= {
    position: mesh.getVerticesData("position"), joints: mesh.getVerticesData("matricesIndices"), weights: mesh.getVerticesData("matricesWeights"),
  };
  const [x, y, z] = position.subarray(3 * vertex);
  if (!mesh.skeleton) return inWorld(mesh, x, y, z, into);
  const matrices = mesh.skeleton.getTransformMatrices(mesh);
  sum.setAll(0);
  for (let i = 4 * vertex; i < 4 * vertex + 4; i++) {
    if (!weights[i]) continue;
    Matrix.FromArrayToRef(matrices, joints[i] * 16, part);
    Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, part, into);
    into.scaleAndAddToRef(weights[i], sum);
  }
  return inWorld(mesh, sum.x, sum.y, sum.z, into);
}
