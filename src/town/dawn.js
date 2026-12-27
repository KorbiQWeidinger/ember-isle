// The stage of the opening (SC001.js): the valley as one sees it from the air, the Dawnwing, the bellkeeper, the two at the gate and the
// small birds. All of it is there only while the opening plays, and gone before the game begins.
import { bake } from "../boss/pieces.js";
import { createBackdrop } from "../core/backdrop.js";
import { Color3, Matrix, Mesh, Quaternion, Vector3, VertexData } from "../core/babylon.js";
import { curve } from "../core/cinema.js";
import { createDawnwing, STANDS, sway } from "../core/dawnwing.js";
import { strew } from "../core/detail.js";
import { lerp, rad, smoothstep, wrap } from "../core/numbers.js";
import { shade, uniform } from "../core/shade.js";
import { crowd, find, inWorld, matrixOf, sibling, whereIs } from "../core/space.js";
import { CLOUDS, createClouds } from "../sky/clouds.js";
import { REGIONS } from "../sky/regions.js";
import { createTitle } from "../sky/title.js";
import { createFigure } from "./figure.js";
import { BARRED, LAID } from "./gate.js";
import { landAt, offGround, offStream } from "./levels.js";
import { OUT } from "./place.js";
import { GATE, TOWER } from "./plan.js";

const SET = "dawn"; // of pictures, see stock.js
const ABOVE = "above"; // what is only seen on the way down
const EDGE = 149; // m, how far the ground of the town reaches
const LAND = 900; // m, how far this one does
const PEAKS = [["peak-c", -300, -430, 300, 0.4], ["peak-a", 60, -560, 380, 2.8], ["peak-b", 330, -400, 280, 1.2], ["peak-d", -560, -120, 330, 4], ["peak-a", 590, -60, 330, 5.2], ["peak-d", -180, -700, 420, 1.9], ["peak-b", -520, 330, 260, 3.3], ["peak-c", 480, 420, 250, 2.2]];
const SUN = new Vector3(0.24, 0.34, 0.92).normalize(); // to where it stands in the painted sky
const NODDING = 0.013; // m the corners of his mouth go up

/** What the opening loads: from public/town/ and public/sky/. */
export async function loadDawn(stage, base) {
  const load = (path) => stage.load(`${base}${path}`, /letters/.test(path) ? ABOVE : SET);
  const names = { bird: "sky/dawnwing.glb", peaks: "sky/peaks.glb", letters: "sky/letters.glb", ram: "town/ram.glb", keeper: "town/bellkeeper.glb", songbird: "town/songbird.glb" };
  const [sunrise, clouds, ...models] = await Promise.all([...["sunrise", "clouds"].map((name) => stage.surface(`${base}sky/${name}.webp`, name === "clouds" ? ABOVE : SET)), ...Object.values(names).map(load)]);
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
    riding.yaw = Math.atan2(way(t + 0.12, next).x - way(t - 0.12, behind).x, next.z - behind.z);
  }
  const [next, behind] = [new Vector3(), new Vector3()];
  const TOWER_YAW = rad(TOWER.turn) + Math.PI * 0.87; // across its beam, towards the camera
  const riding = { pos: here, yaw: Math.PI };

  // ---- The bellkeeper, and the two at the gate
  const keeper = createFigure(light, { ...models.keeper, root: models.keeper.put() }, { thick: 0.035 });
  gate.aloft(...TOWER.stand, keeper.root.position);
  const smiles = ["Left", "Right"].map((side) => find(keeper.root, new RegExp(`${side}Smile$`))).map((node) => ({ node, rest: node.position.clone() }));
  const ram = createFigure(light, { ...models.ram, root: models.ram.put() }, { paces: { walk: 1.5 }, wide: 0.24, thick: 0.05 });
  const own = find(guard.root, "jory");
  if (own) own.position.x = own.position.z = 0; // on their sheet they stand side by side
  const jory = createFigure(light, guard, { paces: { walk: 1.35 }, wide: 0.13, thick: 0.025 });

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
  let wide = 0; // and further, while the next sequence begins
  let rung = null; // s when the bell was struck
  const [spot, other_, ahead, palm, along] = Array.from({ length: 5 }, () => new Vector3());
  const ROPE = 0.045; // m, half of how thick it is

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
    keeper.bend(0.34 * pull * grasp);
    whereIs(bird.root, spot).y += 0.6;
    keeper.look(spot, notice * (1 - 0.75 * pull));
    // Both hands round the rope, one from each side
    ahead.set(Math.sin(atRope), 0, Math.cos(atRope));
    for (const [hand, across, down] of [["Left", -1, 0.84], ["Right", 1, 1.02]]) {
      palm.set(across * ahead.z, 0, -across * ahead.x);
      gate.aloft(rx, ry - down - gate.pull, rz, other_).addInPlace(along.copyFrom(palm).scaleInPlace(-ROPE));
      keeper.hold(hand, other_, { palm, along: ahead, k: grasp, curl: 2.3 * smoothstep(grasp, 0.7, 1), thumb: 0.5 });
    }
    for (const [i, { node, rest }] of smiles.entries()) node.position.set(rest.x + (i ? -1 : 1) * NODDING * 0.5 * smile, rest.y + NODDING * smile, rest.z);
  }

  /**
   * The two at the gate: they look at each other, take hold of the bar, lift it out, carry it back past the posts and round, lay it down beside
   * the road, and push the leaves open. As long as they hold it they stand as it lies, and step by step go where it goes.
   */
  const PAIR = [
    { one: ram, other: jory, along: 0.55, wide: 0.3, apart: 0.62, leaf: 0, deep: 0.62, high: [1.62, 1.5] },
    { one: jory, other: ram, along: -0.6, wide: 0.17, apart: 0.4, leaf: 1, deep: 0.5, high: [1.32, 1.22] },
  ];
  const WOOD = { high: 0.13, on: 0.04 }; // m from the middle of the bar down to its underside, and how far beyond the middle a palm lies
  const LEAF = { out: 1.12, thick: 0.17 }; // m from its hinge to where one pushes it, and from its middle to its back
  const UPWARDS = 0.07; // m the bar is lifted to come out of its holds
  const [barAt, barTurn] = [
    curve([{ t: 0, at: [BARRED.x, BARRED.y + UPWARDS, BARRED.z], rest: true }, { t: 0.32, at: [0.04, 1.78, -1.02] }, { t: 0.52, at: [0.42, 1.42, -1.6] }, { t: 0.76, at: [1, 1.08, -2.3] }, { t: 1, at: [LAID.x, 1, LAID.z], rest: true }]),
    curve([{ t: 0, at: [0, 0, 0], rest: true }, { t: 0.32, at: [0.05, 0, 0] }, { t: 0.72, at: [1.05, 0, 0] }, { t: 1, at: [LAID.turn, 0, 0], rest: true }]),
  ];
  const UP = Vector3.UpReadOnly;
  function opening(dt) {
    const { bar } = gate;
    barAt(carry, spot);
    const heave = lift * (1 - carry);
    bar.x = spot.x;
    bar.z = spot.z;
    bar.y = lerp(spot.y - UPWARDS * (1 - lift) * (carry ? 0 : 1) + 0.012 * Math.sin(carry * 21) * (1 - lower), LAID.y, lower);
    bar.turn = barTurn(carry, spot).x;
    place.gate = 0.6 * push * push * (1.6 - 0.6 * push) + 0.4 * wide * (1.85 - 0.85 * wide);
    gate.update(place.gate);

    const [s, c] = [Math.sin(bar.turn), Math.cos(bar.turn)];
    const low = smoothstep(lower, 0.1, 1) * (1 - rise);
    const holds = hands * (1 - smoothstep(rise, 0, 0.35));
    for (const { one, other, along: at, wide, apart, leaf: which, deep, high } of PAIR) {
      const { leaf, side } = gate.leaves[which];
      const { position, rotation } = one.root;
      // At the bar, then behind the leaf, as it swings
      const swung = leaf.rotation.y - Math.PI;
      inWorld(leaf, side * LEAF.out, 0, LEAF.thick + lerp(0.62, 0.5, push), spot);
      const [x0, z0] = [GATE.x + bar.x + at * c - apart * s, GATE.z + bar.z - at * s - apart * c];
      position.set(lerp(x0, spot.x, back), 0, lerp(z0, spot.z, back));
      const heading = Math.atan2(spot.x - x0, spot.z - z0);
      const walking = smoothstep(back, 0.02, 0.14) * (1 - smoothstep(back, 0.86, 0.98));
      rotation.y = bar.turn + wrap(heading - bar.turn) * smoothstep(back, 0, 0.3);
      rotation.y += wrap(swung - rotation.y) * smoothstep(back, 0.68, 1);
      const gone = Math.hypot(position.x - one.was.x, position.z - one.was.z) / Math.max(dt, 1e-3);
      one.was.copyFrom(position);
      one.actor.update(dt, dt ? Math.min(gone, 2.6) * walking : 0);
      // The weight goes into the knees: before it is lifted, while it is carried and when it is set down
      const load = 0.1 * hands * (1 - lift) + 0.045 * heave + 0.05 * carry * (1 - lower) * (1 - rise);
      one.step(dt, 1 - walking, { deep: load + deep * low + 0.07 * lean, back: 0.3 * lean });
      one.bend(0.1 * holds * (1 - lift) - 0.07 * heave + 0.75 * low + 0.3 * lean);
      one.look(whereIs(other.head, spot), glance);
      if (hands > 0 && !lean) {
        // The bar lies in their hands, the fingers come up round it
        ahead.set(s, 0, c);
        for (const [hand, out] of [["Left", wide], ["Right", -wide]]) {
          const far = at + out;
          other_.set(GATE.x + bar.x + far * c + WOOD.on * s, Math.max(bar.y - WOOD.high, 0.1), GATE.z + bar.z - far * s + WOOD.on * c);
          one.hold(hand, other_, { palm: UP, along: ahead, k: holds, curl: 1.5 * smoothstep(holds, 0.75, 1) });
        }
      }
      if (lean > 0) {
        // Flat hands on the wood
        ahead.set(Math.sin(swung), 0, Math.cos(swung));
        for (const [hand, out] of [["Left", 1], ["Right", -1]]) {
          inWorld(leaf, side * LEAF.out - out * wide * 0.85, high[out > 0 ? 0 : 1], LEAF.thick, other_);
          one.hold(hand, other_, { palm: ahead, along: UP, k: lean });
        }
      }
    }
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
  for (const one of added) if (one.getTotalVertices?.()) one.layerMask = OUT;
  const kept = { guard: people.find("jory"), far: camera.maxZ };
  const villagers = [["town-2", -4.4, 5.6], ["town-1", 6.4, 3.8]];

  let falls = true; // title and clouds are still there
  const dawn = {
    ram, jory,
    handed: false, // the two at the gate belong to the next sequence now
    rides: { dawnwing: riding },
    does: {
      stage() {
        place.dawn = 1;
        place.ring.setEnabled(false);
        woods.seen(620);
        camera.maxZ = 1700;
        ground.clouded.value = 0.42;
        kept.guard.gone = true;
        people.blind = people.quiet = true;
        for (const [id, x, z] of villagers) people.send(people.find(id), x, z, 1.1);
        place.gate = 0;
      },
      /** The pictures of the next sequence (morning.js), in the order in which it shows them, early enough for a slow phone. */
      fetch() {
        stage.stock.keep("props");
        stage.stock.want([SET, ABOVE, "memory", "sabri"]);
        stage.stock.keep("rooms");
        stage.stock.keep("night");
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
      glance: (k) => (glance = k), unglance: (k) => (glance = 1 - k), hands: (k) => (hands = k), lift: (k) => (lift = k), carry: (k) => (carry = k), lower: (k) => (lower = k), rise: (k) => (rise = k), back: (k) => (back = k), lean: (k) => (lean = k), push: (k) => (push = k), wide: (k) => (wide = k), loosen: (k) => (lean = 1 - k),
    },
    /** now: s of the sequence. After everybody else has moved, before the camera. */
    update(dt, now) {
      if (time === null) for (time = now - 2; time < now - 1 / 30; time += 1 / 30) fly(1 / 30); // it is falling already
      time = now;
      fly(dt);
      ringing(dt);
      if (!dawn.handed) opening(dt);
      flutterBy(dt);
      if (falls) title.update(dt);
      ground.drift.value += dt * 0.004;
      ring.position.set(camera.position.x, 0, camera.position.z);
      if (falls) drift(dt);
    },
    /** Title and clouds are behind us: a phone needs the room for what comes next. */
    lighten() {
      if (!falls) return;
      falls = false;
      clouds.mesh.dispose();
      models.letters.container.dispose();
      stage.stock.forget(ABOVE);
    },
    /** Everything is again as the game knows it. */
    end() {
      dawn.lighten();
      place.dawn = 0;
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
