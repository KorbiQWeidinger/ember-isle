// The stage of the morning (SC002.js): who is up and what they do, the healer at his window, and Ylvi's bedroom, which one looks into and flies
// into through its window. The town is the one of the game, and so are most of the people; when it is over all of it stands as the game knows it.
import { Matrix, Quaternion, Vector3 } from "../core/babylon.js";
import { curve } from "../core/cinema.js";
import { clamp, lerp, near, rad, smoothstep, wrap } from "../core/numbers.js";
import { createReach, LEGS } from "../core/reach.js";
import { shade, twin, uniform } from "../core/shade.js";
import { find, holder, inWorld, many, matrixOf, sibling, turnRound, whereIs } from "../core/space.js";
import { figureOf } from "./figure.js";
import { curtained } from "./kit.js";
import { floorAt } from "./levels.js";
import { NEST, PAVED } from "./plan.js";
import { SC001 } from "./SC001.js";

const UP = Vector3.UpReadOnly;
/** Meshy's open window: half of how wide and how high it is, aside: how far its opening is off its middle, and how high its middle is in a wall. */
const PANE = { x: 0.465, y: 0.412, aside: 0.038, high: 1.45, wall: -2.5 };
/** The two windows of the hall, in its own measures. size: of the room behind it, so that its window fits. */
const UPSTAIRS = { x: 0.44, y: 3.225, z: 3.4, size: 0.64 };
const BELOW = { x: -1.68, y: 1.84, z: 3.02, size: 0.8 };
const ANVIL = { x: 11.6, z: -7.6, turn: rad(200) }; // see OUTDOORS
const CART = { sides: [0.434, -0.433], axles: [-0.2074, -0.3324], r: 0.41, hitch: 1.05, lift: rad(17) };

/** game: from play.js, with the crowd and the first sequence's stage, dawn. */
export function createMorning(stage, game, kit, sequence) {
  const { scene, light, stock } = stage;
  const { place, crowd, cats, player, cast, dawn, fx } = game;
  const { houses } = place;
  const [home, loft] = ["home", "loft"].map((id) => houses.find(id));
  const added = [];
  const [spot, other, palm, ahead, right] = Array.from({ length: 5 }, () => new Vector3());
  let time = 0;
  let last = 0;
  const k = {}; // how far each track is, by name

  // ---- The people, as the sequence leads them
  const cast_ = new Map();
  function lead(id) {
    const person = crowd.find(id);
    const { way, face = [] } = sequence.people[id];
    const f = figureOf(person.actor, { thick: 0.025, wide: 0.12 });
    const at = curve(way.map(({ t, at: [x, z], rest }) => ({ t, at: [x, 0, z], rest: rest || way.length === 1 })));
    const one = { ...f, person, at, way, face, from: way[0].t, to: way.at(-1).t, heading: null, speed: 0, was: { gone: person.gone, house: person.house, x: person.pos.x, y: person.pos.y, z: person.pos.z, rest: person.rest } };
    Object.assign(person, { led: true, gone: false, house: undefined });
    person.play("stand");
    if (person.pole) person.pole.setEnabled(true);
    cast_.set(id, one);
    return one;
  }
  function walk(one, dt) {
    const { root } = one;
    const t = clamp(time, one.from, one.to);
    one.at(t, spot);
    const moved = dt > 0 ? Math.hypot(spot.x - root.position.x, spot.z - root.position.z) / dt : 0;
    one.speed = one.heading === null || moved > 6 ? 0 : moved;
    one.at(t + 0.15, other);
    const [dx, dz] = [other.x - spot.x, other.z - spot.z];
    const goes = Math.hypot(dx, dz) / 0.15;
    const [, fx_, fz] = one.face.filter(([from]) => from <= time).at(-1) ?? [0, other.x, other.z];
    const stands = one.face.length ? Math.atan2(fx_ - spot.x, fz - spot.z) : (one.heading ?? 0);
    const wants = goes > 0.25 ? Math.atan2(dx, dz) : stands;
    one.heading = one.heading === null ? wants : one.heading + wrap(wants - one.heading) * near(goes > 0.25 ? 9 : 4, dt);
    // Down and up the stairs evenly
    const ground = floorAt(spot.x, spot.z) + PAVED;
    one.ground = one.ground === undefined || Math.abs(ground - one.ground) > 1 ? ground : lerp(one.ground, ground, near(14, dt));
    root.position.set(spot.x, one.ground, spot.z);
    root.rotation.y = one.heading;
    one.actor.seen = time >= one.from || one.way.length > 1 ? time <= one.to + 0.05 || one.stays !== false : true;
    one.actor.update(dt, one.speed);
  }
  const sideOf = (root) => {
    ahead.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
    right.set(-ahead.z, 0, ahead.x);
  };
  /** A hand raised for a greeting. */
  function raise(one, much, high = 0.02) {
    if (much <= 0) return;
    sideOf(one.root);
    whereIs(one.head, spot).addInPlace(right.scale(0.36)).addInPlace(ahead.scale(0.24)).y += high;
    spot.addInPlace(right.scale(0.05 * Math.sin(time * 7) * much));
    one.hold("Right", spot, { palm: ahead, along: UP, k: much });
  }

  // ---- The farmer's cart
  const piece = (name, material = null) => {
    const mesh = sibling(kit[name][0]);
    if (material) mesh.material = material;
    light.shade([mesh]);
    added.push(mesh);
    return mesh;
  };
  const cart = holder("cart", scene, holder("cart body", scene));
  added.push(cart);
  const [tray] = cart.getChildren();
  tray.position.y = CART.r;
  const axle = (CART.axles[0] + CART.axles[1]) / 2;
  const load = (mesh, x, y, z, size, turn) => {
    mesh.parent = tray;
    mesh.position.set(x, y - CART.r, z - axle);
    mesh.scaling.setAll(size);
    mesh.rotation.y = turn;
  };
  load(piece("cart-body"), 0, 0, 0, 1, 0);
  load(piece("sacks"), 0, 0.6, -0.42, 0.62, 0.3);
  load(piece("bread-crate"), 0.02, 0.66, 0.14, 0.52, 1.5);
  const wheels = CART.sides.map((x, i) => {
    const wheel = piece("cart-wheel");
    wheel.parent = cart;
    wheel.position.set(x, CART.r, CART.axles[i] - axle);
    if (x > 0) wheel.rotation.y = Math.PI;
    return wheel;
  });
  const wheelTurn = [0, 0];
  let cartAt = null;
  function pull(farmer, dt) {
    const { root } = farmer;
    const lifted = smoothstep(time, 4.4, 5.4);
    if (!cartAt) cartAt = { x: root.position.x - Math.sin(root.rotation.y) * CART.hitch, z: root.position.z - Math.cos(root.rotation.y) * CART.hitch };
    const [dx, dz] = [root.position.x - cartAt.x, root.position.z - cartAt.z];
    const far = Math.hypot(dx, dz);
    const goes = far - CART.hitch;
    cartAt.x += (dx / far) * goes;
    cartAt.z += (dz / far) * goes;
    const rolls = clamp(Math.abs(goes) / Math.max(dt, 1e-3), 0, 2);
    const bumps = 0.006 * rolls * (Math.sin(time * 17) + Math.sin(time * 27.3 + 1));
    cart.position.set(cartAt.x, floorAt(cartAt.x, cartAt.z) + PAVED + Math.max(0, bumps), cartAt.z);
    cart.rotation.y = Math.atan2(dx, dz);
    cart.rotation.z = 0.009 * rolls * Math.sin(time * 13);
    tray.rotation.x = -CART.lift * lifted + bumps;
    wheels.forEach((wheel, i) => {
      wheelTurn[i] += (goes / CART.r) * (i ? 1 : -1);
      wheel.rotation.x = wheelTurn[i];
    });
    // Both hands round the shafts, one of them only when it does not greet
    sideOf(cart);
    const greets = (k.greet ?? 0) * (1 - (k.greeted ?? 0));
    farmer.bend(0.55 * (1 - lifted) + 0.12 * lifted);
    for (const [hand, x] of [["Left", 0.2], ["Right", -0.2]]) {
      const free = hand === "Right" ? greets : 0;
      inWorld(tray, x, 0.38 - CART.r, 0.98 - axle, other);
      farmer.hold(hand, other, { palm: hand === "Left" ? right : right.scale(-1), along: ahead, k: 1 - smoothstep(free, 0, 0.5), curl: 1.7 });
    }
    raise(farmer, greets);
    farmer.look(whereIs(dawn.ram.head, other), smoothstep(time, 4.8, 5.4) * (1 - smoothstep(time, 9, 9.8)));
  }

  // ---- The two at the gate
  const posts = [[dawn.ram, 1, -1.9], [dawn.jory, -1, 2]].map(([one, side, turn]) => ({ one, side, turn, from: null }));
  function guard(dt) {
    for (const { one, side, turn } of posts) {
      const post = posts.find((p) => p.one === one);
      const { root } = one;
      post.from ??= { x: root.position.x, z: root.position.z, a: root.rotation.y };
      const go = k.aside ?? 0;
      root.position.set(lerp(post.from.x, post.from.x + side * 0.18, go), 0, post.from.z);
      root.rotation.y = post.from.a + wrap(turn - post.from.a) * go;
      one.actor.update(dt, 0);
      one.step(dt, 1, {});
      whereIs(cast_.get("town-1").head, other);
      one.look(other, smoothstep(time, 4.4, 5.2) * (1 - smoothstep(time, 11, 12)));
      if (one === dawn.ram) {
        raise(one, (k.answer ?? 0) * (1 - (k.answered ?? 0)), 0.05);
      } else one.nod(0.3 * Math.sin(clamp((time - 7.4) / 0.9, 0, 1) * Math.PI));
    }
  }

  // ---- What the others do with their hands
  /** Turns a thing about a point, rad. */
  function turnAbout(thing, point, axis, angle) {
    const by = Quaternion.RotationAxis(axis, angle);
    thing.rotationQuaternion = by.multiply(Quaternion.RotationYawPitchRoll(thing.rotation.y, 0, 0));
    thing.position.subtractInPlace(point).applyRotationQuaternionInPlace(by).addInPlace(point);
  }
  /** Both hands at work on something before them, one after the other. */
  function works(one, { x = 0.2, y, z = 0.45, pace = 1.7, wide = 0.12, curl = 0.7, lift: up = 0.09 }, shift = 0) {
    sideOf(one.root);
    const face = ahead.clone();
    const across = right.clone();
    for (const [hand, s] of [["Left", -1], ["Right", 1]]) {
      const t = time * pace + shift + (s > 0 ? 1.7 : 0);
      const lift = Math.max(0, Math.sin(t));
      other.copyFrom(one.root.position).addInPlace(across.scale(s * x + wide * Math.sin(t * 0.61))).addInPlace(face.scale(z + 0.07 * Math.cos(t))).y += y + up * lift;
      one.hold(hand, other, { palm: UP.scale(-1), along: face, k: 1, curl: curl * (1 - 0.6 * lift) });
    }
  }
  /** A thing in both arms. wide, high: m from its middle and its foot to where the hands are. */
  function carries(one, thing, { ahead: far, up = 0, wide, high, wobble = 0, tilt = 0 }) {
    sideOf(one.root);
    const [face, across] = [ahead.clone(), right.clone()];
    whereIs(one.back, thing.position).addInPlace(face.scale(far)).y += up;
    thing.rotation.set(tilt, one.root.rotation.y, wobble);
    thing.computeWorldMatrix(true);
    for (const [hand, s] of [["Left", -1], ["Right", 1]]) {
      other.copyFrom(thing.position).addInPlace(across.scale(s * wide)).y += high + (s * wide * wobble);
      one.hold(hand, other, { palm: across.scale(-s), along: face, k: 1, curl: 0.5 });
    }
  }
  /** A stick, a sword or a handle in one hand. at: where the hand is; points: where its +y looks; flat: where its +z looks, at a right angle. */
  function grips(one, thing, hand, at, points, flat) {
    const s = hand === "Left" ? -1 : 1;
    const palm = flat.scale(-1);
    one.hold(hand, at, { palm, along: Vector3.Cross(palm, points).scaleInPlace(-s), k: 1, curl: 2.1, thumb: 0.6 });
    thing.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationQuaternionFromAxisToRef(Vector3.Cross(points, flat), points, flat, thing.rotationQuaternion);
    thing.position.copyFrom(at).addInPlace(flat.scale(0.02));
  }
  const crate = piece("supply-crate");
  function innkeeper(one) {
    const startled = (k.startle ?? 0) * (1 - (k.steady ?? 0));
    const wobble = startled * Math.sin(time * 11) + (k.startle ?? 0) * Math.exp(-(Math.max(0, time - 18.5)) * 2) * Math.sin((time - 18.5) * 8);
    one.bend(-0.08 - 0.22 * startled);
    one.lean(0.12 * wobble);
    carries(one, crate, { ahead: 0.47, up: 0.09 * startled, wide: 0.31, high: 0.1, wobble: 0.16 * wobble, tilt: -0.12 * startled });
    // After the children, and then he can only shake his head
    const amused = k.amused ?? 0;
    whereIs(cast_.get("child-2").head, other);
    one.look(other, (k.startle ?? 0) * (1 - smoothstep(amused, 0.75, 1)) * 0.8);
    one.shake(0.26 * Math.sin(amused * Math.PI * 5) * Math.sin(amused * Math.PI));
    one.nod(0.14 * Math.sin(amused * Math.PI));
  }
  const basket = piece("bread-basket");

  // ---- Wooden swords: one in the hand of each child, one that the smith looks over, and one that waits on his anvil
  const swords = ["child-1", "child-2", "korbi", "anvil"].map((who) => [who, piece("training-sword")]);
  const sword = Object.fromEntries(swords);
  const steel = kit.anvil[0].getBoundingInfo().maximum.y;
  sword.anvil.position.set(ANVIL.x, floorAt(ANVIL.x, ANVIL.z) + steel + 0.03, ANVIL.z);
  sword.anvil.rotation.set(Math.PI / 2, ANVIL.turn, 0);
  function chase(id, high, tilt) {
    const one = cast_.get(id);
    sideOf(one.root);
    const [face, across] = [ahead.clone(), right.clone()];
    const beat = Math.sin(time * 9.5 + high * 9);
    const small = one.tall ??= whereIs(one.head, spot).y - one.root.position.y;
    other.copyFrom(one.root.position).addInPlace(across.scale(small * 0.27)).addInPlace(face.scale(small * (0.24 + 0.05 * beat))).y += small * (high + 0.05 * beat);
    const points = UP.scale(Math.cos(tilt)).addInPlace(face.scale(Math.sin(tilt)));
    grips(one, sword[id], "Right", other.clone(), points, across);
  }

  // ---- Water for the flowers
  const can = piece("watering-can");
  function waters(one) {
    if (one.person.pole) one.person.pole.setEnabled(false); // no lamp to light now
    sideOf(one.root);
    const [face, across] = [ahead.clone(), right.clone()];
    const pours = 0.42 + 0.1 * Math.sin(time * 0.9);
    one.bend(0.22);
    one.nod(0.25);
    other.copyFrom(one.root.position).addInPlace(across.scale(0.14)).addInPlace(face.scale(0.42)).y += 1.12;
    one.hold("Right", other, { palm: UP, along: face, k: 1, curl: 1.8 });
    can.rotation.set(0, one.root.rotation.y - Math.PI / 2, 0); // its spout is at its side
    can.position.copyFrom(other);
    can.position.y -= 0.42;
    turnAbout(can, other, across, -pours);
  }
  function couple() {
    const [he, she] = [cast_.get("korbi"), cast_.get("sabri")];
    const meet = (k.smile ?? 0) * (1 - smoothstep(time, 27.6, 28.4));
    he.bend(0.2 * (1 - 0.6 * meet));
    // The blade lies across his left hand while he turns it over
    sideOf(he.root);
    const [face, across] = [ahead.clone(), right.clone()];
    const rolls = 0.5 * Math.sin(time * 0.9);
    const points = UP.scale(0.86).addInPlace(across.scale(-0.46)).addInPlace(face.scale(0.2)).normalize();
    const flat = Vector3.Cross(points, across).normalize().scaleInPlace(Math.cos(rolls)).addInPlace(Vector3.Cross(points, face).normalize().scaleInPlace(Math.sin(rolls))).normalize();
    const holds = he.root.position.add(across.scale(0.15)).addInPlace(face.scale(0.4));
    holds.y += 1.02;
    grips(he, sword.korbi, "Right", holds, points, flat);
    other.copyFrom(holds).addInPlace(points.scale(0.38)).addInPlace(face.scale(0.02));
    he.hold("Left", other, { palm: across, along: face.scale(0.8).addInPlace(UP.scale(0.6)), k: 1, curl: 0.9, thumb: 0.5 });
    he.look(whereIs(she.head, other), 0.9 * meet);
    he.nod(0.3 * (1 - meet));
    she.root.rotation.z = -0.15; // her shoulder at the post
    she.lean(0.1);
    she.look(whereIs(he.head, other), 0.8);
  }

  // ---- Rooms seen through a window: they stand behind it, a little smaller, and only what lies behind its opening is drawn
  const eye = stage.camera.position;
  /** at: middle of the window in the hall's own measures. Returns the matrix that puts a room there, the window of its back wall into the opening. x: of that window in the room. */
  function behind({ x, y, z, size }, middle, windowX) {
    const at = home.front(x, z, home.y + y);
    return Matrix.Translation(-middle - windowX, -PANE.high, -PANE.wall).multiply(Matrix.Compose(new Vector3(size, size, size), Quaternion.RotationAxis(UP, home.turn + Math.PI), at));
  }
  function openWindow(where, room, windowX, group = 0) {
    const at = home.front(where.x, where.z, home.y + where.y);
    const frame = piece("open-window");
    frame.position.copyFrom(at);
    frame.rotation.y = home.turn;
    frame.scaling.set(where.size, (where.size * PANE.y) / PANE.x, where.size);
    frame.renderingGroupId = group;
    const inverse = room.clone().invert();
    // Only what one sees through the front of the frame, whose beams hide the rest
    const looks = {
      uniforms: { throughEye: uniform(eye), throughBack: { value: inverse, type: "mat4" }, throughPane: uniform(new Vector3(windowX, PANE.high, PANE.wall)) },
      vertex: { pars: "varying vec3 throughAt;", end: "throughAt = worldPos.xyz;" },
      fragment: {
        pars: "varying vec3 throughAt;",
        begin: /* glsl */ `{
          vec3 a = (throughBack * vec4(throughEye, 1.0)).xyz, b = (throughBack * vec4(throughAt, 1.0)).xyz;
          vec2 at = mix(a.xy, b.xy, (throughPane.z - a.z) / (b.z - a.z)) - throughPane.xy;
          if (abs(at.x - ${PANE.aside}) > ${PANE.x.toFixed(3)} || abs(at.y) > ${PANE.y.toFixed(3)}) discard;
        }`,
      },
    };
    const materials = new Map();
    return (name, places) => {
      const mesh = sibling(kit[name][0]);
      const { material } = mesh;
      if (!materials.has(material)) {
        const own = shade(twin(material, `${material.name} through`), "through", looks);
        materials.set(material, name === "curtains" ? curtained(own) : own);
      }
      mesh.material = materials.get(material);
      many(mesh, places.map((matrix) => matrix.multiply(room)));
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.renderingGroupId = group; // 1: nothing of the hall itself is before it
      light.shade([mesh], { throws: false });
      added.push(mesh);
      return mesh;
    };
  }
  const middle = loft.toWorld(0, 0).x;
  const upstairs = behind(UPSTAIRS, middle, -1.25);
  const back = upstairs.clone().invert();
  const inRoom = matrixOf(middle, 0, 0);
  {
    const show = openWindow(UPSTAIRS, upstairs, middle - 1.25, 1);
    const all = new Map();
    for (const { piece: name, matrix } of houses.piecesOf(loft)) if (!/view/.test(name)) all.set(name, [...(all.get(name) ?? []), matrix]);
    for (const [name, places] of all) show(name, places);
  }
  // The healer's workroom, as much of it as one sees from outside
  const workroom = behind(BELOW, 0, 0);
  {
    const show = openWindow(BELOW, workroom, 0);
    const turned = (x, z, turn, y = 0, size = 1) => matrixOf(x, y, z, rad(turn), size);
    show("wall-view", [turned(0, -2.5, 180)]);
    show("wall", [turned(-2.4, -2.5, 180), turned(2.4, -2.5, 180), turned(-1.25, 1.1, 0), turned(1.25, 1.1, 0), turned(-2.5, 0, 90), turned(2.5, 0, 90), turned(-2.5, -2, 90), turned(2.5, -2, 90)]);
    show("floor", [turned(-1.25, -1.25, 0, 0.02), turned(1.25, -1.25, 0, 0.02), Matrix.RotationX(Math.PI).multiply(Matrix.Translation(-1.25, 2.7, -1)), Matrix.RotationX(Math.PI).multiply(Matrix.Translation(1.25, 2.7, -1))]);
    show("shelf", [turned(-0.75, 0.75, 180, 1.15), turned(1.0, 0.75, 180, 1.15)]);
    show("table", [turned(0, -1.55, 0, 0.12)]);
    show("flower-box", [turned(-0.95, -1.7, 0, 0.9, 0.5)]);
    show("hang-lantern", [turned(1.3, 0.2, 200, 0.9, 0.7)]);
    show("mortar", [turned(0.02, -1.42, 0, 0.12 + kit.table[0].getBoundingInfo().maximum.y, 0.85)]);
    show("bottle", [turned(0.42, -1.6, 20, 0.12 + kit.table[0].getBoundingInfo().maximum.y), turned(0.62, -1.45, 150, 0.12 + kit.table[0].getBoundingInfo().maximum.y, 0.8)]);
  }
  const oruun = crowd.find("halvard");
  const old = figureOf(oruun.actor, { thick: 0.025 });
  const stood = { house: oruun.house };
  function healer(dt) {
    const { root } = old;
    Vector3.TransformCoordinatesFromFloatsToRef(-0.05, 0.02, -0.72, workroom, spot);
    root.position.copyFrom(spot);
    root.scaling.setAll(BELOW.size);
    root.rotation.y = home.turn;
    old.actor.seen = time > 26 && time < sequence.cut;
    if (!old.actor.seen) return;
    old.actor.update(dt, 0);
    old.bend(0.3);
    works(old, { x: 0.14, y: 0.86, z: 0.36, pace: 2.6, wide: 0.05, curl: 1 });
    old.nod(0.25 + 0.1 * Math.sin(time * 0.8));
  }

  // ---- Ylvi
  const { actor } = cast.hero;
  const her = figureOf(actor, { thick: 0.02 });
  const legs = createReach(actor.model, LEGS);
  const hips = find(actor.model, /Hips$/);
  const lowered = new Vector3();
  /**
   * Any way of lying and sitting. hip: where her hips are; yaw: where she looks; back: rad she leans back, a quarter turn is lying;
   * feet: where her ankles are, left and right.
   */
  function rests({ hip, yaw, back: backwards, feet }) {
    const { root } = actor;
    root.rotation.set(0, yaw, 0);
    root.position.copyFrom(hip).subtractInPlace(whereIs(hips, lowered).subtractInPlace(root.position));
    sideOf(root);
    turnRound(hips, right.scale(-1), -backwards);
    ["Left", "Right"].forEach((side, i) => legs(side, feet[i]));
  }
  const BED_ = { hip: [NEST.x, 0.6, NEST.z + 0.06], up: [NEST.x, 0.52, NEST.z + 0.05], edge: [NEST.x - 0.5, 0.74, NEST.z + 0.28] };
  const mix = (a, b, v) => a.map((n, i) => lerp(n, b[i], v));
  const at = (p) => loft.toWorld(p[0], p[2], p[1]);
  let high = null; // m from the floor to her hips when she stands
  function ylvi(dt) {
    const { root } = actor;
    const [sit = 0, rub = 0, edge = 0, stand = 0, go = 0, stretch = 0] = ["sit", "rub", "edge", "stand", "walk", "stretch"].map((name) => k[name]);
    high ??= whereIs(hips, spot).y - root.position.y;
    const before = [NEST.x - 0.8, high, NEST.z + 0.28]; // where she stands up
    const breath = 0.012 * Math.sin(time * 1.9);
    if (stand < 1) {
      const lying = mix(BED_.hip, BED_.up, sit);
      const over = mix(lying, BED_.edge, edge);
      const hip = mix(over, before, stand);
      hip[1] += 0.17 * Math.sin(Math.sqrt(edge) * Math.PI);
      const yaw = lerp(0, -Math.PI / 2, edge);
      // Out from under the blanket and over the edge, one foot a little ahead of the other
      const feet = [0.09, -0.09].map((out, i) => {
        const v = smoothstep(edge, i ? 0 : 0.18, i ? 0.8 : 1);
        const inBed = [NEST.x + out, 0.36, NEST.z + 0.7];
        const floor = [NEST.x - 0.86, 0.1, NEST.z + 0.28 + out];
        const p = mix(inBed, floor, v);
        p[1] += 0.42 * Math.sin(Math.min(1, v * 1.25) * Math.PI) * (1 - v);
        return at(p);
      });
      rests({ hip: at(hip), yaw, back: lerp(1.12, 0.08, sit) - 0.28 * edge * Math.sin(stand * Math.PI) + breath, feet });
      her.bend(0.16 * sit * (1 - stand) - 0.06);
    } else {
      const from = [before[0], before[2]];
      const [x, z] = mix(from, NEST.stand, go);
      const heading = Math.atan2(NEST.stand[0] - from[0], NEST.stand[1] - from[1]);
      const p = loft.toWorld(x, z);
      root.position.set(p.x, 0, p.z);
      root.rotation.set(0, -Math.PI / 2 + wrap(heading + Math.PI / 2) * smoothstep(go, 0, 0.3), 0);
      root.rotation.y += wrap(rad(NEST.turn) - root.rotation.y) * smoothstep(go, 0.45, 1);
      her.step(dt, 1 - smoothstep(time, sequence.length - 0.6, sequence.length - 0.1), {});
    }
    // The back of her hands over her eyes, still half asleep
    const eyes = Math.sin(clamp(rub, 0, 1) * Math.PI) ** 0.6;
    sideOf(root);
    const [face, across] = [ahead.clone(), right.clone()];
    if (rub > 0 && rub < 1) for (const [hand, s] of [["Left", -1], ["Right", 1]]) {
      whereIs(her.head, other).addInPlace(face.scale(0.21)).addInPlace(across.scale(s * (0.045 + 0.018 * Math.sin(time * 9 + s)))).y += 0.2 + 0.014 * Math.cos(time * 9);
      her.hold(hand, other, { palm: face.scale(-1), along: across.scale(-s * 0.6).addInPlace(UP.scale(0.8)), k: eyes, curl: 2.2 * eyes });
    }
    her.nod(0.12 * eyes + 0.12 * sit * (1 - edge));
    if (sit < 1) her.shake(0.9 * (1 - smoothstep(sit, 0.1, 0.9)));
    const long = Math.sin(clamp(stretch, 0, 1) * Math.PI) ** 0.7;
    if (stretch > 0 && stretch < 1) {
      her.bend(-0.2 * long);
      for (const [hand, s] of [["Left", -1], ["Right", 1]]) {
        whereIs(her.head, other).addInPlace(across.scale(s * lerp(0.5, 0.4, long))).addInPlace(face.scale(-0.05)).y += lerp(-0.2, 0.6, long);
        her.hold(hand, other, { palm: across.scale(-s), along: UP, k: smoothstep(long, 0, 0.8), curl: 0.9 });
      }
    }
    if (stand > 0) her.look(loft.toWorld(-1.25, -2.6, 1.55), smoothstep(go, 0.2, 0.7) * (1 - smoothstep(time, sequence.length - 0.7, sequence.length)));
  }

  const inside = () => time >= sequence.cut;
  const morning = {
    rides: {
      ...dawn.rides,
      loft: { into: (v) => Vector3.TransformCoordinatesToRef(v.addInPlaceFromFloats(inside() ? 0 : middle, 0, 0), inside() ? inRoom : upstairs, v) },
    },
    does: {
      ...dawn.does,
      stage() {
        dawn.lighten();
        dawn.does.fetch();
        stock.want(["dawn", "memory", "sabri"]); // what flew above the valley is no longer seen
        for (const id of Object.keys(sequence.people)) lead(id);
        game.dress("night");
        cats.out = true;
        for (const [id, { way }] of Object.entries(sequence.cats)) cats.find(id).way = { curve: curve(way.map(({ t, at: [x, z], rest }) => ({ t, at: [x, 0, z], rest }))), from: way[0].t, to: way.at(-1).t };
        for (const id of ["kol", "jory"]) crowd.find(id).gone = true;
        Object.assign(oruun, { led: true });
        player.place(loft.toWorld(...NEST.stand).x, NEST.stand[1], rad(NEST.turn));
      },
      hand: () => (dawn.handed = true),
      peek() {},
      enter() {
        houses.enter(loft);
        houses.closed = houses.pierced = true;
        old.actor.seen = false;
      },
      inside: () => (houses.pierced = false),
      open: () => (houses.closed = false),
    },
    tracks: { ...dawn.tracks, ...Object.fromEntries([...new Set(sequence.tracks.map(({ do: name }) => name))].filter((name) => !(name in dawn.tracks)).map((name) => [name, (v) => (k[name] = v)])) },
    update(dt, now) {
      time = now;
      for (const id of Object.keys(sequence.cats)) cats.find(id).time = now;
      houses.parted = smoothstep(now, sequence.cut - 3, sequence.cut - 0.5) * (1 - smoothstep(now, sequence.cut + 1.5, sequence.cut + 4));
      if (!inside()) houses.breathe(dt);
      dawn.update(dt, SC001.length + now);
      if (dawn.handed && !inside()) guard(dt);
      place.day = smoothstep(now, sequence.cut, sequence.cut + 3); // the eye gets used to the room
      if (inside()) return ylvi(dt);
      for (const one of cast_.values()) walk(one, dt);
      pull(cast_.get("town-1"), dt);
      works(cast_.get("town-2"), { x: 0.26, y: 1.02, z: 0.5 });
      works(cast_.get("town-4"), { x: 0.2, y: 1.6, z: 0.35, pace: 1.1 });
      innkeeper(cast_.get("ferenc"));
      couple();
      chase("child-1", 0.95, 0.35);
      chase("child-2", 0.62, 1.2);
      waters(cast_.get("berta"));
      carries(cast_.get("maja"), basket, { ahead: 0.36, up: -0.14, wide: 0.19, high: 0.16 });
      healer(dt);
    },
    /** Everything is again as the game knows it, and she stands beside her bed. */
    end() {
      stock.want([]);
      stock.keep("props");
      game.dress("night");
      houses.parted = 0;
      cats.out = true;
      for (const id of Object.keys(sequence.cats)) {
        const cat = cats.find(id);
        const { at: [x, z] } = sequence.cats[id].way.at(-1);
        Object.assign(cat, { way: null, x, z });
      }
      for (const one of cast_.values()) {
        const { person, was } = one;
        one.root.rotation.z = 0;
        Object.assign(person, { led: false, gone: was.gone, house: was.house, rest: was.rest, heading: was.rest });
        person.stand(was.x, was.z, was.y);
        person.play(person.busy ?? "stand");
      }
      crowd.find("kol").gone = false;
      Object.assign(oruun, { led: false, ...stood });
      old.root.scaling.setAll(1);
      for (const one of added) if (!one.isDisposed()) one.dispose(true);
      houses.enter(loft);
      houses.closed = houses.pierced = false;
      place.day = 1;
    },
  };
  return morning;
}
