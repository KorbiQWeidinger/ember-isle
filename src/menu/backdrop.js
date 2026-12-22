// What is behind the menu: the place she stands in, as she sees it at that moment, far out of focus and in the dark.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const HEIGHT = 270; // px of the picture it blurs
const vertexShader = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const blur = new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, step: { value: new THREE.Vector2() } },
  vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D map; uniform vec2 step; varying vec2 vUv;
    void main() {
      vec3 c = vec3(0.0); float all = 0.0;
      for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) * 0.06); c += min(texture2D(map, vUv + step * float(i)).rgb, 4.0) * w; all += w; }
      gl_FragColor = vec4(c / all, 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});

export function createBackdrop() {
  const options = { type: THREE.HalfFloatType };
  const a = new THREE.WebGLRenderTarget(1, 1, options);
  const b = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false });
  const quad = new FullScreenQuad(blur);
  const uniforms = { map: { value: a.texture }, warm: { value: new THREE.Vector2(0.3, 0.3) }, aspect: { value: 1 }, time: { value: 0 }, sink: { value: new THREE.Vector2() }, cold: { value: new THREE.Vector2() } };
  const layer = (order, alpha, extra) => {
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: vertexShader.replace("0.0, 1.0)", "0.9999, 1.0)"),
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec2 warm; uniform float aspect; uniform float time; uniform vec2 sink; uniform vec2 cold; varying vec2 vUv;
        float grain(vec2 i) { return fract(sin(dot(i, vec2(12.9, 78.2))) * 43758.5); }
        float drift(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x), mix(grain(i + vec2(0, 1)), grain(i + 1.0), f.x), f.y); }
        float mist(vec2 x) { return drift(x) * 0.6 + drift(x * 2.3) * 0.4; }
        void main() {
          vec3 c = texture2D(map, vUv).rgb;
          float light = dot(c, vec3(0.3, 0.6, 0.1));
          c = mix(vec3(light), c, 0.85) * vec3(0.27, 0.30, 0.36);   // dusk
          c = c / (1.0 + light * 0.75);                             // no bright patches behind words
          vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
          c *= 1.0 - 0.72 * smoothstep(0.25, 1.05, length(p / vec2(max(aspect, 1.0), 1.0) * 1.35));
          c += vec3(0.42, 0.13, 0.03) * 0.30 * exp(-dot(p - warm, p - warm) * 5.0) * (0.94 + 0.06 * sin(time * 1.7)); // her fire
          c = mix(c, vec3(light) * vec3(0.16, 0.30, 0.46) + vec3(0.006, 0.026, 0.055), 0.72 * exp(-dot(p - cold, p - cold) * 3.2)); // the winter
          c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9, 78.2))) * 43758.5) - 0.5) / 400.0;
          c *= 1.0 - 0.75 * (1.0 - smoothstep(sink.y, sink.x, vUv.y)) * smoothstep(sink.y - 0.3, sink.y, vUv.y) * exp(-pow((p.x - warm.x) * 2.3, 2.0));
          gl_FragColor = vec4(c, ${alpha});
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false,
      depthWrite: false,
      ...extra,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const mesh = layer(-10, "1.0");
  // She dissolves downwards into the same picture. Drawn right after her, before everything that stands in front.
  const veil = layer(-8, "(1.0 - smoothstep(sink.y, sink.x, vUv.y + 0.10 * (mist(p * 7.0 + vec2(time * 0.05, -time * 0.12)) - 0.5)))", { blending: THREE.CustomBlending, depthWrite: true }); // clearing the depth needs depthWrite
  veil.onAfterRender = (renderer) => renderer.clearDepth();

  return {
    layers: [mesh, veil],
    veil,
    /** Takes the picture. hide: what must not be in it. */
    take(renderer, scene, camera, hide = []) {
      a.setSize(Math.round(HEIGHT * camera.aspect), HEIGHT);
      b.setSize(a.width, a.height);
      const shown = hide.map((o) => o.visible);
      for (const o of hide) o.visible = false;
      renderer.setRenderTarget(a);
      renderer.render(scene, camera);
      hide.forEach((o, i) => (o.visible = shown[i]));
      for (const reach of [1, 1.2]) {
        for (const [from, to, x, y] of [[a, b, 1, 0], [b, a, 0, 1]]) {
          blur.uniforms.map.value = from.texture;
          blur.uniforms.step.value.set(x / a.width, y / a.height).multiplyScalar(reach);
          renderer.setRenderTarget(to);
          quad.render(renderer);
        }
      }
      renderer.setRenderTarget(null);
    },
    /** x, y: where her fire is. cold: where the winter comes in. sink: the heights of the window, 0 to 1, between which she fades away. */
    update(time, aspect, x, y, sink, cold) {
      const u = uniforms;
      u.sink.value.fromArray(sink);
      u.cold.value.fromArray(cold);
      u.time.value = time;
      u.aspect.value = aspect;
      u.warm.value.set(x, y);
    },
  };
}
