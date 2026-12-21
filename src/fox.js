// The hero's fox form: public/fox.glb (built by tools/fox) with shell fur.
// Same interface as character.js: { root, update(dt, speed, turnRate), play(name) }.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const SHELLS = 16;
// Ground speed each clip was made for (tools/fox/rig.py), so paws do not slide.
const GAITS = [
  ["idle", 0],
  ["walk", 0.7],
  ["trot", 1.6],
  ["run", 5],
];

// Strand heights: every texel knows how tall the hair growing there is.
function strandTexture(size = 256, strands = 5200) {
  const data = new Uint8Array(size * size * 2);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < strands; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const h = 0.35 + 0.65 * rnd();
    const tone = 90 + rnd() * 165;
    const r = 2.6;
    for (let py = Math.floor(y - r); py <= y + r; py++) {
      for (let px = Math.floor(x - r); px <= x + r; px++) {
        const d = Math.hypot(px + 0.5 - x, py + 0.5 - y) / r;
        if (d >= 1) continue;
        const k = (((py + size) % size) * size + ((px + size) % size)) * 2;
        const v = 255 * h * (1 - d * d); // a hair tapers towards its tip
        if (v > data[k]) {
          data[k] = v;
          data[k + 1] = tone;
        }
      }
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// The coat again, drawn SHELLS times in one call, each layer a little further out.
function furMesh(skin) {
  const src = skin.geometry;
  const fur = src.getAttribute("_fur");
  const geo = new THREE.InstancedBufferGeometry();
  for (const n of ["position", "normal", "uv", "skinIndex", "skinWeight"]) geo.setAttribute(n, src.getAttribute(n));
  geo.setAttribute("fur", fur);
  const len = (i) => Math.hypot(fur.getX(i), fur.getY(i), fur.getZ(i));
  const index = [];
  for (let i = 0; i < src.index.count; i += 3) {
    const t = [0, 1, 2].map((k) => src.index.getX(i + k));
    if (Math.max(...t.map(len)) > 0.002) index.push(...t);
  }
  geo.setIndex(index);
  geo.setAttribute("shell", new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => (i + 1) / SHELLS), 1));
  geo.instanceCount = SHELLS;

  const mat = new THREE.MeshStandardMaterial({
    map: skin.material.map,
    roughness: 0.8,
    alphaToCoverage: true,
    // Keep the canvas opaque: the strand alpha is only meant for coverage, not for the page behind.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const uniforms = { strands: { value: strandTexture() }, wind: { value: new THREE.Vector3() } };
  mat.userData.wind = uniforms.wind.value;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 fur;\nattribute float shell;\nuniform vec3 wind;\nvarying float vShell;\nvarying float vLen;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vShell = shell;
        vLen = length(fur);
        // Hairs leave the skin upright and bend along the lie of the coat.
        transformed += normal * vLen * shell * (1.0 - 0.45 * shell) + fur * shell * shell * 0.85 + wind * vLen * shell * shell;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D strands;\nvarying float vShell;\nvarying float vLen;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 hair = texture2D(strands, vMapUv * 9.0).rg;
        float tuft = texture2D(strands, vMapUv * 2.3).r;
        float tall = hair.r * (0.62 + 0.75 * tuft);
        float aa = max(fwidth(tall), 0.02);
        diffuseColor.a = smoothstep(-aa, aa, tall - vShell * 0.8 + 0.02);
        if (diffuseColor.a < 0.1 || vLen < 0.0008) discard;
        float shade = mix(0.62, 1.16, vShell);
        diffuseColor.rgb *= mix(1.0, shade * (0.82 + 0.36 * hair.g), smoothstep(0.002, 0.012, vLen));`,
      );
  };
  mat.customProgramCacheKey = () => "fox-fur";
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.bind(skin.skeleton, skin.bindMatrix);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

export async function loadFox(url = "./fox.glb") {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  const skins = [];
  gltf.scene.traverse((o) => {
    if (o.isMesh) skins.push(o);
  });
  let coat = null;
  for (const o of skins) {
    o.castShadow = true;
    o.receiveShadow = o.geometry.hasAttribute("_fur");
    o.frustumCulled = false;
    if (o.geometry.hasAttribute("_fur")) coat = o;
    o.material.side = THREE.FrontSide; // two-sided skin would shadow itself
  }
  const fur = furMesh(coat);
  coat.parent.add(fur);

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const action = (n) => mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, n));
  const gaits = GAITS.map(([name, speed]) => {
    const a = action(name);
    a.play();
    a.timeScale = 0;
    return { a, speed, len: a.getClip().duration, w: 0 };
  });
  const leap = action("leap");
  leap.setLoop(THREE.LoopOnce);
  leap.clampWhenFinished = true;

  const bone = (n) => gltf.scene.getObjectByName(n);
  const tail = [1, 2, 3, 4, 5].map((i) => bone("tail" + i));
  const neck = ["neck1", "neck2", "head"].map((n) => bone(THREE.PropertyBinding.sanitizeNodeName(n)));
  const bones = [...tail, ...neck];
  const clean = bones.map((b) => b.quaternion.clone());
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const pq = new THREE.Quaternion();
  function yaw(b, angle) {
    b.parent.getWorldQuaternion(pq).invert();
    q.setFromAxisAngle(axis.copy(up).applyQuaternion(pq), angle);
    b.quaternion.premultiply(q);
    b.updateMatrixWorld(true);
  }

  let phase = 0;
  let idleTime = 0;
  let eased = 0;
  let turn = 0;
  let turnV = 0;
  let oneShot = -1; // time in the leap, or -1

  function update(dt, speed = 0, turnRate = 0) {
    // The mixer skips bones whose value did not change, so undo last frame's turns first.
    bones.forEach((b, i) => b.quaternion.copy(clean[i]));
    eased += (speed - eased) * Math.min(1, dt * 12);
    const v = Math.max(eased, 0);
    let i = 1;
    while (i < gaits.length - 1 && v > gaits[i].speed) i++;
    const a = gaits[i - 1];
    const b = gaits[i];
    const k = THREE.MathUtils.smoothstep(v, a.speed, b.speed);
    let len = b.len;
    let pace = b.speed;
    if (i > 1) {
      len = THREE.MathUtils.lerp(a.len, b.len, k);
      pace = THREE.MathUtils.lerp(a.speed, b.speed, k);
    }
    phase = (phase + (dt * (v / pace)) / len) % 1;
    idleTime = (idleTime + dt) % gaits[0].len;

    const shot = oneShot >= 0;
    let out = 0; // how much the leap has handed over to the gaits
    if (shot) {
      oneShot += dt;
      const d = leap.getClip().duration;
      out = THREE.MathUtils.smoothstep(oneShot, d * 0.74, d * 0.98);
      leap.time = Math.min(oneShot, d - 1e-4);
      leap.setEffectiveWeight(1 - out);
      if (oneShot >= d) {
        oneShot = -1;
        leap.stop();
        out = 1;
      }
    }
    const share = shot ? out : 1;
    for (const g of gaits) g.w = 0;
    a.w = 1 - k;
    b.w = k;
    for (const g of gaits) {
      g.a.time = g.speed ? phase * g.len : idleTime;
      g.a.setEffectiveWeight(g.w * share);
    }
    mixer.update(0);
    bones.forEach((b2, j) => clean[j].copy(b2.quaternion));

    // The head leads a turn; the tail lags behind on a spring.
    const want = THREE.MathUtils.clamp(turnRate * 0.12, -0.5, 0.5);
    turnV += ((want - turn) * 90 - turnV * 11) * dt;
    turn += turnV * dt;
    root.updateWorldMatrix(true, true);
    if (Math.abs(turn) > 1e-3 || Math.abs(want) > 1e-3) {
      for (const n of neck) yaw(n, want * 0.3);
      for (const t of tail) yaw(t, turn * 0.32);
    }
    fur.material.userData.wind.set(0, 0, -Math.min(v, 5) * 0.08);
  }

  // One-shot clips. The leap can be scrubbed by the transformation through `at`.
  function play(name, at = 0) {
    if (name !== "leap") return;
    leap.reset().play();
    leap.timeScale = 0;
    oneShot = at;
  }

  return { root, update, play, meshes: [coat, ...skins.filter((o) => o !== coat), fur], walkSpeed: 1.6, runSpeed: 5, eyeHeight: 0.5 };
}
