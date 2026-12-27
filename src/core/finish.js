// The finish of every picture: smooth edges, a glow round what is bright, and the way from light to the colours of a screen.
// The glow is made from ever smaller copies of the picture that are laid over each other again. It costs a twentieth of one wide blur.
import { Constants, PostProcess, ShaderStore } from "./babylon.js";
import { clamp } from "./numbers.js";

const EXPOSURE = 1.05;
const LEVELS = 6; // how often the picture is halved: the widest glow reaches over a sixth of its height
const { TEXTURE_BILINEAR_SAMPLINGMODE: SOFT, TEXTURETYPE_HALF_FLOAT, TEXTUREFORMAT_RGBA, TEXTURETYPE_UNSIGNED_INT_10F_11F_11F_REV: SMALL, TEXTUREFORMAT_RGB } = Constants;

const HEAD = "precision highp float; varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 texel;";
Object.assign(ShaderStore.ShadersStore, {
  // Only what is bright. A single dazzling point counts less, or it would flicker
  finishBrightFragmentShader: /* glsl */ `${HEAD}
    uniform float least;
    vec4 bright(vec2 at) {
      vec3 c = min(texture2D(textureSampler, vUV + at * texel).rgb, vec3(24.0));
      float top = max(c.r, max(c.g, c.b));
      float over = clamp(top - least + 0.12, 0.0, 0.24);
      c *= max(top - least, over * over / 0.48) / max(top, 1e-4);
      return vec4(c, 1.0) / (1.0 + max(c.r, max(c.g, c.b)));
    }
    void main(void) {
      vec4 sum = bright(vec2(-1.0, -1.0)) + bright(vec2(1.0, -1.0)) + bright(vec2(-1.0, 1.0)) + bright(vec2(1.0, 1.0));
      gl_FragColor = vec4(sum.rgb / sum.a, 1.0);
    }`,
  finishSmallerFragmentShader: /* glsl */ `${HEAD}
    vec3 of(float x, float y) { return texture2D(textureSampler, vUV + vec2(x, y) * texel).rgb; }
    void main(void) {
      vec3 c = of(0.0, 0.0) * 4.0 + of(-1.0, -1.0) + of(1.0, -1.0) + of(-1.0, 1.0) + of(1.0, 1.0);
      gl_FragColor = vec4(c / 8.0, 1.0);
    }`,
  finishLargerFragmentShader: /* glsl */ `${HEAD}
    uniform sampler2D finer; uniform float wide;
    vec3 of(float x, float y) { return texture2D(textureSampler, vUV + vec2(x, y) * texel).rgb; }
    void main(void) {
      vec3 c = of(-1.0, 0.0) + of(1.0, 0.0) + of(0.0, -1.0) + of(0.0, 1.0);
      c += 2.0 * (of(-0.5, -0.5) + of(0.5, -0.5) + of(-0.5, 0.5) + of(0.5, 0.5));
      gl_FragColor = vec4(mix(texture2D(finer, vUV).rgb, c / 12.0, wide), 1.0);
    }`,
  // The tone mapping is Khronos' "PBR neutral": it keeps the painted colours as they are and only bends the brightest
  finishFragmentShader: /* glsl */ `${HEAD}
    uniform sampler2D world; uniform float glow; uniform float exposure;
    vec3 neutral(vec3 c) {
      float x = min(c.r, min(c.g, c.b));
      c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
      float peak = max(c.r, max(c.g, c.b));
      if (peak < 0.76) return c;
      float now = 1.0 - 0.0576 / (peak - 0.52);
      return mix(vec3(now), c * now / peak, 1.0 / (0.15 * (peak - now) + 1.0));
    }
    void main(void) {
      vec3 c = texture2D(world, vUV).rgb + texture2D(textureSampler, vUV).rgb * glow;
      c = pow(clamp(neutral(c * exposure), 0.0, 1.0), vec3(1.0 / 2.2));
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // no stripes in the haze and the sky
      gl_FragColor = vec4(c + (grain - 0.5) / 255.0, 1.0);
    }`,
});

/** glow: how strong, and from which brightness on. samples: points for each pixel at the edges of things. */
export function createFinish(scene, camera, { glow: [strong, least], samples = 4 }) {
  const engine = scene.getEngine();
  scene.imageProcessingConfiguration.applyByPostProcess = true; // everything in the world is drawn in plain light
  const small = engine.getCaps().rg11b10ufColorRenderable;
  const [type, format] = small ? [SMALL, TEXTUREFORMAT_RGB] : [TEXTURETYPE_HALF_FLOAT, TEXTUREFORMAT_RGBA];
  /** One step. It reads a picture of `size`, and draws into the one the next step reads. */
  const step = (name, size, uniforms = [], pictures = []) => {
    const one = new PostProcess(name, name, { uniforms: ["texel", ...uniforms], samplers: pictures, size, samplingMode: SOFT, engine, textureType: type, textureFormat: format });
    one.autoClear = false;
    one.externalTextureSamplerBinding = false;
    return one;
  };
  const tell = (one, more) => {
    one.onApplyObservable.add((effect) => {
      effect.setFloat2("texel", 1 / one.width, 1 / one.height);
      more?.(effect);
    });
    return one;
  };

  const world = tell(step("finishBright", 1, ["least"]), (effect) => effect.setFloat("least", least));
  world.autoClear = true; // what the world is drawn into
  world.samples = clamp(samples, 1, engine.getCaps().maxMSAASamples);
  const steps = [world];
  const sizes = [world]; // the picture at 1, 1/2, 1/4 ...
  for (let i = 1; i < LEVELS; i++) steps.push((sizes[i] = tell(step("finishSmaller", 1 / 2 ** i))));
  for (let i = LEVELS; i > 1; i--) {
    const finer = sizes[i - 1];
    steps.push(tell(step("finishLarger", 1 / 2 ** i, ["wide"], ["finer"]), (effect) => {
      effect.setTextureFromPostProcess("finer", finer);
      effect.setFloat("wide", 0.62);
    }));
  }
  steps.push(tell(step("finish", 1 / 2, ["glow", "exposure"], ["world"]), (effect) => {
    effect.setTextureFromPostProcess("world", world);
    effect.setFloat("glow", strong);
    effect.setFloat("exposure", EXPOSURE);
  }));

  const finish = {
    addCamera: (camera) => steps.forEach((one) => camera.attachPostProcess(one)),
    removeCamera: (camera) => steps.forEach((one) => camera.detachPostProcess(one)),
  };
  finish.addCamera(camera);
  return finish;
}
