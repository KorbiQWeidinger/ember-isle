// The world of the opening: light, sky, ground, woods, wall and houses, and where one can walk.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createSnow } from "../boss/place.js";
import { createGround } from "./ground.js";
import { createHouses } from "./kit.js";
import { KIT, BASE, CRYSTAL, GATE, HOOKS, RIDGE, TOWN } from "./plan.js";
import { createWoods, offPath, offTown } from "./woods.js";

const { clamp, lerp } = THREE.MathUtils;

const FLAMES = 16; // on each burning roof

/** Late golden afternoon, dusk of the feast, the grey morning after. `hour` goes from one to the next. */
const HOURS = [
  { sun: 0xffd3a0, power: 3.1, from: [-14, 13, 10], rim: 0x8fa8ff, rimPower: 0.8, above: 0xbfb6ea, below: 0x6a5240, sky: 1.35, fog: 0xc9a9c4, near: 40, far: 175, room: 0.34, tint: 0xffffff },
  { sun: 0xa9a6f0, power: 1.25, from: [-10, 15, 8], rim: 0x6a7cff, rimPower: 0.9, above: 0x6f6cb8, below: 0x3a3048, sky: 0.95, fog: 0x5a5a92, near: 26, far: 140, room: 0.18, tint: 0x9a94c8 },
  { sun: 0xdfe6f2, power: 1.7, from: [12, 14, 6], rim: 0xb8c4d8, rimPower: 0.5, above: 0xc3cbdc, below: 0x6a6870, sky: 1.4, fog: 0xb4bccb, near: 22, far: 120, room: 0.32, tint: 0xd8dbe6 },
];

export function createPlace(renderer, scene, { kit, models, textures }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.fog = new THREE.Fog(0xffffff, 40, 170);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xffffff, 1);
  const heaven = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(sun, sun.target, rim, rim.target, heaven);

  // ---- The painted mountains go with her, so that they stay as far away as mountains are
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(260, 260, 416, 64, 1, true).translate(0, 60, 0),
    new THREE.MeshBasicMaterial({ map: textures.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
  );
  textures.sky.wrapS = THREE.RepeatWrapping;
  textures.sky.repeat.set(2, 1);
  ring.renderOrder = -10;
  ring.frustumCulled = false;
  scene.add(ring);
  scene.background = new THREE.Color(0x4d58b0);

  const ground = createGround(scene, textures);
  const woods = createWoods(scene, models, ground);
  const houses = createHouses(scene, kit);

  // ---- Stand-ins for the pieces that are still to come: wall, gate, crystal, stone base, hooks, ridge
  const solids = woods.items.filter((item) => item.r).map(({ x, z, r, size, kind }) => ({ x, z, r: r * size, tall: /^(oak|pine)/.test(kind) }));
  const plain = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 1, ...more });
  const wood = plain(0x5b4030);
  const stone = plain(0x6f6b78);
  const many = (geometry, material, spots) => {
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, y, z, turn = 0], i) => mesh.setMatrixAt(i, m.makeRotationY(turn).setPosition(x, y, z)));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const posts = [];
  for (let a = 0; a < Math.PI * 2; a += 0.0045) {
    // Along the edge of the town, post by post
    const dir = [Math.sin(a), Math.cos(a)];
    let d = 60;
    for (let i = 0; i < 30; i++) d -= offTown(TOWN.x + dir[0] * d, TOWN.z + dir[1] * d) * 0.7;
    const p = [TOWN.x + dir[0] * d, TOWN.z + dir[1] * d];
    const before = posts.at(-1);
    if (before && Math.hypot(before[0] - p[0], before[2] - p[1]) < 0.42) continue;
    if (p[1] > 20 && Math.abs(p[0] - GATE.x) < GATE.half + 0.5) continue;
    posts.push([p[0], Math.sin(posts.length * 7.3) * 0.12, p[1], posts.length]);
  }
  many(new THREE.CylinderGeometry(0.19, 0.23, 3.4, 7).translate(0, 1.7, 0), wood, posts);
  const gateZ = TOWN.z + TOWN.halfZ;
  for (const side of [-1, 1]) solids.push({ x: GATE.x + side * (GATE.half + 0.45), z: gateZ, r: 0.45, tall: true });
  many(new THREE.BoxGeometry(0.8, 4.6, 0.8).translate(0, 2.3, 0), wood, [-1, 1].map((s) => [GATE.x + s * (GATE.half + 0.45), 0, gateZ]));
  many(new THREE.BoxGeometry(6.4, 0.5, 0.9), wood, [[GATE.x, 4.6, gateZ]]);
  many(new THREE.CylinderGeometry(1.35, 1.6, 0.55, 8).translate(0, 0.275, 0), stone, [[BASE.x, 0, BASE.z]]);
  solids.push({ x: BASE.x, z: BASE.z, r: 1.55 }, { x: CRYSTAL.x, z: CRYSTAL.z, r: 1 });
  many(new THREE.CylinderGeometry(0.8, 1.05, 0.7, 8).translate(0, 0.35, 0), stone, [[CRYSTAL.x, 0, CRYSTAL.z]]);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55).scale(1, 1.7, 1), plain(0xff8a30, { emissive: 0xff6a18, emissiveIntensity: 1.6, roughness: 0.3 }));
  crystal.position.set(CRYSTAL.x, 2, CRYSTAL.z);
  scene.add(crystal);
  const glow = new THREE.PointLight(0xff8a3c, 26, 14, 1.8);
  glow.position.copy(crystal.position);
  scene.add(glow);
  many(new THREE.CylinderGeometry(0.05, 0.08, 2.6, 6).translate(0, 1.3, 0), wood, HOOKS.map(({ x, z }) => [x, 0, z]));
  for (const { x, z } of HOOKS) solids.push({ x, z, r: 0.12 });
  const lampShape = new THREE.BoxGeometry(0.26, 0.36, 0.26);
  const lamps = HOOKS.filter((h) => !h.empty).map(({ x, z }) => ({ x, z, lit: true }));
  const lampSpots = lamps.map(({ x, z }) => [x, 2.45, z]);
  const burning = many(lampShape, plain(0xffd9a0, { emissive: 0xffa040, emissiveIntensity: 1.5 }), lampSpots);
  const dark = many(lampShape, plain(0x4a4038), lampSpots);
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  function light(i, on) {
    lamps[i].lit = on;
    const at = new THREE.Matrix4().setPosition(...lampSpots[i]);
    burning.setMatrixAt(i, on ? at : none);
    dark.setMatrixAt(i, on ? none : at);
    burning.instanceMatrix.needsUpdate = dark.instanceMatrix.needsUpdate = true;
  }
  lamps.forEach((_, i) => light(i, true));
  // The lantern for the empty hook, at first in her hands
  const last = new THREE.Mesh(lampShape, plain(0xffd9a0, { emissive: 0xffa040, emissiveIntensity: 1.5 }));
  last.visible = false;
  scene.add(last);
  // The gate has two leaves
  const leaves = [-1, 1].map((side) => {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(GATE.half + 0.05, 3.7, 0.16).translate(-side * (GATE.half / 2), 1.85, 0), wood);
    leaf.position.set(GATE.x + side * GATE.half, 0, gateZ);
    leaf.castShadow = leaf.receiveShadow = true;
    scene.add(leaf);
    return { leaf, side };
  });
  // Two lights for the fires that are nearest to her; they stay in the scene, because a new light compiles every shader again
  const fireLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0xff7a30, 0, 22, 1.5);
    scene.add(l);
    return l;
  });
  const fires = new Map(); // house -> how strongly it burns, 0 to 1
  let time = 0;
  const flakes = createSnow();
  scene.add(flakes.points);
  many(new THREE.DodecahedronGeometry(7, 1).scale(2.4, 1, 0.8), stone, [[RIDGE.x, 3, RIDGE.z], [RIDGE.x - 22, 1, RIDGE.z - 3], [RIDGE.x + 20, 0, RIDGE.z + 2]]);

  // ---- Walking
  function outOfBox(pos, room, box) {
    const [dx, dz] = [pos.x - box.x, pos.z - box.z];
    const x = dx * box.cos - dz * box.sin;
    const z = dx * box.sin + dz * box.cos;
    const [nx, nz] = [clamp(x, -box.hx, box.hx), clamp(z, -box.hz, box.hz)];
    let [ox, oz] = [x - nx, z - nz];
    const d = Math.hypot(ox, oz);
    if (d >= room) return;
    let [tx, tz] = [nx, nz];
    if (d > 1e-5) {
      tx += (ox / d) * room;
      tz += (oz / d) * room;
    } else if (box.hx - Math.abs(x) < box.hz - Math.abs(z)) tx = Math.sign(x || 1) * (box.hx + room);
    else tz = Math.sign(z || 1) * (box.hz + room);
    pos.x = box.x + tx * box.cos + tz * box.sin;
    pos.z = box.z - tx * box.sin + tz * box.cos;
  }
  const outside = (x, z) => {
    const town = offTown(x, z) + 0.35;
    const path = offPath(x, z);
    // The wall can only be passed at the gate.
    const way = place.gate > 0.5 && Math.abs(x - GATE.x) < GATE.half && z > 24 && z < 40 ? Math.abs(x - GATE.x) - GATE.half : 1;
    const beyond = town > 0 && town < 1.2 ? 1 : path;
    return Math.min(town, beyond, way);
  };

  const place = {
    ground, woods, houses, sun, crystal, lamps, light, last, glow,
    gate: 1, // how far it stands open
    ember: 1, // how strongly the crystal burns
    /** Sets a house on fire, or puts it out with k = 0. */
    burn(id, k = 1) {
      fires.set(houses.find(id), k);
    },
    fires,
    bowls: [], // fires she can warm herself at
    hour: 0,
    snow: 0,
    keepInside(pos, room) {
      for (const s of solids) {
        const [dx, dz] = [pos.x - s.x, pos.z - s.z];
        const d = Math.hypot(dx, dz);
        if (d >= s.r + room || d < 1e-4) continue;
        pos.x = s.x + (dx / d) * (s.r + room);
        pos.z = s.z + (dz / d) * (s.r + room);
      }
      for (const wall of houses.walls) if (Math.abs(wall.x - pos.x) < 3 && Math.abs(wall.z - pos.z) < 3) outOfBox(pos, room, wall);
      // Back over the edge the way it slopes
      for (let i = 0; i < 6; i++) {
        const out = outside(pos.x, pos.z) + room * 0.6;
        if (out <= 0) break;
        const e = 0.05;
        const gx = outside(pos.x + e, pos.z) - outside(pos.x - e, pos.z);
        const gz = outside(pos.x, pos.z + e) - outside(pos.x, pos.z - e);
        const g = Math.hypot(gx, gz) || 1;
        pos.x -= (gx / g) * out;
        pos.z -= (gz / g) * out;
      }
    },
    /** How much of the way from `from` to `to` is free for the camera, 0 to 1. Walls of `through` do not count. */
    clearView(from, to, through = null) {
      const steps = 20;
      const near = solids.filter((s) => s.tall && Math.hypot(s.x - from.x, s.z - from.z) < 8);
      const walls = houses.walls.filter((w) => w.tall && w.house !== through && Math.hypot(w.x - from.x, w.z - from.z) < 10);
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        const [x, y, z] = [lerp(from.x, to.x, k), lerp(from.y, to.y, k), lerp(from.z, to.z, k)];
        const hit = near.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 0.15) || (y < 5 && walls.some((w) => {
          const [dx, dz] = [x - w.x, z - w.z];
          return Math.abs(dx * w.cos - dz * w.sin) < w.hx + 0.2 && Math.abs(dx * w.sin + dz * w.cos) < w.hz + 0.2;
        }));
        if (hit) return Math.max(0.1, (i - 1) / steps);
      }
      return 1;
    },
    update(dt, camera, her, walkers, pieces = null) {
      time += dt;
      for (const { leaf, side } of leaves) leaf.rotation.y = side * place.gate * 1.8;
      crystal.scale.setScalar(0.55 + 0.45 * place.ember);
      crystal.material.emissiveIntensity = 1.6 * place.ember;
      glow.intensity = 26 * place.ember;
      const near = [...fires].filter(([, k]) => k > 0.02).map(([house, k]) => ({ house, k, d: Math.hypot(house.x - her.x, house.z - her.z) })).sort((a, b) => a.d - b.d);
      fireLights.forEach((l, i) => {
        const f = near[i];
        l.intensity = f ? f.k * (75 + 10 * Math.sin(time * 11 + i) + 9 * Math.sin(time * 23 + i)) : 0;
        if (f) l.position.set(lerp(f.house.x, her.x, 0.3), 4.5, lerp(f.house.z, her.z, 0.3));
      });
      if (pieces) for (const { house, k } of near.slice(0, 5)) {
        // On both sides of the roof, from the ridge down
        const { half, floors = 1 } = house.bodies[0];
        for (let i = 0; i < FLAMES; i++) {
          const s = ((i * 0.618) % 1) * 2 - 1;
          const down = ((i * 0.38) % 1) * 0.85 * (i % 2 ? 1 : -1);
          const p = house.toWorld(s * half, down * KIT.wide, floors * KIT.high + KIT.rise * (1 - Math.abs(down)) - 0.15);
          const high = 2.2 + 1.1 * Math.sin(i * 5.1) + 0.35 * Math.sin(time * 5 + i * 1.7);
          pieces.put("flame-tall", p.x, p.y, p.z, k * high, { turn: time * 0.7 + i, wide: 1.15 });
        }
      }
      ground.snow.value = place.snow;
      flakes.points.visible = place.snow > 0 && !houses.inside;
      flakes.uniforms.snowTime.value = time * 0.6;
      flakes.uniforms.middle.value.copy(her);
      flakes.uniforms.high.value = innerHeight * Math.min(devicePixelRatio, 2);
      const [a, b, k] = [HOURS[Math.floor(place.hour)], HOURS[Math.min(2, Math.floor(place.hour) + 1)], place.hour % 1];
      const color = (into, name) => into.set(a[name]).lerp(new THREE.Color(b[name]), k);
      const value = (name) => lerp(a[name], b[name], k);
      color(sun.color, "sun");
      sun.intensity = value("power") * (houses.inside ? 0.5 : 1);
      sun.position.set(her.x + lerp(a.from[0], b.from[0], k) * 1.4, lerp(a.from[1], b.from[1], k) * 1.4, her.z + lerp(a.from[2], b.from[2], k) * 1.4);
      sun.target.position.set(her.x, 0, her.z);
      color(rim.color, "rim");
      rim.intensity = value("rimPower");
      rim.position.set(her.x + 7, 7, her.z - 10);
      rim.target.position.copy(her);
      color(heaven.color, "above");
      color(heaven.groundColor, "below");
      heaven.intensity = value("sky");
      scene.environmentIntensity = value("room");
      color(scene.fog.color, "fog");
      scene.fog.near = value("near");
      scene.fog.far = value("far");
      color(ring.material.color, "tint");
      ring.position.set(camera.position.x, 0, camera.position.z);
      crystal.rotation.y += dt * 0.5;
      woods.update(dt, camera, her);
      houses.update(dt, her, walkers);
    },
  };
  return place;
}
