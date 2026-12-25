// The world of the opening: light, sky, ground, woods, wall and houses, and where one can walk.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createSnow } from "../boss/place.js";
import { createGround } from "./ground.js";
import { planGorge } from "./gorge.js";
import { createHouses } from "./kit.js";
import { floorAt, landAt, nextTo, offGround, ROOMS, topAt } from "./levels.js";
import { BASE, CRYSTAL, GATE, HOOKS, KIT, lampAt, OUTDOORS, RIDGE } from "./plan.js";
import { createWoods, outdoors } from "./woods.js";

const { clamp, lerp } = THREE.MathUtils;

const UP = new THREE.Vector3(0, 1, 0);
// Find the actual tiles once per burning house. Roof heights vary across each mesh.
function roofSites(house) {
  const [hx, hz] = house.half;
  const ray = new THREE.Raycaster();
  ray.layers.set(OUT);
  ray.ray.direction.set(0, -1, 0);
  house.mesh.updateWorldMatrix(true, false);
  const sites = [];
  for (let i = 0; i < 20; i++) {
    const side = ((i * 0.618) % 1 - 0.5) * 1.48;
    const depth = ((i * 0.414) % 1 - 0.5) * 1.8;
    ray.ray.origin.copy(house.front(side * hx, depth * hz)).setY(house.y + house.high + 1);
    const hit = ray.intersectObject(house.mesh, false)[0];
    if (!hit || hit.point.y < house.y + house.high * 0.45) continue;
    if (house.chimney && hit.point.distanceTo(house.chimney) < 0.8) continue;
    const ridge = (hit.point.y - house.y) / house.high;
    sites.push({ point: hit.point, height: 0.55 + 3.1 * ridge ** 3, phase: i * 2.4 + house.x });
  }
  return sites;
}
const GROUND = ["cliff-long", "stairs", "bridge", "plaza"]; // one piece of each sheet of the gorge

/** Late golden afternoon, dusk of the feast, the grey morning after. `hour` goes from one to the next. */
const HOURS = [
  { sun: 0xffd3a0, power: 3.1, from: [-14, 13, 10], rim: 0x8fa8ff, rimPower: 0.8, above: 0xbfb6ea, below: 0x6a5240, sky: 1.35, fog: 0xc9a9c4, near: 40, far: 175, room: 0.34, tint: 0xffffff },
  { sun: 0xa9a6f0, power: 1.25, from: [-10, 15, 8], rim: 0x6a7cff, rimPower: 0.9, above: 0x6f6cb8, below: 0x3a3048, sky: 0.95, fog: 0x5a5a92, near: 26, far: 140, room: 0.18, tint: 0x9a94c8 },
  { sun: 0xdfe6f2, power: 1.7, from: [12, 14, 6], rim: 0xb8c4d8, rimPower: 0.5, above: 0xc3cbdc, below: 0x6a6870, sky: 1.4, fog: 0xb4bccb, near: 22, far: 120, room: 0.32, tint: 0xd8dbe6 },
];

const OUT = 1; // layer
const BROAD = { "draw-well": 0.95, stall: 1.1, cart: 0.95, barrel: 0.42, "flower-barrel": 0.42, firewood: 1, crates: 0.8, laundry: 0.9 }; // m around it that nobody walks through
const GOLD = new THREE.Color(0xffbd6b);

export function createPlace(renderer, scene, { kit, flake, textures }) {
  const before = new Set(scene.children);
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
  const hearthTime = { value: 0 };
  // The furniture shares an atlas. Only the stove gets animated emission.
  const stove = kit.hearth[0];
  stove.material = stove.material.clone();
  stove.material.onBeforeCompile = (shader) => {
    shader.uniforms.hearthTime = hearthTime;
    shader.vertexShader = "varying vec3 stovePoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n stovePoint = position;");
    shader.fragmentShader = "varying vec3 stovePoint; uniform float hearthTime;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", /* glsl */ `
        // Move only the bright tips in the original atlas. Convert a small
        // sideways and upward motion in stove space to this triangle's UVs.
        vec2 p = stovePoint.xy;
        float t = hearthTime;
        float rise = t * 9.0 - p.y * 16.0;
        float flicker = sin(rise + 14.0 * p.x) + 0.55 * sin(rise * 1.57 - 21.0 * p.x);
        float tips = smoothstep(0.58, 0.79, p.y) * (1.0 - smoothstep(0.89, 0.98, p.y))
                   * (1.0 - smoothstep(0.16, 0.28, abs(p.x)));
        vec2 dx = dFdx(p), dy = dFdy(p);
        float det = dx.x * dy.y - dx.y * dy.x;
        vec2 shift = tips * vec2(0.022 * flicker, 0.034 * sin(t * 6.7 + p.x * 23.0));
        vec2 uvShift = mat2(dFdx(vMapUv), dFdy(vMapUv)) * mat2(dy.y, -dx.y, -dy.x, dx.x)
                     * shift * sign(det) / max(abs(det), 0.0000001);
        uvShift = clamp(uvShift, vec2(-0.004), vec2(0.004));
        diffuseColor *= texture2D(map, vMapUv + uvShift);
      `)
      .replace("#include <emissivemap_fragment>", /* glsl */ `
        float heat = 1.25 + 0.55 * flicker + 0.2 * sin(t * 11.0) + 0.12 * sin(t * 23.0);
        totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv + uvShift).rgb * heat;
      `);
  };
  const houses = createHouses(scene, kit);
  const woods = createWoods(scene, kit, ground, houses);
  const cover = (material) => outdoors(material, woods.time, ground.snow);
  // What lies out of doors gets snow. One material for each sheet
  for (const material of new Set([...GROUND, "palisade", "stall"].map((piece) => kit[piece][0].material))) cover(material);
  for (const { mesh } of houses.houses) cover(mesh.material);

  const solids = woods.items.filter((item) => item.r).map(({ x, z, r, size, kind }) => ({ x, z, r: r * size, tall: ["maple", "golden", "conifer"].includes(kind) }));
  /** One piece of the kit in many places: [x, y, z, turn, size]. */
  const many = (piece, spots, level = 0) => {
    const { geometry, material } = kit[piece][Math.min(level, kit[piece].length - 1)];
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, y, z, turn = 0, size = 1], i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), Array.isArray(size) ? new THREE.Vector3(...size) : new THREE.Vector3(size, size, size))));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const one = (piece) => {
    const mesh = new THREE.Mesh(kit[piece][0].geometry, kit[piece][0].material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  // The gorge itself. Its pieces lie together where they are used, so that what is out of sight costs nothing
  const measures = Object.fromEntries(Object.entries(kit).map(([piece, [{ geometry }]]) => {
    geometry.computeBoundingBox();
    return [piece, geometry.boundingBox.getSize(new THREE.Vector3())];
  }));
  // The kerb around the plaza is low enough to step over
  const paving = kit.plaza[0].geometry.attributes.position;
  for (let i = 0; i < paving.count; i++) if (paving.getY(i) > 0.05) paving.setY(i, 0.05 + (paving.getY(i) - 0.05) * 0.18);
  for (const [piece, spots] of Object.entries(planGorge(measures))) {
    const parts = new Map();
    for (const spot of spots) {
      const part = `${spot[0] > 0}${spot[2] > 0}`;
      parts.set(part, [...(parts.get(part) ?? []), spot]);
    }
    for (const part of parts.values()) many(piece, part);
  }
  // The gate: two posts, and two pieces of the wall as its leaves
  const side = GATE.half + 0.45;
  for (const s of [-1, 1]) {
    solids.push({ x: GATE.x + s * side, z: GATE.z, r: 0.45, tall: true });
    const post = one("gate-post");
    post.position.set(GATE.x + s * side, 0, GATE.z);
    post.rotation.y = s > 0 ? Math.PI : 0; // their arms reach towards each other
  }
  const leaves = [-1, 1].map((s) => {
    const leaf = new THREE.Group();
    const wood = one("palisade");
    wood.scale.set((GATE.half + 0.05) / 2.05, 0.98, 0.7);
    wood.position.x = -s * (GATE.half / 2);
    leaf.add(wood);
    leaf.position.set(GATE.x + s * GATE.half, 0, GATE.z);
    scene.add(leaf);
    return { leaf, side: s };
  });
  many("base", [[BASE.x, floorAt(BASE.x, BASE.z), BASE.z, 0.6]]);
  const heart = floorAt(CRYSTAL.x, CRYSTAL.z);
  many("crystal-foot", [[CRYSTAL.x, heart, CRYSTAL.z]]);
  solids.push({ x: BASE.x, z: BASE.z, r: 1.6 }, { x: CRYSTAL.x, z: CRYSTAL.z, r: 1.05 });
  const crystal = one("crystal");
  crystal.geometry = crystal.geometry.clone().translate(0, -0.75, 0); // turns and grows around its middle
  crystal.material = crystal.material.clone();
  crystal.castShadow = false;
  crystal.position.set(CRYSTAL.x, heart + 1.95, CRYSTAL.z);
  const glow = new THREE.PointLight(0xff8a3c, 26, 14, 1.8);
  glow.position.copy(crystal.position);
  scene.add(glow);
  for (const [piece, x, z, turn, y = 0] of OUTDOORS) {
    many(piece, [[x, floorAt(x, z) + y, z, THREE.MathUtils.degToRad(turn)]]);
    solids.push({ x, z, r: BROAD[piece] ?? 0.6, tall: measures[piece].y > 1.6 }); // the camera stays out of what is tall
  }

  // ---- Lanterns: a post on every hook, its lamp burning or dark
  const hooks = HOOKS.map((h) => ({ ...h, lamp: lampAt(h), ground: floorAt(h.x, h.z) }));
  many("lantern", hooks.map(({ x, z, lamp, ground }) => [x, ground, z, lamp.turn]));
  for (const { x, z } of HOOKS) solids.push({ x, z, r: 0.32, tall: true });
  const lampLook = kit.lamp[0].material;
  const darkLook = lampLook.clone();
  darkLook.emissiveIntensity = 0;
  darkLook.color.set(0x8a8494);
  const lamps = hooks.filter((h) => !h.empty).map(({ lamp, ground }) => ({ ...lamp, ground, lit: true }));
  const lampSpots = lamps.map(({ x, y, z, turn, ground }) => [x, ground + y, z, turn]);
  // Maja's workshop is full of lanterns nobody has lit
  const shop = houses.find("workshop");
  const unlit = [[2.2, 1.3, 1.36], [3, 1.5, 1.35]].map(([x, z, y], i) => {
    const p = shop.toWorld(x, z);
    return [p.x, y, p.z, i * 1.3, 0.45];
  });
  const burning = many("lamp", lampSpots);
  const dark = many("lamp", lampSpots);
  const wares = many("lamp", unlit);
  dark.material = wares.material = darkLook;
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  function light(i, on) {
    lamps[i].lit = on;
    const { x, y, z, turn, ground } = lamps[i];
    const at = new THREE.Matrix4().makeRotationY(turn).setPosition(x, ground + y, z);
    burning.setMatrixAt(i, on ? at : none);
    dark.setMatrixAt(i, on ? none : at);
    burning.instanceMatrix.needsUpdate = dark.instanceMatrix.needsUpdate = true;
  }
  lamps.forEach((_, i) => light(i, true));
  // The lamp for the empty hook
  const last = one("lamp");
  last.material = lampLook.clone();
  last.visible = false;
  last.userData.home = hooks.find((h) => h.empty).lamp;
  /** warm: Meshy's own fire. cold: the same picture in blue. */
  last.userData.cold = (on) => {
    last.material.emissive.set(on ? new THREE.Color(0.12, 0.75, 7) : 0xffffff);
    last.material.color.set(on ? 0x9fc6ff : 0xffffff);
  };
  // The same lamp small, as she carries it: its ring at the origin, as high as the lantern of the final fight
  last.geometry.computeBoundingBox();
  const { min, max } = last.geometry.boundingBox;
  const small = 0.36 / (max.y - min.y);
  const inHand = new THREE.Mesh(last.geometry, lampLook);
  inHand.scale.setScalar(small);
  inHand.position.y = 0.018 - max.y * small;
  inHand.castShadow = true;
  // Two lights for the fires that are nearest to her; they stay in the scene, because a new light compiles every shader again
  const fireLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0xff7a30, 0, 22, 1.5);
    scene.add(l);
    return l;
  });
  const fires = new Map(); // house -> how strongly it burns, 0 to 1
  let time = 0;
  const flakes = createSnow(flake);
  scene.add(flakes.mesh);

  // Reuse the snow's Meshy frost puff, without its reflective ice material.
  const plumeSize = { inn: 1, forge: 0.9, mill: 0.78, cottage: 0.64 };
  const puffs = 32;
  function plume(color, opacity) {
    const mesh = new THREE.InstancedMesh(flakes.mesh.geometry, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false,
    }), houses.houses.length * puffs);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  const steam = plume(0xded8d2, 0.061);
  const ash = plume(0x191528, 0.16);
  const puff = new THREE.Object3D();

  function drift() {
    steam.count = ash.count = 0;
    for (const house of houses.houses) {
      const burn = fires.get(house) ?? 0;
      if (!burn && (house.charred || !house.chimney)) continue;
      const { chimney, id, x } = house;
      const smoke = burn ? ash : steam;
      const scale = burn ? 3.2 * burn : (plumeSize[id] ?? 0.8);
      for (let i = 0; i < puffs; i++) {
        const age = (time / 5 + Math.abs(x) * 0.37 + i / puffs) % 1;
        const sway = Math.sin(time * 1.5 - age * 8 + x);
        const size = scale * (0.32 + 0.85 * age) * (1 + 0.21 * Math.sin(i * 5))
          * (1 - THREE.MathUtils.smoothstep(age, 0.55, 1));
        if (burn) puff.position.set(x + 0.55 * Math.sin(i * 3.7), house.y + house.high * 0.81, house.z);
        else puff.position.copy(chimney);
        puff.position.y += age * (burn ? 2.1 : 3.45) * scale - 0.1;
        puff.position.x += age * (age * 1.1 + 0.24 * sway);
        puff.position.z += age * (age * 2.4 + 0.28 * sway + 0.21 * Math.sin(i * 4));
        puff.scale.set(size, size * 1.25, size);
        puff.rotation.set(age, time * 0.42 + i, sway * 0.35);
        puff.updateMatrix();
        smoke.setMatrixAt(smoke.count++, puff.matrix);
      }
    }
    if (steam.count) steam.instanceMatrix.needsUpdate = true;
    if (ash.count) ash.instanceMatrix.needsUpdate = true;
  }
  // The ridge above the town
  const crag = (x, z, top, turn) => {
    const foot = landAt(x, z) - 1.5;
    return [x, foot, z, turn, (top - foot) / measures.boulders.y];
  };
  many("boulders", [crag(RIDGE.x, RIDGE.z, RIDGE.y, 0.2), crag(RIDGE.x - 15, RIDGE.z - 3, RIDGE.y - 2, 2.1), crag(RIDGE.x + 15, RIDGE.z + 1, RIDGE.y - 1, 4)]);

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
  /** m beyond the edge of where one can walk. The gate shuts off the road. */
  const outside = (x, z) => {
    if (x > ROOMS) return -1;
    const off = offGround(x, z);
    return place.gate > 0.5 ? off : Math.max(off, 0.5 - Math.abs(z - GATE.z));
  };

  // Everything out of doors is on a layer of its own, which the camera does not see from a room
  const SKY = scene.background.clone();
  const DARK = new THREE.Color(0x0a0706);
  for (const o of scene.children) if (!o.isLight && !houses.drawn.has(o) && o !== wares && !before.has(o)) o.traverse((part) => part.layers.set(OUT));

  const place = {
    ground, woods, houses, sun, crystal, lamps, light, last, inHand, glow,
    gate: 1, // how far it stands open
    ember: 1, // how strongly the crystal burns
    /** Sets a house on fire, or puts it out with k = 0. */
    burn(id, k = 1) {
      fires.set(houses.find(id), k);
    },
    fires,
    // These sources make sound only. They never grant warmth like a fight bowl.
    get crackles() {
      const room = houses.inside;
      if (room) return room.hearth ? [{ x: room.hearth.x, z: room.hearth.z, strength: 0.6, reach: 5 }] : [];
      const coals = houses.find("forge").front(-0.2, -0.3);
      const sources = [{ x: coals.x, z: coals.z, strength: 0.75, reach: 8 }];
      for (const [house, k] of fires) {
        if (k > 0) sources.push({ x: house.x, z: house.z, strength: k, reach: 17 });
      }
      return sources;
    },
    bowls: [], // fires she can warm herself at
    hour: 0,
    golden: 0, // the light of the memory
    snow: 0,
    /** How high the ground is. Everything is reckoned as if it were flat, and only drawn higher. */
    floor: floorAt,
    /** The same beyond the edges, where nobody walks. */
    top: (x, z) => (x > ROOMS ? 0 : topAt(x, z)),
    /** Where to walk now to get to a place that may be up or down some stairs. */
    next: nextTo,
    keepInside(pos, room) {
      for (const s of solids) {
        const [dx, dz] = [pos.x - s.x, pos.z - s.z];
        const d = Math.hypot(dx, dz);
        if (d >= s.r + room || d < 1e-4) continue;
        pos.x = s.x + (dx / d) * (s.r + room);
        pos.z = s.z + (dz / d) * (s.r + room);
      }
      for (const wall of houses.walls) if (Math.hypot(wall.x - pos.x, wall.z - pos.z) < 7) outOfBox(pos, room, wall);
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
      const near = [...solids, ...hooks.map(({ lamp }) => ({ ...lamp, r: 0.3, tall: true }))].filter((s) => s.tall && Math.hypot(s.x - from.x, s.z - from.z) < 8);
      const walls = houses.walls.filter((w) => w.tall && w.house !== through && Math.hypot(w.x - from.x, w.z - from.z) < 10);
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        const [x, y, z] = [lerp(from.x, to.x, k), lerp(from.y, to.y, k), lerp(from.z, to.z, k)];
        const hit = y < topAt(x, z) + 0.15 || near.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 0.15) || walls.some((w) => {
          if (y > w.house.y + w.house.high * 0.8) return false;
          const [dx, dz] = [x - w.x, z - w.z];
          return Math.abs(dx * w.cos - dz * w.sin) < w.hx + 0.2 && Math.abs(dx * w.sin + dz * w.cos) < w.hz + 0.2;
        });
        if (hit) return Math.max(0.1, (i - 1) / steps);
      }
      return 1;
    },
    update(dt, camera, her, pieces = null) {
      time += dt;
      for (const { leaf, side } of leaves) leaf.rotation.y = side * place.gate * 1.75;
      crystal.scale.setScalar(0.55 + 0.45 * place.ember);
      crystal.material.emissiveIntensity = 1.6 * place.ember;
      const room = houses.inside;
      if (room) camera.layers.disable(OUT);
      else {
        camera.layers.enable(OUT);
        drift();
      }
      scene.background.copy(room ? DARK : SKY);
      // In a room the crystal's light is the daylight that comes in at the door
      glow.position.copy(room ? room.toWorld(room.gap, KIT.wide - 0.1, 1.3) : crystal.position);
      glow.color.set(room ? 0xffe2b8 : 0xff8a3c);
      glow.intensity = room ? 9 : 26 * place.ember;
      const near = [...fires].filter(([, k]) => k > 0.02).map(([house, k]) => ({ house, k, d: Math.hypot(house.x - her.x, house.z - her.z) })).sort((a, b) => a.d - b.d);
      fireLights.forEach((l, i) => {
        const f = near[i];
        l.intensity = f ? f.k * (32 + 4 * Math.sin(time * 11 + i) + 3 * Math.sin(time * 23 + i)) : 0;
        if (f) l.position.copy(f.house.front(0, f.house.half[1] + 1.7)).setY(f.house.y + f.house.high * 0.84);
      });
      // In a room the outdoor lights are free. Use one in the stove mouth.
      if (room?.hearth) {
        const { x, y, z } = room.hearth;
        const light = fireLights[0];
        light.position.set(x, y + 0.24, z + 0.5);
        light.intensity = 1.65 + 0.27 * Math.sin(time * 11) + 0.16 * Math.sin(time * 23);
        hearthTime.value = time;
      }
      if (pieces && !room) for (const { house, k } of near.slice(0, 5)) {
        house.roofSites ??= roofSites(house);
        for (const { point, height, phase } of house.roofSites) {
          const pulse = Math.sin(time * (3.4 + Math.cos(phase)) + phase);
          const high = k * height * (0.88 + 0.41 * pulse + 0.09 * Math.sin(time * 12 + phase));
          pieces.put(height > 1.55 ? "flame-tall" : "flame-small", point.x, point.y - 0.23 * high, point.z, high, {
            turn: phase + 0.35 * pulse, lean: 0.14 + 0.08 * Math.sin(time * 3 + phase), wide: 1.08, fixed: true,
          });
        }
      }
      ground.snow.value = place.snow;
      flakes.mesh.visible = place.snow > 0 && !houses.inside;
      flakes.uniforms.snowTime.value = time * 0.6;
      flakes.uniforms.middle.value.set(her.x, floorAt(her.x, her.z), her.z);
      const [a, b, k] = [HOURS[Math.floor(place.hour)], HOURS[Math.min(2, Math.floor(place.hour) + 1)], place.hour % 1];
      const level = floorAt(her.x, her.z);
      const color = (into, name) => into.set(a[name]).lerp(new THREE.Color(b[name]), k);
      const value = (name) => lerp(a[name], b[name], k);
      color(sun.color, "sun");
      sun.intensity = value("power") * (houses.inside ? 0.5 : 1);
      sun.position.set(her.x + lerp(a.from[0], b.from[0], k) * 1.4, level + lerp(a.from[1], b.from[1], k) * 1.4, her.z + lerp(a.from[2], b.from[2], k) * 1.4);
      sun.target.position.set(her.x, level, her.z);
      color(rim.color, "rim");
      rim.intensity = value("rimPower");
      rim.position.set(her.x + 7, level + 7, her.z - 10);
      rim.target.position.set(her.x, level, her.z);
      color(heaven.color, "above");
      color(heaven.groundColor, "below");
      heaven.intensity = value("sky");
      scene.environmentIntensity = value("room");
      if (place.golden) {
        sun.color.lerp(GOLD, place.golden);
        heaven.color.lerp(GOLD, place.golden * 0.8);
        heaven.groundColor.lerp(GOLD, place.golden * 0.5);
        heaven.intensity += place.golden * 0.9;
        sun.intensity += place.golden * 1.4;
      }
      color(scene.fog.color, "fog");
      scene.fog.near = value("near");
      scene.fog.far = value("far");
      color(ring.material.color, "tint");
      ring.position.set(camera.position.x, 0, camera.position.z);
      crystal.rotation.y += dt * 0.5;
      woods.update(dt, camera, her);
      houses.update(her);
    },
  };
  return place;
}
