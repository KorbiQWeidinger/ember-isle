// The ground below everything: the ledges, the slopes and the bed of the stream as one surface that carries Meshy's meadow and earth.
// The cliffs, stairs, cobbles and turf that make it are pieces of their own (gorge.js).
import { CreateGround, RawTexture, Texture, VertexData } from "../core/babylon.js";
import { thinOut } from "../core/detail.js";
import { shade, surface, uniform } from "../core/shade.js";
import { landAt, LEDGES, offGround, offLedge, STAIRS } from "./levels.js";
import { CRYSTAL, GATE, HOUSES } from "./plan.js";

const SIZE = 120; // m, what the marks cover
const MIDDLE = { x: 0, z: 0 };
const PIXELS = 1024;
const GRID = 250; // pieces to each side
const REACH = 150; // m from the middle to the edge

/** Where people walk: trodden earth. */
function paintMask() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PIXELS;
  const ctx = canvas.getContext("2d");
  const k = PIXELS / SIZE;
  ctx.setTransform(k, 0, 0, k, PIXELS / 2 - MIDDLE.x * k, PIXELS / 2 - MIDDLE.z * k);
  ctx.fillStyle = "#000";
  ctx.fillRect(-500, -500, 1000, 1000);
  ctx.lineCap = ctx.lineJoin = "round";
  const line = (points, wide, color, soft = 0.8) => {
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = wide + soft * (1.5 - i);
      ctx.beginPath();
      points.forEach(([x, z], j) => (j ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  for (const { x, z, half: [hx, hz], turn, door = 0 } of HOUSES.map((h) => ({ ...h, x: h.at[0], z: h.at[1] }))) {
    const a = (turn * Math.PI) / 180;
    const out = (d, s = 0) => [x + Math.sin(a) * d + Math.cos(a) * s, z + Math.cos(a) * d - Math.sin(a) * s];
    line([out(0, -hx + hz), out(0, hx - hz)], hz * 2 + 1, "#a00", 1.2); // worn all around the house
    // From its door to the stairs of its ledge
    const near = STAIRS.flatMap(({ from, to }) => [from, to]).filter(([sx, sz]) => LEDGES.some((l) => offLedge(l, x, z) < 0 && offLedge(l, sx, sz) < 0.8));
    for (const end of near) line([out(hz, door), out(hz + 1.6, door), end], 1.7, "#c00");
  }
  line([[GATE.x, 46], [GATE.x, 15], STAIRS[0].from], 2.2, "#f00", 1.2);
  line([[CRYSTAL.x, CRYSTAL.z], [CRYSTAL.x, CRYSTAL.z + 0.01]], 13, "#f00", 0.5);
  return canvas;
}

/** rest(): see breath.js. */
export async function createGround(scene, { meadow, earth }, rest) {
  const data = paintMask().getContext("2d").getImageData(0, 0, PIXELS, PIXELS).data;
  const marks = RawTexture.CreateRGBATexture(data, PIXELS, PIXELS, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  marks.wrapU = marks.wrapV = Texture.CLAMP_ADDRESSMODE;
  const snow = uniform(0);
  const clouded = uniform(0);
  const drift = uniform(0);
  await rest();
  // Fine near the middle, coarse far away
  const mesh = CreateGround("ground", { width: 2, height: 2, subdivisions: GRID, updatable: true }, scene);
  const at = mesh.getVerticesData("position");
  const spread = (u) => Math.sign(u) * (Math.abs(u) * 44 + Math.abs(u) ** 4 * (REACH - 44));
  for (let i = 0; i < at.length; i += 3) {
    const [x, z] = [spread(at[i]), spread(at[i + 2])];
    [at[i], at[i + 1], at[i + 2]] = [x, landAt(x, z), z];
  }
  mesh.setVerticesData("position", at);
  await rest();
  const normals = [];
  VertexData.ComputeNormals(at, mesh.getIndices(), normals); // upwards
  mesh.setVerticesData("normal", normals);
  await rest();
  thinOut(mesh, 0.03);
  await rest();
  mesh.receiveShadows = true;
  mesh.material = shade(surface("ground", scene, { picture: meadow }), "ground", {
    uniforms: { snow, clouded, drift },
    pictures: { marksMap: { value: marks }, earth: { value: earth } },
    vertex: { pars: "varying vec2 vPlace; varying float vFlat;", end: "vPlace = position.xz; vFlat = normal.y;" },
    fragment: {
      pars: "varying vec2 vPlace; varying float vFlat; uniform sampler2D marksMap, earth;",
      albedo: /* glsl */ `{
        float marks = texture2D(marksMap, (vPlace - vec2(${MIDDLE.x.toFixed(1)}, ${MIDDLE.z.toFixed(1)})) / ${SIZE.toFixed(1)} + 0.5).r;
        marks = max(marks, smoothstep(0.86, 0.6, vFlat)); // where it is steep, nothing grows
        vec3 meadow = texture2D(albedoSampler, vPlace / 4.2).rgb;
        float broad = texture2D(albedoSampler, vPlace / 31.0).g; // so that the picture does not repeat like a carpet
        meadow *= 0.72 + broad * 0.75;
        // Autumn: the grass is tired, most of all away from where people live, and leaves lie on it in patches
        float litter = texture2D(albedoSampler, vPlace.yx / 19.0).g;
        meadow = mix(vec3(dot(meadow, vec3(0.3, 0.55, 0.15))), meadow, 0.72) * mix(vec3(0.98, 0.84, 0.62), vec3(1.3, 0.82, 0.42), smoothstep(0.34, 0.6, litter));
        vec3 soil = texture2D(earth, vPlace / 3.6).rgb;
        float rough = dot(soil, vec3(0.5)) - 0.25;
        soil = mix(vec3(dot(soil, vec3(0.4))), soil, 0.6) * vec3(0.66, 0.6, 0.5); // the brown of the earth between the cobbles
        float worn = smoothstep(0.3, 0.7, marks + (rough - 0.2) * 0.8);
        surfaceAlbedo = mix(meadow, soil, worn);
        // It lies on the grass first, less where people walk, and ash is in it
        float lies = smoothstep(0.75, 0.25, 1.0 - snow + worn * 0.3 - (broad - 0.3) * 0.7 + (rough - 0.2) * 0.35);
        surfaceAlbedo = mix(surfaceAlbedo, vec3(0.42, 0.45, 0.52) * (0.7 + broad * 0.6), lies);
        // The shadows of clouds go over the land
        if (clouded > 0.0) surfaceAlbedo *= 1.0 - clouded * smoothstep(0.3, 0.46, texture2D(albedoSampler, vPlace / 520.0 + vec2(drift, drift * 0.4)).g);
      }`,
    },
  });
  return {
    mesh,
    snow, // uniform, 0 to 1
    clouded, // uniform, 0 to 1: how dark the shadows of clouds are
    drift, // uniform: how far they have gone
    /** How free of grass a place is, 0 to 1. */
    bare(x, z) {
      if (offGround(x, z) > 0.4 && landAt(x, z) < -1) return 1;
      const u = Math.floor(((x - MIDDLE.x) / SIZE + 0.5) * PIXELS);
      const v = Math.floor(((z - MIDDLE.z) / SIZE + 0.5) * PIXELS);
      return u < 0 || v < 0 || u >= PIXELS || v >= PIXELS ? 0 : data[(v * PIXELS + u) * 4] / 255;
    },
  };
}
