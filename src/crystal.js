// The living part of the crystal shrine: the gem's inner fire, its floating and
// turning, the two rings, embers and the light it throws. The models come from
// public/props/crystal.glb (see tools/crystal/). The story puts its fire out and lights it again, see chapter.js.
import * as THREE from "three";

/** power: 1 burning, 0 dead and grey; above 1 it blazes. */
export const ember = { power: 1 };

const CENTRE_Y = 0.93; // middle of the crystal
const RING_DROP = 0.04; // the rings hang a little below the middle
const RING_TILT = THREE.MathUtils.degToRad(29);

const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
`;

const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

function glowMaterial(uniforms, vertexShader, fragmentShader, extra) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: `#include <fog_pars_vertex>\n${vertexShader}`,
    fragmentShader: `#include <fog_pars_fragment>\n${fragmentShader}`,
    fog: true,
    ...extra,
  });
  Object.assign(m.uniforms, uniforms); // shared, so one write updates them all
  return m;
}

/** The flat sides of the gem as planes (normal, distance), read from its triangles. */
function facetPlanes(geometry) {
  const { position, normal } = geometry.attributes;
  const planes = [];
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i);
    if (planes.some((q) => q.x * n.x + q.y * n.y + q.z * n.z > 0.999)) continue;
    planes.push(new THREE.Vector4(n.x, n.y, n.z, p.fromBufferAttribute(position, i).dot(n)));
  }
  return planes;
}

// Looks into the stone: the view ray is bent at the surface, followed through
// drifting clouds of fire, and ends on the facets of the far side.
export function gemMaterial(geometry, uniforms) {
  const planes = facetPlanes(geometry);
  return glowMaterial(
    { uShine: { value: 1 }, uDeep: { value: 0 }, ...uniforms, uPlanes: { value: planes } }, // uShine: how strongly it mirrors the sky. uDeep: 1 for small ones, whose facets then differ more
    /* glsl */ `
    varying vec3 vP;
    varying vec3 vN;
    varying vec3 vEye;
    varying vec3 vWorldN;
    varying vec3 vWorldV;
    varying float vEdge;
    void main() {
      vP = position;
      vN = normal;
      vEdge = color.b; // the model's facet rims are painted paler
      vec4 world = modelMatrix * vec4(position, 1.0);
      vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
      vWorldN = mat3(modelMatrix) * normal;
      vWorldV = cameraPosition - world.xyz;
      vec4 mvPosition = viewMatrix * world;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    uniform float uTime;
    uniform float uPulse;
    uniform float uPower;
    uniform float uShine;
    uniform float uDeep;
    uniform vec4 uPlanes[${planes.length}];
    varying vec3 vP;
    varying vec3 vN;
    varying vec3 vEye;
    varying vec3 vWorldN;
    varying vec3 vWorldV;
    varying float vEdge;
    ${NOISE}
    void main() {
      vec3 n = normalize(vN);
      vec3 v = normalize(vP - vEye);
      vec3 ray = refract(v, n, 0.72);

      // Where the ray leaves the stone, and how close that is to an edge there.
      float exit = 10.0, second = 10.0;
      for (int i = 0; i < ${planes.length}; i++) {
        float along = dot(ray, uPlanes[i].xyz);
        if (along < 0.001) continue;
        float t = (uPlanes[i].w - dot(vP, uPlanes[i].xyz)) / along;
        if (t < 0.0005) t = 0.0005;
        if (t < exit) { second = exit; exit = t; } else second = min(second, t);
      }
      exit = min(exit, 0.6);
      float farEdge = smoothstep(0.016, 0.0, second - exit);

      // Clouds of fire in between; veins where two of them meet.
      float fire = 0.0, vein = 0.0;
      for (int i = 0; i < 4; i++) {
        vec3 q = vP + ray * exit * (float(i) + 0.4) * 0.25;
        vec3 s = q * vec3(9.0, 6.5, 9.0) + vec3(0.0, -uTime * 0.16, uTime * 0.05);
        float a = noise3(s);
        a = a * 0.54 + noise3(s * 2.3 + a * 2.2) * 0.30 + noise3(s * 5.1 - a * 2.0) * 0.16;
        float heart = exp(-dot(q.xz, q.xz) * 34.0) * smoothstep(0.42, -0.12, q.y);
        fire += smoothstep(0.24, 0.78, a) * 0.80 + heart * 0.22;
        float ridge = max(1.0 - abs(noise3(s * 1.4 + a * 1.2 + 11.0) - 0.5) * 15.0, 0.0);
        vein += ridge * ridge * a * (1.0 - float(i) * 0.24);
      }
      float heat = clamp(fire * 0.25 * (0.82 + 0.3 * uPulse), 0.0, 1.0);

      vec3 c = mix(vec3(0.13, 0.005, 0.001), vec3(0.50, 0.038, 0.002), smoothstep(0.12, 0.40, heat));
      c = mix(c, vec3(0.78, 0.115, 0.003), smoothstep(0.36, 0.60, heat));
      c = mix(c, vec3(1.10, 0.34, 0.014), smoothstep(0.56, 0.94, heat));
      c += vec3(0.75, 0.20, 0.012) * min(vein, 1.0) * 0.50;
      c += vec3(0.9, 0.30, 0.03) * farEdge * 0.30;

      // Edges of the facet itself catch the fire.
      float edge = smoothstep(0.03, 0.16, vEdge) * (1.0 - 0.55 * uDeep);
      c = mix(c, vec3(1.15, 0.40, 0.045), edge * 0.7);

      // Without its fire it is smoky glass with frozen veins.
      vec3 dead = mix(vec3(0.016, 0.024, 0.036), vec3(0.09, 0.14, 0.20), min(vein, 1.0) * 0.6 + farEdge * 0.3);
      dead = mix(dead, vec3(0.20, 0.28, 0.36), edge * 0.7);
      c = mix(dead, c * max(uPower, 1.0), clamp(uPower, 0.0, 1.0));
      float lean = dot(normalize(vWorldN), normalize(vec3(-0.45, 0.35, 0.82)));
      c *= mix(1.0, mix(0.38, 1.3, smoothstep(0.1, 0.95, lean)), uDeep);

      // The heart of a small one glows through all its sides.
      float off = length(cross(v, vP));
      c += vec3(1.5, 0.62, 0.12) * exp(-off * off * 170.0) * 0.8 * uDeep * min(uPower, 1.0);

      // Polished surface: whole facets flash when they mirror the bright sky.
      vec3 wn = normalize(vWorldN), wv = normalize(vWorldV);
      vec3 r = reflect(-wv, wn);
      float fres = 0.05 + 0.95 * pow(1.0 - clamp(dot(wn, wv), 0.0, 1.0), 5.0);
      float sky = smoothstep(0.74, 0.90, dot(r, normalize(vec3(0.55, 0.62, 0.56))));
      sky += 0.7 * smoothstep(0.86, 0.95, dot(r, normalize(vec3(-0.80, 0.35, 0.30))));
      c = mix(c, mix(vec3(0.30, 0.42, 0.55), mix(vec3(1.15, 0.62, 0.46), vec3(1.5, 0.95, 0.42), uDeep), min(uPower, 1.0)), clamp(sky * 0.55 * uShine, 0.0, 0.7));
      c += mix(vec3(0.35, 0.48, 0.60), vec3(0.75, 0.60, 0.50), min(uPower, 1.0)) * fres * 0.4;
      gl_FragColor = vec4(c, 1.0);
      ${OUTPUT}
    }`,
    { vertexColors: true },
  );
}

function runeMaterial(uniforms) {
  return glowMaterial(
    uniforms,
    /* glsl */ `
    varying float vY;
    void main() {
      vY = position.y;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    uniform float uTime;
    uniform float uPulse;
    uniform float uPower;
    varying float vY;
    void main() {
      float wave = 0.5 + 0.5 * sin(vY * 16.0 - uTime * 1.6); // light climbing up the strokes
      gl_FragColor = vec4(mix(vec3(0.05, 0.06, 0.07), vec3(2.3, 1.45, 0.20) * (0.85 + 0.25 * uPulse + 0.35 * wave), min(uPower, 1.0)), 1.0);
      ${OUTPUT}
    }`,
  );
}

// Soft light in the air around the stone.
function createHalo(uniforms, size) {
  const mat = glowMaterial(
    uniforms,
    /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv * 2.0 - 1.0;
      vec4 mvPosition = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      mvPosition.xy += position.xy;
      mvPosition.z -= 0.25;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    uniform float uPulse;
    uniform float uPower;
    varying vec2 vUv;
    void main() {
      float d = max(1.0 - length(vUv), 0.0);
      gl_FragColor = vec4(vec3(0.95, 0.26, 0.05), d * d * (0.36 + 0.12 * uPulse) * uPower);
      ${OUTPUT}
    }`,
    { transparent: true, depthWrite: false },
  );
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.3 * size, 1.6 * size), mat);
  halo.renderOrder = -1;
  return halo;
}

function createEmbers(uniforms, count = 22) {
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) seeds.set([(i + 0.5) / count, (i * 0.618) % 1, (i * 0.377) % 1], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const height = { value: 400 };
  const mat = glowMaterial(
    { ...uniforms, uHeight: height },
    /* glsl */ `
    uniform float uTime;
    uniform float uHeight;
    varying float vGlow;
    void main() {
      float life = fract(position.x + uTime * (0.05 + 0.05 * position.z));
      float turn = position.y * 6.283 + uTime * (0.12 + 0.2 * position.z);
      float r = 0.24 + 0.24 * position.z + 0.05 * sin(uTime * 0.7 + position.x * 20.0);
      vec3 p = vec3(cos(turn) * r, -0.42 + life * 1.05, sin(turn) * r);
      vGlow = smoothstep(0.0, 0.15, life) * smoothstep(1.0, 0.7, life) * (0.65 + 0.35 * sin(uTime * 5.0 + position.y * 40.0));
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = max(2.0, (0.016 + 0.018 * position.y) * projectionMatrix[1][1] * uHeight / gl_Position.w);
      #include <fog_vertex>
    }`,
    /* glsl */ `
    uniform float uPower;
    varying float vGlow;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float core = smoothstep(0.42, 0.18, d);
      float a = max(core, 0.38 * (1.0 - smoothstep(0.1, 1.0, d))) * vGlow;
      gl_FragColor = vec4(mix(vec3(2.0, 0.55, 0.12), vec3(3.0, 1.5, 0.5), core), a * min(uPower, 1.0));
      ${OUTPUT}
    }`,
    { transparent: true, depthWrite: false },
  );
  const embers = new THREE.Points(geo, mat);
  embers.frustumCulled = false;
  const size = new THREE.Vector2();
  embers.onBeforeRender = (renderer) => {
    height.value = renderer.getDrawingBufferSize(size).y / 2;
  };
  return embers;
}

// Metal needs something to mirror and the game has no surroundings map yet, so
// the rings bring a tiny one: bright sky, warm horizon, dark ground, one window of light.
export function metalSurroundings() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 64);
  sky.addColorStop(0, "#e9e6e2");
  sky.addColorStop(0.45, "#b9aea1");
  sky.addColorStop(0.55, "#6d6054");
  sky.addColorStop(1, "#40362e");
  g.fillStyle = sky;
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = "#ffffff";
  g.fillRect(74, 8, 22, 16);
  g.fillRect(18, 14, 8, 14);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The light has no shadow map (too costly on phones), so the pedestal's own
// top stone shades everything below it.
function shadeBelowTop(material, reach) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying float vShrineY;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShrineY = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vShrineY;\nvoid main() {")
      .replace(
        "#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replace(
          "getPointLightInfo( pointLight, geometryPosition, directLight );",
          `$&
          if (distance(pointLight.position, geometryPosition) < ${reach.toFixed(2)}) directLight.color *= smoothstep(0.375, 0.395, vShrineY);`,
        ),
      );
  };
}

// A column of light over the living crystal, to be seen from far away.
function createBeam(uniforms) {
  const mat = glowMaterial(
    uniforms,
    /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = vec2(uv.x * 2.0 - 1.0, uv.y);
      // It turns around its own axis towards the eye.
      vec3 foot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vec2 to = normalize(cameraPosition.xz - foot.xz);
      vec3 world = foot + vec3(to.y * position.x, position.y, -to.x * position.x);
      vec4 mvPosition = viewMatrix * vec4(world, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    uniform float uTime;
    uniform float uPulse;
    uniform float uPower;
    varying vec2 vUv;
    ${NOISE}
    void main() {
      float w = 0.30 + 0.5 * vUv.y;
      float d = max(1.0 - abs(vUv.x) / w, 0.0);
      float drift = 0.75 + 0.5 * noise3(vec3(vUv.x * 5.0, vUv.y * 9.0 - uTime * 0.35, uTime * 0.1));
      float a = d * d * pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.05, vUv.y) * drift;
      gl_FragColor = vec4(vec3(1.0, 0.42, 0.12) * a * uPower * (0.30 + 0.05 * uPulse), 1.0);
      #include <colorspace_fragment>
    }`,
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
  );
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(5, 34).translate(0, 17, 0), mat);
  beam.frustumCulled = false;
  return beam;
}

export function setupCrystal(model) {
  const uniforms = { uTime: { value: 0 }, uPulse: { value: 0 }, uPower: { value: 1 } };
  const size = model.scale.x;
  const crystal = model.getObjectByName("Crystal");
  const runes = model.getObjectByName("Runes");
  const rings = [model.getObjectByName("Ring_A"), model.getObjectByName("Ring_B")];

  shadeBelowTop(model.getObjectByName("Pedestal").material, 1.1 * size);
  crystal.material = gemMaterial(crystal.geometry, uniforms);
  runes.material = runeMaterial(uniforms);
  runes.castShadow = false;
  const metal = rings[0].material;
  metal.envMap = metalSurroundings();
  metal.envMapIntensity = 1.5;
  for (const t of [metal.map, metal.normalMap]) t.anisotropy = 4;

  const light = new THREE.PointLight(0xff7a2a, 1, 4.5 * size, 2);
  const air = new THREE.Group();
  air.position.y = CENTRE_Y;
  air.add(createHalo(uniforms, size), createEmbers(uniforms), light, createBeam(uniforms));
  model.add(air);

  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const spin = new THREE.Quaternion();

  let turned = 0;
  return (dt, now) => {
    const time = now % 3600; // keeps shader precision on phones
    const pulse = 0.5 + 0.5 * Math.sin(now * 1.3) * Math.cos(now * 0.37);
    uniforms.uTime.value = time;
    uniforms.uPulse.value = pulse;
    light.intensity = (1.5 + 0.5 * pulse) * size * size * ember.power;
    uniforms.uPower.value = ember.power;
    // Without fire it sinks onto its stone and the rings come to rest.
    const alive = Math.min(1, ember.power);
    turned += dt * (0.1 + 0.9 * alive);

    crystal.position.y = CENTRE_Y + 0.022 * Math.sin(turned * 1.1) - 0.05 * (1 - alive);
    crystal.rotation.y = turned * 0.22;

    // Both rings lean to opposite sides, so they always cross. The pair turns
    // slowly, sways, and each ring also runs round its own axis. Ring B is 3.5 % wider,
    // which lets it pass outside ring A at every angle.
    const heading = -turned * 0.16;
    const open = 1.05 + 0.22 * Math.sin(turned * 0.43);
    rings.forEach((ring, i) => {
      const side = i ? -1 : 1;
      const a = heading + side * open;
      const tilt = RING_TILT + 0.07 * Math.sin(turned * 0.61 + i * 2.1);
      axis.set(Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt));
      ring.quaternion.setFromUnitVectors(up, axis).multiply(spin.setFromAxisAngle(up, side * turned * 0.35));
      ring.position.y = CENTRE_Y - RING_DROP + 0.014 * Math.sin(turned * 1.1 - 0.7);
    });
  };
}
