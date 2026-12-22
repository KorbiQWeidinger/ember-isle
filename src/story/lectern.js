// The lectern: crystals of ice that grew out of the snow and carry a slab, with a sill at its lower edge for the book.
// Built in code; its surface is the ice of the wall behind the clearing.
import * as THREE from "three";

const TILT = 0.42; // rad, of the slab
const REST = new THREE.Vector3(0, 1.0, 0); // the middle of the slab's top
const SLAB = { w: 1.1, d: 0.7 };

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Collects flat faces; every one keeps its own hard edges, as broken ice has. */
function builder() {
  const position = [];
  const v = new THREE.Vector3();
  const add = (matrix, ...corners) => {
    for (const c of corners) position.push(...v.copy(c).applyMatrix4(matrix));
  };
  return {
    /** Joins rings of points from bottom to top; caps close the ends. */
    loft(matrix, rings) {
      const n = rings[0].length;
      const centre = (ring) => ring.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(n);
      rings.forEach((ring, r) => {
        const next = rings[r + 1];
        for (let i = 0; i < n && next; i++) {
          const j = (i + 1) % n;
          add(matrix, ring[i], next[i], ring[j], ring[j], next[i], next[j]);
        }
      });
      const [low, high] = [centre(rings[0]), centre(rings.at(-1))];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        add(matrix, low, rings[0][i], rings[0][j]);
        add(matrix, high, rings.at(-1)[j], rings.at(-1)[i]);
      }
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      g.computeVertexNormals();
      return g;
    },
  };
}

/** A crystal standing on y = 0: six uneven sides and a slanted point. */
function shard(ice, rnd, { x, y = 0, z, r, high, leanX = 0, leanZ = 0, turn = rnd() * 6, point = 0.25 }) {
  const corners = Array.from({ length: 6 }, (_, i) => ({ a: ((i + rnd() * 0.45) / 6) * Math.PI * 2, r: r * (0.8 + rnd() * 0.35) }));
  const ring = (at, wide, slant = 0) => corners.map((c) => new THREE.Vector3(-Math.cos(c.a) * c.r * wide, at + Math.cos(c.a) * c.r * slant, Math.sin(c.a) * c.r * wide));
  const place = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(leanX, 0, leanZ)), new THREE.Vector3(1, 1, 1));
  place.multiply(new THREE.Matrix4().makeRotationY(turn));
  const shoulder = high * (1 - point);
  ice.loft(place, [ring(0, 0.82), ring(shoulder * 0.45, 1), ring(shoulder, 0.92, 0.5), ring(high, 0.08)]);
}

function iceMaterial(map) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIce = { value: map };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nvarying vec3 vWay;\nvarying vec3 vOut;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvAt = position;\nvWay = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;\nvOut = mat3(modelMatrix) * normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform sampler2D uIce;
        varying vec3 vAt;
        varying vec3 vWay;
        varying vec3 vOut;
        vec3 iceAt(vec3 p, vec3 w) {
          return texture2D(uIce, p.zy).rgb * w.x + texture2D(uIce, p.xz).rgb * w.y + texture2D(uIce, p.xy).rgb * w.z;
        }`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        vec3 out3 = normalize(vOut);
        vec3 w3 = pow(abs(out3), vec3(4.0));
        w3 /= w3.x + w3.y + w3.z;
        vec3 way = normalize(vWay);
        vec3 inside = refract(way, out3, 0.76);
        // The skin of the ice, and what lies a hand and an arm deep in it.
        vec3 skin = iceAt(vAt * 0.42, w3);
        vec3 deep = iceAt((vAt + inside * 0.10) * 0.55 + 0.31, w3);
        vec3 deeper = iceAt((vAt + inside * 0.30) * 0.35 + 0.67, w3);
        vec3 body = skin * 0.40 + deep * 0.45 + deeper * 0.35;
        // Paler and greener than the picture, like the crown of ice around the crystal.
        float light3 = dot(body, vec3(0.25, 0.6, 0.15));
        body = mix(vec3(light3), body, 0.62) * vec3(0.95, 1.28, 1.2) + light3 * light3 * 0.9;
        diffuseColor.rgb = body;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        float edge = pow(1.0 - max(dot(-way, out3), 0.0), 3.0);
        // Fire behind it shines through where the ice is thin.
        float behind = pow(max(dot(way, normalize(vec3(-0.03, 0.16, -1.0))), 0.0), 3.0);
        totalEmissiveRadiance += body * vec3(0.05, 0.13, 0.19) + vec3(0.16, 0.42, 0.60) * edge * 0.55;
        totalEmissiveRadiance += vec3(1.0, 0.36, 0.09) * behind * (0.10 + 0.5 * edge) * smoothstep(0.35, 0.8, body.g);`,
      );
  };
  return material;
}

/** iceMap: the picture of ice to use. Returns { root, rest } with rest = where the book lies. */
export function createLectern(iceMap) {
  const rnd = random(2612);
  const root = new THREE.Group();
  const ice = builder();
  const none = new THREE.Matrix4();

  // The stem: a bundle of tall crystals that spreads at the top, and small ones around its foot.
  shard(ice, rnd, { x: 0, z: 0, r: 0.15, high: 0.93, point: 0.08 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    shard(ice, rnd, { x: c * 0.13, z: s * 0.11, r: 0.075 + rnd() * 0.045, high: 0.8 - s * 0.2 + rnd() * 0.05, leanX: s * 0.13, leanZ: -c * 0.24, point: 0.12 });
  }
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + rnd() * 0.3;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const d = 0.2 + rnd() * 0.16;
    shard(ice, rnd, { x: c * d, y: -0.06, z: s * d, r: 0.045 + rnd() * 0.05, high: 0.2 + rnd() * 0.36, leanX: s * (0.3 + rnd() * 0.4), leanZ: -c * (0.3 + rnd() * 0.4), point: 0.4 });
  }

  // The slab: a broken plate, flat on top, rough below.
  const flat = new THREE.Matrix4().compose(REST, new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT, 0, 0)), new THREE.Vector3(1, 1, 1));
  const [hw, hd] = [SLAB.w / 2, SLAB.d / 2];
  const outline = [];
  const side = (ax, az, bx, bz, n) => {
    for (let i = 0; i < n; i++) {
      const t = (i + (i ? (rnd() - 0.5) * 0.5 : 0)) / n;
      const bite = 0.94 + rnd() * 0.09;
      outline.push([(ax + (bx - ax) * t) * bite, (az + (bz - az) * t) * bite]);
    }
  };
  side(-hw, -hd * 0.86, -hw * 0.88, hd, 5);
  side(-hw * 0.88, hd, hw * 0.88, hd, 8);
  side(hw * 0.88, hd, hw, -hd * 0.86, 5);
  side(hw, -hd * 0.86, hw * 0.9, -hd, 2);
  side(hw * 0.9, -hd, -hw * 0.9, -hd, 8);
  side(-hw * 0.9, -hd, -hw, -hd * 0.86, 2);
  const ring = (y, wide, rough) => outline.map(([x, z]) => new THREE.Vector3(x * wide * (1 + (rnd() - 0.5) * rough), y - rnd() * rough * 0.12, z * wide * (1 + (rnd() - 0.5) * rough)));
  ice.loft(flat, [ring(-0.15, 0.4, 0.3), ring(-0.1, 0.78, 0.18), ring(-0.05, 0.97, 0.05), ring(-0.014, 1, 0.004), ring(-0.0005, 0.984, 0)]);

  // The sill the book leans on, and crystals that grew up behind it.
  const sill = flat.clone().multiply(none.clone().makeTranslation(-0.44, -0.012, hd * 0.92)).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
  const bar = (at, r) => Array.from({ length: 6 }, (_, i) => new THREE.Vector3(-Math.cos((i / 6) * 6.283 + 0.5) * r * 1.1, at, Math.sin((i / 6) * 6.283 + 0.5) * r * (0.9 + rnd() * 0.2)));
  ice.loft(sill, [bar(0, 0.008), bar(0.05, 0.026), bar(0.3, 0.031), bar(0.55, 0.027), bar(0.82, 0.03), bar(0.88, 0.007)]);
  const crest = new THREE.Vector3();
  for (const [x, r, high] of [[-0.5, 0.045, 0.2], [-0.43, 0.06, 0.31], [-0.35, 0.04, 0.16], [-0.24, 0.032, 0.1], [0.27, 0.03, 0.11], [0.36, 0.045, 0.2], [0.44, 0.065, 0.36], [0.52, 0.04, 0.22]]) {
    crest.set(x, -0.05, -hd * 0.95).applyMatrix4(flat);
    shard(ice, rnd, { x: crest.x, y: crest.y, z: crest.z, r, high, leanX: 0.05 - rnd() * 0.35, leanZ: -x * 0.45 + (rnd() - 0.5) * 0.1, point: 0.35 });
  }

  const map = iceMap.clone();
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  const body = new THREE.Mesh(ice.geometry(), iceMaterial(map));
  body.castShadow = body.receiveShadow = true;
  root.add(body);

  // Snow that drifted against its foot.
  const drift = new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = drift.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const wave = 1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 7);
    p.setXYZ(i, p.getX(i) * 0.62 * wave, p.getY(i) ** 1.6 * 0.09, p.getZ(i) * 0.55 * wave);
  }
  drift.computeVertexNormals();
  const snow = new THREE.Mesh(drift, new THREE.MeshStandardMaterial({ color: 0xa9bfdc, roughness: 0.9 }));
  snow.receiveShadow = true;
  root.add(snow);

  return { root, rest: { position: REST.clone(), tilt: TILT } };
}
