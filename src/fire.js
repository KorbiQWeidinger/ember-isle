// Building blocks shared by everything that burns: noise, shader material and rising sparks.
import * as THREE from "three";

export const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 3.1) * 0.15; }
`;

export const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

export function fireMaterial(time, vertexShader, fragmentShader, extra) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: `uniform float uTime;\n#include <fog_pars_vertex>\n${vertexShader}`,
    fragmentShader: `uniform float uTime;\n#include <fog_pars_fragment>\n${NOISE}\n${fragmentShader}`,
    fog: true,
    transparent: true,
    depthWrite: false,
    ...extra,
  });
  m.uniforms.uTime = time;
  return m;
}

// Sparks drift up from the origin: `rise` metres high, from `spread[0]` to `spread[1]` metres wide.
export function createSparks(time, { count = 9, rise = 0.27, spread = [0.02, 0.11], size = 0.0055, speed = 1 } = {}) {
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) seeds.set([i / count, (i * 0.618) % 1, (i * 0.377) % 1], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const mat = fireMaterial(
    time,
    /* glsl */ `
    uniform float uHeight;
    uniform vec4 uShape; // rise, inner and outer spread, size
    uniform float uSpeed;
    varying float vLife;
    void main() {
      float life = fract(position.x + uTime * uSpeed * (0.22 + 0.16 * position.z));
      float turn = position.y * 6.283 + life * 3.0 + uTime * 0.3;
      float r = mix(uShape.y, uShape.z, life);
      vec3 p = vec3(cos(turn) * r, 0.04 + life * uShape.x, sin(turn) * r);
      vLife = life;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = max(1.5, uShape.w * projectionMatrix[1][1] * uHeight / gl_Position.w);
      #include <fog_vertex>
    }`,
    /* glsl */ `
    varying float vLife;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = smoothstep(1.0, 0.2, d) * smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.6, vLife);
      gl_FragColor = vec4(vec3(2.6, 1.0, 0.2), a);
      ${OUTPUT}
    }`,
  );
  mat.uniforms.uHeight = { value: 800 };
  mat.uniforms.uShape = { value: new THREE.Vector4(rise, spread[0], spread[1], size) };
  mat.uniforms.uSpeed = { value: speed };
  const sparks = new THREE.Points(geo, mat);
  sparks.frustumCulled = false;
  const buffer = new THREE.Vector2();
  sparks.onBeforeRender = (renderer) => {
    mat.uniforms.uHeight.value = renderer.getDrawingBufferSize(buffer).y / 2;
  };
  return sparks;
}
