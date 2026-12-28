// What stands still gives the same shadow in every picture. So the shadows of the whole place are drawn once, and again only when the sun has
// moved, and how much of the sky each spot sees is reckoned once, while the page loads: under roofs, between houses and in corners it is darker.
import { Constants, DirectionalLight, RawTexture3D, RegisterMaterialPlugin, ShaderStore, ShadowGenerator, Texture, Vector3, Vector4 } from "./babylon.js";
import { clamp } from "./numbers.js";
import { PHONE } from "./phone.js";
import { shade, uniform } from "./shade.js";

const NOBODY = 0x40000000; // a layer nothing is on: this sun only throws shadows
const AWAY = 80; // m the sun stands from the middle
const EVERY = 0.25; // s between two drawings while it moves
const TURNED = 0.004; // rad it has to move

// A lamp that is out, or too far from a spot, costs nothing there
const LAMP = ShaderStore.IncludesShadersStore.lightFragment;
const [HEAD, TAIL] = ["#define CUSTOM_LIGHT{X}_COLOR", "#endif\n"];
if (!LAMP.includes(HEAD) || !LAMP.endsWith(TAIL)) throw new Error("Babylon.js has changed its lamps, see core/still.js");
ShaderStore.IncludesShadersStore.lightFragment = `${LAMP.slice(0, -TAIL.length).replace(HEAD, `${HEAD}
#ifdef POINTLIGHT{X}
vec3 toLamp{X}=light{X}.vLightData.xyz-vPositionW;
if (diffuse{X}.r+diffuse{X}.g+diffuse{X}.b>0.0 && dot(toLamp{X},toLamp{X})*light{X}.vLightFalloff.y<1.0) {
#endif`)}
#ifdef POINTLIGHT{X}
}
#endif
${TAIL}`;

/** What every material of the page is told. */
const flags = { STILLSHADOW: false, SKYROOM: false };
const uniforms = { stillFrom: { type: "mat4", value: null }, stillHow: uniform(new Vector4(), "vec4"), skyFrom: uniform(new Vector3()), skySize: uniform(new Vector3(1, 1, 1)) };
const pictures = { stillMap: { value: null, depth: true }, skyRoom: { value: null } };
RegisterMaterialPlugin("still", (material) => {
  if (material.getClassName() === "PBRMaterial") shade(material, "still", {
    uniforms, pictures, defines: flags,
    fragment: {
      pars: /* glsl */ `
        float skyLight = 1.0;
        vec3 mirrored(float facing, float rough) {
          vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
          float a = min(r.x * r.x, exp2(-9.28 * facing)) * r.x + r.y;
          vec2 both = vec2(-1.04, 1.04) * a + r.zw;
          return vec3(both.y, both.x + both.y, 0.0);
        }
        #ifdef SKYROOM
          uniform highp sampler3D skyRoom;
        #endif
        #if defined(STILLSHADOW) && defined(SHADOWS)
          uniform highp sampler2DShadow stillMap;
          float stillShadow(vec3 at) {
            vec4 spot = stillFrom * vec4(at, 1.0);
            vec2 edge = smoothstep(1.0, 0.94, abs(spot.xy));
            if (edge.x * edge.y == 0.0) return 1.0;
            float free = length(vEyePosition.xyz - at) < 14.0 ? computeShadowWithPCF3(spot, 0.5, stillMap, stillHow.xy, 0.0, 0.0)
              : texture(stillMap, spot.xyz * 0.5 + 0.5); // far away one look is enough
            return mix(1.0, free, edge.x * edge.y);
          }
        #endif`,
      facing: /* glsl */ `
        #if defined(SKYROOM) && !defined(UNLIT)
        {
          vec3 at = (vPositionW + normalW * 0.55 - skyFrom) / skySize;
          vec3 out3 = max(abs(at - 0.5) - 0.5, 0.0);
          skyLight = out3.x + out3.y + out3.z > 0.0 ? 1.0 : texture(skyRoom, at).r;
        }
        #endif`,
      // The light from above, the rim and what the sky mirrors in things reach a corner less
      "!#define CUSTOM_LIGHT(\\d)_COLOR": /* glsl */ `
        #if defined(DIRLIGHT$1) && !defined(SHADOW$1)
          diffuse$1.rgb *= skyLight;
        #endif`,
      "!info\\.diffuse=computeHemisphericDiffuseLighting\\(preInfo,diffuse(\\d)\\.rgb,light\\d\\.vLightGround\\);": "info.diffuse=computeHemisphericDiffuseLighting(preInfo,diffuse$1.rgb,light$1.vLightGround)*skyLight;",
      "!finalIrradiance\\*=vLightingIntensity\\.z;": "finalIrradiance*=vLightingIntensity.z*skyLight;",
      "!vec3 finalRadianceScaled=finalRadiance\\*vLightingIntensity\\.z;": "vec3 finalRadianceScaled=finalRadiance*vLightingIntensity.z*skyLight;",
      // How much a surface mirrors, by its angle: reckoned as Karis does it, which costs less than looking it up in Babylon's table
      "!environmentBrdf=getBRDFLookup\\(NdotV,roughness\\);": "environmentBrdf=mirrored(NdotV, roughness);",
      // What stands still first: where it or the slope already keeps the sun away, nobody asks for the rest
      "!shadow=computeShadowWithPCF3\\((vPositionFromLight\\d.*?)\\);": /* glsl */ `
        #ifdef STILLSHADOW
          shadow = preInfo.NdotLUnclamped <= 0.0 ? 0.0 : stillShadow(vPositionW + normalW * stillHow.z);
          if (shadow > 0.0) shadow = min(shadow, computeShadowWithPCF3($1));
        #else
          shadow = computeShadowWithPCF3($1);
        #endif`,
    },
  });
});

/** middle: [x, y, z] of the place, half: m from there to where its shadows end. Returns { add(mesh), turn(from), again() }. */
export function createStillShadows(scene, { middle: [x, y, z], half }) {
  const sun = new DirectionalLight("still sun", Vector3.Down(), scene);
  sun.excludeWithLayerMask = 0;
  sun.includeOnlyWithLayerMask = NOBODY;
  Object.assign(sun, { autoUpdateExtends: false, autoCalcShadowZBounds: false, orthoLeft: -half, orthoRight: half, orthoTop: half, orthoBottom: -half, shadowMinZ: 1, shadowMaxZ: AWAY * 2 });
  const wide = Math.min(PHONE ? 2048 : 4096, scene.getEngine().getCaps().maxTextureSize);
  const shadow = new ShadowGenerator(wide, sun);
  shadow.usePercentageCloserFiltering = true;
  shadow.bias = 0.0003;
  shadow.normalBias = 0.02;
  shadow.enableSoftTransparentShadow = false;
  const map = shadow.getShadowMap();
  map.refreshRate = Constants.REFRESHRATE_RENDER_ONCE ?? 0;
  pictures.stillMap.value = map;
  uniforms.stillHow.value.set(wide, 1 / wide, (1.6 * 2 * half) / wide, 0);
  flags.STILLSHADOW = true;
  const now = new Vector3();
  let drawn = -Infinity;
  const still = {
    add: (mesh) => shadow.addShadowCaster(mesh, false),
    /** Something has changed: once more, please. */
    again: () => map.resetRefreshCounter(),
    /** from: where the sun stands, seen from what it shines on. */
    turn(from) {
      now.set(-from[0], -from[1], -from[2]).normalize();
      const time = performance.now() / 1000;
      if (uniforms.stillFrom.value && (Vector3.Distance(now, sun.direction) < TURNED || time - drawn < EVERY)) return;
      drawn = time;
      sun.direction.copyFrom(now);
      sun.position.set(x - now.x * AWAY, y - now.y * AWAY, z - now.z * AWAY);
      uniforms.stillFrom.value = shadow.getTransformMatrix();
      still.again();
    },
  };
  return still;
}

/**
 * How much of the sky each spot of a place sees. from, size: [x, y, z] of the room it is reckoned for, step: m between two spots, [across, up].
 * height(x, z): what lies highest there. leaves(x, z): { from, much } for a tree's crown, m above which it starts and how much light it takes, or null. rest(): see breath.js.
 */
export async function createSky(scene, { from: [fx, fy, fz], size: [sx, sy, sz], step: [across, up], height, leaves, rest }) {
  const [nx, ny, nz] = [Math.round(sx / across), Math.round(sy / up), Math.round(sz / across)];
  const high = new Float32Array(nx * nz);
  const crowns = [];
  for (let k = 0; k < nz; k++, await rest()) for (let i = 0; i < nx; i++) {
    const [x, z] = [fx + (i + 0.5) * across, fz + (k + 0.5) * across];
    high[k * nx + i] = height(x, z) ?? fy;
    crowns.push(leaves(x, z));
  }
  const ways = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);
  const reach = [1, 2, 3, 4.5, 7, 11];
  const data = new Uint8Array(nx * ny * nz);
  for (let k = 0; k < nz; k++, await rest()) for (let i = 0; i < nx; i++) {
    const own = high[k * nx + i];
    const crown = crowns[k * nx + i];
    const around = ways.map(([a, b]) => reach.map((d) => high[clamp(Math.round(k + b * d), 0, nz - 1) * nx + clamp(Math.round(i + a * d), 0, nx - 1)]));
    for (let j = 0; j < ny; j++) {
      const y = fy + (j + 0.5) * up;
      let free = 0;
      for (const ring of around) {
        let steep = 0;
        for (let n = 0; n < reach.length; n++) steep = Math.max(steep, (ring[n] - y) / (reach[n] * across));
        free += 1 / (1 + steep * steep); // what is above the edge, weighed by how squarely it falls in
      }
      let sees = free / ways.length;
      if (own > y + up) sees *= 0.7; // a roof
      if (crown && y < crown.from) sees *= 1 - crown.much;
      data[(k * ny + j) * nx + i] = 255 * (0.22 + 0.78 * sees); // light comes back from the ground and the walls, too
    }
  }
  const picture = new RawTexture3D(data, nx, ny, nz, Constants.TEXTUREFORMAT_R, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  picture.wrapU = picture.wrapV = picture.wrapR = Texture.CLAMP_ADDRESSMODE;
  uniforms.skyFrom.value.set(fx, fy, fz);
  uniforms.skySize.value.set(nx * across, ny * up, nz * across);
  pictures.skyRoom.value = picture;
  flags.SKYROOM = true;
}
