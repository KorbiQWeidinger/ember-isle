// The sky, the far mountains and the light: a golden evening that turns into a cold blue dusk.
import * as THREE from "three";

const MOODS = {
  //        horizon   above     top       fog       sun       sunI  sky       ground    fillI rim       rimI
  warm: ["#f3c58c", "#cfa892", "#6f8fae", "#dcb58d", "#ffd2a0", 5.2, "#9fb0ee", "#86726c", 1.35, "#ffd0a0", 0.5],
  cold: ["#b9cbd8", "#7d98b0", "#36506e", "#a3b7c7", "#d6e2f2", 2.7, "#a9c4ea", "#56647c", 1.12, "#a8d0ff", 0.9],
};
const parse = (m) => m.map((v) => (typeof v === "string" ? new THREE.Color(v) : v));
const WARM = parse(MOODS.warm);
const COLD = parse(MOODS.cold);

export const SUN = new THREE.Vector3(-0.62, 0.47, 0.5).normalize(); // low in the south-west, behind her as she walks north
const REACH = 13; // m around the player in which things throw a real shadow

export function createSky(scene) {
  const uniforms = {
    uLow: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uTop: { value: new THREE.Color() },
    uCold: { value: 0 },
    uSun: { value: new THREE.Vector3(SUN.x, 0.16, SUN.z).normalize() },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(180, 48, 24),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w * 0.99999;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLow, uMid, uTop, uSun;
        uniform float uCold;
        varying vec3 vDir;
        float h1(float x) { return fract(sin(x * 91.17) * 43758.5); }
        float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { return n2(p) * 0.5 + n2(p * 2.1 + 3.7) * 0.28 + n2(p * 4.3 + 9.1) * 0.15 + n2(p * 8.9) * 0.07; }
        // Height of a range against the sky, as tan of its angle. a = 0 is north.
        float range(float a, float seed, float sharp) {
          float r = 1.0 - abs(n1(a * 3.1 + seed) * 2.0 - 1.0);
          float s = 1.0 - abs(n1(a * 7.3 + seed * 2.0) * 2.0 - 1.0);
          return r * 0.55 + s * 0.28 + n1(a * 23.0 + seed) * 0.12 * sharp + n1(a * 61.0) * 0.05 * sharp;
        }
        void main() {
          vec3 d = normalize(vDir);
          float up = d.y / max(length(d.xz), 1e-3);
          vec3 c = mix(uLow, uMid, smoothstep(0.02, 0.34, up));
          c = mix(c, uTop, smoothstep(0.3, 1.5, up));
          float toSun = max(dot(d, uSun), 0.0);
          c += vec3(1.0, 0.55, 0.2) * (pow(toSun, 6.0) * 0.35 + pow(toSun, 60.0) * 0.5) * (1.0 - uCold);
          // Long thin clouds, lit from below.
          vec2 q = d.xz / max(d.y + 0.12, 0.05);
          float cloud = smoothstep(0.5, 0.82, fbm(q * vec2(0.9, 2.2) + 4.0)) * smoothstep(0.03, 0.25, up);
          c = mix(c, mix(vec3(1.0, 0.72, 0.5), vec3(0.42, 0.52, 0.63), uCold), cloud * (0.55 + 0.3 * uCold));

          float a = atan(d.x, -d.z);
          float north = exp(-a * a * 2.2);
          float peak = max(0.0, 1.0 - abs(a - 0.30) * 3.4);
          float back = 0.05 + 0.13 * range(a, 3.0, 1.0) * (0.5 + 1.0 * north) + 0.33 * pow(peak, 1.35) * (0.86 + 0.14 * n1(a * 40.0));
          float front = 0.03 + 0.10 * range(a, 11.0, 0.6);
          float rock = fbm(vec2(a * 26.0 + up * 9.0, up * 34.0 - a * 12.0));
          float lit = smoothstep(0.35, 0.65, rock + (n1(a * 31.0 + up * 12.0) - 0.5) * 0.5);
          vec3 snow = mix(mix(vec3(0.56, 0.52, 0.60), vec3(1.0, 0.80, 0.64), lit), mix(vec3(0.42, 0.53, 0.66), vec3(0.74, 0.84, 0.92), lit), uCold);
          vec3 stone = mix(vec3(0.52, 0.45, 0.47), vec3(0.36, 0.45, 0.55), uCold);
          vec3 far = mix(stone, snow, smoothstep(0.08, 0.17, up + (rock - 0.5) * 0.16));
          float haze = smoothstep(0.30, 0.0, up);
          c = mix(c, mix(far, uLow, 0.32 + 0.5 * haze), smoothstep(0.004, -0.004, up - back));
          c = mix(c, mix(mix(vec3(0.45, 0.40, 0.38), vec3(0.32, 0.41, 0.50), uCold), uLow, 0.45 + 0.5 * smoothstep(0.12, 0.0, up)), smoothstep(0.004, -0.004, up - front));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  scene.fog = new THREE.Fog(0xffffff, 16, 118);
  scene.background = null;

  const fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const box = sun.shadow.camera;
  box.left = box.bottom = -REACH;
  box.right = box.top = REACH;
  box.near = 1;
  box.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  const rim = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(fill, sun, sun.target, rim, rim.target);

  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize();
  const upward = new THREE.Vector3().crossVectors(SUN, right);
  const texel = (2 * REACH) / 2048;
  const mix = (target, i, k) => target.copy(WARM[i]).lerp(COLD[i], k);
  const lerp = THREE.MathUtils.lerp;

  /** chill: 0 golden evening, 1 deep winter. */
  return (camera, player, chill) => {
    mix(uniforms.uLow.value, 0, chill);
    mix(uniforms.uMid.value, 1, chill);
    mix(uniforms.uTop.value, 2, chill);
    uniforms.uCold.value = chill;
    mix(scene.fog.color, 3, chill);
    scene.fog.far = lerp(100, 84, chill);
    scene.fog.near = lerp(12, 8, chill);
    mix(sun.color, 4, chill);
    sun.intensity = lerp(WARM[5], COLD[5], chill);
    mix(fill.color, 6, chill);
    mix(fill.groundColor, 7, chill);
    fill.intensity = lerp(WARM[8], COLD[8], chill);
    mix(rim.color, 9, chill);
    rim.intensity = lerp(WARM[10], COLD[10], chill);
    dome.position.copy(camera.position);
    // The shadow follows her in whole pixels of the shadow map, so its edges stay still.
    const t = sun.target.position.copy(player);
    const x = t.dot(right);
    const y = t.dot(upward);
    t.addScaledVector(right, Math.round(x / texel) * texel - x).addScaledVector(upward, Math.round(y / texel) * texel - y);
    sun.position.copy(t).addScaledVector(SUN, 32);
    rim.target.position.copy(player);
    rim.position.set(player.x + 3, player.y + 3, player.z - 4);
  };
}
