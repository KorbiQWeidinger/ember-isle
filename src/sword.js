// The ember blade: a short sword of glowing amber with a bronze hilt. It flares up in her right hand
// when she strikes and burns out again afterwards. The streak behind it follows the real path of the blade.
import * as THREE from "three";

export const LENGTH = 0.78; // of the blade, metres
export const HILT = 0.075; // from the middle of the grip to the guard
const FLARE = 0.12; // s to appear
const FADE = 0.45; // s to burn out
const PAST = 24; // positions of the blade the streak remembers
const SMOOTH = 4; // pieces between two of them, on a curve
const TRAIL = (PAST - 1) * SMOOTH;
const TRAIL_FOR = 0.16; // s each of them lasts

const { smoothstep } = THREE.MathUtils;

const NOISE = /* glsl */ `
float sHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
}`;

// A leaf-shaped blade cut like a crystal: a ridge down the middle, facets to two sharp edges.
function bladeGeometry() {
  // height, half width, half thickness
  const rings = [[0, 0.02, 0.011], [0.05, 0.03, 0.013], [0.2, 0.027, 0.012], [0.45, 0.033, 0.012], [0.62, 0.027, 0.009], [LENGTH, 0, 0]];
  const pos = [];
  const corner = ([y, w, t], k) => [[w, y, 0], [w * 0.35, y, t], [-w * 0.35, y, t], [-w, y, 0], [-w * 0.35, y, -t], [w * 0.35, y, -t]][k % 6];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < 6; k++) {
      const [a, b, c, d] = [corner(rings[i], k), corner(rings[i], k + 1), corner(rings[i + 1], k + 1), corner(rings[i + 1], k)];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo.translate(0, HILT, 0);
}

function hilt() {
  const group = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: 0xa8743a, roughness: 0.42, emissive: 0x2a1204 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x4a2a1a, roughness: 0.9 });
  const add = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.0125, 0.0145, 0.13, 10), leather);
  for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.0145, 0.0026, 5, 12), leather).position.y = -0.05 + i * 0.02;
  for (const m of group.children.slice(1)) m.rotation.set(Math.PI / 2 + 0.25, 0, 0);
  // the guard: two arms that curl like the flame swirl on the lodge
  for (const s of [-1, 1]) {
    const curl = new THREE.CatmullRomCurve3(
      [[0, 0.068, 0], [0.04, 0.066, 0], [0.075, 0.078, 0], [0.088, 0.102, 0], [0.074, 0.118, 0], [0.06, 0.108, 0], [0.066, 0.096, 0]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)),
    );
    add(new THREE.TubeGeometry(curl, 28, 0.0075, 7), bronze);
  }
  add(new THREE.CylinderGeometry(0.017, 0.02, 0.03, 8), bronze).position.y = 0.068;
  add(new THREE.CylinderGeometry(0.019, 0.013, 0.016, 8), bronze).position.y = -0.068;
  add(new THREE.OctahedronGeometry(0.017), new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff5a10, emissiveIntensity: 0.9, roughness: 0.2 })).position.y = -0.088;
  return group;
}

function createTrail(uniforms) {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array((TRAIL + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.BufferAttribute(new Float32Array((TRAIL + 1) * 4), 2).setUsage(THREE.DynamicDrawUsage); // age 0 to 1, across the blade
  geo.setAttribute("position", pos);
  geo.setAttribute("look", look);
  const index = [];
  for (let i = 0; i < TRAIL; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geo.setIndex(index);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      // Premultiplied, as in transform.js: pure adding would vanish on the pale floor.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: "attribute vec2 look; varying vec2 vLook; void main() { vLook = look; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec2 vLook; uniform float time;
        ${NOISE}
        void main() {
          float n = sNoise(vec2(vLook.x * 5.0 - time * 5.0, vLook.y * 7.0));
          float edge = smoothstep(0.0, 0.35, vLook.y) * smoothstep(1.0, 0.94, vLook.y);
          float a = edge * smoothstep(vLook.x * 1.15 - 0.25, vLook.x * 1.15 + 0.1, 0.25 + 0.75 * n * (0.4 + 0.6 * vLook.y)) * (1.0 - vLook.x);
          vec3 col = mix(vec3(0.80, 0.10, 0.01), vec3(1.0, 0.40, 0.05), (1.0 - vLook.x) * (0.35 + 0.65 * vLook.y));
          col = mix(col, vec3(1.0, 0.78, 0.36), smoothstep(0.80, 0.95, vLook.y) * (1.0 - vLook.x));
          gl_FragColor = vec4(col * a * 0.85, a * 0.7);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  const past = []; // { base, tip, age }, newest first
  const curve = (a, b, c, d, k) => 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
  return {
    mesh,
    update(dt, base, tip, on) {
      for (const s of past) s.age += dt / TRAIL_FOR;
      while (past.length && past.at(-1).age >= 1) past.pop();
      if (on) past.unshift({ base: base.clone(), tip: tip.clone(), age: 0 });
      if (past.length > PAST) past.length = PAST;
      mesh.visible = past.length > 1;
      if (!mesh.visible) return;
      const near = (i) => past[THREE.MathUtils.clamp(i, 0, past.length - 1)];
      for (let i = 0; i <= TRAIL; i++) {
        const n = Math.floor(i / SMOOTH);
        const k = (i % SMOOTH) / SMOOTH;
        const [a, b, c, d] = [near(n - 1), near(n), near(n + 1), near(n + 2)];
        const age = b.age + (c.age - b.age) * k;
        for (const [side, end] of ["base", "tip"].entries()) {
          const at = (axis) => curve(a[end][axis], b[end][axis], c[end][axis], d[end][axis], k);
          pos.setXYZ(i * 2 + side, at("x"), at("y"), at("z"));
          look.setXY(i * 2 + side, age, side);
        }
      }
      pos.needsUpdate = look.needsUpdate = true;
    },
  };
}

/** The whole weapon, pommel down, in metres. uniforms: time in s, and lit: how much of the blade is there, 0 to 1. */
export function createBlade(uniforms) {
  const group = hilt();
  const blade = new THREE.Mesh(
    bladeGeometry(),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main() { vP = position; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float time, lit;
        ${NOISE}
        void main() {
          float up = (vP.y - ${HILT}) / ${LENGTH};
          float n = sNoise(vec2(vP.x * 40.0, vP.y * 9.0 - time * 1.6)) * 0.6 + sNoise(vec2(vP.x * 90.0 + 7.0, vP.y * 26.0 - time * 3.0)) * 0.4;
          float grown = lit * 1.35 - 0.2 - up + (n - 0.5) * 0.3;
          if (grown < 0.0) discard;
          float facing = abs(dot(normalize(vN), normalize(vV)));
          float edge = smoothstep(0.012, 0.031, abs(vP.x));
          vec3 col = mix(vec3(0.80, 0.16, 0.02), vec3(1.0, 0.50, 0.09), 0.25 + 0.75 * facing);
          col = mix(col, vec3(1.0, 0.80, 0.36), smoothstep(0.55, 0.8, n) * 0.7);
          col = mix(col, vec3(1.0, 0.88, 0.55), edge * 0.8);
          col = mix(vec3(1.0, 0.93, 0.7), col, smoothstep(0.0, 0.12, grown));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  group.add(blade);
  return group;
}

/** Puts the sword in the right hand of a Mixamo skeleton with fingers. Add `trail` to the scene itself. */
export function createSword(model) {
  const bone = (n) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName("mixamorig:RightHand" + n));
  const hand = bone("");
  const uniforms = { time: { value: 0 }, lit: { value: 0 } };
  const group = createBlade(uniforms);
  group.visible = false;
  hand.add(group);

  // The grip lies in the curled fingers: along the knuckles from the little finger to the index finger.
  model.updateWorldMatrix(true, true);
  const local = (b) => hand.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
  const index = local(bone("Index1"));
  const pinky = local(bone("Pinky1"));
  const middle = local(bone("Middle1"));
  const along = index.clone().sub(pinky).normalize();
  const reach = middle.clone().normalize();
  const palm = new THREE.Vector3().crossVectors(along, reach).normalize(); // out of the palm of a right hand
  const thumb = local(bone("Thumb2"));
  if (palm.dot(thumb) < 0) palm.negate();
  const metre = 1 / hand.getWorldScale(new THREE.Vector3()).x;
  group.scale.setScalar(metre);
  group.position.copy(middle).multiplyScalar(0.92).addScaledVector(palm, 0.032 * metre);
  const side = new THREE.Vector3().crossVectors(along, palm).normalize();
  group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, new THREE.Vector3().crossVectors(side, along)));
  // Which way each finger bends: about the axis along the knuckles.
  const fingers = ["Index", "Middle", "Ring", "Pinky"].flatMap((f) => [1, 2, 3].map((k) => bone(f + k)));
  const straight = fingers.map((f) => f.quaternion.clone());
  let curled = false;
  const curl = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const pq = new THREE.Quaternion();
  const hq = new THREE.Quaternion();
  const bend = new THREE.Vector3().crossVectors(reach, palm).normalize();

  const trail = createTrail(uniforms);
  const base = new THREE.Vector3();
  const tip = new THREE.Vector3();
  let left = 0; // s it stays lit
  let lit = 0;

  return {
    trail: trail.mesh,
    /** Lights it for a while. */
    draw(seconds) {
      left = Math.max(left, seconds);
    },
    /** Puts it away at once. */
    drop() {
      left = 0;
    },
    get lit() {
      return lit;
    },
    /** Before the skeleton is posed: the mixer leaves bones alone whose value did not change, so undo the grip. */
    release() {
      if (curled) fingers.forEach((f, i) => f.quaternion.copy(straight[i]));
      curled = false;
    },
    /** After the skeleton has been posed. cutting: the blade leaves its streak. */
    update(dt, cutting) {
      left -= dt;
      lit = THREE.MathUtils.clamp(lit + (left > 0 ? dt / FLARE : -dt / FADE), 0, 1);
      uniforms.time.value += dt;
      uniforms.lit.value = lit;
      group.visible = lit > 0;
      if (lit > 0) {
        hand.updateWorldMatrix(true, false);
        hand.getWorldQuaternion(hq);
        curled = true;
        fingers.forEach((f, i) => {
          straight[i].copy(f.quaternion);
          f.parent.getWorldQuaternion(pq).invert();
          axis.copy(bend).applyQuaternion(hq).applyQuaternion(pq);
          f.quaternion.premultiply(curl.setFromAxisAngle(axis, 0.95 * smoothstep(lit, 0, 0.6)));
          f.updateMatrixWorld(true);
        });
        group.updateWorldMatrix(true, false);
        base.set(0, HILT + LENGTH * 0.4, 0).applyMatrix4(group.matrixWorld);
        tip.set(0, HILT + LENGTH, 0).applyMatrix4(group.matrixWorld);
      }
      trail.update(dt, base, tip, cutting && lit > 0.3);
    },
  };
}
