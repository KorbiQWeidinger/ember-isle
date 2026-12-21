// The living part of the stone lantern: flame, glowing coals, sparks and firelight.
// The stone and the railing come from public/props/lantern.glb (see tools/lantern/).
import * as THREE from "three";

const FIRE_Y = 0.868; // floor of the firebox

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 3.1) * 0.15; }
`;

const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

function fireMaterial(time, vertexShader, fragmentShader, extra) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: `uniform float uTime;\n#include <fog_pars_vertex>\n${vertexShader}`,
    fragmentShader: `uniform float uTime;\n#include <fog_pars_fragment>\n${NOISE}\n${fragmentShader}`,
    fog: true,
    transparent: true,
    depthWrite: false,
    ...extra,
  });
  m.uniforms.uTime = time;
  return m;
}

// Turns to face the camera but stays upright; one big tongue and two small ones.
function createFlame(time) {
  const geo = new THREE.PlaneGeometry(0.25, 0.31).translate(0, 0.155, 0);
  const mat = fireMaterial(
    time,
    /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec3 base = (modelMatrix * vec4(0.0, position.y, 0.0, 1.0)).xyz;
      vec3 toCam = cameraPosition - base;
      vec2 side = normalize(vec2(toCam.z, -toCam.x) + 1e-5);
      base.xz += side * position.x;
      vec4 mvPosition = viewMatrix * vec4(base, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    varying vec2 vUv;
    float tongue(vec2 p, float seed, float width, float height) {
      float h = p.y / height;
      float sway = (fbm(vec2(seed, p.y * 3.0 - uTime * 1.5)) - 0.5) * 0.55 * h;
      float rag = (fbm(vec2(p.x * 5.0 + seed, p.y * 4.5 - uTime * 2.6)) - 0.5) * (0.25 + 0.75 * h);
      float w = width * pow(max(1.0 - h, 0.0001), 0.75) * smoothstep(-0.12, 0.2, h);
      return (w - abs(p.x + sway)) / width + rag * 1.1;
    }
    void main() {
      vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
      float breathe = 0.86 + 0.14 * noise(vec2(uTime * 2.2, 1.7));
      float f = tongue(p, 3.1, 0.46, breathe);
      f = max(f, tongue(p - vec2(0.36, 0.0), 9.7, 0.27, 0.62 * breathe));
      f = max(f, tongue(p + vec2(0.38, 0.0), 17.3, 0.25, 0.5 * breathe));
      float edge = smoothstep(1.0, 0.72, abs(p.x)) * smoothstep(1.0, 0.85, vUv.y);
      float a = smoothstep(0.02, 0.26, f) * edge;
      if (a < 0.01) discard;
      // Deep orange rim, amber body, pale yellow heart.
      float heat = clamp(f * 1.05 + 0.2 - vUv.y * 0.5, 0.0, 1.0);
      vec3 c = mix(vec3(0.95, 0.13, 0.01), vec3(1.7, 0.52, 0.05), smoothstep(0.05, 0.4, heat));
      c = mix(c, vec3(2.8, 1.75, 0.55), smoothstep(0.4, 0.85, heat));
      gl_FragColor = vec4(c, a * mix(0.75, 0.97, heat));
      ${OUTPUT}
    }`,
  );
  const flame = new THREE.Mesh(geo, mat);
  flame.position.y = FIRE_Y + 0.004;
  flame.frustumCulled = false;
  return flame;
}

function createCoals(time) {
  const geo = new THREE.SphereGeometry(0.105, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.26, 1);
  const mat = fireMaterial(
    time,
    /* glsl */ `
    varying vec3 vP;
    void main() {
      vP = position;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    /* glsl */ `
    varying vec3 vP;
    void main() {
      float lumps = fbm(vP.xz * 62.0);
      float glow = smoothstep(0.62, 0.3, lumps) * (0.75 + 0.5 * noise(vP.xz * 25.0 + uTime * 0.7));
      vec3 c = mix(vec3(0.06, 0.018, 0.01), vec3(1.7, 0.36, 0.03), glow);
      gl_FragColor = vec4(c, 1.0);
      ${OUTPUT}
    }`,
    { transparent: false, depthWrite: true },
  );
  const coals = new THREE.Mesh(geo, mat);
  coals.position.y = FIRE_Y - 0.004;
  return coals;
}

function createSparks(time, count = 9) {
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) seeds.set([i / count, (i * 0.618) % 1, (i * 0.377) % 1], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const mat = fireMaterial(
    time,
    /* glsl */ `
    uniform float uHeight;
    varying float vLife;
    void main() {
      float life = fract(position.x + uTime * (0.22 + 0.16 * position.z));
      float turn = position.y * 6.283 + life * 3.0 + uTime * 0.3;
      float r = 0.02 + 0.09 * life;
      vec3 p = vec3(cos(turn) * r, 0.04 + life * 0.27, sin(turn) * r);
      vLife = life;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = max(1.5, 0.0055 * projectionMatrix[1][1] * uHeight / gl_Position.w);
      #include <fog_vertex>
    }`,
    /* glsl */ `
    varying float vLife;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = smoothstep(1.0, 0.2, d) * smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.6, vLife);
      gl_FragColor = vec4(vec3(2.6, 1.0, 0.2), a);
      ${OUTPUT}
    }`,
  );
  mat.uniforms.uHeight = { value: 800 };
  const sparks = new THREE.Points(geo, mat);
  sparks.position.y = FIRE_Y;
  sparks.frustumCulled = false;
  const size = new THREE.Vector2();
  sparks.onBeforeRender = (renderer) => {
    mat.uniforms.uHeight.value = renderer.getDrawingBufferSize(size).y / 2;
  };
  return sparks;
}

// The fire has no shadow map (too costly on phones), so the stone itself blocks
// the light of its own fire everywhere except the firebox, its ledges and the eaves.
function blockOwnFirelight(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying float vHeight;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHeight = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vHeight;\nvoid main() {")
      .replace(
        "#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replace(
          "getPointLightInfo( pointLight, geometryPosition, directLight );",
          `$&
          if (distance(pointLight.position, geometryPosition) < 1.1)
            directLight.color *= smoothstep(0.72, 0.8, vHeight) * smoothstep(1.27, 1.24, vHeight);`,
        ),
      );
  };
}

export function setupLantern(model) {
  model.traverse((o) => {
    if (o.isMesh) blockOwnFirelight(o.material);
  });
  const time = { value: 0 };
  const light = new THREE.PointLight(0xff8a3a, 1, 4.5, 2);
  light.position.y = FIRE_Y + 0.13;
  model.add(createCoals(time), createFlame(time), createSparks(time), light);

  return (dt, now) => {
    time.value = now % 1000; // keeps shader precision on phones
    // Irregular flicker from three unrelated waves.
    light.intensity = 0.62 + 0.07 * Math.sin(now * 11.3) + 0.05 * Math.sin(now * 17.9 + 1.3) + 0.06 * Math.sin(now * 4.1 + 0.5);
  };
}
