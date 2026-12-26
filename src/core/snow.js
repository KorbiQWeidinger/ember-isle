// Snow that falls around her.
import { bake } from "../boss/pieces.js";
import { Color3, Matrix, Vector3 } from "./babylon.js";
import { colour } from "./numbers.js";
import { shade, twin, uniform } from "./shade.js";

const FLAKE = { white: new Color3(1, 1, 1), ember: new Color3(0.9, 0.35, 0.1), shine: colour(0x5b7486), glow: new Color3(1.3, 0.42, 0.08) };
/** Falling snow: small lumps of Meshy's snow puff, moved by the graphics card. They turn to embers in the morning. */
export function createSnow(scene, model) {
  const COUNT = 520;
  const uniforms = { snowTime: uniform(0), middle: uniform(new Vector3()), much: uniform(1), eye: uniform(new Vector3()) };
  const mesh = bake(scene, model);
  const material = (mesh.material = twin(mesh.material, "snow"));
  shade(material, "snow", {
    uniforms,
    attributes: ["flake"],
    vertex: {
      pars: "attribute vec3 flake;",
      position: /* glsl */ `
        vec3 box = vec3(22.0, 11.0, 22.0);
        vec3 p = flake * box;
        p.y -= snowTime * (0.7 + flake.x * 0.7);
        p.x += sin(snowTime * 0.6 + flake.z * 30.0) * 0.6 + snowTime * 0.5;
        p.z += cos(snowTime * 0.5 + flake.x * 30.0) * 0.5;
        p = mod(p - middle + box * 0.5, box) - box * 0.5 + middle;
        p.y += 4.5;
        float away = distance(p, eye);
        float size = (0.026 + 0.04 * flake.y) * smoothstep(1.2, 3.0, away) * (1.0 - smoothstep(11.0, 16.0, away)) * step(fract(flake.x * 91.0), much);
        float spin = snowTime * (0.6 + flake.z * 1.6) + flake.y * 40.0;
        vec3 q = positionUpdated;
        q.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q.xz;
        q.yz = mat2(cos(spin * 0.7), sin(spin * 0.7), -sin(spin * 0.7), cos(spin * 0.7)) * q.yz;
        positionUpdated = p + q * size;`,
    },
  });
  const here = new Float32Array(COUNT * 16);
  for (let i = 0; i < COUNT; i++) Matrix.Identity().copyToArray(here, i * 16);
  mesh.thinInstanceSetBuffer("matrix", here, 16, true);
  mesh.thinInstanceSetBuffer("flake", Float32Array.from({ length: COUNT * 3 }, () => Math.random()), 3, true);
  mesh.alwaysSelectAsActiveMesh = true;
  return {
    mesh,
    /** time: s it has been falling. much: 0 to 1. warm: 0 snow, 1 embers. */
    fall(time, { x, y, z }, much = 1, warm = 0) {
      uniforms.snowTime.value = time;
      uniforms.middle.value.set(x, y, z);
      uniforms.eye.value.copyFrom(scene.activeCamera.globalPosition);
      uniforms.much.value = much;
      Color3.LerpToRef(FLAKE.white, FLAKE.ember, warm, material.albedoColor);
      Color3.LerpToRef(FLAKE.shine, FLAKE.glow, warm, material.emissiveColor);
    },
  };
}
