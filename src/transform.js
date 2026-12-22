// The hero and her fox form, and the burning leap between them.
// Both forms share one body position. A burn line sweeps from the front of the leap to the
// back: ahead of it you already see the new form, behind it the old one, as in the concept art.
import * as THREE from "three";

export const DURATION = 1.0; // seconds, the length of the fox's leap clip
const AIR = [0.2, 0.8]; // off the ground between these times
const BURN = [0.26, 0.64]; // the line sweeps between these times
const FRONT = 1.75; // where the line starts and ends, in metres along the leap
const BACK = -0.95;

export const NOISE = /* glsl */ `
float bHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash(i), bHash(i + vec3(1,0,0)), f.x), mix(bHash(i + vec3(0,1,0)), bHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bHash(i + vec3(0,0,1)), bHash(i + vec3(1,0,1)), f.x), mix(bHash(i + vec3(0,1,1)), bHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

// Adds the burn line, the inner glow and the frost of her wounds to a standard material, whatever else it does.
// box: bounds of the unposed mesh, so that the frost sticks to her while she moves.
function burnable(material, uniforms, box) {
  uniforms = { ...uniforms, frostFrom: { value: box.min }, frostSize: { value: Math.max(box.max.y - box.min.y, 1e-6) } };
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (sh, r) => {
    before.call(material, sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBurnPos;\nvarying vec3 vRest;\nuniform vec3 frostFrom;\nuniform float frostSize;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRest = (position - frostFrom) / frostSize;\nvBurnPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vBurnPos;\nvarying vec3 vRest;\nuniform float frost;\nuniform vec3 burnOrigin;\nuniform vec3 burnDir;\nuniform float burnEdge;\nuniform float burnSide;\nuniform float burnHeat;\nuniform float burnTime;\n${NOISE}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (frost > 0.0) {
          float fine = bNoise(vRest * 90.0);
          float needles = 1.0 - abs(2.0 * bNoise(vRest * vec3(120.0, 44.0, 120.0)) - 1.0);
          float n = bNoise(vRest * 13.0) * 0.3 + bNoise(vRest * 38.0) * 0.3 + needles * 0.1 + fine * 0.3;
          float grown = min(frost * 4.0, 0.25 + frost * 0.61) - (n * 0.34 + vRest.y * 0.64); // from the feet upwards, the face last
          // Needles run ahead of the ice; what it covers stays to be seen through it.
          float ice = max(smoothstep(0.0, 0.09, grown), smoothstep(0.7, 0.95, needles) * smoothstep(-0.05, 0.02, grown) * 0.4);
          float under = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          vec3 rime = mix(vec3(0.07, 0.24, 0.38), vec3(0.78, 0.92, 1.0), clamp(sqrt(under) * 0.85 + needles * needles * 0.35 + fine * 0.25 - 0.18, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, rime, ice * 0.88);
          roughnessFactor = mix(roughnessFactor, 0.28 + 0.4 * fine, ice);
          metalnessFactor *= 1.0 - ice;
          float turned = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          totalEmissiveRadiance += vec3(0.10, 0.38, 0.55) * ice * (turned * turned * 0.7 + smoothstep(0.10, 0.0, abs(grown)) * 0.25)
            + vec3(0.7, 0.9, 1.0) * ice * smoothstep(0.86, 0.95, bNoise(vRest * 460.0)) * 0.6;
        }
        if (burnSide != 0.0 || burnHeat > 0.0) {
          vec3 rel = vBurnPos - burnOrigin;
          float n = bNoise(rel * 7.0 + vec3(0.0, -burnTime * 1.5, 0.0)) * 0.65 + bNoise(rel * 23.0) * 0.35;
          float d = (dot(rel, burnDir) - burnEdge) * burnSide + (n - 0.5) * 0.42;
          if (burnSide != 0.0 && d < 0.0) discard;
          float rim = burnSide != 0.0 ? 1.0 - smoothstep(0.0, 0.16, d) : 0.0;
          float near = burnSide != 0.0 ? 1.0 - smoothstep(0.0, 0.7, d) : 0.0;
          float edgeOn = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          float glow = burnHeat * (0.04 + 0.45 * edgeOn * edgeOn + 0.35 * smoothstep(0.6, 0.85, n));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.03, 0.01), 0.5 * smoothstep(0.35, 0.1, d) * step(0.5, abs(burnSide)) * (1.0 - rim));
          diffuseColor.rgb *= 1.0 - 0.9 * rim - 0.35 * burnHeat;
          totalEmissiveRadiance += vec3(1.0, 0.30, 0.045) * (glow + near * near * 0.3)
            + mix(vec3(1.0, 0.17, 0.01), vec3(1.0, 0.50, 0.10), rim * rim) * rim * 1.1;
        }`,
      );
  };
  material.customProgramCacheKey = () => key + "|burn";
  material.needsUpdate = true;
}

/** Frost on someone who never changes form. Returns grow(dt, share): 0 none, 1 covered. */
export function createFrost(root) {
  const frost = { value: 0 };
  const zero = () => ({ value: 0 });
  const uniforms = { frost, burnOrigin: { value: new THREE.Vector3() }, burnDir: { value: new THREE.Vector3(0, 0, 1) }, burnEdge: zero(), burnTime: zero(), burnSide: zero(), burnHeat: zero() };
  const seen = new Set();
  for (const m of meshesOf({ root })) {
    if (seen.has(m.material) || !m.material.isMeshStandardMaterial) continue;
    burnable(m.material, uniforms, restBox(m));
    seen.add(m.material);
  }
  return (dt, share) => (frost.value += (share - frost.value) * Math.min(1, dt * 4));
}

// Bounds of a mesh and of the other parts of the same body, which come out of the file as its siblings.
function restBox(mesh) {
  const box = new THREE.Box3();
  for (const m of mesh.isSkinnedMesh ? mesh.parent.children.filter((c) => c.isSkinnedMesh && c.skeleton === mesh.skeleton) : [mesh]) {
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox);
  }
  return box;
}

function meshesOf(form) {
  const list = [];
  form.root.traverse((o) => {
    if (o.isMesh) list.push(o);
  });
  return list;
}

// Embers, licks of flame and burning scraps: one instanced quad each, moved on the CPU. Also used by staff.js.
const COUNT = 260;
export function createSparks() {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (name, n) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * n), n);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    return a;
  };
  const aPos = attr("iPos", 3);
  const aVel = attr("iVel", 3);
  const aData = attr("iData", 4); // life 0..1, size, kind (0 ember, 1 flame, 2 scrap), seed
  geo.instanceCount = 0;
  const flow = new THREE.Vector3();
  const mat = new THREE.ShaderMaterial({
    uniforms: { flow: { value: flow } },
    transparent: true,
    depthWrite: false,
    // Premultiplied: alpha 0 adds light, alpha 1 covers. Pure adding would vanish on the pale floor.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      uniform vec3 flow; attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iData;
      varying vec2 vUv; varying vec4 vData;
      void main() {
        vUv = position.xy; vData = iData;
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        vec3 v = (viewMatrix * vec4(iVel - (iData.z > 0.5 ? flow : vec3(0.0)), 0.0)).xyz; // flames lie in the airstream
        float sp = length(v.xy);
        vec2 dir = sp > 0.001 ? v.xy / sp : vec2(0.0, 1.0);
        float spin = iData.w * 40.0 + iData.x * 9.0;
        if (iData.z > 1.5) dir = vec2(cos(spin), sin(spin));
        float size = iData.y * smoothstep(0.7, 2.4, -mv.z); // never a huge scrap in front of the camera
        float along = iData.z < 0.5 ? 1.0 + sp * 0.9 : (iData.z < 1.5 ? 1.7 : 1.7);
        vec2 p = dir * position.y * along + vec2(dir.y, -dir.x) * position.x;
        mv.xy += p * size;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec4 vData;
      ${NOISE}
      void main() {
        float life = vData.x, seed = vData.w * 50.0;
        float fade = smoothstep(0.0, 0.12, life) * (1.0 - life);
        vec3 col; float a;
        if (vData.z < 0.5) {
          float d = length(vUv);
          float core = smoothstep(1.0, 0.0, d);
          a = core * core * min(1.0, fade * 2.5);
          col = mix(vec3(1.0, 0.30, 0.03), vec3(1.0, 0.62, 0.18), core * core) * a;
          a *= 0.9;
        } else if (vData.z < 1.5) {
          vec2 p = vUv;
          float n = bNoise(vec3(p * vec2(2.2, 1.3) + vec2(seed, -life * 5.0 + seed), life * 2.0)) - 0.5;
          float n2 = bNoise(vec3(p * vec2(5.0, 2.6) + vec2(seed, -life * 9.0), seed)) - 0.5;
          p.x += (n * 1.1 + n2 * 0.5) * (0.4 + 0.6 * abs(p.y));
          float w = 0.62 * (1.0 - p.y * p.y) * (0.55 - 0.45 * p.y);
          float body = smoothstep(w, w * 0.15, abs(p.x)) * smoothstep(1.0, 0.6, abs(vUv.y)) * smoothstep(1.0, 0.7, abs(vUv.x));
          body *= smoothstep(life * 1.05 - 0.30, life * 1.05, n + n2 * 0.5 + 0.62);
          a = body * min(1.0, fade * 2.4);
          col = mix(vec3(0.90, 0.13, 0.01), vec3(1.0, 0.55, 0.10), smoothstep(0.2, 0.9, body * (1.0 - life))) * a;
          a *= 0.8;
        } else {
          float n = bNoise(vec3(vUv * 2.4 + seed, seed));
          float r = max(abs(vUv.x), abs(vUv.y));
          float shape = 1.0 - life * 0.9 - r * 0.75 + (n - 0.5) * 0.9;
          if (shape < 0.1) discard;
          float rim = smoothstep(0.32, 0.12, shape);
          a = 1.0 - smoothstep(0.85, 1.0, life);
          col = mix(vec3(0.05, 0.028, 0.02), vec3(1.0, 0.33, 0.03), rim) * a;
        }
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  const live = [];
  let s = 23;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  function emit(p, v, kind) {
    if (live.length >= COUNT) return;
    const life = [0.7 + rnd() * 0.9, 0.28 + rnd() * 0.3, 0.6 + rnd() * 0.7][kind];
    const size = [0.005 + rnd() * 0.009, 0.06 + rnd() * 0.10, 0.008 + rnd() * 0.018][kind];
    live.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, age: 0, life, size, kind, seed: rnd() });
  }
  function update(dt, ground) {
    let n = 0;
    for (let i = 0; i < live.length; i++) {
      const p = live[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const drag = Math.exp(-dt * [1.6, 3.2, 1.9][p.kind]);
      const wob = Math.sin(p.age * 7 + p.seed * 40);
      p.vx = p.vx * drag + wob * dt * 1.4;
      p.vz = p.vz * drag + Math.cos(p.age * 6 + p.seed * 90) * dt * 1.4;
      p.vy = p.vy * drag + dt * [0.9, 1.2, -1.1][p.kind];
      p.x += p.vx * dt;
      p.y = Math.max(ground + 0.015, p.y + p.vy * dt);
      p.z += p.vz * dt;
      aPos.setXYZ(n, p.x, p.y, p.z);
      aVel.setXYZ(n, p.vx, p.vy, p.vz);
      aData.setXYZW(n, p.age / p.life, p.size, p.kind, p.seed);
      live[n++] = p;
    }
    live.length = n;
    geo.instanceCount = n;
    mesh.visible = n > 0;
    if (n) aPos.needsUpdate = aVel.needsUpdate = aData.needsUpdate = true;
  }
  return { mesh, emit, update, rnd, flow };
}

// Long golden wisps that curl around the body and stream behind it.
function createWisps(count = 6, segments = 36) {
  const geo = new THREE.InstancedBufferGeometry();
  const pos = [];
  const index = [];
  for (let i = 0; i <= segments; i++) {
    pos.push(i / segments, -1, 0, i / segments, 1, 0);
    if (i < segments) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => i), 1));
  geo.instanceCount = count;
  const uniforms = { t: { value: 0 }, power: { value: 0 }, centre: { value: new THREE.Vector3() }, fwd: { value: new THREE.Vector3(0, 0, 1) } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float t; uniform float power; uniform vec3 centre; uniform vec3 fwd;
      varying float vU; varying float vV; varying float vSeed;
      vec3 path(float u) {
        float a = seed * 2.4 + t * (5.0 + mod(seed, 3.0)) - u * (3.2 + mod(seed, 2.0) * 1.6);
        float r = (0.20 + 0.07 * mod(seed, 3.0)) * (0.7 + 0.9 * u);
        vec3 side = normalize(vec3(fwd.z, 0.0, -fwd.x) + 1e-5);
        vec3 p = centre + fwd * (0.55 - u * (1.0 + 0.2 * mod(seed, 4.0)));
        p += side * cos(a) * r + vec3(0.0, 1.0, 0.0) * (sin(a) * r * 0.9 + u * 0.12 + 0.10 * sin(u * 7.0 + seed));
        return p;
      }
      void main() {
        vU = position.x; vV = position.y; vSeed = seed;
        vec4 a = viewMatrix * vec4(path(vU), 1.0);
        vec4 b = viewMatrix * vec4(path(vU + 0.02), 1.0);
        vec2 d = normalize(b.xy - a.xy + 1e-5);
        a.xy += vec2(-d.y, d.x) * vV * (0.003 + 0.008 * sin(3.1416 * min(vU * 1.3, 1.0))) * (0.6 + 0.4 * power);
        gl_Position = projectionMatrix * a;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; uniform float power;
      varying float vU; varying float vV; varying float vSeed;
      ${NOISE}
      void main() {
        float n = bNoise(vec3(vU * 7.0 + t * 6.0, vSeed * 9.0, t));
        float a = (1.0 - vV * vV) * smoothstep(0.0, 0.15, vU) * smoothstep(1.0, 0.45, vU);
        a *= smoothstep(0.35, 0.95, n + power * 0.3) * power;
        vec3 col = mix(vec3(1.0, 0.30, 0.03), vec3(1.0, 0.68, 0.26), (1.0 - abs(vV)) * (1.0 - vU));
        gl_FragColor = vec4(col * a * 0.7, a * 0.55);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 4;
  return { mesh, uniforms };
}

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)));

export function createShapeshifter(scene, hero, fox) {
  const forms = { hero, fox };
  const shared = { burnOrigin: { value: new THREE.Vector3() }, burnDir: { value: new THREE.Vector3(0, 0, 1) }, burnEdge: { value: 0 }, burnTime: { value: 0 }, frost: { value: 0 } };
  const own = {};
  for (const name in forms) {
    const form = forms[name];
    form.root.rotation.order = "YXZ";
    own[name] = { ...shared, burnSide: { value: 0 }, burnHeat: { value: 0 } };
    form.all = meshesOf(form);
    const seen = new Set();
    for (const m of form.all) {
      m.userData.shadow = m.castShadow;
      for (const mat of [m.material].flat()) {
        if (!seen.has(mat)) burnable(mat, own[name], restBox(m));
        seen.add(mat);
      }
    }
    // Sparks start on the skin, so remember the meshes to pick points from.
    form.skins = form.all.filter((m) => m.isSkinnedMesh && !m.geometry.isInstancedBufferGeometry);
    if (!form.skins.length) form.skins = [form.all[0]];
    form.points = form.skins.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    scene.add(form.root);
  }
  const sparks = createSparks();
  const wisps = createWisps();
  const light = new THREE.PointLight(0xff8a2e, 0, 5, 1.6); // stays in the scene: adding lights recompiles shaders
  scene.add(sparks.mesh, wisps.mesh, light);

  let form = "hero";
  let from = null;
  let t = -1; // seconds into the switch, or -1
  let heat = 0;
  let debt = 0;
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const rel = new THREE.Vector3();

  const other = (n) => (n === "hero" ? "fox" : "hero");
  function show(name, visible, side) {
    forms[name].root.visible = visible;
    own[name].burnSide.value = side;
  }
  function shadows(name) {
    for (const n in forms) for (const m of forms[n].all) m.castShadow = n === name && m.userData.shadow;
  }
  function settle(name) {
    form = name;
    t = -1;
    show(name, true, 0);
    show(other(name), false, 0);
    shadows(name);
  }

  function spray(count, speed) {
    const { skins, points } = forms[from ?? form];
    for (let i = 0; i < count; i++) {
      // Look for a point close to the burn line; settle for any point after a few tries.
      for (let k = 0; k < 8; k++) {
        let at = Math.floor(sparks.rnd() * points);
        const skin = skins.find((m) => (at -= m.geometry.attributes.position.count) < 0);
        skin.getVertexPosition(at + skin.geometry.attributes.position.count, p);
        p.applyMatrix4(skin.matrixWorld);
        const s = rel.subVectors(p, shared.burnOrigin.value).dot(shared.burnDir.value) - shared.burnEdge.value;
        if (t < 0 || Math.abs(s) < 0.22) break;
      }
      const r = sparks.rnd();
      const kind = r < 0.52 ? 0 : r < 0.88 ? 1 : 2;
      const drift = kind === 1 ? 0.2 : 0.35 - 0.5 * sparks.rnd();
      v.set(sparks.rnd() - 0.5, sparks.rnd() * 0.9 - 0.15, sparks.rnd() - 0.5).multiplyScalar(kind === 1 ? 0.7 : 1.7);
      v.addScaledVector(fwd, speed * drift);
      sparks.emit(p, v, kind);
    }
  }

  function toggle() {
    if (t >= 0) return false;
    from = form;
    form = other(form);
    t = 0;
    forms.hero.play?.("leap");
    fox.play("leap", 0);
    return true;
  }

  function place(pos, heading) {
    fwd.set(Math.sin(heading), 0, Math.cos(heading));
    const on = t >= 0;
    const y = on ? 0.42 * bump(t, ...AIR) : 0;
    for (const n in forms) {
      forms[n].root.position.set(pos.x, pos.y + y, pos.z);
      forms[n].root.rotation.set(0, heading, 0);
    }
    if (!on) return;
    // Upright body and level body have to meet: she dives forward, the fox comes out at chest height.
    const meet = bump(t, 0.12, 0.78);
    hero.root.rotation.x = 0.4 * bump(t, 0.12, 0.7);
    hero.root.position.addScaledVector(fwd, -0.38 * meet);
    fox.root.position.y += 0.36 * meet;
    shared.burnOrigin.value.set(pos.x, pos.y + y + 0.55, pos.z);
    shared.burnDir.value.set(fwd.x * 0.9, 0.436, fwd.z * 0.9);
  }

  // ground: height of the floor below, which is lower than pos.y during a jump
  function update(dt, pos, heading, speed, turnRate, ground = pos.y) {
    shared.burnTime.value += dt;
    shared.frost.value += (this.chill - shared.frost.value) * Math.min(1, dt * (this.chill > shared.frost.value ? 5 : 1.2));
    if (shared.frost.value < 0.004) shared.frost.value = 0;
    if (t >= 0) {
      t += dt;
      if (t >= DURATION) settle(form);
    }
    place(pos, heading);
    if (t >= 0) {
      const k = clamp((t - BURN[0]) / (BURN[1] - BURN[0]), 0, 1);
      shared.burnEdge.value = lerp(FRONT, BACK, k);
      show(from, k < 1, -1);
      show(form, k > 0, 1);
      shadows(k < 0.5 ? from : form);
      heat = Math.max(heat, smoothstep(t, 0.04, BURN[0]) * (t < BURN[1] ? 1 : 0));
    }
    if (t < 0 || t > BURN[1]) heat *= Math.exp(-dt * 4.5);
    if (heat < 0.004) heat = 0;
    own.hero.burnHeat.value = own.fox.burnHeat.value = heat;
    for (const n in forms) if (forms[n].root.visible || t >= 0) forms[n].update(dt, speed, turnRate);

    // Fire: a few embers as she gathers, most of it on the burn line, a trail while cooling.
    if (t >= 0) forms[from].root.updateWorldMatrix(true, true);
    const rate = t >= 0 && t < BURN[1] ? (t < BURN[0] ? 60 : 420) : heat * 45;
    debt += rate * dt;
    if (debt >= 1) {
      spray(Math.floor(debt), speed);
      debt %= 1;
    }
    sparks.flow.copy(fwd).multiplyScalar(speed * 0.8);
    sparks.update(dt, ground);
    const lift = fox.root.position.y + 0.5;
    wisps.mesh.visible = heat > 0.02;
    wisps.uniforms.t.value += dt;
    wisps.uniforms.power.value = heat;
    wisps.uniforms.centre.value.set(pos.x, lift, pos.z);
    wisps.uniforms.fwd.value.copy(fwd);
    light.position.set(pos.x, pos.y + 0.4, pos.z).addScaledVector(fwd, -0.35);
    light.intensity = heat * (1.5 + Math.sin(shared.burnTime.value * 41) * 0.3);
  }

  // A shower of embers at a point, where a blow lands.
  function burst(at, count, speed) {
    for (let i = 0; i < count; i++) {
      v.set(sparks.rnd() - 0.5, sparks.rnd() * 0.9 - 0.2, sparks.rnd() - 0.5).multiplyScalar(speed * 2);
      sparks.emit(at, v, i % 4 === 3 ? 1 : i % 4 === 2 ? 2 : 0);
    }
  }

  settle("hero");
  return {
    burst,
    /** How much frost covers her, 0 to 1. Creeps there over a moment. */
    chill: 0,
    toggle,
    settle,
    update,
    get form() {
      return form;
    },
    get busy() {
      return t >= 0;
    },
    get current() {
      return forms[form];
    },
    // The leap always carries forward, even from a standstill.
    get minSpeed() {
      return t > AIR[0] && t < AIR[1] ? 2.4 : 0;
    },
    meshes: forms,
  };
}
