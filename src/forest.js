// The pine forest. Every tree is the same model, drawn many times in a few draw calls:
//   near  full detail, for the handful of trees around the player
//   mid   the same boughs with about a sixth of the triangles
//   far   a flat picture of the tree (two triangles) that turns to the camera
// Trees out of view or lost in the fog are not drawn at all. The models come from tools/pine/.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const NEAR = 8.5; // metres from the camera, for a tree of normal size
const MID = 22;
const SLACK = 1; // a tree must be this much past a limit before it changes back
const SHADOW_REACH = 13; // trees this close to the player cast real shadows
const FAR_WIDTH = 5.6; // metres covered by one far picture, as in tools/pine/impostor.py
const FAR_HEIGHT = 9.1;
const FAR_BELOW = 0.2; // of which this much lies under the ground line
const TREE_HEIGHT = 8.6;
const TRUNK_RADIUS = 0.42;

/** Repeatable random numbers, so the forest is the same for everyone. */
function random(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/**
 * Picks where the trees stand.
 *   area         { x0, x1, z0, z1 }
 *   isOpen(x, z, clearance)  true where a tree fits
 *   spacing(x, z)            metres to the next tree there; Infinity for none
 */
export function plantForest({ area, isOpen, spacing, seed = 5, tries = 5000 }) {
  const rnd = random(seed);
  const trees = [];
  for (let i = 0; i < tries; i++) {
    const x = area.x0 + rnd() * (area.x1 - area.x0);
    const z = area.z0 + rnd() * (area.z1 - area.z0);
    const size = 0.72 + 0.5 * rnd() ** 1.4;
    const turn = rnd() * Math.PI * 2;
    const slim = 0.9 + rnd() * 0.2;
    const tint = rnd();
    const gap = spacing(x, z);
    if (!Number.isFinite(gap) || !isOpen(x, z, 1.1 * size)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < gap * (t.size + size) * 0.5)) continue;
    trees.push({ x, z, size, turn, slim, tint });
  }
  return trees;
}

const WIND = /* glsl */ `
  uniform float uTime;
  // Boughs swing more the further out and the higher up they are.
  vec3 windSway(vec3 p, vec3 origin) {
    float phase = origin.x * 0.35 + origin.z * 0.27;
    float gust = 0.6 + 0.4 * sin(uTime * 0.43 + phase);
    float reach = length(p.xz);
    float top = p.y * p.y * 0.0011;
    float flutter = sin(uTime * 2.3 + phase * 3.0 + p.x * 1.7 + p.z * 1.3 + p.y) * reach * 0.012;
    return vec3(sin(uTime * 0.9 + phase) * top, flutter, cos(uTime * 0.7 + phase) * top * 0.6) * gust;
  }
`;

// Anything between the camera and the player dissolves instead of filling the screen.
const dissolve = (from, to) => /* glsl */ `
  #include <clipping_planes_fragment>
  {
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (grain > smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, vViewPosition.z)) discard;
  }
`;

function swapIn(shader, stage, pairs) {
  for (const [from, to] of pairs) {
    if (!shader[stage].includes(from)) console.warn(`forest: shader has no ${from}`);
    shader[stage] = shader[stage].replace(from, to);
  }
}

function needleMaterial(map, normalMap, time) {
  const m = new THREE.MeshStandardMaterial({
    map, normalMap, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    swapIn(shader, "vertexShader", [
      ["#include <common>", `#include <common>\n${WIND}`],
      ["#include <begin_vertex>", "#include <begin_vertex>\ntransformed += windSway(transformed, instanceMatrix[3].xyz);"],
    ]);
    swapIn(shader, "fragmentShader", [
      ["#include <clipping_planes_fragment>", dissolve(1.0, 2.6)],
      // Small mip levels average needles with gaps; without this the crown thins out with distance.
      ["#include <alphatest_fragment>", `{
        vec2 texel = vMapUv * vec2(textureSize(map, 0));
        float lod = 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))));
        diffuseColor.a *= 1.0 + max(0.0, lod) * 0.16;
      }
      #include <alphatest_fragment>
      if (!gl_FrontFacing) diffuseColor.rgb *= 0.7;`],
      // The normals point out of the crown on both sides of a bough, so undersides stay soft.
      ["#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")],
      // Light that shines through the needles from behind.
      ["#include <lights_fragment_end>", `#include <lights_fragment_end>
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.05, 0.7) * 0.1;`],
    ]);
  };
  return m;
}

function barkMaterial(map, normalMap, time) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.93 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    swapIn(shader, "vertexShader", [
      ["#include <common>", `#include <common>\n${WIND}\nvarying vec3 vTree;\nvarying float vUp;`],
      ["#include <begin_vertex>", `#include <begin_vertex>
      vTree = position;
      vUp = normal.y;
      if (position.y > 2.8) transformed += windSway(transformed, instanceMatrix[3].xyz);`],
    ]);
    swapIn(shader, "fragmentShader", [
      ["#include <common>", "#include <common>\nvarying vec3 vTree;\nvarying float vUp;"],
      ["#include <clipping_planes_fragment>", dissolve(0.4, 1.3)],
      // Moss climbs out of the cracks at the foot. The bark picture's alpha is its height.
      ["#include <map_fragment>", `
      vec4 bark = texture2D(map, vMapUv);
      float around = atan(vTree.z, vTree.x);
      float patches = 0.5 + 0.28 * sin(around * 3.0 + vTree.y * 2.0) + 0.22 * sin(around * 7.0 - vTree.y * 5.0 + 1.0);
      float moss = smoothstep(1.25, 0.05, vTree.y + bark.a * 0.35) * patches * (0.75 + 0.35 * vUp);
      moss = smoothstep(0.34, 0.8, moss) * 0.72;
      vec3 green = vec3(0.075, 0.088, 0.024) * (0.4 + 1.3 * bark.a);
      diffuseColor.rgb *= mix(bark.rgb, green, moss);`],
    ]);
  };
  return m;
}

function farMaterial(map, normalMap) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.85, alphaTest: 0.42, alphaToCoverage: true });
  m.onBeforeCompile = (shader) => {
    swapIn(shader, "vertexShader", [
      ["#include <common>", "#include <common>\nvarying vec2 vNextUv;\nvarying float vNext;"],
      ["#include <uv_vertex>", `#include <uv_vertex>
      // Where the camera is, seen from the tree: decides which two of the eight views to show.
      vec3 toCam = transpose(mat3(instanceMatrix)) * (cameraPosition - instanceMatrix[3].xyz);
      vec2 face = normalize(toCam.xz);
      float view = mod(atan(face.x, face.y) / 0.785398163 + 8.0, 8.0);
      float v0 = floor(view);
      float v1 = mod(v0 + 1.0, 8.0);
      vNext = smoothstep(0.35, 0.65, view - v0);
      vec2 cell = vec2(0.25, 0.5);
      vec2 near = vNext < 0.5 ? vec2(v0, v1) : vec2(v1, v0);
      vMapUv = (uv + vec2(mod(near.x, 4.0), 1.0 - floor(near.x / 4.0))) * cell;
      vNormalMapUv = vMapUv;
      vNextUv = (uv + vec2(mod(near.y, 4.0), 1.0 - floor(near.y / 4.0))) * cell;
      vNext = 0.5 - abs(vNext - 0.5);`],
      ["#include <beginnormal_vertex>", "vec3 objectNormal = vec3(face.x, 0.0, face.y);"],
      ["#include <begin_vertex>", "vec3 transformed = vec3(face.y, 0.0, -face.x) * position.x + vec3(0.0, position.y, 0.0);"],
    ]);
    swapIn(shader, "fragmentShader", [
      ["#include <common>", "#include <common>\nvarying vec2 vNextUv;\nvarying float vNext;"],
      ["#include <map_fragment>", `
      diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map, vNextUv), vNext);
      diffuseColor.a *= 1.25;`],
      ["#include <lights_fragment_end>", `#include <lights_fragment_end>
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.05, 0.7) * 0.1;`],
    ]);
  };
  return m;
}

function softDisc() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  r.addColorStop(0, "rgba(20,15,12,0.6)");
  r.addColorStop(0.35, "rgba(20,15,12,0.26)");
  r.addColorStop(1, "rgba(20,15,12,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** `trees` from plantForest; `groundHeight(x, z)` gives the height they stand on. */
export function createForest(scene, { trees, groundHeight = () => 0 }) {
  const time = { value: 0 };
  const colour = new THREE.Color();
  const items = trees.map((t) => {
    const y = groundHeight(t.x, t.z);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(t.x, y, t.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.turn),
      new THREE.Vector3(t.size * t.slim, t.size, t.size * t.slim),
    );
    // Some trees bluer, some more yellow, some darker.
    colour.setRGB(0.8 + 0.3 * t.tint, 0.86 + 0.18 * t.tint, 0.98 - 0.2 * t.tint);
    return {
      matrix, colour: colour.clone(), size: t.size, x: t.x, z: t.z, level: 2, distance: 0,
      sphere: new THREE.Sphere(new THREE.Vector3(t.x, y + t.size * TREE_HEIGHT * 0.5, t.z), t.size * TREE_HEIGHT * 0.56),
    };
  });

  const layers = []; // [near, mid, far], each a list of instanced meshes
  let shadows = [];

  function instanced(geometry, material, { cast = false, receive = false, tinted = true } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tinted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.frustumCulled = false; // each tree is checked on its own below
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }

  async function load() {
    const textures = new THREE.TextureLoader();
    const picture = async (name, colourMap, repeat) => {
      const t = await textures.loadAsync(`./props/${name}.webp`);
      if (!name.startsWith("pine-far")) t.flipY = false; // the model file counts from the top
      if (colourMap) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    };
    const [gltf, needles, needlesN, bark, barkN, far, farN] = await Promise.all([
      new GLTFLoader().loadAsync("./props/pine.glb"),
      picture("pine-needles", true),
      picture("pine-needles-n"),
      picture("pine-bark", true, true),
      picture("pine-bark-n", false, true),
      picture("pine-far", true),
      picture("pine-far-n"),
    ]);
    gltf.scene.updateMatrixWorld(true);
    const shape = (name) => {
      const o = gltf.scene.getObjectByName(name);
      const g = o.geometry.clone();
      // Files store positions as small integers; unpack them so that wind and moss work in metres.
      for (const key of ["position", "normal"]) {
        const a = g.attributes[key];
        const f = new THREE.BufferAttribute(new Float32Array(a.count * 3), 3);
        for (let i = 0; i < a.count; i++) f.setXYZ(i, a.getX(i), a.getY(i), a.getZ(i));
        g.setAttribute(key, f);
      }
      return g.applyMatrix4(o.matrixWorld);
    };
    const needleMat = needleMaterial(needles, needlesN, time);
    const barkMat = barkMaterial(bark, barkN, time);
    const farMat = farMaterial(far, farN);
    const flat = new THREE.PlaneGeometry(FAR_WIDTH, FAR_HEIGHT).translate(0, FAR_HEIGHT / 2 - FAR_BELOW, 0);
    // Trim the rim, where the neighbouring picture on the sheet would show as a thin line.
    const trim = 0.975;
    const middle = FAR_HEIGHT / 2 - FAR_BELOW;
    for (let i = 0; i < 4; i++) {
      const { position, uv } = flat.attributes;
      position.setXY(i, position.getX(i) * trim, middle + (position.getY(i) - middle) * trim);
      uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * trim, 0.5 + (uv.getY(i) - 0.5) * trim);
    }
    const midBark = shape("mid_bark");
    const midNeedles = shape("mid_needles");
    layers.push(
      [instanced(shape("near_bark"), barkMat, { receive: true, tinted: false }), instanced(shape("near_needles"), needleMat, { receive: true })],
      [instanced(midBark, barkMat, { receive: true, tinted: false }), instanced(midNeedles, needleMat, { receive: true })],
      [instanced(flat, farMat)],
    );
    // The light mid version casts the shadows of near trees too. It has its own meshes, whose
    // count is only set while the shadow map is drawn.
    shadows = [midBark, midNeedles].map((g, i) => {
      const mesh = instanced(g, i ? needleMat : barkMat, { cast: true, tinted: false });
      mesh.userData.casters = 0;
      mesh.onBeforeShadow = () => (mesh.count = mesh.userData.casters);
      mesh.onAfterShadow = () => (mesh.count = 0);
      return mesh;
    });
    // Soft contact shade under every tree, also where no real shadow reaches.
    const discs = instanced(
      new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2).translate(0, 0.02, 0),
      new THREE.MeshBasicMaterial({ map: softDisc(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      { tinted: false },
    );
    const up = new THREE.Vector3(0, 1, 0);
    const lean = new THREE.Matrix4();
    const normal = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    items.forEach((t, i) => {
      const e = 0.6;
      normal.set(groundHeight(t.x - e, t.z) - groundHeight(t.x + e, t.z), 2 * e, groundHeight(t.x, t.z - e) - groundHeight(t.x, t.z + e)).normalize();
      if (normal.y < 0.8) normal.copy(up); // next to a cliff edge
      lean.compose(new THREE.Vector3(t.x, groundHeight(t.x, t.z), t.z), turn.setFromUnitVectors(up, normal), new THREE.Vector3(t.size, t.size, t.size));
      discs.setMatrixAt(i, lean);
    });
    discs.count = items.length;
  }

  const ready = load().catch((err) => console.error("Could not load the forest", err));

  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();

  function put(mesh, i, item) {
    item.matrix.toArray(mesh.instanceMatrix.array, i * 16);
    if (mesh.instanceColor) item.colour.toArray(mesh.instanceColor.array, i * 3);
  }

  function commit(mesh, count) {
    for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!a) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, count * a.itemSize);
      a.needsUpdate = count > 0;
    }
  }

  /** Call after the camera has moved, right before drawing. */
  function update(camera, player, now) {
    time.value = now % 3600;
    if (!shadows.length) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const lost = (scene.fog?.far ?? Infinity) + 3;
    const visible = [];
    let casters = 0;
    for (const t of items) {
      if (Math.hypot(t.x - player.x, t.z - player.z) < SHADOW_REACH) {
        for (const mesh of shadows) put(mesh, casters, t);
        casters++;
      }
      t.distance = Math.hypot(t.x - camera.position.x, t.z - camera.position.z);
      const d = t.distance / t.size;
      t.level = d < NEAR + (t.level === 0 ? SLACK : 0) ? 0 : d < MID + (t.level < 2 ? SLACK : 0) ? 1 : 2;
      if (t.distance < lost && frustum.intersectsSphere(t.sphere)) visible.push(t);
    }
    visible.sort((a, b) => a.distance - b.distance); // front to back, so hidden pixels are skipped
    const counts = [0, 0, 0];
    for (const t of visible) {
      for (const mesh of layers[t.level]) put(mesh, counts[t.level], t);
      counts[t.level]++;
    }
    layers.forEach((meshes, level) => {
      for (const mesh of meshes) {
        mesh.count = counts[level];
        commit(mesh, counts[level]);
      }
    });
    for (const mesh of shadows) {
      mesh.userData.casters = casters;
      commit(mesh, casters);
    }
  }

  /** Moves `position` (x, z) out of the trunks. */
  function resolveCollisions(position, radius) {
    for (const t of items) {
      const dx = position.x - t.x;
      const dz = position.z - t.z;
      const reach = radius + TRUNK_RADIUS * t.size;
      const gap = Math.hypot(dx, dz);
      if (gap >= reach || gap < 1e-6) continue;
      position.x = t.x + (dx / gap) * reach;
      position.z = t.z + (dz / gap) * reach;
    }
  }

  return { ready, update, resolveCollisions, trees: items };
}
