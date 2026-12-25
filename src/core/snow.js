// Snow that falls around her.
import * as THREE from "three";
import { bake } from "../boss/pieces.js";

const FLAKE = { white: new THREE.Color(1, 1, 1), ember: new THREE.Color(0.9, 0.35, 0.1), shine: new THREE.Color(0x5b7486), glow: new THREE.Color(1.3, 0.42, 0.08) };
/** Falling snow: small lumps of Meshy's snow puff, moved by the graphics card. They turn to embers in the morning. */
export function createSnow(model) {
  const COUNT = 520;
  const uniforms = { snowTime: { value: 0 }, middle: { value: new THREE.Vector3() }, much: { value: 1 } };
  const { geometry, material: own } = bake(model);
  geometry.setAttribute("flake", new THREE.InstancedBufferAttribute(Float32Array.from({ length: COUNT * 3 }, () => Math.random()), 3));
  const material = own.clone();
  material.emissive = new THREE.Color();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float snowTime, much; uniform vec3 middle; attribute vec3 flake;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec3 box = vec3(22.0, 11.0, 22.0);
        vec3 p = flake * box;
        p.y -= snowTime * (0.7 + flake.x * 0.7);
        p.x += sin(snowTime * 0.6 + flake.z * 30.0) * 0.6 + snowTime * 0.5;
        p.z += cos(snowTime * 0.5 + flake.x * 30.0) * 0.5;
        p = mod(p - middle + box * 0.5, box) - box * 0.5 + middle;
        p.y += 4.5;
        float away = distance(p, cameraPosition);
        float size = (0.026 + 0.04 * flake.y) * smoothstep(1.2, 3.0, away) * smoothstep(16.0, 11.0, away) * step(fract(flake.x * 91.0), much);
        float spin = snowTime * (0.6 + flake.z * 1.6) + flake.y * 40.0;
        vec3 q = transformed;
        q.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q.xz;
        q.yz = mat2(cos(spin * 0.7), sin(spin * 0.7), -sin(spin * 0.7), cos(spin * 0.7)) * q.yz;
        transformed = p + q * size;`);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  for (let i = 0; i < COUNT; i++) mesh.setMatrixAt(i, new THREE.Matrix4());
  mesh.frustumCulled = false;
  return {
    mesh,
    /** time: s it has been falling. much: 0 to 1. warm: 0 snow, 1 embers. */
    fall(time, { x, y, z }, much = 1, warm = 0) {
      uniforms.snowTime.value = time;
      uniforms.middle.value.set(x, y, z);
      uniforms.much.value = much;
      material.color.lerpColors(FLAKE.white, FLAKE.ember, warm);
      material.emissive.lerpColors(FLAKE.shine, FLAKE.glow, warm);
    },
  };
}
