// Tracks in the snow: whoever walks where winter lies leaves prints behind that slowly fill up again.
import * as THREE from "three";
import { WINTER_FIELD, winterUniforms } from "./winter.js";

const COUNT = 90;
const LASTS = 40; // s until a print has filled with snow

export function createFootprints(scene) {
  const g = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  g.setIndex(plane.index);
  g.setAttribute("position", plane.attributes.position);
  g.setAttribute("uv", plane.attributes.uv);
  const born = new THREE.InstancedBufferAttribute(new Float32Array(COUNT).fill(-1e4), 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("born", born);
  const now = { value: 0 };
  const mesh = new THREE.InstancedMesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...winterUniforms, uNow: now },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      vertexShader: /* glsl */ `
        attribute float born;
        uniform float uNow;
        varying vec2 vUv;
        varying float vAge;
        varying vec3 vWinterPos;
        varying float vAway;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vAge = (uNow - born) / ${LASTS.toFixed(1)};
          vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWinterPos = p.xyz;
          p = viewMatrix * p;
          vAway = -p.z;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying float vAge;
        varying float vAway;
        ${WINTER_FIELD}
        void main() {
          if (vAge > 1.0) discard;
          vec2 p = vUv * 1.18 + (wNoise(vWinterPos.xz * 26.0) - 0.5) * 0.16;
          // A sole and a heel.
          float d = min(length((p - vec2(0.0, 0.26)) / vec2(0.60, 0.62)), length((p - vec2(0.0, -0.56)) / vec2(0.50, 0.40)));
          float pit = 1.0 - smoothstep(0.72, 1.0, d);
          float rim = smoothstep(0.92, 1.08, d) * (1.0 - smoothstep(1.12, 1.42, d));
          float wall = smoothstep(0.35, 0.95, d) * pit;
          float side = clamp(0.5 + 0.7 * p.x, 0.0, 1.0);
          vec3 color = mix(vec3(0.13, 0.19, 0.33), vec3(0.07, 0.11, 0.21), wall * side);
          float a = pit * 0.72;
          color = mix(color, vec3(0.60, 0.68, 0.80), rim);
          a = max(a, rim * 0.34);
          a *= winterAt(vWinterPos).x * (1.0 - smoothstep(0.55, 1.0, vAge)) * (1.0 - smoothstep(16.0, 26.0, vAway));
          if (a < 0.01) discard;
          gl_FragColor = vec4(color, a);
          #include <colorspace_fragment>
        }`,
    }),
    COUNT,
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  const last = new Map();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let next = 0;
  return {
    /** Once per frame for everybody who walks. long: length of a foot, wide: between left and right, stride: between two steps, m. */
    walk(who, { x, y, z }, heading, { long, wide, stride, airborne = false }) {
      const was = last.get(who);
      if (!was || airborne || Math.hypot(x - was.x, z - was.z) > stride * 3) {
        last.set(who, { x, z, side: was?.side ?? 1 });
        return;
      }
      if (Math.hypot(x - was.x, z - was.z) < stride) return;
      const side = -was.side;
      last.set(who, { x, z, side });
      const [sx, sz] = [Math.cos(heading) * side * wide * 0.5, -Math.sin(heading) * side * wide * 0.5];
      q.setFromAxisAngle(up, heading + Math.PI + side * -0.12);
      m.compose(new THREE.Vector3(x + sx, y + 0.012, z + sz), q, new THREE.Vector3(long * 0.66, 1, long * 1.5));
      mesh.setMatrixAt(next, m);
      born.setX(next, now.value);
      mesh.instanceMatrix.needsUpdate = born.needsUpdate = true;
      next = (next + 1) % COUNT;
    },
    update(seconds) {
      now.value = seconds;
    },
  };
}
