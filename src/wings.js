// The end of chapter one: a great shadow sweeps over her, and something with wings flies off into the distance.
// Never seen close or for long. Built here from a few curves, because all one sees is its outline.
import * as THREE from "three";
import { SUN } from "./sky.js";

const SPEED = 19; // m/s
const HEIGHT = 17; // m above the ground as it passes over her
const BEHIND = 62; // m behind her where it starts, out of sight
const GONE = 135; // m ahead of her where the haze has swallowed it
const HAZE = new THREE.Color("#b79a8c");
const DARK = new THREE.Color("#14161d");

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// Nose along +z, wings along x. Metres.
const SPINE = [
  [-10.5, 0.5, 0.04], [-8, 0.15, 0.16], [-5.5, 0, 0.32], [-3, 0, 0.62], [-1, 0, 1.0], [1, 0.05, 1.18], [2.6, 0.2, 0.92],
  [4, 0.6, 0.55], [5.4, 0.95, 0.42], [6.6, 1.0, 0.4], [7.2, 0.98, 0.52], [7.9, 0.86, 0.36], [8.9, 0.7, 0.14],
];
const SHOULDER = v(0.7, 0.55, 2.3);
const ELBOW = v(4.2, 0.9, 1.5);
const WRIST = v(7.4, 1.0, 3.6);
const TIPS = [v(14.2, 0.5, 0.6), v(12.2, 0.2, -3.0), v(8.6, 0, -5.0), v(5.0, 0, -5.2)];
const FLANK = v(0.7, 0.1, -2.8);

function build() {
  const points = [];
  const faces = [];
  const add = (p) => points.push(p.x, p.y, p.z) / 3 - 1;
  const quad = (a, b, c, d) => faces.push(a, b, c, a, c, d);

  // A tube through points with a radius at each.
  function tube(path, radii, sides = 6) {
    const rings = path.map((p, i) => {
      const along = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize();
      const side = v(0, 1, 0).cross(along);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const up = along.clone().cross(side);
      return Array.from({ length: sides }, (_, k) => {
        const t = (k / sides) * Math.PI * 2;
        return add(p.clone().addScaledVector(side, Math.cos(t) * radii[i]).addScaledVector(up, Math.sin(t) * radii[i]));
      });
    });
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) quad(rings[i - 1][k], rings[i - 1][(k + 1) % sides], rings[i][(k + 1) % sides], rings[i][k]);
  }
  // Skin over a square patch: at(u, w), both 0 to 1.
  function skin(at, nu, nw) {
    const grid = Array.from({ length: nw + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => add(at(i / nu, j / nw))));
    for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
  }

  tube(SPINE.map(([z, y]) => v(0, y, z)), SPINE.map((s) => s[2]), 9);
  skin((u, w) => v(lerp(-0.9, 0.9, u) * Math.sin(Math.PI * Math.min(1, w * 1.05)) , 0.55 - 0.1 * w, -9.4 - w * 2.6), 2, 4); // blade of the tail
  for (const s of [-1, 1]) {
    const m = (p) => v(p.x * s, p.y, p.z);
    tube([v(0.25, 1.35, 7.0), v(0.55, 1.75, 6.1), v(0.7, 1.9, 5.0)].map(m), [0.14, 0.1, 0.02], 5); // horns
    tube([v(0.6, -0.4, -1.6), v(0.95, -0.9, -2.7), v(0.75, -0.75, -4.3)].map(m), [0.45, 0.28, 0.08], 5); // legs, drawn up
    tube([SHOULDER, ELBOW, WRIST].map(m), [0.4, 0.28, 0.2]);
    for (const tip of TIPS) tube([WRIST, WRIST.clone().lerp(tip, 0.5).add(v(0, 0.25, 0.35)), tip].map(m), [0.15, 0.1, 0.02], 5);
    tube([WRIST, WRIST.clone().add(v(0.3, 0.1, 1.1))].map(m), [0.14, 0.01], 4); // thumb
    // Between the fingers the skin hangs back in arcs.
    for (let i = 0; i + 1 < TIPS.length; i++) {
      skin((u, w) => m(WRIST.clone().lerp(TIPS[i].clone().lerp(TIPS[i + 1], u), w * (1 - 0.2 * Math.sin(Math.PI * u)))), 6, 4);
    }
    skin((u, w) => {
      const front = u < 0.5 ? WRIST.clone().lerp(ELBOW, u * 2) : ELBOW.clone().lerp(SHOULDER, u * 2 - 1);
      const back = TIPS[3].clone().lerp(FLANK, u);
      return m(front.lerp(back, w * (1 - 0.24 * Math.sin(Math.PI * u))));
    }, 8, 4);
    skin((u, w) => m(SHOULDER.clone().lerp(WRIST, u).lerp(u < 0.5 ? SHOULDER.clone().lerp(ELBOW, u * 2) : ELBOW.clone().lerp(WRIST, u * 2 - 1), w)), 6, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(faces);
  return geometry;
}

export function createWings(scene) {
  const geometry = build();
  const rest = geometry.attributes.position.array.slice();
  const material = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.8, side: THREE.DoubleSide, flatShading: true, transparent: true, fog: false });
  const body = new THREE.Mesh(geometry, material);
  body.castShadow = true;
  body.frustumCulled = false;
  body.visible = false;
  body.rotation.order = "YXZ";
  scene.add(body);

  const from = new THREE.Vector3();
  const before = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const right = new THREE.Vector3();
  let way = Infinity; // m along its path; 0 = its shadow is on her
  let beat = 0;

  // Each wing bends more towards its tip, which lags behind.
  const STEPS = 15;
  const bendX = new Float32Array(STEPS + 1);
  const bendY = new Float32Array(STEPS + 1);
  function flap(phase, power) {
    for (let i = 1; i <= STEPS; i++) {
      const angle = 0.1 + power * (0.62 * Math.sin(phase - i * 0.13) + 0.1);
      bendX[i] = bendX[i - 1] + Math.cos(angle);
      bendY[i] = bendY[i - 1] + Math.sin(angle);
    }
    const p = geometry.attributes.position;
    for (let i = 0; i < rest.length; i += 3) {
      const span = Math.abs(rest[i]) - 1.2;
      if (span <= 0) continue;
      const k = Math.min(STEPS - 1, Math.floor(span));
      const f = span - k;
      p.array[i] = Math.sign(rest[i]) * (1.2 + lerp(bendX[k], bendX[k + 1], f));
      p.array[i + 1] = rest[i + 1] + lerp(bendY[k], bendY[k + 1], f);
    }
    p.needsUpdate = true;
  }

  // Its shadow runs along a straight line over her; it flies where the sun has to have it for that.
  // Once past, it climbs and swings into the middle of her view.
  function place(target, s) {
    const past = smoothstep(s, 0, 75);
    target.copy(from).addScaledVector(ahead, s).addScaledVector(right, 9 * past * past);
    const aside = HEIGHT / SUN.y * (1 - past);
    target.x += SUN.x * aside;
    target.z += SUN.z * aside;
    target.y = HEIGHT + 0.36 * Math.max(0, s - 24);
    return target;
  }

  return {
    /** Sends it over her, away in the direction of `heading` (0 = +z). */
    fly(player, heading) {
      from.set(player.x, 0, player.z);
      ahead.set(Math.sin(heading), 0, Math.cos(heading));
      right.set(-ahead.z, 0, ahead.x);
      way = -BEHIND;
      body.visible = true;
    },
    /** m along its path, 0 as its shadow meets her; Infinity while it is not there. */
    get way() {
      return way;
    },
    update(dt) {
      if (!body.visible) return;
      way += SPEED * dt;
      if (way > GONE) {
        body.visible = false;
        way = Infinity;
        return;
      }
      // Glides over her, then beats its wings to climb.
      const power = lerp(0.3, 1, smoothstep(way, 5, 30));
      beat += dt * lerp(2.2, 4.4, power);
      flap(beat, power);
      place(before, way - 2);
      place(body.position, way);
      body.position.y -= 0.7 * power * Math.sin(beat - 0.3);
      const dx = body.position.x - before.x;
      const dz = body.position.z - before.z;
      body.rotation.set(-0.16 * smoothstep(way, 15, 40), Math.atan2(dx, dz), 0.22 * Math.sin(clamp(way / 75, 0, 1) * Math.PI));
      const far = smoothstep(way, 25, GONE);
      material.color.copy(DARK).lerp(HAZE, far * 0.75);
      material.emissive.copy(HAZE).multiplyScalar(far * 0.45);
      material.opacity = 1 - smoothstep(way, GONE - 35, GONE);
    },
  };
}
