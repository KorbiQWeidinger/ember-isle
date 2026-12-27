// The stage of the opening (SC001.js): the valley as one sees it from the air, the Dawnwing, the bellkeeper, the two at the gate and the
// small birds. All of it is there only while the opening plays, and gone before the game begins.
import { createActor } from "../boss/actor.js";
import { bake } from "../boss/pieces.js";
import { createBackdrop } from "../core/backdrop.js";
import { Color3, Matrix, Mesh, Quaternion, Vector3, VertexData } from "../core/babylon.js";
import { curve } from "../core/cinema.js";
import { createDawnwing, STANDS, sway } from "../core/dawnwing.js";
import { strew } from "../core/detail.js";
import { lerp, rad, smoothstep, wrap } from "../core/numbers.js";
import { createLook, createReach, LEGS } from "../core/reach.js";
import { shade, uniform } from "../core/shade.js";
import { crowd, find, inWorld, matrixOf, sibling, turnRound, whereIs } from "../core/space.js";
import { CLOUDS, createClouds } from "../sky/clouds.js";
import { REGIONS } from "../sky/regions.js";
import { createTitle } from "../sky/title.js";
import { BARRED, LAID } from "./gate.js";
import { landAt, offGround, offStream } from "./levels.js";
import { GATE, TOWER } from "./plan.js";

const SET = "dawn"; // of pictures, see stock.js
const EDGE = 149; // m, how far the ground of the town reaches
const LAND = 900; // m, how far this one does
const PEAKS = [["peak-c", -300, -430, 300, 0.4], ["peak-a", 60, -560, 380, 2.8], ["peak-b", 330, -400, 280, 1.2], ["peak-d", -560, -120, 330, 4], ["peak-a", 590, -60, 330, 5.2], ["peak-d", -180, -700, 420, 1.9], ["peak-b", -520, 330, 260, 3.3], ["peak-c", 480, 420, 250, 2.2]];
const SUN = new Vector3(0.24, 0.34, 0.92).normalize(); // to where it stands in the painted sky
export const LIGHT = "#fff0d8"; // the sun one walks into at the end
const NODDING = 0.013; // m the corners of his mouth go up

/** What the opening loads: from public/town/ and public/sky/. */
export async function loadDawn(stage, base) {
  const load = (path) => stage.load(`${base}${path}`, SET);
  const names = { bird: "sky/dawnwing.glb", peaks: "sky/peaks.glb", letters: "sky/letters.glb", ram: "town/ram.glb", keeper: "town/bellkeeper.glb", songbird: "town/songbird.glb" };
  const [sunrise, clouds, ...models] = await Promise.all([...["sunrise", "clouds"].map((name) => stage.surface(`${base}sky/${name}.webp`, SET)), ...Object.values(names).map(load)]);
  return { sunrise, clouds, ...Object.fromEntries(Object.keys(names).map((name, i) => [name, models[i]])) };
}

/** How high the land is beyond the valley: rolling hills, higher towards the mountains. */
function hills(x, z) {
  const away = smoothstep(Math.hypot(x, z), EDGE, 420);
  const wave = Math.sin(x * 0.013 + Math.sin(z * 0.009) * 1.7) + Math.sin(z * 0.017 - x * 0.006) + 0.5 * Math.sin((x + z) * 0.031);
  return landAt(x, z) * (1 - 0.6 * away) + away * (9 * wave + 24 * smoothstep(-z, -100, 500));
}

/** game: from play.js, with the crowd. guard: one more body of the guard at the gate, see copy() in stage.js. */
export function createDawn(stage, game, models, guard, sequence) {
  const { scene, camera, light } = stage;
  const { place, crowd: people, sound } = game;
  const { entrance: gate, ground, woods } = place;
  const before = new Set([...scene.meshes, ...scene.lights, ...scene.transformNodes]);
  const chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

  // ---- The land beyond the town, and the woods on it
  const land = new Mesh("land", scene);
  {
    const [positions, indices, normals] = [[], [], []];
    const [around, out] = [192, 26];
    for (let i = 0; i <= out; i++) for (let j = 0; j < around; j++) {
      const a = (j / around) * 2 * Math.PI;
      const square = EDGE / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))); // it begins where the square ground ends
      const r = lerp(square, LAND, (i / out) ** 2);
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      positions.push(x, hills(x, z) - (i ? 0 : 0.4), z);
      if (i === out) continue;
      const [p, q] = [i * around + j, i * around + ((j + 1) % around)];
      indices.push(p, q, p + around, q, q + around, p + around);
    }
    VertexData.ComputeNormals(positions, indices, normals);
    if (normals[1] < 0) {
      for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i + 1]] = [indices[i + 1], indices[i]];
      VertexData.ComputeNormals(positions, indices, normals);
    }
    Object.assign(new VertexData(), { positions, indices, normals }).applyToMesh(land);
    land.material = ground.mesh.material;
    land.sideOrientation = ground.mesh.sideOrientation;
    land.alwaysSelectAsActiveMesh = true;
  }
  const forests = [];
  for (const [kind, much] of [["conifer", 2100], ["golden", 420], ["maple", 260]]) {
    const levels = woods.kit[kind];
    const spots = [];
    for (let i = 0; i < much * 6 && spots.length < much; i++) {
      const r = lerp(84, 520, chance(i, 1) ** 1.3);
      const a = chance(i, 2) * 2 * Math.PI;
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      const thick = Math.sin(x * 0.03 + Math.sin(z * 0.021) * 2) + Math.sin(z * 0.037 + 1.3);
      if (thick < lerp(-1.4, 0.1, chance(i, 3)) || (Math.max(Math.abs(x), Math.abs(z)) < 84) || offStream(x, z) < 7 || (z > 0 && Math.abs(x - GATE.x) < 7)) continue;
      spots.push(matrixOf(x, hills(x, z) - 0.3, z, chance(i, 4) * 6.28, lerp(0.9, 1.7, chance(i, 5))));
    }
    forests.push(place.strewn.add(strew([{ mesh: levels.at(-1), from: 0 }], spots, { offs: [0.05, 0.12, 0.3] })));
  }

  // ---- Korbi's sunrise all around, and his mountains before it
  const ring = createBackdrop(scene, models.sunrise, { radius: 1300, height: 1361, bottom: -560 });
  ring.rotation.y = Math.atan2(SUN.x, SUN.z) + Math.PI;
  for (const [name, x, z, high, turn] of PEAKS) {
    const mesh = bake(scene, { meshes: [find(models.peaks.root, name)] });
    mesh.scaling.setAll(high);
    mesh.position.set(x, hills(x, z) - high * 0.3, z);
    mesh.rotation.y = turn;
  }

  // ---- Clouds one falls out of, and a few banks of mist far away before the mountains
  const white = Color3.FromHexString(REGIONS.dawn.white).toLinearSpace();
  const banks = Array.from({ length: 58 }, (_, i) => {
    const one = { kind: Math.floor(chance(i, 15) * CLOUDS), turned: chance(i, 16) < 0.5 ? -1 : 1 };
    if (i < 26) {
      const [a, r] = [chance(i, 11) * 6.28, lerp(30, 190, chance(i, 12))];
      return { ...one, wide: lerp(50, 110, chance(i, 13)), x: -10 + Math.sin(a) * r * 1.4, y: lerp(108, 138, chance(i, 14)), z: 190 + Math.cos(a) * r * 0.7, thick: 0.9 };
    }
    const [a, r] = [Math.PI + (chance(i, 21) - 0.5) * 3.6, lerp(330, 520, chance(i, 22))];
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const wide = lerp(130, 290, chance(i, 23));
    return { ...one, wide, x, y: hills(x, z) + wide * 0.16, z, thick: 0.7 };
  });
  const clouds = createClouds(scene, models.clouds, REGIONS.dawn, banks.length, { white, near: [10, 60], far: [700, 1100] });
  clouds.mesh.alphaIndex = 10;
  function drift(dt) {
    for (const one of banks) {
      one.x += 0.7 * dt;
      clouds.put(one);
    }
    clouds.draw(camera);
  }

  // ---- The Dawnwing
  const bird = createDawnwing(models.bird.put());
  bird.root.scaling.setAll(sequence.bird);
  light.shade(models.bird.meshes);
  const beam = gate.aloft(...TOWER.beam);
  beam.y += STANDS * sequence.bird;
  const way = curve(sequence.flight.map((key) => (key.above === undefined ? key : { ...key, at: [beam.x, beam.y + key.above, beam.z] })));
  const here = new Vector3();
  let stroke = false;
  function fly(dt) {
    const t = time;
    way(t, here);
    bird.fall = 1 - smoothstep(t, 6, 7.1);
    bird.fold = 1 - smoothstep(t, 6.1, 7.1);
    bird.flare = smoothstep(t, 21.1, 21.9) * (1 - smoothstep(t, 22.4, 22.8));
    bird.perch = smoothstep(t, 22.3, 22.9);
    const strong = Math.max(smoothstep(t, 6.6, 7) * (1 - smoothstep(t, 8.2, 8.9)), 0.8 * smoothstep(t, 11.6, 12) * (1 - smoothstep(t, 13, 13.5)), 0.7 * smoothstep(t, 17, 17.5) * (1 - smoothstep(t, 18.4, 18.8)));
    bird.effort = Math.max(strong, 0.5 * smoothstep(t, 20.4, 21));
    bird.gaze.yaw = 0.7 * notice * (1 - smoothstep(t, 25, 25.6));
    bird.gaze.pitch = 0.25 * smoothstep(t, 13, 14) * (1 - smoothstep(t, 21, 22));
    bird.go(here, dt, TOWER_YAW);
    bird.update(dt);
    if (bird.stroke !== stroke && (stroke = !stroke) && t < 22.6 && t > 8.4) sound.play("SC001/wings", { volume: 0.22 * bird.strength, vary: 0.12, gap: 0.1 });
    riding.yaw = Math.atan2(way(t + 0.12, ahead).x - way(t - 0.12, behind).x, ahead.z - behind.z);
  }
  const [ahead, behind] = [new Vector3(), new Vector3()];
  const TOWER_YAW = rad(TOWER.turn) + Math.PI * 0.87; // across its beam, towards the camera
  const riding = { pos: here, yaw: Math.PI };

  // ---- The bellkeeper, and the two at the gate
  const body = ({ root, meshes, moves }, paces) => {
    root.rotationQuaternion = null;
    for (const move of moves) if (move.name === "stand") move.name = "idle";
    light.shade(meshes);
    for (const mesh of meshes) mesh.alwaysSelectAsActiveMesh = true;
    const actor = createActor(root, moves, { paces });
    return { actor, root: actor.root, reach: createReach(root), step: createReach(root, LEGS), feet: ["Left", "Right"].map((side) => [side, find(root, new RegExp(`${side}Foot$`)), new Vector3()]), look: createLook(root), head: find(root, /Head$/), back: [/Spine$/, /Spine1$/].map((name) => find(root, name)) };
  };
  const keeper = body({ ...models.keeper, root: models.keeper.put() });
  gate.aloft(...TOWER.stand, keeper.root.position);
  const smiles = ["Left", "Right"].map((side) => find(keeper.root, new RegExp(`${side}Smile$`))).map((node) => ({ node, rest: node.position.clone() }));
  const ram = body({ ...models.ram, root: models.ram.put() }, { walk: 1.5 });
  const own = find(guard.root, "jory");
  if (own) own.position.x = own.position.z = 0; // on their sheet they stand side by side
  const jory = body(guard, { walk: 1.35 });

  // ---- What the tracks of the sequence move
  let time = null; // s of the sequence
  let notice = 0;
  let smile = 0;
  let grasp = 0;
  let pull = 0;
  let glance = 0;
  let hands = 0;
  let lift = 0;
  let carry = 0;
  let lower = 0;
  let rise = 0;
  let back = 0;
  let lean = 0;
  let push = 0;
  let rung = null; // s when the bell was struck
  const [spot, other, side] = [new Vector3(), new Vector3(), new Vector3()];
  const bend = (who, angle) => {
    side.set(Math.cos(who.root.rotation.y), 0, -Math.sin(who.root.rotation.y));
    for (const joint of who.back) turnRound(joint, side, angle / who.back.length);
  };

  function ringing(dt) {
    gate.pull = 0.42 * pull;
    gate.swing = 0.16 * pull;
    if (rung !== null) {
      const t = time - rung;
      gate.swing = 0.42 * Math.exp(-t * 0.75) * Math.cos(t * 3.4 + 0.9);
    }
    const [rx, ry, rz] = TOWER.rope;
    const towards = (place) => Math.atan2(place.x - keeper.root.position.x, place.z - keeper.root.position.z);
    const atRope = towards(gate.aloft(rx, 0, rz, spot));
    keeper.root.rotation.y = atRope - 0.7 * (1 - notice) + wrap(towards(beam) - atRope) * 0.5 * notice * (1 - grasp);
    keeper.actor.update(dt, 0);
    bend(keeper, 0.34 * pull * grasp);
    whereIs(bird.root, spot).y += 0.6;
    keeper.look(spot, notice * (1 - 0.75 * pull));
    keeper.reach("Left", gate.aloft(rx, ry - 0.72 - gate.pull, rz, other), grasp);
    keeper.reach("Right", gate.aloft(rx, ry - 0.95 - gate.pull, rz, other), grasp);
    for (const [i, { node, rest }] of smiles.entries()) node.position.set(rest.x + (i ? -1 : 1) * NODDING * 0.5 * smile, rest.y + NODDING * smile, rest.z);
  }

  /** Bends the knees by so many m, and the soles stay where they are. */
  function kneel(one, deep) {
    if (deep <= 0) return;
    for (const [, foot, at] of one.feet) whereIs(foot, at);
    one.root.position.y -= deep;
    for (const [side, , at] of one.feet) one.step(side, at);
  }
  /** The two at the gate: they look at each other, take the bar, carry it aside, lay it down, come back and push the leaves open. */
  const [HALF, APART] = [0.86, 0.85]; // m from the middle of the bar to each of them, and from the bar to their feet
  function opening(dt) {
    const { bar } = gate;
    const slow = smoothstep(carry, 0, 1);
    bar.x = lerp(BARRED.x, LAID.x, slow);
    bar.z = lerp(BARRED.z - 0.35 * lift, LAID.z, slow);
    bar.turn = LAID.turn * smoothstep(carry, 0.2, 1);
    bar.y = lerp(lerp(BARRED.y + 0.26 * lift, 1.02, smoothstep(carry, 0, 0.45)), LAID.y, lower) + 0.02 * Math.abs(Math.sin(carry * 14)) * (1 - lower);
    place.gate = 0.62 * push * push * (1.6 - 0.6 * push);

    const walk = 1.35 * push * push * (1.6 - 0.6 * push);
    const [s, c] = [Math.sin(bar.turn), Math.cos(bar.turn)];
    const low = lower * (1 - rise);
    const hold = hands * (1 - smoothstep(rise, 0, 0.3));
    for (const [one, side, other] of [[ram, -1, jory], [jory, 1, ram]]) {
      // As long as they hold the bar they stand as it lies; then each goes back to a leaf
      const x = lerp(bar.x + side * HALF * c - APART * s, side * HALF, back);
      const z = lerp(bar.z - side * HALF * s - APART * c, -0.4, back) + walk;
      const { position, rotation } = one.root;
      const gone = Math.hypot(GATE.x + x - position.x, GATE.z + z - position.z) / Math.max(dt, 1e-3);
      const [dx, dz] = [side * HALF - (LAID.x + side * HALF * Math.cos(LAID.turn)), -0.4 - LAID.z];
      position.set(GATE.x + x, 0, GATE.z + z);
      rotation.y = -side * 0.32 * glance + bar.turn * (1 - back) + 0.75 * Math.sin(carry * Math.PI) + (Math.atan2(dx, dz) - LAID.turn) * Math.sin(Math.min(1, back * 1.15) * Math.PI) ** 0.6;
      one.actor.update(dt, dt ? Math.min(gone, 2.6) : 0);
      kneel(one, 0.46 * low);
      bend(one, lean * (0.36 - 0.1 * push) + 0.12 * hold * (1 - lift) + 0.8 * low);
      one.look(whereIs(other.head, spot), glance);
      // Hands under the bar, over it when it lies, then on the wood of the leaves
      for (const [hand, out] of [["Left", 0.3], ["Right", -0.3]]) {
        const along = side * HALF + out;
        spot.set(GATE.x + bar.x + along * c - 0.13 * s, bar.y + lerp(-0.12, 0.08, lower), GATE.z + bar.z - along * s - 0.13 * c);
        one.reach(hand, spot, hold);
      }
    }
    if (!lean) return;
    gate.update(place.gate);
    const [east, west] = gate.leaves;
    const onLeaf = ({ leaf, side }, out, y, into) => inWorld(leaf, side * out, y, 0.13, into);
    ram.reach("Right", onLeaf(west, 0.78, 1.5, spot), lean);
    ram.reach("Left", onLeaf(west, 1.42, 1.4, spot), lean);
    jory.reach("Left", onLeaf(east, 0.8, 1.35, spot), lean);
    jory.reach("Right", onLeaf(east, 1.42, 1.25, spot), lean);
  }

  // ---- Small birds
  const flutter = uniform(0);
  const [wren] = models.songbird.meshes.map((mesh) => bake(scene, { meshes: [mesh] }));
  shade(wren.material, "flutter", {
    uniforms: { flutter },
    vertex: {
      position: /* glsl */ `{
        float wing = max(abs(positionUpdated.x) - 0.24, 0.0);
        float beat = sin(flutter * 26.0 + float(gl_InstanceID) * 2.3) * 0.95 + 0.25;
        positionUpdated.y += wing * sin(beat);
        positionUpdated.x = sign(positionUpdated.x) * (min(abs(positionUpdated.x), 0.24) + wing * cos(beat));
      }`,
    },
  });
  wren.isVisible = false;
  const wings = crowd(sibling(wren), 40);
  const flying = [];
  const ROOSTS = {
    roofs: ["inn", "home", "mill"].map((id) => place.houses.find(id)).map(({ x, y, z, high }) => new Vector3(x, y + high * 0.86, z)),
    bell: [new Vector3(TOWER.x, 7.2, TOWER.z), new Vector3(GATE.x, 6.7, GATE.z)],
  };
  function flock(where) {
    for (const [i, roost] of ROOSTS[where].entries()) for (let k = 0; k < (where === "bell" ? 8 : 7); k++) {
      const n = flying.length + 1;
      const a = where === "bell" ? lerp(1.2, 3.6, chance(n, 31)) : chance(n, 31) * 6.28;
      flying.push({ from: roost.add(new Vector3((chance(n, 32) - 0.5) * 3, 0, (chance(n, 33) - 0.5) * 3)), a, speed: lerp(4.5, 7.5, chance(n, 34)), rise: lerp(1.6, 3.4, chance(n, 35)), begun: time + chance(n, 36) * 0.5 + i * 0.12, n });
    }
  }
  const [size, turned, at, matrix] = [new Vector3(), new Quaternion(), new Vector3(), new Matrix()];
  function flutterBy(dt) {
    flutter.value += dt;
    for (const { from, a, speed, rise, begun, n } of flying) {
      const t = time - begun;
      if (t < 0 || t > 9) continue;
      const turn = a + 0.5 * sway(t * 0.9, n);
      at.set(from.x + Math.sin(a) * speed * t + 0.7 * sway(t * 1.7, n), from.y + rise * t * (1 - 0.05 * t) + 0.3 * sway(t * 2.3, n + 5), from.z + Math.cos(a) * speed * t);
      Quaternion.RotationYawPitchRollToRef(turn, -0.35, 0.3 * sway(t, n + 9), turned);
      Matrix.ComposeToRef(size.setAll(0.3 * smoothstep(t, 0, 0.25) * (1 - smoothstep(t, 7, 9))), turned, at, matrix);
      wings.put(matrix);
    }
    wings.flush();
  }

  const title = createTitle(camera, models.letters.root);
  const added = [...scene.meshes, ...scene.lights, ...scene.transformNodes].filter((one) => !before.has(one));
  const kept = { guard: people.find("jory"), far: camera.maxZ };
  const villagers = [["town-2", -4.4, 5.6], ["town-1", 6.4, 3.8]];

  const dawn = {
    rides: { dawnwing: riding },
    does: {
      stage() {
        place.dawn = true;
        place.ring.setEnabled(false);
        woods.seen(620);
        camera.maxZ = 1700;
        ground.clouded.value = 0.42;
        kept.guard.gone = true;
        people.blind = people.quiet = true;
        for (const [id, x, z] of villagers) people.send(people.find(id), x, z, 1.1);
        place.gate = 0;
      },
      flock,
      ring: () => (rung = time),
    },
    tracks: {
      title: (k) => (title.shown = k), untitle: (k) => (title.shown = 1 - k),
      notice: (k) => (notice = k), smile: (k) => (smile = k), grasp: (k) => (grasp = k), pull: (k) => (pull = k),
      release(k) {
        pull = 1 - k;
        grasp = 1 - smoothstep(k, 0.55, 1);
      },
      glance: (k) => (glance = k), unglance: (k) => (glance = 1 - k), hands: (k) => (hands = k), lift: (k) => (lift = k), carry: (k) => (carry = k), lower: (k) => (lower = k), rise: (k) => (rise = k), back: (k) => (back = k), lean: (k) => (lean = k), push: (k) => (push = k), sunlight: (k) => Object.assign(game.veil, { tint: LIGHT, dark: k }),
    },
    /** now: s of the sequence. After everybody else has moved, before the camera. */
    update(dt, now) {
      if (time === null) for (time = now - 2; time < now - 1 / 30; time += 1 / 30) fly(1 / 30); // it is falling already
      time = now;
      fly(dt);
      ringing(dt);
      opening(dt);
      flutterBy(dt);
      title.update(dt);
      ground.drift.value += dt * 0.004;
      ring.position.set(camera.position.x, 0, camera.position.z);
      drift(dt);
    },
    /** Everything is again as the game knows it. */
    end() {
      place.dawn = false;
      place.ring.setEnabled(true);
      woods.seen();
      camera.maxZ = kept.far;
      for (const forest of forests) place.strewn.remove(forest);
      ground.clouded.value = 0;
      kept.guard.gone = false;
      people.blind = people.quiet = false;
      place.gate = 1;
      Object.assign(gate, { swing: 0, pull: 0, bar: { ...LAID } });
      for (const one of added) if (!one.isDisposed()) one.dispose(true);
      for (const { container } of Object.values(models)) container?.dispose();
      stage.stock.forget(SET);
    },
  };
  return dawn;
}
