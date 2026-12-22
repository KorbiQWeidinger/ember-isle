// Tracks in the snow: whoever walks where winter lies leaves prints behind that slowly fill up again.
import * as THREE from "three";
import { SUN } from "./sky.js";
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
        varying vec2 vToSun; // seen from the print
        void main() {
          vec3 sun = vec3(${SUN.x.toFixed(3)}, 0.0, ${SUN.z.toFixed(3)});
          vToSun = vec2(dot(normalize(instanceMatrix[0].xyz), sun), -dot(normalize(instanceMatrix[2].xyz), sun));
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
        varying vec2 vToSun;
        ${WINTER_FIELD}
        void main() {
          if (vAge > 1.0) discard;
          vec2 p = vUv * 1.18 + (wNoise(vWinterPos.xz * 26.0) - 0.5) * 0.16;
          // The sole of a boot, narrower between ball and heel, pressed in with a soft edge.
          float waist = 0.50 - 0.13 * exp(-pow((p.y + 0.18) * 4.5, 2.0)) - 0.06 * smoothstep(0.0, -0.8, p.y);
          float d = length(vec2(p.x / waist, p.y / 0.92 * (1.0 + 0.12 * p.x * p.x)));
          float pit = 1.0 - smoothstep(0.62, 1.02, d);
          // The wall towards the sun lies in shade, the opposite one catches the light, as does the snow pushed up behind it.
          float lit = clamp(0.5 + 0.55 * dot(normalize(p + 1e-4), normalize(vec2(vToSun.x, vToSun.y))), 0.0, 1.0);
          float wall = smoothstep(0.35, 0.8, d) * pit;
          float rim = smoothstep(0.86, 1.06, d) * (1.0 - smoothstep(1.06, 1.36, d));
          vec3 color = mix(vec3(0.11, 0.17, 0.31), mix(vec3(0.40, 0.50, 0.66), vec3(0.06, 0.10, 0.20), lit), wall * 1.3);
          float a = pit * 0.85;
          color = mix(color, mix(vec3(0.62, 0.70, 0.82), vec3(0.74, 0.82, 0.92), smoothstep(0.3, 0.7, 1.0 - lit)), rim);
          a = max(a, rim * 0.30 * smoothstep(0.35, 0.8, 1.0 - lit));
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
      m.compose(new THREE.Vector3(x + sx, y + 0.012, z + sz), q, new THREE.Vector3(long * 1.15, 1, long * 1.75));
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
