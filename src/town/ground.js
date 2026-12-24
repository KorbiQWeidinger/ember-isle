// The ground: one flat field on which paths and the square are painted by the plan.
import * as THREE from "three";
import { CLEARING, GATE, HOUSES, PATH, SQUARE } from "./plan.js";

const SIZE = 190; // m, square
const MIDDLE = { x: 0, z: 38 };
const PIXELS = 1024;

/** Red: trodden earth. Green: paving. Blue: free of grass. */
function paintMask() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PIXELS;
  const ctx = canvas.getContext("2d");
  const k = PIXELS / SIZE;
  ctx.setTransform(k, 0, 0, k, PIXELS / 2 - MIDDLE.x * k, PIXELS / 2 - MIDDLE.z * k);
  ctx.fillStyle = "#000";
  ctx.fillRect(-500, -500, 1000, 1000);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = ctx.lineJoin = "round";
  const line = (points, wide, color, soft = 0.8) => {
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = wide + soft * (i - 1.5);
      ctx.beginPath();
      points.forEach(([x, z], j) => (j ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  line(PATH, 2.3, "#f00");
  line([[GATE.x, GATE.z + 2], [0, 8]], 4.6, "#f00", 1.4);
  line([[SQUARE.x, SQUARE.z], [SQUARE.x, SQUARE.z + 0.01]], SQUARE.r * 1.9, "#0f0", 0.5);
  for (const { at, turn, bodies } of HOUSES) {
    const a = (turn * Math.PI) / 180;
    const out = (d, s = 0) => [at[0] + Math.sin(a) * d + Math.cos(a) * s, at[1] + Math.cos(a) * d - Math.sin(a) * s];
    const half = bodies[0].front.length * 1.25;
    line([out(0, -half), out(0, half)], 7.4, "#a00", 1.6); // worn all around the house
    const door = bodies[0].front.indexOf("d");
    const side = door < 0 ? 0 : (door + 0.5) * 2.5 - half;
    const far = Math.abs(at[0]) > 18 ? [Math.sign(at[0]) * 8, at[1] - 3] : [at[0] * 0.3, at[1] < -10 ? -10 : at[1]];
    line([out(3, side), out(5, side), far], 1.7, "#c00");
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

export function createGround(scene, { grass, earth, paving }) {
  const canvas = paintMask();
  const data = canvas.getContext("2d").getImageData(0, 0, PIXELS, PIXELS).data;
  const mask = new THREE.CanvasTexture(canvas);
  mask.flipY = false;
  mask.colorSpace = THREE.NoColorSpace;
  const snow = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ roughness: 1, map: grass });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { snow, mask: { value: mask }, earth: { value: earth }, paving: { value: paving } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPlace;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPlace;\nuniform sampler2D mask, earth, paving;\nuniform float snow;")
      .replace("#include <map_fragment>", /* glsl */ `
        vec3 marks = texture2D(mask, (vPlace - vec2(${MIDDLE.x.toFixed(1)}, ${MIDDLE.z.toFixed(1)})) / ${SIZE.toFixed(1)} + 0.5).rgb;
        vec3 meadow = texture2D(map, vPlace / 5.0).rgb;
        float broad = texture2D(map, vPlace / 37.0).g; // so that the picture does not repeat like a carpet
        meadow *= 0.75 + broad * 0.9;
        vec3 soil = texture2D(earth, vPlace / 4.0).rgb;
        float rough = dot(soil, vec3(0.8)) - 0.25;
        float worn = smoothstep(0.3, 0.75, marks.r + (rough - 0.2) * 0.5);
        vec3 stone = texture2D(paving, vPlace / 6.0).rgb;
        stone = mix(vec3(dot(stone, vec3(0.33))), stone, 0.3) * vec3(1.12, 0.95, 0.80); // the temple's slabs, without its cold
        float paved = smoothstep(0.4, 0.62, marks.g + (rough - 0.2) * 0.3);
        diffuseColor.rgb = mix(mix(meadow, soil, worn), stone, paved);
        // It lies on the grass first, less where people walk, and ash is in it
        float lies = smoothstep(0.75, 0.25, 1.0 - snow + worn * 0.3 + paved * 0.22 - (broad - 0.3) * 0.7 + (rough - 0.2) * 0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.45, 0.52) * (0.7 + broad * 0.6), lies);`);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return {
    snow, // uniform, 0 to 1
    /** How free of grass a place is, 0 to 1. */
    bare(x, z) {
      const u = Math.floor(((x - MIDDLE.x) / SIZE + 0.5) * PIXELS);
      const v = Math.floor(((z - MIDDLE.z) / SIZE + 0.5) * PIXELS);
      if (u < 0 || v < 0 || u >= PIXELS || v >= PIXELS) return 0;
      const i = (v * PIXELS + u) * 4;
      return Math.max(data[i], data[i + 1]) / 255;
    },
    clearing: CLEARING,
  };
}
