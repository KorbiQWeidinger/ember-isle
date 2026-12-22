// The ember blade: a rune sword with fire inside it (public/props/blade.glb, tools/world/README.md). It flares up in her right hand
// when she strikes and burns out again afterwards. The streak behind it follows the real path of the blade.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const LENGTH = 0.78; // of the blade, metres
export const HILT = 0.09; // from the middle of the grip to the guard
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

// The model is 1 m long with its point at y = 0 and its pommel up; the hand holds it here, just below the guard.
const GRIP = 0.795;
const SIZE = (HILT + LENGTH) / GRIP;

let loaded;
function loadBlade() {
  loaded ??= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync("./props/blade.glb")
    .then(({ scene }) => {
      scene.updateMatrixWorld(true);
      const mesh = scene.getObjectByName("blade_0");
      // Point up, the middle of the grip on the origin.
      const base = new THREE.Matrix4().makeScale(SIZE, -SIZE, -SIZE).setPosition(0, SIZE * GRIP, 0).multiply(mesh.matrixWorld);
      return { geometry: mesh.geometry, material: mesh.material, base };
    })
    .catch((err) => {
      loaded = null;
      throw err;
    });
  return loaded;
}

/** The whole weapon, pommel down, in metres. uniforms: time in s, and lit: how much of the blade is there, 0 to 1. */
export async function createBlade(uniforms) {
  const { geometry, material: original, base } = await loadBlade();
  const material = original.clone();
  material.roughness = 0.38;
  material.metalness = 0.25;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { toHand: { value: base } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 toHand;\nvarying vec3 vP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = (toHand * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float time, lit;\nvarying vec3 vP;\n${NOISE}`)
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        float along = (vP.y - ${HILT.toFixed(3)}) / ${LENGTH.toFixed(3)};
        float n = sNoise(vec2(vP.x * 40.0, vP.y * 9.0 - time * 1.6)) * 0.6 + sNoise(vec2(vP.x * 90.0 + 7.0, vP.y * 26.0 - time * 3.0)) * 0.4;
        float grown = lit * 1.35 - 0.2 - along + (n - 0.5) * 0.3;
        if (along > 0.0 && grown < 0.0) discard;
        // The painted fire glows, and warms the steel around it.
        float fire = smoothstep(0.08, 0.35, diffuseColor.r - diffuseColor.b) * step(0.0, along + 0.2);
        float blade = smoothstep(0.05, 0.13, along);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.27, 0.22), blade * (1.0 - fire));
        totalEmissiveRadiance += diffuseColor.rgb * fire * (1.5 + 1.1 * n) * (0.35 + 0.65 * lit);
        totalEmissiveRadiance += vec3(0.95, 0.20, 0.02) * blade * (0.08 + 0.55 * smoothstep(0.42, 0.8, n)) * (1.0 - fire);
        // Its cutting edges glow like iron from the forge.
        totalEmissiveRadiance += vec3(1.0, 0.32, 0.03) * blade * smoothstep(0.016, 0.036, abs(vP.x)) * (0.55 + 0.6 * n);
        // While it appears and burns away, its end is white hot.
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.34) * 1.6 * step(0.0, along) * (1.0 - smoothstep(0.0, 0.14, grown));`,
      );
  };
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.applyMatrix4(base);
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}

/** Puts the sword in the right hand of a Mixamo skeleton with fingers. Add `trail` to the scene itself. */
export async function createSword(model) {
  const bone = (n) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName("mixamorig:RightHand" + n));
  const hand = bone("");
  const uniforms = { time: { value: 0 }, lit: { value: 0 } };
  const group = await createBlade(uniforms);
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
