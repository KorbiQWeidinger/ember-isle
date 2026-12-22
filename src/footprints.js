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
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcColorFactor,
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
        // The sole of a boot, narrower between ball and heel: -1 where it pressed the snow down, above 0 where that swelled up.
        float deep(vec2 p) {
          float waist = 0.46 - 0.09 * exp(-pow((p.y + 0.2) * 4.0, 2.0)) - 0.08 * smoothstep(0.0, -0.8, p.y);
          // A square heel, a rounder toe.
          float round = p.y > 0.0 ? 2.2 : 3.2;
          float d = pow(pow(abs(p.x + 0.05 * p.y) / waist, round) + pow(abs(p.y) / 0.92, round), 1.0 / round);
          return smoothstep(0.55, 1.12, d) - 1.0 + 0.22 * smoothstep(0.9, 1.1, d) * (1.0 - smoothstep(1.1, 1.5, d));
        }
        void main() {
          if (vAge > 1.0) discard;
          vec2 p = vUv * 1.45 + (wNoise(vWinterPos.xz * 15.0) - 0.5) * 0.16;
          float here = deep(p);
          // The walls of the print, lit by the low sun: towards it they are in shade, opposite they catch the light.
          vec2 rise = vec2(deep(p + vec2(0.04, 0.0)) - here, deep(p + vec2(0.0, 0.04)) - here) / 0.04;
          float light = clamp(1.0 - dot(rise, normalize(vToSun)) * 0.14, 0.55, 1.05);
          float pit = clamp(-here, 0.0, 1.0);
          vec3 k = light * mix(vec3(1.0), vec3(0.46, 0.58, 0.80), pit);
          float a = winterAt(vWinterPos).x * (1.0 - smoothstep(0.55, 1.0, vAge)) * (1.0 - smoothstep(18.0, 30.0, vAway));
          // Laid over the snow by multiplying, so that it fits into sun and shade: a half leaves it as it is.
          gl_FragColor = vec4(0.5 * mix(vec3(1.0), k, a), 1.0);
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
      m.compose(new THREE.Vector3(x + sx, y + 0.012, z + sz), q, new THREE.Vector3(long * 1.6, 1, long * 2.3));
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
