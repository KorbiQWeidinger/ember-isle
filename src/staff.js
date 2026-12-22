// The elder's staff: public/props/staff.glb, a carved fox head over an ember crystal. It is not always there:
// embers gather where it will stand, and it grows out of them from the ground up behind a burning line.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createSparks, NOISE } from "./transform.js";

export const STAFF_HEIGHT = 1.904; // m, foot of the staff at the origin, the fox looks towards +Z
const LINE = 0.16; // m that the burning line reaches over the wood
const CRYSTAL = new THREE.Vector3(0, 1.472, -0.024);
const EYES = [new THREE.Vector3(-0.038, 1.757, 0.068), new THREE.Vector3(0.045, 1.757, 0.066)];

function glowing(material, uniforms) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { crystal: { value: CRYSTAL }, eyes: { value: EYES } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vStaff;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStaff = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vStaff;\nuniform float line;\nuniform float glow;\nuniform float time;\nuniform vec3 crystal;\nuniform vec3 eyes[2];\n${NOISE}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float n = bNoise(vStaff * vec3(30.0, 14.0, 30.0) - vec3(0.0, time * 1.4, 0.0));
        float d = line - vStaff.y + (n - 0.5) * 0.12;
        if (d < 0.0) discard;
        float rim = 1.0 - smoothstep(0.0, ${LINE.toFixed(2)}, d);
        diffuseColor.rgb *= 1.0 - 0.85 * rim;
        totalEmissiveRadiance += mix(vec3(1.0, 0.17, 0.01), vec3(1.0, 0.55, 0.12), rim * rim) * rim * 1.3;
        vec3 c = diffuseColor.rgb;
        float amber = smoothstep(0.25, 0.5, c.r) * smoothstep(0.22, 0.36, c.g / max(c.r, 1e-3)) * smoothstep(0.30, 0.12, c.b / max(c.r, 1e-3));
        float inCrystal = smoothstep(0.075, 0.05, length((vStaff - crystal) * vec3(1.3, 1.0, 1.0)));
        float inEyes = smoothstep(0.024, 0.016, min(length(vStaff - eyes[0]), length(vStaff - eyes[1])));
        totalEmissiveRadiance += (vec3(1.0, 0.36, 0.05) * inCrystal * amber * 1.6 + vec3(1.0, 0.42, 0.06) * inEyes * amber * 0.8) * glow;`,
      );
  };
}

/** Returns { root, embers, light, grow(share), gather(dt, power), update(dt, ground), glow }. root stands where it is put; embers live in the world. */
export async function loadStaff(url = "./props/staff.glb") {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const uniforms = { line: { value: STAFF_HEIGHT + 1 }, glow: { value: 1 }, time: { value: 0 } };
  const root = new THREE.Group();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    // The file stores small whole numbers; the shader needs metres.
    const from = o.geometry.attributes;
    const geometry = new THREE.BufferGeometry().setIndex(o.geometry.index);
    const p = new THREE.Vector3();
    for (const name of ["position", "normal"]) {
      const out = new Float32Array(from[name].count * 3);
      for (let i = 0; i < from[name].count; i++) {
        p.fromBufferAttribute(from[name], i);
        if (name === "position") p.applyMatrix4(o.matrixWorld);
        else p.transformDirection(o.matrixWorld);
        p.toArray(out, i * 3);
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(out, 3));
    }
    geometry.setAttribute("uv", from.uv);
    const mesh = new THREE.Mesh(geometry, o.material);
    glowing(o.material, uniforms);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
  });
  const light = new THREE.PointLight(0xff8a2e, 0, 4, 1.7);
  light.position.set(0, 1.5, 0.14);
  root.add(light);

  const sparks = createSparks();
  const { rnd } = sparks;
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  let share = 1;
  let debt = 0;
  let flare = 0; // blazes up when it is whole

  /** How much of it is there, 0 to 1, from the ground up. */
  function grow(next) {
    if (next >= 1 && share > 0 && share < 1) flare = 1;
    share = next;
    uniforms.line.value = share >= 1 ? STAFF_HEIGHT + 1 : share * (STAFF_HEIGHT + 0.12) - 0.07;
    root.visible = share > 0;
  }

  /** Embers that spiral in from around the place where it stands. */
  function gather(dt, power) {
    debt += dt * 130 * power;
    for (; debt > 1; debt--) {
      const a = rnd() * Math.PI * 2;
      const r = 0.25 + rnd() * 0.6;
      p.set(Math.cos(a) * r, 0.02 + rnd() * 0.25, Math.sin(a) * r);
      v.set(-Math.cos(a) * r * 2.1 - Math.sin(a) * 1.3, 0.5 + rnd() * 1.1, -Math.sin(a) * r * 2.1 + Math.cos(a) * 1.3);
      root.localToWorld(p);
      sparks.emit(p, v, 0);
    }
  }

  function update(dt, ground = 0) {
    uniforms.time.value += dt;
    flare = Math.max(0, flare - dt / 1.1);
    const breath = 0.85 + 0.15 * Math.sin(uniforms.time.value * 2.1);
    const burning = share > 0 && share < 1;
    uniforms.glow.value = share >= 0.8 ? breath + flare * flare * 1.6 : 0.5;
    light.intensity = share <= 0 ? 0 : burning ? 1.6 : 0.2 * breath + 3 * flare * flare;
    light.position.y = burning ? Math.max(0.2, uniforms.line.value) : 1.5;
    if (burning) {
      debt += dt * 150;
      for (; debt > 1; debt--) {
        const a = rnd() * Math.PI * 2;
        const r = uniforms.line.value > 1.3 ? 0.07 : 0.035;
        p.set(Math.cos(a) * r, uniforms.line.value + (rnd() - 0.5) * 0.08, Math.sin(a) * r);
        v.set(Math.cos(a) * 0.35, 0.3 + rnd() * 0.7, Math.sin(a) * 0.35);
        root.localToWorld(p);
        const k = rnd();
        sparks.emit(p, v, k < 0.62 ? 0 : k < 0.85 ? 1 : 2);
      }
    }
    sparks.update(dt, ground);
  }

  grow(1);
  return { root, embers: sparks.mesh, grow, gather, update, get share() { return share; } };
}
