// Fire and frost: sparks, mist, the warnings on the floor, ice that breaks out of it, flames and the streak behind the sword.
import * as THREE from "three";
import { NOISE } from "./skin.js";

const { clamp, smoothstep } = THREE.MathUtils;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

// Premultiplied: alpha 0 only adds light, alpha 1 covers.
const GLOWING = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export const FIRE = new THREE.Color(1.0, 0.33, 0.05);
export const ICE = new THREE.Color(0.22, 0.72, 1.0);
const SMOKE = new THREE.Color(0.10, 0.08, 0.08);
const MIST = new THREE.Color(0.42, 0.62, 0.78);

// ---- Sparks (0), flames (1) and soft lumps of mist or smoke (2): one instanced quad each
const COUNT = 900;
function createParticles() {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (name, n) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * n), n).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    return a;
  };
  const [iPos, iVel, iData, iColor] = [attr("iPos", 3), attr("iVel", 3), attr("iData", 4), attr("iColor", 3)];
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    ...GLOWING,
    vertexShader: /* glsl */ `
      attribute vec3 iPos, iVel, iColor; attribute vec4 iData;
      varying vec2 vUv; varying vec4 vData; varying vec3 vColor; varying float vNear;
      void main() {
        vUv = position.xy; vData = iData; vColor = iColor;
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        vec3 v = (viewMatrix * vec4(iVel, 0.0)).xyz;
        float sp = length(v.xy);
        vec2 dir = iData.z > 1.5 || sp < 0.01 ? vec2(0.0, 1.0) : v.xy / sp;
        vNear = smoothstep(0.5, 1.8, -mv.z);
        float along = iData.z < 0.5 ? 1.0 + min(sp, 9.0) * 0.55 : (iData.z < 1.5 ? 1.7 : 1.0);
        mv.xy += (dir * position.y * along + vec2(dir.y, -dir.x) * position.x) * iData.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec4 vData; varying vec3 vColor; varying float vNear;
      ${NOISE}
      void main() {
        float life = vData.x, seed = vData.w * 50.0;
        vec3 col; float a;
        if (vData.z < 0.5) {
          float core = smoothstep(1.0, 0.0, length(vUv));
          a = core * core * min(1.0, 3.0 * (1.0 - life));
          col = mix(vColor, vec3(1.0, 0.92, 0.8), core * core * 0.55) * a * 2.2;
          a *= 0.5;
        } else if (vData.z < 1.5) {
          vec2 p = vUv;
          float n = bNoise(vec3(p * vec2(2.2, 1.3) + vec2(seed, -life * 5.0 + seed), life * 2.0)) - 0.5;
          p.x += n * 1.2 * (0.4 + 0.6 * abs(p.y));
          float w = 0.6 * (1.0 - p.y * p.y) * (0.55 - 0.45 * p.y);
          a = smoothstep(w, w * 0.1, abs(p.x)) * smoothstep(1.0, 0.6, abs(vUv.y)) * smoothstep(life * 1.05 - 0.3, life * 1.05, n + 0.62) * smoothstep(0.0, 0.12, life) * (1.0 - life);
          col = mix(vColor, vec3(1.0, 0.85, 0.55), a * 0.5) * a * 2.0;
          a *= 0.6;
        } else {
          float n = bNoise(vec3(vUv * 1.7 + seed, life)) * 0.6 + bNoise(vec3(vUv * 4.1 - seed, life)) * 0.4;
          a = smoothstep(0.0, 0.8, 1.0 - length(vUv) + (n - 0.5) * 0.8) * smoothstep(0.0, 0.12, life) * (1.0 - life) * (1.0 - life) * 0.5;
          col = vColor * (0.55 + 0.7 * n) * a;
        }
        gl_FragColor = vec4(col, a) * vNear;
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  const pool = Array.from({ length: COUNT }, () => ({ age: 1, life: 0, color: new THREE.Color() }));
  let next = 0;
  return {
    mesh,
    emit(kind, x, y, z, vx, vy, vz, size, life, color, { drag = 1.6, fall = 0 } = {}) {
      const p = pool[next];
      next = (next + 1) % COUNT;
      Object.assign(p, { kind, x, y, z, vx, vy, vz, size, life, drag, fall, age: 0, seed: Math.random() });
      p.color.copy(color);
    },
    update(dt) {
      let n = 0;
      for (const p of pool) {
        if (p.age >= p.life) continue;
        p.age += dt;
        const k = Math.min(1, p.age / p.life);
        const drag = Math.exp(-dt * p.drag);
        p.vx *= drag;
        p.vy = p.vy * drag - p.fall * dt;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.02 && p.vy < 0) p.vy *= -0.3;
        iPos.setXYZ(n, p.x, Math.max(p.y, 0.02), p.z);
        iVel.setXYZ(n, p.vx, p.vy, p.vz);
        iData.setXYZW(n, k, p.size * (p.kind === 2 ? 0.5 + 0.9 * Math.sqrt(k) : 1 - 0.5 * k), p.kind, p.seed);
        iColor.setXYZ(n++, p.color.r, p.color.g, p.color.b);
      }
      geo.instanceCount = n;
      mesh.visible = n > 0;
      for (const a of [iPos, iVel, iData, iColor]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = n > 0;
      }
    },
  };
}

// ---- What an attack will hit, creeping over the floor as frost, and the wave or the ice that follows
const SHAPES = { ring: 0, line: 1, fan: 2 };
const ZONES = 16;
function createZones(scene) {
  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const zones = Array.from({ length: ZONES }, () => {
    const uniforms = {
      shape: { value: 0 }, reach: { value: 1 }, wide: { value: 1 }, warn: { value: 0 }, front: { value: -1 }, ice: { value: 0 }, seed: { value: 0 }, zoneTime: { value: 0 },
      tint: { value: new THREE.Color() },
    };
    const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms,
      ...GLOWING,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      vertexShader: "varying vec2 vP; uniform float reach; void main() { vP = position.xz * (reach + 0.6); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP.x, 0.0, vP.y, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform float shape, reach, wide, warn, front, ice, seed, zoneTime; uniform vec3 tint;
        varying vec2 vP;
        ${NOISE}
        float cracks(vec2 p) {
          return min(abs(bNoise(vec3(p, seed)) - 0.5), abs(bNoise(vec3(p * 2.1 + 9.0, seed)) - 0.5) * 1.3);
        }
        void main() {
          float n = bNoise(vec3(vP * 2.3, seed)) * 0.65 + bNoise(vec3(vP * 7.0, seed + 5.0)) * 0.35;
          float d = length(vP);
          float side = 0.0; // m outside of the shape to its sides
          if (shape > 1.5) side = d * sin(clamp(abs(atan(vP.x, vP.y)) - wide, 0.0, 1.5)) ;
          else if (shape > 0.5) { side = max(abs(vP.x) - wide, -vP.y); d = max(vP.y, 0.0); }
          float ragged = (n - 0.5) * 0.55;
          float inside = 1.0 - smoothstep(-0.12, 0.05, side + ragged * 0.5);
          float edge = d + ragged;
          vec3 col = vec3(0.0); float a = 0.0;
          if (warn > 0.0) {
            float at = reach * warn;
            float fill = inside * (1.0 - smoothstep(at - 0.4, at, edge));
            float rim = fill * max(smoothstep(at - 0.7, at - 0.1, edge), smoothstep(-0.35, -0.05, side + ragged * 0.5) * step(0.5, shape));
            float veins = 1.0 - smoothstep(0.0, 0.05, cracks(vP * 1.6));
            a = fill * (0.30 + 0.3 * n);
            col = tint * (a * 0.75 + rim * 1.15 + fill * veins * 0.35 * (0.6 + 0.4 * sin(zoneTime * 14.0 * warn)));
          }
          if (front >= 0.0) {
            float reached = inside * (1.0 - smoothstep(front - 0.5, front + 0.1, edge)) * (1.0 - smoothstep(reach - 0.8, reach, edge));
            float crest = inside * smoothstep(front - 1.2, front - 0.15, edge) * (1.0 - smoothstep(front - 0.15, front + 0.35, edge)) * (1.0 - smoothstep(reach - 0.5, reach + 0.4, front));
            float line = 1.0 - smoothstep(0.01, 0.05, cracks(vP * 1.1));
            col += mix(tint, vec3(0.9, 0.97, 1.0), 0.4) * crest * (0.6 + 1.1 * n) + (tint * line * 0.9 + vec3(0.32, 0.42, 0.5) * (0.12 + 0.3 * n)) * reached * ice;
            a = max(a, max(crest * 0.6, reached * ice * (0.35 + 0.4 * n)));
          }
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.position.y = 0.02;
    mesh.renderOrder = 1;
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, uniforms, free: true };
  });

  return {
    /**
     * shape: "ring", "line" (wide: half its width) or "fan" (wide: half its angle). turn: where a line or fan points.
     * Returns the zone: set warn 0..1 while it is announced, then strike(speed, stays), or end().
     */
    open({ shape = "ring", x, z, turn = 0, reach, wide = 1, tint = ICE }) {
      const zone = zones.find((o) => o.free) ?? zones[0];
      const { uniforms: u, mesh } = zone;
      Object.assign(zone, { free: false, x, z, turn, reach, wide, shape, age: -1, speed: 0, stays: 0 });
      u.shape.value = SHAPES[shape];
      u.reach.value = reach;
      u.wide.value = wide;
      u.warn.value = 0;
      u.front.value = -1;
      u.ice.value = 0;
      u.seed.value = Math.random() * 90;
      u.tint.value.copy(tint);
      zone.move = (px, pz, t = zone.turn) => {
        zone.x = px;
        zone.z = pz;
        zone.turn = t;
        mesh.position.set(px, 0.02, pz);
        mesh.rotation.y = t;
      };
      zone.move(x, z, turn);
      zone.warn = (k) => {
        u.warn.value = clamp(k, 0, 1);
        mesh.visible = k > 0;
      };
      zone.strike = (speed = 9, stays = 1.6) => {
        Object.assign(zone, { age: 0, speed, stays });
        u.warn.value = 0;
        mesh.visible = true;
      };
      zone.end = () => {
        zone.free = true;
        mesh.visible = false;
      };
      return zone;
    },
    /** Radius a struck zone has reached. */
    front: (zone) => (zone.age < 0 ? -1 : zone.age * zone.speed),
    clear() {
      for (const zone of zones) zone.end?.();
    },
    update(dt) {
      for (const zone of zones) {
        if (zone.free) continue;
        zone.uniforms.zoneTime.value += dt;
        if (zone.age < 0) continue;
        zone.age += dt;
        zone.uniforms.front.value = Math.min(zone.age * zone.speed, zone.reach + 0.6);
        const over = zone.reach / zone.speed + zone.stays;
        zone.uniforms.ice.value = 1 - smoothstep(zone.age, over - 0.8, over);
        if (zone.age > over) zone.end();
      }
    },
  };
}

// ---- Ice out of the floor and through the air: many copies of one crystal model
function crystals(scene, model, count, material) {
  // One mesh with everything baked in, foot (or tip) at the origin, 1 m long.
  let source = null;
  model.updateMatrixWorld(true);
  model.traverse((o) => o.isMesh && (source ??= o));
  const geometry = source.geometry.clone();
  for (const name of Object.keys(geometry.attributes)) {
    const { array, itemSize, normalized, count: n } = geometry.attributes[name];
    if (!(array instanceof Float32Array)) {
      const plain = new Float32Array(n * itemSize);
      for (let i = 0; i < n; i++) for (let k = 0; k < itemSize; k++) plain[i * itemSize + k] = normalized ? geometry.attributes[name].getComponent(i, k) : array[i * itemSize + k];
      geometry.setAttribute(name, new THREE.BufferAttribute(plain, itemSize));
    }
  }
  geometry.applyMatrix4(source.matrixWorld);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  geometry.scale(1 / size.y, 1 / size.y, 1 / size.y);
  const mesh = new THREE.InstancedMesh(geometry, material ?? source.material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

const matrix = new THREE.Matrix4();
const turnQ = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const at = new THREE.Vector3();
const size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function createSpikes(scene, model) {
  const mesh = crystals(scene, model, 90);
  mesh.material.emissive = new THREE.Color(0x0a4a66);
  const list = [];
  return {
    /** Breaks out of the floor after `wait` seconds and melts `stays` seconds later. */
    grow(x, z, high, { wait = 0, stays = 1.1, turn = rand(6.28), lean = rand(-0.2, 0.3) } = {}) {
      list.push({ x, z, high, turn, lean, wide: rand(0.8, 1.25), stays, age: -wait });
      if (list.length > 90) list.shift();
    },
    clear: () => (list.length = 0),
    update(dt) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.age += dt;
        if (s.age <= 0) continue;
        const pop = s.age < 0.09 ? (s.age / 0.09) * 1.12 : 1 + 0.12 * Math.exp(-(s.age - 0.09) * 18);
        const k = pop * (1 - smoothstep(s.age, s.stays, s.stays + 0.6));
        if (s.age > s.stays + 0.6) {
          list.splice(i, 1);
          continue;
        }
        const w = s.high * s.wide * Math.min(1, k * 1.5);
        matrix.compose(at.set(s.x, -0.05, s.z), turnQ.setFromEuler(euler.set(s.lean, s.turn, 0)), size.set(w, s.high * k, w));
        mesh.setMatrixAt(n++, matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function createShards(scene, model) {
  const mesh = crystals(scene, model, 40);
  mesh.material.emissive = new THREE.Color(0x0c5a7a);
  mesh.geometry.computeBoundingBox();
  mesh.geometry.translate(0, -mesh.geometry.boundingBox.min.y - 0.5, 0); // middle on the origin, the tip points down
  const list = [];
  const down = new THREE.Vector3(0, -1, 0);
  return {
    list,
    /** dir: the way its tip points. The owner moves and removes it. */
    add(shard) {
      list.push(Object.assign({ pos: new THREE.Vector3(), dir: new THREE.Vector3(0, -1, 0), long: 0.7, grown: 0 }, shard));
      return list.at(-1);
    },
    remove: (shard) => list.splice(list.indexOf(shard), 1),
    clear: () => (list.length = 0),
    update(dt) {
      let n = 0;
      for (const s of list.slice(0, 40)) {
        s.grown = Math.min(1, s.grown + dt * 4);
        const k = s.long * s.grown;
        matrix.compose(s.pos, turnQ.setFromUnitVectors(down, s.dir), size.set(k, k, k));
        mesh.setMatrixAt(n++, matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- A fire that burns in one place
export function createFlame(high = 1) {
  const uniforms = { flameTime: { value: rand(50) }, power: { value: 1 } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    new THREE.ShaderMaterial({
      uniforms,
      ...GLOWING,
      vertexShader: /* glsl */ `
        varying vec2 vUv; uniform float power;
        void main() {
          vUv = uv;
          // Turns to the camera around its own height
          vec4 foot = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          float s = length(modelMatrix[1].xyz) * (0.4 + 0.6 * power);
          gl_Position = projectionMatrix * viewMatrix * vec4(foot.xyz + side * position.x * s * 0.95 + vec3(0.0, position.y * s, 0.0), 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float flameTime, power;
        ${NOISE}
        void main() {
          vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
          float t = flameTime;
          float n = bNoise(vec3(p.x * 2.2, p.y * 2.4 - t * 2.1, t * 0.5)) * 0.65 + bNoise(vec3(p.x * 5.5, p.y * 5.0 - t * 3.6, t)) * 0.35;
          p.x += (n - 0.5) * 0.75 * p.y;
          float w = 0.62 * pow(1.0 - p.y, 0.75) * smoothstep(-0.12, 0.2, p.y);
          float body = smoothstep(w, w * 0.25, abs(p.x)) * smoothstep(p.y - 0.35, p.y + 0.05, n + 0.12);
          float core = smoothstep(w * 0.75, 0.0, abs(p.x)) * smoothstep(0.75, 0.05, p.y) * smoothstep(0.3, 0.6, n + 0.2);
          vec3 col = mix(vec3(0.95, 0.12, 0.01), vec3(1.0, 0.42, 0.06), body);
          col = mix(col, vec3(1.0, 0.80, 0.38), core);
          float a = body * smoothstep(0.0, 0.15, power);
          gl_FragColor = vec4(col * a * (1.1 + core * 1.3), a * 0.55);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.scale.setScalar(high);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return {
    mesh,
    get power() {
      return uniforms.power.value;
    },
    set power(k) {
      uniforms.power.value = k;
      mesh.visible = k > 0.02;
    },
    update: (dt) => (uniforms.flameTime.value += dt),
  };
}

// ---- The streak behind a weapon
const PAST = 22;
const LASTS = 0.17;
export function createStreak(scene, color = FIRE) {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(PAST * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.BufferAttribute(new Float32Array(PAST * 4), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", pos);
  geo.setAttribute("look", look);
  const index = [];
  for (let i = 0; i < PAST - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    ...GLOWING,
    side: THREE.DoubleSide,
    uniforms: { tint: { value: color } },
    vertexShader: "attribute vec2 look; varying vec2 vLook; void main() { vLook = look; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec2 vLook; uniform vec3 tint;
      ${NOISE}
      void main() {
        float n = bNoise(vec3(vLook.x * 5.0, vLook.y * 7.0, 3.0));
        float a = smoothstep(0.0, 0.5, vLook.y) * (1.0 - vLook.x) * (1.0 - vLook.x) * (0.5 + 0.7 * n);
        vec3 col = mix(tint, vec3(1.0, 0.9, 0.72), smoothstep(0.75, 1.0, vLook.y) * (1.0 - vLook.x));
        gl_FragColor = vec4(col * a * 1.5, a * 0.4);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  scene.add(mesh);
  const past = [];
  return {
    update(dt, base, tip, on) {
      for (const s of past) s.age += dt / LASTS;
      while (past.length && past.at(-1).age >= 1) past.pop();
      if (on) past.unshift({ base: base.clone(), tip: tip.clone(), age: 0 });
      if (past.length > PAST) past.length = PAST;
      mesh.visible = past.length > 1;
      if (!mesh.visible) return;
      for (let i = 0; i < PAST; i++) {
        const s = past[Math.min(i, past.length - 1)];
        pos.setXYZ(i * 2, s.base.x, s.base.y, s.base.z);
        pos.setXYZ(i * 2 + 1, s.tip.x, s.tip.y, s.tip.z);
        look.setXY(i * 2, Math.min(s.age, 1), 0);
        look.setXY(i * 2 + 1, Math.min(s.age, 1), 1);
      }
      pos.needsUpdate = look.needsUpdate = true;
    },
  };
}

/** models: { spike, icicle }, loaded scenes. */
export function createEffects(scene, models) {
  const particles = createParticles();
  scene.add(particles.mesh);
  const zones = createZones(scene);
  const spikes = createSpikes(scene, models.spike);
  const shards = createShards(scene, models.icicle);
  // One light for blows and changes of form. It stays in the scene, because adding a light compiles every shader again.
  const light = new THREE.PointLight(0xffffff, 0, 9, 1.6);
  scene.add(light);
  let lit = 0;

  const fx = {
    particles,
    zones,
    spikes,
    shards,
    flash(p, color, power = 12) {
      light.color.copy(color);
      light.position.set(p.x, p.y + 0.3, p.z);
      lit = power;
    },
    /** Sparks from a blow. */
    burst(p, count, speed, color = FIRE) {
      for (let i = 0; i < count; i++) {
        const a = rand(6.28);
        const v = speed * rand(0.3, 1);
        particles.emit(i % 5 === 4 ? 1 : 0, p.x, p.y, p.z, Math.sin(a) * v, rand(-0.2, 0.9) * speed, Math.cos(a) * v, i % 5 === 4 ? rand(0.06, 0.14) : rand(0.012, 0.035), rand(0.3, 0.9), color, { fall: 5, drag: 2.2 });
      }
    },
    mist(p, count, spread, size = 0.5, color = MIST) {
      for (let i = 0; i < count; i++) {
        const a = rand(6.28);
        const v = spread * rand(0.4, 1.2);
        particles.emit(2, p.x + Math.sin(a) * 0.2, p.y + rand(0.2), p.z + Math.cos(a) * 0.2, Math.sin(a) * v, rand(0.1, 0.8), Math.cos(a) * v, size * rand(0.6, 1.4), rand(0.7, 1.6), color, { drag: 2.4 });
      }
    },
    smoke: (p, count, spread, size) => fx.mist(p, count, spread, size, SMOKE),
    /** Fire or frost around a body that changes form. */
    swirl(p, high, wide, count, color) {
      for (let i = 0; i < count; i++) {
        const a = rand(6.28);
        const r = wide * rand(0.4, 1);
        particles.emit(rand() < 0.55 ? 0 : 1, p.x + Math.sin(a) * r, p.y + rand(high), p.z + Math.cos(a) * r, Math.cos(a) * 1.8, rand(0.6, 2.4), -Math.sin(a) * 1.8, rand() < 0.5 ? rand(0.015, 0.04) : rand(0.08, 0.2) * high, rand(0.3, 0.8), color, { drag: 1 });
      }
    },
    /** Spikes along a line that runs away from (x, z). */
    row(x, z, turn, reach, speed) {
      for (let d = 1; d < reach; d += 0.62) {
        const s = rand(-0.35, 0.35);
        spikes.grow(x + Math.sin(turn) * d + Math.cos(turn) * s, z + Math.cos(turn) * d - Math.sin(turn) * s, rand(0.75, 1.35), { wait: d / speed, turn: turn + rand(-0.5, 0.5), lean: rand(0.05, 0.4) });
      }
    },
    /** Spikes that stand where a wave runs through. */
    crown(x, z, reach, speed, count = 22) {
      const from = rand(6.28);
      for (let i = 0; i < count; i++) {
        const ray = i % 8;
        const d = 1.1 + Math.floor(i / 8) * (reach / (count / 8 + 0.6)) + rand(0.5);
        const a = from + (ray / 8) * 6.283 + rand(-0.17, 0.17);
        spikes.grow(x + Math.sin(a) * d, z + Math.cos(a) * d, rand(0.6, 1.25) * (1.15 - (0.5 * d) / reach), { wait: d / speed, turn: a + rand(-0.4, 0.4), lean: rand(-0.05, 0.4), stays: 0.8 });
      }
    },
    clear() {
      zones.clear();
      spikes.clear();
      shards.clear();
    },
    update(dt) {
      particles.update(dt);
      zones.update(dt);
      spikes.update(dt);
      shards.update(dt);
      lit *= Math.exp(-dt * 7);
      light.intensity = lit;
    },
  };
  return fx;
}
