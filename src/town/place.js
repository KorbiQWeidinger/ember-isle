// The world of the opening: light, sky, ground, woods, wall and houses, and where one can walk.
import { bake } from "../boss/pieces.js";
import { createBackdrop } from "../core/backdrop.js";
import { Color3, Material, Matrix, Mesh, PointLight, Quaternion, Vector3, VertexData } from "../core/babylon.js";
import { createStrewn, strew } from "../core/detail.js";
import { RING, WORLD } from "../core/layers.js";
import { blend, colour, flat, lerp, rad, smoothstep } from "../core/numbers.js";
import { shade, twin, uniform } from "../core/shade.js";
import { createSnow } from "../core/snow.js";
import { createSky } from "../core/still.js";
import { crowd, holder, many, matrixOf, show, sibling } from "../core/space.js";
import { GROUND, VIEW, WALL } from "../core/walk.js";
import { createGate } from "./gate.js";
import { createGround } from "./ground.js";
import { planGorge } from "./gorge.js";
import { createHouses } from "./kit.js";
import { floorAt, nextTo, ROOMS, topAt, walks } from "./levels.js";
import { BASE, CRYSTAL, GATE, HOOKS, KIT, lampAt, OUTDOORS, PAVED, POST } from "./plan.js";
import { createWoods, outdoors } from "./woods.js";

const BUILT = ["cliff-long", "stairs", "bridge", "plaza"]; // one piece of each sheet of the gorge
/** What stops whom. Everything is as solid as it looks; what is not named here can be walked through. */
const SOLID = {
  "cliff-low": WALL | VIEW, "cliff-long": WALL | VIEW, "cliff-tall": WALL | VIEW, palisade: WALL | VIEW, bridge: GROUND | WALL, base: GROUND | WALL,
  boulders: WALL, "stone-wall": WALL, railing: WALL, "crystal-foot": WALL,
};
const LATE = ["herb-rail", "herb-bed", "strange-pots"]; // their pictures come after the start, see furnish()
/** The same in the rooms. */
const LATER = ["curtains", "view", "herb-rail", "strange-pots", "mortar", "bottle", "bread-basket", "training-sword", "desk", "stool", "books", "map", "drawing", "clothes-rack", "stones", "pressed-flowers", "frame", "portrait",
  "pot", "house-stairs", "cot", "healer-shelf", "journal", "breakfast"];
const END = { x: 42, north: -46, south: 54 }; // where the world ends, deep in the woods

/** Late golden afternoon, dusk of the feast, the grey morning after. `hour` goes from one to the next. */
const HOURS = [
  { sun: 0xffc98a, power: 5.2, from: [-14, 13, 10], rim: 0x8fa8ff, rimPower: 0.8, above: 0xb4b4f0, below: 0x6a5240, sky: 1.05, fog: 0xcdb2c8, near: 45, far: 250, room: 0.28, tint: 0xffffff },
  { sun: 0xa9a6f0, power: 1.25, from: [-10, 15, 8], rim: 0x6a7cff, rimPower: 0.9, above: 0x6f6cb8, below: 0x3a3048, sky: 0.95, fog: 0x5a5a92, near: 26, far: 140, room: 0.18, tint: 0x9a94c8 },
  { sun: 0xdfe6f2, power: 1.7, from: [12, 14, 6], rim: 0xb8c4d8, rimPower: 0.5, above: 0xc3cbdc, below: 0x6a6870, sky: 1.4, fog: 0xb4bccb, near: 22, far: 120, room: 0.32, tint: 0xd8dbe6 },
].map((hour) => Object.assign(hour, Object.fromEntries(["sun", "rim", "above", "below", "tint", "fog"].map((name) => [name, colour(hour[name])]))));
for (const hour of HOURS) hour.fog = hour.fog.toGammaSpace(); // the haze alone is told as painters write it

/** The morning of the opening: the sun stands low before the gate. */
const DAWN = { sun: 0xffc387, power: 4.2, from: [3.9, 6.4, 15], rim: 0x9fb0ff, rimPower: 0.9, above: 0xd2c8f6, below: 0x94705e, sky: 1.75, fog: 0xd8c6da, near: 120, far: 1000, room: 0.34, tint: 0xffffff };
for (const name of ["sun", "rim", "above", "below", "tint"]) DAWN[name] = colour(DAWN[name]);
DAWN.fog = colour(DAWN.fog).toGammaSpace();
DAWN.top = colour(0x5495da); // above the painted sunrise it goes on like this

export const OUT = 1; // the layer of everything out of doors, which the camera does not see from a room
const GOLD = colour(0xffbd6b);
const [SKY, DARK] = [colour(0x4d58b0), colour(0x0a0706)];
const CROWN = colour(0xff8a3c); // the crystal's light
const DAY = colour(0xffe2b8);

/** Meshy's flames over the coals of the forge: m to its side, m to its front, m high. */
const FORGE = [[-0.2, -0.3, 0.55], [0.08, -0.22, 0.4], [-0.46, -0.24, 0.42]];
const COALS = 0.8; // m above the ground

/** The fire in the stove: only the tips of the painted flames move and glow. */
function kindle(material, time) {
  return shade(material, "stove", {
    uniforms: { hearthTime: time },
    vertex: { pars: "varying vec3 stovePoint;", end: "stovePoint = position;" },
    fragment: {
      pars: "varying vec3 stovePoint; vec2 stoveShift; float stoveHeat;",
      albedo: /* glsl */ `{
        // Move only the bright tips in the original atlas. Convert a small
        // sideways and upward motion in stove space to this triangle's UVs.
        vec2 p = stovePoint.xy;
        float t = hearthTime;
        float rise = t * 9.0 - p.y * 16.0;
        float flicker = sin(rise + 14.0 * p.x) + 0.55 * sin(rise * 1.57 - 21.0 * p.x);
        float tips = smoothstep(0.58, 0.79, p.y) * (1.0 - smoothstep(0.89, 0.98, p.y)) * (1.0 - smoothstep(0.16, 0.28, abs(p.x)));
        vec2 dx = dFdx(p), dy = dFdy(p);
        float det = dx.x * dy.y - dx.y * dy.x;
        vec2 shift = tips * vec2(0.022 * flicker, 0.034 * sin(t * 6.7 + p.x * 23.0));
        stoveShift = mat2(dFdx(vAlbedoUV), dFdy(vAlbedoUV)) * mat2(dy.y, -dx.y, -dy.x, dx.x) * shift * sign(det) / max(abs(det), 0.0000001);
        stoveShift = clamp(stoveShift, vec2(-0.004), vec2(0.004));
        stoveHeat = 1.25 + 0.55 * flicker + 0.2 * sin(t * 11.0) + 0.12 * sin(t * 23.0);
        surfaceAlbedo = texture2D(albedoSampler, vAlbedoUV + stoveShift).rgb * vAlbedoColor.rgb;
      }`,
      light: "finalEmissive = vEmissiveColor * texture2D(emissiveSampler, vEmissiveUV + stoveShift).rgb * stoveHeat;",
    },
  });
}
/** Water that runs: Meshy's waves rise and fall, and light goes downstream over them. half: x and z of a piece, whose edges dip under the next. */
function flow(material, time, half) {
  return shade(material, "water", {
    uniforms: { wind: time, streamHalf: uniform(half, "vec2") },
    vertex: {
      pars: "varying vec3 vStream;",
      position: /* glsl */ `{
        vec3 at = world3.xyz + mat3(world0.xyz, world1.xyz, world2.xyz) * positionUpdated;
        vec2 edge = abs(position.xz) / streamHalf;
        positionUpdated.y -= 0.3 * smoothstep(0.62, 1.0, max(edge.x, edge.y));
        positionUpdated.y += 0.05 * sin(at.x * 1.7 - at.z * 1.1 - wind * 2.1) + 0.035 * sin(at.x * 0.9 + at.z * 2.3 - wind * 2.9);
        vStream = at;
      }`,
    },
    fragment: {
      pars: "varying vec3 vStream;",
      albedo: /* glsl */ `{
        float a = sin(vStream.z * 2.6 - wind * 3.4 + 1.6 * sin(vStream.x * 1.9 + wind * 0.7));
        float b = sin(vStream.z * 5.1 - vStream.x * 1.3 - wind * 5.2 + 1.2 * sin(vStream.x * 3.7 - wind));
        surfaceAlbedo *= 0.88 + 0.16 * a + 0.1 * b;
      }`,
      rough: "metallicRoughness.g = min(metallicRoughness.g, 0.22);",
    },
  });
}
/** Flat ground as people have laid it, over the slopes. */
function laidGround(scene) {
  const data = new VertexData();
  [data.positions, data.indices] = [[], []];
  for (const points of walks(PAVED)) {
    const first = data.positions.length / 3;
    data.positions.push(...points.flat());
    for (let i = 2; i < points.length; i++) data.indices.push(first, first + i - 1, first + i);
  }
  const mesh = new Mesh("laid ground", scene);
  data.applyToMesh(mesh);
  return mesh;
}

/** kit: from openKit(). flake: a model. solids: see walk.js. */
export async function createPlace({ scene, light: sky, rest }, { kit, flake, textures, solids }) {
  const before = new Set(scene.meshes);
  const { sun, rim, heaven } = sky;

  // ---- The painted mountains go with her, so that they stay as far away as mountains are
  const ring = createBackdrop(scene, textures.sky, { radius: 260, height: 416, bottom: -148 });
  const ground = await createGround(scene, textures, rest);
  const hearthTime = uniform(0);
  // The furniture shares an atlas. Only the stove gets animated emission.
  const [stove] = kit.hearth;
  stove.material = kindle(twin(stove.material, "stove"), hearthTime);
  const [stream] = kit.stream;
  stream.material = twin(stream.material, "stream");

  // ---- What is solid
  solids.model(ground.mesh, undefined, GROUND | VIEW);
  const laid = laidGround(scene);
  solids.model(laid, undefined, GROUND | VIEW);
  laid.dispose();
  const [wide, deep] = [END.x, (END.south - END.north) / 2];
  solids.walls([-1, 1].flatMap((s) => [
    { x: s * (wide + 1), z: END.north + deep, hx: 1, hz: deep, y: -9, high: 60 }, { x: 0, z: END.north + deep + s * (deep + 1), hx: wide, hz: 1, y: -9, high: 60 },
  ]), WALL);

  const houses = await createHouses(sky, kit, solids, rest);
  for (const piece of LATER) houses.hide(piece);
  const strewn = createStrewn();
  const late = [];
  /** One piece of the kit in many places: [x, y, z, turn, size]. */
  const put = (piece, spots, { stops = SOLID[piece] } = {}) => {
    const [pattern] = kit[piece];
    const places = spots.map(([x, y, z, turn, size]) => matrixOf(x, y, z, turn, size));
    if (stops) solids.model(pattern, places, stops);
    const all = strewn.add(strew([{ mesh: pattern, from: 0 }], places, { ...(piece === "stream" && { offs: [] }), ...(LATE.includes(piece) && { most: 0 }) }));
    const { meshes } = all;
    sky.shade(meshes, { throws: false });
    // What throws a shadow is not always in the picture, so shadows have a mesh of their own, which no camera sees
    const caster = many(sibling(pattern), places);
    caster.layerMask = 0;
    sky.shade([caster], { catches: false, stands: true });
    if (LATE.includes(piece)) {
      show(caster, false);
      late.push(() => (show(caster, true), (all.most = Infinity)));
    }
    return meshes;
  };
  const one = (piece) => {
    const mesh = sibling(kit[piece][0]);
    sky.shade([mesh]);
    return mesh;
  };
  const measures = Object.fromEntries(Object.entries(kit).map(([piece, [mesh]]) => {
    const { minimum, maximum } = mesh.getBoundingInfo();
    return [piece, maximum.subtract(minimum)];
  }));
  // The kerb around the plaza is low enough to step over
  const [plaza] = kit.plaza;
  plaza.setVerticesData("position", plaza.getVerticesData("position").map((v, i) => (i % 3 === 1 && v > 0.05 ? 0.05 + (v - 0.05) * 0.18 : v)));
  for (const [piece, spots] of Object.entries(planGorge(measures))) {
    put(piece, spots);
    await rest();
  }
  /** Nothing grows inside a rock. */
  const free = (x, z, y) => solids.below(x, y + 4, z, 3.9, WALL) === null;
  const woods = await createWoods(sky, strewn, kit, ground, houses, free, rest);
  const cover = (material) => outdoors(material, woods.time, ground.snow);
  // What lies out of doors gets snow. One material for each sheet
  for (const material of new Set([...BUILT, "palisade", "stall", "herb-rail"].map((piece) => kit[piece][0].material))) cover(material);
  for (const { mesh } of houses.houses) cover(mesh.material);
  const { x, z } = stream.getBoundingInfo().boundingBox.maximum;
  flow(stream.material, woods.time, { x, y: z });
  await createSky(scene, {
    rest, from: [-37, -3, -37], size: [74, 18, 74], step: [0.6, 0.75],
    height: (x, z) => solids.below(x, 45, z, 60, GROUND | WALL | VIEW),
    leaves(x, z) {
      const tree = woods.items.find((item) => item.r === 0.6 && Math.hypot(item.x - x, item.z - z) < 2 * item.size);
      return tree ? { from: topAt(tree.x, tree.z) + 2.4 * tree.size, much: 0.42 } : null;
    },
  });
  for (const { kind, x, z, turn, r, size } of woods.items) {
    if (kind === "boulders") solids.model(kit.boulders[0], [matrixOf(x, topAt(x, z) - 0.12, z, turn, size)], WALL);
    else if (r) solids.post(x, z, (kind.startsWith("bush") ? 0.45 : 0.32) * size, { y: topAt(x, z) - 1, high: kind.startsWith("bush") ? 2 : 12, stops: kind.startsWith("bush") ? WALL : WALL | VIEW });
  }

  const gate = createGate(scene, sky, kit, solids);
  put("base", [[BASE.x, floorAt(BASE.x, BASE.z), BASE.z, 0.6]]);
  const heart = floorAt(CRYSTAL.x, CRYSTAL.z);
  put("crystal-foot", [[CRYSTAL.x, heart, CRYSTAL.z]]);
  const gem = sibling(kit.crystal[0]);
  gem.material = twin(gem.material, "crystal");
  gem.position.y = -0.75; // turns and grows around its middle
  const crystal = holder("crystal", scene, gem);
  crystal.position.set(CRYSTAL.x, heart + 1.95, CRYSTAL.z);
  const lampOf = (name, range) => Object.assign(new PointLight(name, Vector3.Zero(), scene), { range, intensity: 0 });
  const glow = lampOf("crystal", 14);
  glow.excludedMeshes = [gem]; // it is its own light
  for (const [piece, x, z, turn, y = 0] of OUTDOORS) put(piece, [[x, floorAt(x, z) + y, z, rad(turn)]], { stops: measures[piece].y > 1.6 ? WALL | VIEW : WALL }); // the camera stays out of what is tall
  await rest();

  // ---- Lanterns: a post on every hook, its lamp burning or dark
  const hooks = HOOKS.map((h) => ({ ...h, lamp: lampAt(h), ground: floorAt(h.x, h.z) }));
  put("lantern", hooks.map(({ x, z, lamp, ground }) => [x, ground, z, lamp.turn, POST]));
  for (const { x, z, lamp, ground } of hooks) {
    solids.post(x, z, 0.14, { y: ground - 1, high: 3, stops: WALL });
    solids.post(lamp.x, lamp.z, 0.4, { y: ground + lamp.y - 0.9, high: 1.1, stops: VIEW }); // the camera would look at nothing else
  }
  const lampLook = kit.lamp[0].material;
  const darkLook = twin(lampLook, "dark lamp");
  darkLook.emissiveIntensity = 0;
  darkLook.albedoColor = colour(0x8a8494);
  const lamps = hooks.filter((h) => !h.empty).map(({ lamp, ground }) => ({ ...lamp, ground, lit: true }));
  const [burning, dark] = [crowd(one("lamp"), lamps.length), crowd(one("lamp"), lamps.length)];
  // Maja's workshop is full of lanterns nobody has lit
  const shop = houses.find("workshop");
  const wares = put("lamp", [[2.2, 1.3, 1.36], [3, 1.5, 1.35]].map(([x, z, y], i) => [...shop.toWorld(x, z, y).asArray(), i * 1.3, 0.45]));
  for (const mesh of [dark.mesh, ...wares]) mesh.material = darkLook;
  function hang() {
    for (const { x, y, z, turn, ground, lit } of lamps) (lit ? burning : dark).put(matrixOf(x, ground + y, z, turn, POST));
    burning.flush();
    dark.flush();
  }
  hang();
  await rest();
  // The lamp for the empty hook
  const last = one("lamp");
  last.material = twin(lampLook, "last lamp");
  show(last, false);
  // The same lamp small, as she carries it: its ring at the origin, as high as the lantern of the final fight
  const { minimum, maximum } = last.getBoundingInfo();
  const small = 0.36 / (maximum.y - minimum.y);
  const inHand = one("lamp");
  inHand.scaling.setAll(small);
  inHand.position.y = 0.018 - maximum.y * small;
  // Two lights for the fires that are nearest to her; they stay in the scene, because a new light compiles every shader again
  const fireLights = [0, 1].map(() => Object.assign(lampOf("fire", 22), { diffuse: colour(0xff7a30) }));
  const fires = new Map(); // house -> how strongly it burns, 0 to 1
  const roofs = new Map(); // house -> places on its roof where flames stand
  const coals = houses.find("forge");
  let time = 0;
  const flakes = createSnow(scene, flake);

  /** The actual tiles of a burning house: the height of a roof is different everywhere. */
  function roofOf(house) {
    const [hx, hz] = house.half;
    const sites = [];
    for (let i = 0; i < 20; i++) {
      const point = house.front(((i * 0.618) % 1 - 0.5) * 1.48 * hx, ((i * 0.414) % 1 - 0.5) * 1.8 * hz);
      point.y = solids.below(point.x, house.y + house.high + 1, point.z, house.high * 0.55 + 1, VIEW) ?? -Infinity;
      if (point.y < house.y || (house.chimney && Vector3.Distance(point, house.chimney) < 0.8)) continue;
      const ridge = (point.y - house.y) / house.high;
      sites.push({ point, height: 0.55 + 3.1 * ridge ** 3, phase: i * 2.4 + house.x });
    }
    return sites;
  }

  // Reuse the snow's Meshy frost puff, without its reflective ice material.
  const plumeSize = { inn: 1, forge: 0.9, mill: 0.78, cottage: 0.64 };
  const puffs = 32;
  function plume(hex, alpha) {
    const mesh = bake(scene, flake);
    mesh.material = Object.assign(twin(mesh.material, "smoke"), { unlit: true, albedoColor: colour(hex), emissiveColor: Color3.Black(), alpha, transparencyMode: Material.MATERIAL_ALPHABLEND, disableDepthWrite: true });
    return crowd(mesh, houses.houses.length * puffs);
  }
  const steam = plume(0xded8d2, 0.061);
  const ash = plume(0x191528, 0.16);

  function drift() {
    const [at, size, turned] = [new Vector3(), new Vector3(), new Quaternion()];
    for (const house of houses.houses) {
      const burn = fires.get(house) ?? 0;
      if (!burn && (house.charred || !house.chimney)) continue;
      const { chimney, id, x } = house;
      const scale = burn ? 3.2 * burn : (plumeSize[id] ?? 0.8);
      for (let i = 0; i < puffs; i++) {
        const age = (time / 5 + Math.abs(x) * 0.37 + i / puffs) % 1;
        const sway = Math.sin(time * 1.5 - age * 8 + x);
        const wide = scale * (0.32 + 0.85 * age) * (1 + 0.21 * Math.sin(i * 5)) * (1 - smoothstep(age, 0.55, 1));
        if (burn) at.set(x + 0.55 * Math.sin(i * 3.7), house.y + house.high * 0.81, house.z);
        else at.copyFrom(chimney);
        at.y += age * (burn ? 2.1 : 3.45) * scale - 0.1;
        at.x += age * (age * 1.1 + 0.24 * sway);
        at.z += age * (age * 2.4 + 0.28 * sway + 0.21 * Math.sin(i * 4));
        Quaternion.RotationYawPitchRollToRef(time * 0.42 + i, age, sway * 0.35, turned);
        (burn ? ash : steam).put(Matrix.Compose(size.set(wide, wide * 1.25, wide), turned, at));
      }
    }
    steam.flush();
    ash.flush();
  }

  for (const mesh of scene.meshes) if (!before.has(mesh) && mesh.layerMask && mesh.position.x < ROOMS && !houses.furniture.has(mesh) && !wares.includes(mesh)) mesh.layerMask = OUT;

  const place = {
    ground, woods, strewn, houses, sun, crystal, lamps, inHand, glow, solids,
    furnished: false,
    /** What came late is there now. */
    furnish() {
      place.furnished = true;
      for (const appear of late) appear();
      for (const piece of LATER) houses.hide(piece, false);
      sky.still.again();
    },
    /** The lamp for the empty hook. */
    last: {
      mesh: last,
      home: hooks.find((h) => h.empty).lamp,
      /** Hangs on its hook. */
      hang() {
        const { x, y, z, turn } = this.home;
        last.position.set(x, floorAt(x, z) + y, z);
        last.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), turn);
        last.scaling.setAll(POST);
      },
      /** Meshy's own fire, or the same picture in blue. */
      cold(on) {
        last.material.emissiveColor = on ? new Color3(0.12, 0.75, 7) : lampLook.emissiveColor.clone();
        last.material.albedoColor = colour(on ? 0x9fc6ff : 0xffffff);
      },
    },
    /** Lights a lantern or puts it out. */
    light(i, on) {
      lamps[i].lit = on;
      hang();
    },
    gate: 1, // how far it stands open
    entrance: gate, // see gate.js
    ember: 1, // how strongly the crystal burns
    /** Sets a house on fire, or puts it out with k = 0. */
    burn(id, k = 1) {
      fires.set(houses.find(id), k);
    },
    fires,
    lamp: { x: 0, y: 0, z: 0, strong: 0 }, // a fire behind a window, for a sequence
    // These sources make sound only. They never grant warmth like a fight bowl.
    // Hearth and forge are twice as loud as a bowl: she stands further away, and music would cover them.
    get crackles() {
      const room = houses.inside;
      if (room) return room.hearth ? [{ x: room.hearth.x, z: room.hearth.z, strength: 2, reach: 6 }] : [];
      const { x, z } = coals.front(-0.2, -0.3);
      const sources = [{ x, z, strength: 2, reach: 8 }];
      for (const [house, k] of fires) {
        if (k > 0) sources.push({ x: house.x, z: house.z, strength: k, reach: 17 });
      }
      return sources;
    },
    bowls: [], // fires she can warm herself at
    hour: 0,
    day: 1, // how bright the daylight is that comes in at an open window
    dawn: 0, // the morning of the opening, whatever the hour: 1 until it goes over into the day
    ring, // the painted mountains
    golden: 0, // the light of the memory
    snow: 0,
    /** How high the ground is, stream and slopes included. */
    floor: (x, z) => (x > ROOMS ? 0 : topAt(x, z)),
    top: (x, z) => (x > ROOMS ? 0 : topAt(x, z)),
    /** Where to walk now to get to a place that may be up or down some stairs. */
    next: nextTo,
    /** Somebody who walks here, see walk.js. */
    walker: (r, high, careful) => solids.walker(r, high, careful),
    /** How much of the way from `from` to `to` is free for the camera, 0 to 1. */
    clearView(from, to) {
      const k = solids.free(from, to, VIEW);
      return k === 1 ? 1 : Math.max(0.1, k - 0.25 / Vector3.Distance(from, to));
    },
    update(dt, camera, her, pieces = null) {
      time += dt;
      gate.update(place.gate);
      crystal.scaling.setAll(0.55 + 0.45 * place.ember);
      gem.material.emissiveIntensity = 1.6 * place.ember;
      const room = houses.inside;
      camera.layerMask = (room ? WORLD & ~OUT : WORLD) | RING;
      if (!room) drift();
      scene.clearColor.copyFrom((room ? DARK : ring.isEnabled() ? SKY : DAWN.top).toColor4());
      // In a room the crystal's light is the daylight that comes in at the door or the window
      glow.position.copyFrom(room ? room.day : crystal.position);
      glow.diffuse = glow.specular = room ? DAY : CROWN;
      glow.intensity = room ? (room.sun ? 4 * place.day : 11) : 36 * place.ember;
      const near = [...fires].filter(([, k]) => k > 0.02).map(([house, k]) => ({ house, k, d: flat(house, her) })).sort((a, b) => a.d - b.d);
      fireLights.forEach((l, i) => {
        const f = near[i];
        l.intensity = f ? 2 * f.k * (32 + 4 * Math.sin(time * 11 + i) + 3 * Math.sin(time * 23 + i)) : 0;
        if (f) l.position.copyFrom(f.house.front(0, f.house.half[1] + 1.7, f.house.y + f.house.high * 0.84));
      });
      if (!room && place.lamp.strong && !near.length) {
        fireLights[0].position.copyFrom(place.lamp);
        fireLights[0].intensity = place.lamp.strong * (1 + 0.1 * Math.sin(time * 11) + 0.06 * Math.sin(time * 23));
      }
      // In a room the outdoor lights are free. Use one in the stove mouth.
      if (room?.hearth) {
        const { x, y, z } = room.hearth;
        const light = fireLights[0];
        light.position.set(x, y + 0.24, z + 0.5);
        light.intensity = 1.65 + 0.27 * Math.sin(time * 11) + 0.16 * Math.sin(time * 23);
        hearthTime.value = time;
      }
      if (pieces && !room && flat(coals, her) < 40) FORGE.forEach(([along, out, high], i) => {
        const beat = Math.sin(time * (4.3 + i * 0.9) + i * 2.4) + 0.5 * Math.sin(time * (9.7 - i) + i);
        const { x, z, y } = coals.front(along, out, coals.y + COALS);
        pieces.put("flame-small", x, y, z, high * (1 + 0.22 * beat), { turn: i * 1.9 + 0.3 * beat, lean: 0.07 * beat, wide: 1.1, fixed: true });
      });
      if (pieces && !room) for (const { house, k } of near.slice(0, 5)) {
        if (!roofs.has(house)) roofs.set(house, roofOf(house));
        for (const { point, height, phase } of roofs.get(house)) {
          const pulse = Math.sin(time * (3.4 + Math.cos(phase)) + phase);
          const high = k * height * (0.88 + 0.41 * pulse + 0.09 * Math.sin(time * 12 + phase));
          pieces.put(height > 1.55 ? "flame-tall" : "flame-small", point.x, point.y - 0.23 * high, point.z, high, {
            turn: phase + 0.35 * pulse, lean: 0.14 + 0.08 * Math.sin(time * 3 + phase), wide: 1.08, fixed: true,
          });
        }
      }
      ground.snow.value = place.snow;
      flakes.mesh.isVisible = place.snow > 0 && !room;
      const level = floorAt(her.x, her.z);
      flakes.fall(time * 0.6, { x: her.x, y: level, z: her.z });
      const [a, b, k] = place.dawn ? [DAWN, HOURS[0], 1 - place.dawn] : [HOURS[Math.floor(place.hour)], HOURS[Math.min(2, Math.floor(place.hour) + 1)], place.hour % 1];
      const mix = (into, name) => blend(into, a[name], b[name], k);
      const value = (name) => lerp(a[name], b[name], k);
      const { golden } = place;
      mix(sun.diffuse, "sun");
      sun.intensity = value("power") * (room && !room.sun ? 0.5 : 1) + golden * 1.4;
      sky.follow({ x: her.x, y: level, z: her.z }, room?.sun?.map((v) => v * 1.4) ?? a.from.map((v, i) => lerp(v, b.from[i], k) * 1.4));
      mix(rim.diffuse, "rim");
      rim.intensity = value("rimPower");
      mix(heaven.diffuse, "above");
      mix(heaven.groundColor, "below");
      sky.sky((value("sky") + golden * 0.9) * (room?.sun ? 0.6 + 0.4 * place.day : 1), value("room"));
      if (golden) for (const [into, much] of [[sun.diffuse, 1], [heaven.diffuse, 0.8], [heaven.groundColor, 0.5]]) blend(into, into, GOLD, golden * much);
      mix(scene.fogColor, "fog");
      sky.haze(value("near"), value("far"));
      mix(ring.material.albedoColor, "tint");
      mix(kit.view[0].material.albedoColor, "tint");
      ring.position.x = camera.position.x;
      ring.position.z = camera.position.z;
      crystal.rotation.y += dt * 0.5;
      woods.update(dt);
      strewn.update(camera);
      houses.update(her);
    },
  };
  return place;
}
