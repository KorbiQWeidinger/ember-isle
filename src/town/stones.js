// Paving, kerbs and stepping stones, laid one by one from a few of Meshy's stones.
import * as THREE from "three";
import { GATE, HOUSES, PATH, SQUARE } from "./plan.js";

const { PI, hypot, atan2, round, cos, sin } = Math;
const RING = 1.3; // m, how wide one ring of the square is
const FAR = 24;

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Every stone: { piece, x, y, z, turn, sx, sz }. */
export function planStones(houses) {
  const rnd = random(77);
  const out = [];
  const put = (piece, x, z, turn, more = {}) => out.push({ piece, x, z, turn, y: -0.13, sx: 1, sz: 1, ...more });
  // The square: rings of slabs around the crystal
  for (let ring = 0, r = 1.75; r < SQUARE.r - 0.2; ring++, r += RING) {
    const long = ring % 2 === 1;
    const wide = long ? 1.9 : 1.3;
    const n = round((2 * PI * r) / (wide + 0.05));
    for (let i = 0; i < n; i++) {
      if (r > SQUARE.r - 1.6 && rnd() < 0.12) continue; // a few are missing at the edge
      const a = ((i + ring * 0.37) / n) * 2 * PI;
      put(long ? "slab-long" : rnd() < 0.8 ? "slab-square" : "slab-odd", SQUARE.x + sin(a) * r, SQUARE.z + cos(a) * r, a + (rnd() < 0.5 ? PI : 0), { sx: ((2 * PI * r) / n / wide) * 1.0, sz: long ? 1.02 : 0.98, y: -0.14 + rnd() * 0.025 });
    }
  }
  // Kerbs on both sides of the street, stones along the way through the woods
  for (const side of [-1, 1]) for (let z = SQUARE.z + SQUARE.r + 0.4; z < GATE.z - 1; z += 1.32) {
    if (rnd() < 0.1) continue;
    put("kerb", side * (2.75 + rnd() * 0.12), z, PI / 2 + (rnd() - 0.5) * 0.12, { y: -0.1 - rnd() * 0.04 });
  }
  for (let i = 1; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i - 1];
    const [bx, bz] = PATH[i];
    const long = hypot(bx - ax, bz - az);
    const [dx, dz] = [(bx - ax) / long, (bz - az) / long];
    for (let d = 0; d < long; d += 1.5) for (const side of [-1, 1]) {
      if (rnd() < 0.42) continue;
      const off = side * (1.75 + rnd() * 0.5);
      put(rnd() < 0.6 ? "step-large" : rnd() < 0.6 ? "step-small" : "slab-odd", ax + dx * d - dz * off, az + dz * d + dx * off, rnd() * 2 * PI, { y: -0.09 - rnd() * 0.05, sx: 0.8 + rnd() * 0.3, sz: 0.8 + rnd() * 0.3 });
    }
  }
  // Down the middle of the street, and from every door to it
  for (let z = SQUARE.z + SQUARE.r + 0.8; z < GATE.z + 3; z += 1.25) if (rnd() < 0.75) put(rnd() < 0.6 ? "slab-odd" : "slab-square", (rnd() - 0.5) * 2.6, z, rnd() * 2 * PI, { y: -0.15 });
  for (const house of houses) {
    if (!house.step) continue;
    const a = house.turn;
    put("slab-long", house.door.x + sin(a) * 0.75, house.door.z + cos(a) * 0.75, a, { y: -0.08 });
    const to = Math.abs(house.x) > 18 ? [Math.sign(house.x) * 8, house.z - 3] : [house.x * 0.3, house.z < -10 ? -10 : house.z];
    const long = hypot(to[0] - house.step.x, to[1] - house.step.z);
    const way = atan2(to[0] - house.step.x, to[1] - house.step.z);
    for (let d = 0; d < long; d += 1.15) {
      const [x, z] = [house.step.x + sin(way) * d, house.step.z + cos(way) * d];
      if (hypot(x - SQUARE.x, z - SQUARE.z) < SQUARE.r + 0.6 || Math.abs(x) < 2.6) break;
      put(rnd() < 0.6 ? "step-large" : "step-small", x + (rnd() - 0.5) * 0.35, z + (rnd() - 0.5) * 0.35, rnd() * 2 * PI, { y: -0.12 });
    }
  }
  for (let i = 0; i < 90; i++) {
    const [ax, az, r] = PATH[1 + Math.floor(rnd() * (PATH.length - 2))];
    put("pebbles", ax + (rnd() - 0.5) * r * 1.6, az + (rnd() - 0.5) * 9, rnd() * 2 * PI, { y: -0.05, sx: 0.6 + rnd() * 0.6 });
  }
  return out;
}

export function createStones(scene, kit, houses, snow) {
  const lists = new Map();
  for (const stone of planStones(houses)) lists.set(stone.piece, [...(lists.get(stone.piece) ?? []), stone]);
  const sets = [];
  for (const [piece, list] of lists) {
    snow(kit[piece][0].material);
    const meshes = kit[piece].map(({ geometry, material }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
    const spots = list.map((s) => ({ ...s, matrix: new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.turn), new THREE.Vector3(s.sx, 1, s.sz)) }));
    sets.push({ meshes, spots });
  }
  const view = new THREE.Vector3();
  let wait = 0;
  return {
    update(dt, camera) {
      wait -= dt;
      if (wait > 0) return;
      wait = 0.2;
      camera.getWorldDirection(view);
      for (const { meshes, spots } of sets) {
        const n = meshes.map(() => 0);
        for (const { x, z, matrix } of spots) {
          const [dx, dz] = [x - camera.position.x, z - camera.position.z];
          const far = hypot(dx, dz);
          if (far > 70 || (far > 9 && dx * view.x + dz * view.z < far * 0.25)) continue;
          const level = far < FAR ? 0 : meshes.length - 1;
          meshes[level].setMatrixAt(n[level]++, matrix);
        }
        meshes.forEach((mesh, i) => {
          mesh.count = n[i];
          mesh.visible = n[i] > 0;
          mesh.instanceMatrix.needsUpdate = true;
        });
      }
    },
  };
}
