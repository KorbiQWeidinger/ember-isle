// The stage of the opening (SC001.js): the valley as one sees it from the air, the Dawnwing, the bellkeeper, the two at the gate and the
// small birds. All of it is there only while the opening plays, and gone before the game begins.
import { createActor } from "../boss/actor.js";
import { bake } from "../boss/pieces.js";
import { createBackdrop } from "../core/backdrop.js";
import { Color3, Matrix, Mesh, Quaternion, Vector3, VertexData } from "../core/babylon.js";
import { curve } from "../core/cinema.js";
import { createDawnwing, sway } from "../core/dawnwing.js";
import { lerp, rad, smoothstep, wrap } from "../core/numbers.js";
import { createLook, createReach } from "../core/reach.js";
import { shade, uniform } from "../core/shade.js";
import { crowd, find, inWorld, matrixOf, sibling, turnRound, whereIs } from "../core/space.js";
import { cloudKinds } from "../sky/clouds.js";
import { REGIONS } from "../sky/regions.js";
import { createTitle } from "../sky/title.js";
import { BARRED, LEANS } from "./gate.js";
import { landAt, offGround, offStream } from "./levels.js";
import { GATE, TOWER } from "./plan.js";

const SET = "dawn"; // of pictures, see stock.js
const EDGE = 149; // m, how far the ground of the town reaches
const LAND = 900; // m, how far this one does
const PEAKS = [["peak-c", -300, -430, 300, 0.4], ["peak-a", 60, -560, 380, 2.8], ["peak-b", 330, -400, 280, 1.2], ["peak-d", -560, -120, 330, 4], ["peak-a", 590, -60, 330, 5.2], ["peak-d", -180, -700, 420, 1.9], ["peak-b", -520, 330, 260, 3.3], ["peak-c", 480, 420, 250, 2.2]];
const SUN = new Vector3(0.24, 0.34, 0.92).normalize(); // to where it stands in the painted sky
export const LIGHT = "#fff0d8"; // the sun one walks into at the end
const SIZE = 1.6; // of the Dawnwing, so that it is seen well beside a house
const NODDING = 0.013; // m the corners of his mouth go up

/** What the opening loads: from public/town/ and public/sky/. */
export async function loadDawn(stage, base) {
  const load = (path) => stage.load(`${base}${path}`, SET);
  const names = { bird: "sky/dawnwing.glb", clouds: "sky/clouds.glb", peaks: "sky/peaks.glb", letters: "sky/letters.glb", ram: "town/ram.glb", keeper: "town/bellkeeper.glb", songbird: "town/songbird.glb" };
  const [sunrise, ...models] = await Promise.all([stage.surface(`${base}sky/sunrise.webp`, SET), ...Object.values(names).map(load)]);
  return { sunrise, ...Object.fromEntries(Object.keys(names).map((name, i) => [name, models[i]])) };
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
  for (const [kind, much] of [["conifer", 2100], ["golden", 420], ["maple", 260]]) {
    const levels = woods.kit[kind];
    const trees = crowd(sibling(levels[levels.length - 1]), much);
    for (let i = 0, n = 0; i < much * 6 && n < much; i++) {
      const r = lerp(84, 520, chance(i, 1) ** 1.3);
      const a = chance(i, 2) * 2 * Math.PI;
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      const thick = Math.sin(x * 0.03 + Math.sin(z * 0.021) * 2) + Math.sin(z * 0.037 + 1.3);
      if (thick < lerp(-1.4, 0.1, chance(i, 3)) || (Math.max(Math.abs(x), Math.abs(z)) < 84) || offStream(x, z) < 7 || (z > 0 && Math.abs(x - GATE.x) < 7)) continue;
      trees.put(matrixOf(x, hills(x, z) - 0.3, z, chance(i, 4) * 6.28, lerp(0.9, 1.7, chance(i, 5))));
      n++;
    }
    trees.flush();
  }

  // ---- Korbi's sunrise all around, and his mountains before it
  const ring = createBackdrop(scene, models.sunrise, { radius: 1300, height: 1361, bottom: -560 });
  ring.rotation.y = Math.atan2(SUN.x, SUN.z) + Math.PI;
  for (const [name, x, z, high, turn] of PEAKS) {
    const mesh = bake(scene, { meshes: [find(models.peaks.root, name)] });
    mesh.scaling.setAll(high);
    mesh.position.set(x, hills(x, z) - high * 0.34, z);
    mesh.rotation.y = turn;
  }

  // ---- Clouds one falls out of, and the mist of the morning over the woods and the water
  const eye = uniform(new Vector3());
  const look = REGIONS.dawn;
  const white = Color3.FromHexString(look.white).toLinearSpace();
  const sorted = (look, thick, soft, spots) => {
    const kinds = cloudKinds(scene, models.clouds.root, look, { toSun: SUN, white, inside: uniform(0), eye, thick, soft });
    const drawn = kinds.map(({ mesh }) => crowd(sibling(mesh), spots.length));
    return { kinds, drawn, spots };
  };
  const misty = uniform(0); // the mist is something to look down on: down in the town the air is clear
  const high = sorted(look, uniform(0.96), 0, Array.from({ length: 34 }, (_, i) => {
    const [a, r] = [chance(i, 11) * 6.28, lerp(26, 210, chance(i, 12))];
    const size = lerp(34, 92, chance(i, 13));
    return { kind: i % 3, x: -10 + Math.sin(a) * r * 1.4, y: lerp(112, 140, chance(i, 14)), z: 190 + Math.cos(a) * r * 0.7, size, flat: [0.4, 0.62, 0.5][i % 3] };
  }));
  const mist = sorted({ ...look, cloud: { bright: 0xffeedd, dark: 0xecd2d6, edge: 0xffdcb0 } }, misty, 1, Array.from({ length: 60 }, (_, i) => {
    const [a, r] = [chance(i, 21) * 6.28, lerp(46, 330, chance(i, 22))];
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    return { kind: i % 2 ? 0 : 2, x, y: hills(x, z) + lerp(2, 9, chance(i, 24)), z, size: lerp(60, 170, chance(i, 23)), flat: 0.15 };
  }));
  for (const [i, { drawn }] of [mist, high].entries()) for (const one of drawn) one.mesh.alphaIndex = 10 + i;
  function drift() {
    eye.value.copyFrom(camera.position);
    misty.value = lerp(0.08, 0.62, smoothstep(camera.position.y, 16, 74));
    for (const { kinds, drawn, spots } of [mist, high]) {
      for (const spot of spots) spot.d = (spot.x - camera.position.x) ** 2 + (spot.y - camera.position.y) ** 2 + (spot.z - camera.position.z) ** 2;
      spots.sort((a, b) => b.d - a.d);
      for (const { kind, x, y, z, size, flat: tall } of spots) {
        const { half } = kinds[kind];
        drawn[kind].put(matrixOf(x + time * 0.7, y, z, x, [size / (2 * half.x), (size * tall) / (2 * half.y), (size * 0.8) / (2 * half.z)]));
      }
      for (const one of drawn) one.flush();
    }
  }

  // ---- The Dawnwing
  const bird = createDawnwing(models.bird.put());
  bird.root.scaling.setAll(SIZE);
  light.shade(models.bird.meshes);
  const beam = gate.aloft(...TOWER.beam);
  const way = curve(sequence.flight.map((key) => (key.at === "beam" ? { ...key, at: beam.asArray() } : key)));
  const here = new Vector3();
  let stroke = false;
  function fly(dt) {
    const t = time;
    way(t, here);
    bird.fold = 1 - smoothstep(t, 5.9, 7);
    bird.flare = smoothstep(t, 21.1, 21.9) * (1 - smoothstep(t, 22.4, 22.8));
    bird.perch = smoothstep(t, 22.3, 22.9);
    const strong = Math.max(smoothstep(t, 6.6, 7) * (1 - smoothstep(t, 8.2, 8.9)), 0.8 * smoothstep(t, 11.6, 12) * (1 - smoothstep(t, 13, 13.5)), 0.7 * smoothstep(t, 17, 17.5) * (1 - smoothstep(t, 18.4, 18.8)));
    bird.effort = Math.max(strong, 0.5 * smoothstep(t, 20.4, 21));
    bird.gaze.yaw = 0.7 * notice * (1 - smoothstep(t, 25, 25.6));
    bird.gaze.pitch = 0.25 * smoothstep(t, 13, 14) * (1 - smoothstep(t, 21, 22));
    bird.go(here, dt, TOWER_YAW);
    bird.update(dt);
    if (bird.stroke !== stroke && (stroke = !stroke) && t < 22.6 && t > 8.4) sound.play("SC001/wings", { volume: 0.55 * bird.strength, vary: 0.12, gap: 0.1 });
    riding.yaw = Math.atan2(way(t + 0.12, ahead).x - way(t - 0.12, behind).x, ahead.z - behind.z);
  }
  const [ahead, behind] = [new Vector3(), new Vector3()];
  const TOWER_YAW = rad(TOWER.turn) + Math.PI * 0.62; // how it sits on its beam: towards the bellkeeper and the camera
  const riding = { pos: here, yaw: Math.PI };

  // ---- The bellkeeper, and the two at the gate
  const body = ({ root, meshes, moves }, paces) => {
    root.rotationQuaternion = null;
    for (const move of moves) if (move.name === "stand") move.name = "idle";
    light.shade(meshes);
    for (const mesh of meshes) mesh.alwaysSelectAsActiveMesh = true;
    const actor = createActor(root, moves, { paces });
    return { actor, root: actor.root, reach: createReach(root), look: createLook(root), head: find(root, /Head$/), back: [/Spine$/, /Spine1$/].map((name) => find(root, name)) };
  };
  const keeper = body({ ...models.keeper, root: models.keeper.put() });
  gate.aloft(...TOWER.stand, keeper.root.position);
  const smiles = ["Left", "Right"].map((side) => find(keeper.root, new RegExp(`${side}Smile$`))).map((node) => ({ node, rest: node.position.clone() }));
  const ram = body({ ...models.ram, root: models.ram.put() }, { walk: 1.5 });
  const own = find(guard.root, "jory");
  if (own) own.position.x = own.position.z = 0; // on their sheet they stand side by side
  const jory = body(guard, { walk: 1.35 });

  // ---- What the tracks of the sequence move
  let time = sequence.from;
  let notice = 0;
  let smile = 0;
  let grasp = 0;
  let pull = 0;
  let glance = 0;
  let hands = 0;
  let lift = 0;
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

  /** The two at the gate: they look at each other, take the bar, lean it aside and push the leaves open. */
  function opening(dt) {
    const up = smoothstep(lift, 0, 0.3);
    const aside = smoothstep(lift, 0.26, 1);
    const { bar } = gate;
    for (const key of ["x", "y", "z", "tilt"]) bar[key] = lerp(BARRED[key], LEANS[key], aside);
    bar.y += 0.3 * up * (1 - aside) + 0.35 * Math.sin(aside * Math.PI);
    bar.z += -0.5 * up * (1 - aside) - 0.3 * Math.sin(aside * Math.PI);
    place.gate = 0.62 * push * push * (1.6 - 0.6 * push);

    const walk = 1.35 * push * push * (1.6 - 0.6 * push);
    ram.root.position.set(GATE.x - 0.86 - 0.35 * aside * (1 - lean), 0, GATE.z - 0.42 - 0.35 * up * (1 - lean) + walk);
    jory.root.position.set(GATE.x + 0.86, 0, GATE.z - 0.35 - 0.3 * up * (1 - lean) + walk);
    ram.root.rotation.y = 0.32 * glance - 0.5 * Math.sin(aside * Math.PI);
    jory.root.rotation.y = -0.32 * glance;
    const pace = push > 0.02 ? 0.62 : 0;
    ram.actor.update(dt, pace);
    jory.actor.update(dt, pace);
    const weight = lean * (0.36 - 0.1 * push);
    bend(ram, weight + 0.16 * hands * (1 - up));
    bend(jory, weight + 0.12 * hands * (1 - up));
    ram.look(whereIs(jory.head, spot), glance);
    jory.look(whereIs(ram.head, spot), glance);

    // Hands on the bar, then on the wood of the leaves
    const onBar = (x, into) => into.set(GATE.x + bar.x + Math.cos(bar.tilt) * x, bar.y - 0.12 * Math.cos(bar.tilt) + Math.sin(bar.tilt) * x, GATE.z + bar.z - 0.16);
    const [holds, helps] = [hands * (1 - lean), hands * (1 - smoothstep(aside, 0.12, 0.4))];
    ram.reach("Left", onBar(lerp(-0.45, 0.25, aside), spot), holds);
    ram.reach("Right", onBar(lerp(-1.2, -0.45, aside), spot), holds);
    jory.reach("Left", onBar(1.2, spot), helps);
    jory.reach("Right", onBar(0.5, spot), helps);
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
  const kept = { guard: people.find("jory"), sees: woods.sees, far: camera.maxZ };
  const villagers = [["town-2", -4.4, 5.6], ["town-1", 6.4, 3.8]];

  const dawn = {
    rides: { dawnwing: riding },
    does: {
      stage() {
        place.dawn = true;
        place.ring.setEnabled(false);
        [woods.sees, camera.maxZ] = [620, 1700];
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
      glance: (k) => (glance = k), unglance: (k) => (glance = 1 - k), hands: (k) => (hands = k), lift: (k) => (lift = k), lean: (k) => (lean = k), push: (k) => (push = k), sunlight: (k) => Object.assign(game.veil, { tint: LIGHT, dark: k }),
    },
    /** now: s of the sequence. After everybody else has moved, before the camera. */
    update(dt, now) {
      time = now;
      fly(dt);
      ringing(dt);
      opening(dt);
      flutterBy(dt);
      title.update(dt);
      ground.drift.value += dt * 0.004;
      ring.position.set(camera.position.x, 0, camera.position.z);
      drift();
    },
    /** Everything is again as the game knows it. */
    end() {
      place.dawn = false;
      place.ring.setEnabled(true);
      [woods.sees, camera.maxZ] = [kept.sees, kept.far];
      ground.clouded.value = 0;
      kept.guard.gone = false;
      people.blind = people.quiet = false;
      place.gate = 1;
      Object.assign(gate, { swing: 0, pull: 0, bar: { ...LEANS } });
      for (const one of added) if (!one.isDisposed()) one.dispose(true);
      for (const { container } of Object.values(models)) container?.dispose();
      stage.stock.forget(SET);
    },
  };
  return dawn;
}
