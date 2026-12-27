// Loads the characters and what they carry, and says which part of which clip is which move.
import { Matrix, Quaternion, Vector3 } from "../core/babylon.js";
import { backwards, clipOf, lasting, lengthOf, lent, moves as tracksOf, onTheSpot } from "../core/clips.js";
import { clamp } from "../core/numbers.js";
import { copyOf, find, meshesOf, show, turnOf, turnRound, whereIs } from "../core/space.js";
import { createActor } from "./actor.js";
import { loadHeroine } from "./dressed.js";
import { FIRE, ICE } from "./effects.js";
import { createFitted, createGrip } from "./hold.js";
import { createMouth } from "./mouth.js";
import { createSkin } from "./skin.js";

/** Going down on a knee is getting up, played backwards. */
function withSink(clips) {
  const rise = clips.find((c) => c.name === "rise");
  return rise ? [...clips, backwards(rise, "sink")] : clips;
}

/** Sideways with a drawn bow, to the left: she stands with her hips turned to the right, so her legs walk backwards. */
function sidestep(aim, walk, name) {
  const legs = tracksOf(/(Leg|Foot|ToeBase|Toe_End)$/);
  const steps = backwards(walk, name).targetedAnimations.filter((t) => legs(t) && t.animation.targetProperty !== "position");
  // As long as the steps; the arms breathe a little faster
  return clipOf(name, walk.getScene(), [...lasting(aim.targetedAnimations.filter((t) => !legs(t)), lengthOf(aim), lengthOf(walk)), ...steps]);
}
/** Walks with these legs under that upper body. */
function under(top, legs, name) {
  const low = tracksOf(/(Hips|Leg|Foot|ToeBase|Toe_End)$/);
  return clipOf(name, legs.getScene(), [...lasting(top.targetedAnimations.filter((t) => !low(t)), lengthOf(top), lengthOf(legs)), ...legs.targetedAnimations.filter(low)]);
}

/** The string is part of Meshy's bow: its points follow the arrow's nock. Returns (pull 0..1, nock: a node). */
function createString(bow, { x, z, top, bottom }) {
  const [mesh] = meshesOf(bow);
  mesh.makeGeometryUnique();
  const place = Float32Array.from(mesh.getVerticesData("position"));
  mesh.setVerticesData("position", place, true);
  const rest = place.slice();
  const points = [];
  for (let i = 0; i < rest.length / 3; i++) if (Math.abs(rest[i * 3] - x) < 0.007 && Math.abs(rest[i * 3 + 2]) < 0.009 && rest[i * 3 + 1] > bottom[1] && rest[i * 3 + 1] < top[1]) points.push(i);
  const [at, back] = [new Vector3(), new Matrix()];
  let pulled = false;
  return (pull, nock) => {
    if (!pull && !pulled) return;
    pulled = pull > 0;
    Vector3.TransformCoordinatesToRef(whereIs(nock, at), mesh.computeWorldMatrix(true).invertToRef(back), at);
    const high = clamp(at.y, bottom[1] + 0.05, top[1] - 0.05);
    for (const i of points) {
      const y = rest[i * 3 + 1];
      const k = pull * (y > high ? (top[1] - y) / (top[1] - high) : (y - bottom[1]) / (high - bottom[1]));
      place[i * 3] = rest[i * 3] + (at.x - x) * k;
      place[i * 3 + 2] = rest[i * 3 + 2] + (at.z - z) * k;
    }
    mesh.updateVerticesData("position", place);
  };
}

/** The lantern hangs upright from her hand and sways when she moves. */
const [hung, before, now] = [new Quaternion(), new Quaternion(), new Vector3()];
function hang(group, heading, swing, dt) {
  whereIs(group, now);
  const ahead = dt > 0 ? ((now.x - swing.last.x) * Math.sin(heading) + (now.z - swing.last.z) * Math.cos(heading)) / dt : 0;
  swing.last.copyFrom(now);
  const drag = clamp(ahead * 0.09, -0.45, 0.45);
  swing.speed += ((drag - swing.turn) * 60 - swing.speed * 5) * Math.min(dt, 0.03);
  swing.turn = clamp(swing.turn + swing.speed * dt, -0.7, 0.7);
  Quaternion.RotationYawPitchRollToRef(heading, swing.turn, 0, hung);
  turnOf(group.parent, before).conjugateInPlace().multiplyToRef(hung, group.rotationQuaternion);
}

/**
 * How a clip becomes an attack: its contact comes `lead` seconds after it starts, whatever the clip's own speed is.
 * from: s into the clip where the attack begins.
 */
function attack(actor, times, clip, lead, extra = {}) {
  const { hit = 0, from = 0 } = times?.[clip] ?? {};
  if (!actor.has(clip) || !hit) return { clip, hit: lead, rate: 1, ...extra };
  const rate = clamp((hit - from) / lead, 0.55, 2.2);
  return { clip, hit, rate, ...extra };
}

/** The town loads just the heroine and the fox, and lends her its lamp. The fight also supplies the belt items. night: see loadHeroine(). */
export async function loadCast({ stage, load, items, texture, times, night = null, who = ["hero", "fox", "golem", "rival", "dragon"] }) {
  const paces = (file) => ({ walk: times[file]?.walk?.pace ?? 1.3, run: times[file]?.run?.pace ?? 3.6 });

  /** A second picture for a model, on the same coordinates as its own. Without it the shader's colours do. */
  const other = (name) => texture(`characters/${name}.webp`).catch(() => null);
  /** Its skin, with a shadow. */
  const skinOf = (model, how) => {
    const skin = createSkin(model, how);
    stage.light.shade(skin.meshes);
    for (const mesh of skin.meshes) if (mesh.skeleton) mesh.alwaysSelectAsActiveMesh = true; // its box does not follow the moves
    return skin;
  };

  // ---- The heroine: body and clothes of the dressing room, with the moves of a fighter
  async function heroine() {
    const parts = { body: "body", band: "band", coat: "tunic", trousers: "trousers", boots: "boots" }; // material -> name of its pictures
    const looks = {};
    const [body, moves, more, sword, shield, bow, arrow, quiver, hammer, lantern] = await Promise.all([
      loadHeroine(stage, night), load("heroine-moves"), load("heroine-item-moves"), load("sword"), load("shield"),
      ...["bow", "arrow", "quiver", "hammer", "lantern"].map((name) => items?.[name].then(({ root }) => copyOf(root))),
      ...Object.entries(parts).map(async ([material, name]) => {
        const [ice, frozen] = await Promise.all([other(`heroine-ice-${name}`), other(`heroine-frozen-${name}`)]);
        if (ice && frozen) looks[material] = { ice, frozen };
      }),
    ]);
    const { nodes } = body;
    const named = Object.entries(body.moves).map(([name, clip]) => lent(clip, name, nodes));
    onTheSpot(named.find((c) => c.name === "jump"), nodes.get("mixamorig:Hips").position.y);
    const fresh = [...moves.moves, ...more.moves].filter((c) => !named.some((n) => n.name === c.name)).map((clip) => lent(clip, clip.name, nodes));
    const t = times.heroine;
    const clips = [...named, ...fresh];
    const clip = (name) => clips.find((c) => c.name === name);
    clips.push(sidestep(clip("bow-aim"), clip("walk"), "bow-side"));
    clips.push(under(clip("lantern-hold"), clip("walk"), "lantern-walk"), under(clip("lantern-hold"), clip("blockside"), "lantern-side"));
    const pace = (name) => t[name]?.pace;
    const actor = createActor(body.root, clips, {
      paces: { walk: 1, run: 3.53, blockwalk: pace("blockwalk"), blockside: pace("blockside"), "bow-forward": pace("bow-forward"), "bow-back": pace("bow-back"), "bow-side": 1, "lantern-side": pace("blockside") },
      guards: {
        shield: { still: "block", walk: "blockwalk", side: "blockside" },
        bow: { still: "bow-aim", walk: "bow-forward", back: "bow-back", side: "bow-side" },
        lantern: { still: "lantern-hold", walk: "lantern-walk", side: "lantern-side" },
      },
      upper: ["bow-shot"],
    });
    const skin = skinOf(body.root, { glow: 0, bare: ["body"], looks, even: 0.4 });
    sword.put();
    shield.put();
    const arms = [sword.root, shield.root, bow, arrow, quiver, hammer, lantern].filter(Boolean).map((thing) => skinOf(thing, { glow: 0 }));
    const mouth = createMouth(body.root, t);
    const fit = (side, thing, how, grip) => createFitted(body.root, side, thing, how, grip);
    const { items: at } = t;
    const lamp = (thing) => [fit("Left", thing, at.lantern, at.lantern.grip)];
    const sets = {
      sword: [fit("Right", sword.root, t.sword, t.grip), fit("Left", shield.root, t.shield, t.grip)],
    };
    if (items) Object.assign(sets, {
      bow: [fit("Left", bow, at.bow, at.bow.grip), fit("Right", arrow, at.arrow, at.bow.grip), fit("Back", quiver, at.quiver)],
      hammer: [fit("Right", hammer, at.hammer, at.hammer.grip)],
      lantern: lamp(lantern),
    });
    const second = items && createGrip(body.root, "Left", at.hammer.grip); // the other hand on the shaft
    const string = items && createString(bow, at.bow.string);
    const nock = sets.bow?.[1];
    let hand = "sword";
    let lean = 0; // rad she bends back or forward to aim
    const back = ["Spine", "Spine1", "Spine2"].map((name) => nodes.get(`mixamorig:${name}`));
    const axis = new Vector3();
    const swing = { turn: 0, speed: 0, last: new Vector3() }; // of the lantern

    const edge = { base: new Vector3(), tip: new Vector3(), on: false, color: FIRE }; // of the weapon, for fx.trail()
    const blows = ["slash1", "slash2", "slash3"].map((clip, i) => {
      const { hit = 0.45, from, to } = t?.[clip] ?? {};
      const lead = [0.19, 0.2, 0.26][i];
      const rate = 1.25;
      const start = Math.max(from ?? 0, hit - lead * rate);
      const lands = (hit - start) / rate;
      const end = to ?? Math.min(actor.length(clip), hit + 0.5);
      return { clip, from: start, to: end, rate, hit: lands, next: lands + [0.13, 0.13, 0.3][i], length: lands + 0.34, damage: [1, 1, 2][i], speed: [4.2, 4, 5.4][i], reach: 1.35 };
    });
    // Slow, without a shield and weaker in an opening, but it goes through ice: breaks says how much more gets through armour. The last
    // blow of the row staggers him (foe.stagger, if he has it)
    const hammering = [["hammer-swing", 0.36, 1.5], ["hammer-chop", 0.42, 2.5], ["hammer-spin", 0.5, 2.5]].map(([clip, lead, damage], i) => {
      const { hit } = t[clip];
      const rate = 1.2;
      const from = Math.max(0, hit - lead * rate);
      const lands = (hit - from) / rate;
      return { clip, from, to: actor.length(clip), rate, hit: lands, next: lands + [0.3, 0.42, 0.45][i], length: lands + 0.5, damage, breaks: 1.6, staggers: i === 2, speed: [2.6, 3, 2.4][i], reach: [1.5, 1.6, 1.7][i] };
    });
    const air = { from: 0.45, to: 0.82 };
    return {
      actor, skin, body, edge, mouth, dress: body.dress, garment: body.garment,
      armed: true, // false: she has no sword and no shield yet
      voice: null, // how she sounds while she speaks
      moves: { run: 4.5, blows, air, bow: t["bow-shot"] },
      hammering,
      /** What she holds: sword, bow, hammer or lantern. here: its pictures are there. */
      hold(id, here = true) {
        hand = id;
        for (const [name, set] of Object.entries(sets)) for (const { group } of set) show(group, name === id && here && (id !== "sword" || this.armed));
      },
      /** Something the story hands her, to hold like her own lantern: its grip at the origin. */
      lend(thing) {
        sets.lantern = lamp(thing);
      },
      nocked: false, // an arrow lies on the string
      pull: 0, // 0 to 1, how far the string follows it
      pitch: null, // rad she aims upwards, or null
      /** Where the arrow lies, into a vector. */
      nock: (into) => whereIs(nock.group, into),
      lampAt: (into) => whereIs(sets.lantern[0].group, into),
      update(dt, speed, blow) {
        const holds = sets[hand];
        mouth?.before();
        actor.update(dt, speed);
        lean += ((this.pitch ?? 0) - lean) * Math.min(1, dt * (this.pitch === null ? 7 : 14));
        if (Math.abs(lean) > 0.004) {
          const turn = actor.root.rotation.y;
          axis.set(-Math.cos(turn), 0, Math.sin(turn)); // to her right
          for (const bone of back) turnRound(bone, axis, lean / back.length);
        }
        mouth?.after(dt, skin.solid.value > 0.1 ? null : this.voice);
        const bare = hand === "sword" && !this.armed;
        if (!items) for (const hold of holds) show(hold.group, !bare);
        if (!bare) for (const hold of holds) hold.close();
        if (hand === "hammer" && actor.move?.startsWith("hammer") && actor.time > 0.15) second.close();
        if (hand === "bow") {
          show(nock.group, this.nocked && sets.bow[0].group.isEnabled(false));
          string(this.pull, nock.group);
        }
        if (hand === "lantern") hang(sets.lantern[0].group, actor.root.rotation.y, swing, dt);
        for (const one of arms) {
          one.frost.value = skin.frost.value;
          one.solid.value = skin.solid.value;
        }
        const [from, to] = hand === "hammer" ? [0.35, 0.6] : [0.16, 0.62];
        holds[0].point(from, edge.base);
        holds[0].point(to, edge.tip);
        edge.on = Boolean(blow && blow.time > blow.hit - 0.14 && blow.time < blow.hit + 0.12);
      },
    };
  }

  async function fox() {
    const [model, ice, frozen] = await Promise.all([load("fox"), other("fox-ice"), other("fox-frozen")]);
    const actor = createActor(model.put(), model.moves, { paces: paces("fox"), quickest: 1.7 });
    const skin = skinOf(model.root, { glow: 0, tail: 0.5, even: 0.4, looks: ice && frozen && { fox: { ice, frozen } } });
    const bites = ["bite", "bite2"].filter(actor.has).map((clip) => {
      const hit = times.fox?.[clip]?.hit ?? 0.2;
      const rate = clamp(hit / 0.2, 0.8, 1.5);
      const lands = hit / rate;
      return { clip, from: 0, to: actor.length(clip), rate, hit: lands, next: lands + 0.24, length: lands + 0.36, damage: 0.5, speed: 8.5, reach: 0.95 };
    });
    return {
      actor, skin,
      moves: { run: 5, blows: bites, air: times.fox?.leap?.off ? { from: times.fox.leap.off, to: times.fox.leap.land } : undefined },
      update: (dt, speed) => actor.update(dt, speed),
    };
  }

  async function golem() {
    const model = await load("golem");
    const actor = createActor(model.put(), withSink(model.moves), { paces: paces("golem") });
    const t = times.golem;
    return {
      actor,
      skin: skinOf(model.root, { glow: 1, all: 1, even: 1 }),
      push: t.push, // when and where his hands move the gate
      moves: { slam: attack(actor, t, "slam", 1.2, { ahead: 1.1 }), sweep: attack(actor, t, "sweep", 0.85) },
      update: (dt, speed) => actor.update(dt, speed),
    };
  }

  async function rival() {
    const [model, staff, emberMap] = await Promise.all([load("rival"), load("staff"), other("rival-ember")]);
    const actor = createActor(model.put(), withSink(model.moves), { paces: paces("rival") });
    staff.put();
    const skin = skinOf(model.root, { emberMap, glow: 0.8 });
    const staffSkin = skinOf(staff.root, { glow: 1.2, all: 1 });
    const t = times.rival;
    const hold = createFitted(model.root, "Right", staff.root, t.staff, t.grip);
    const mouth = createMouth(model.root, t);
    const edge = { base: new Vector3(), tip: new Vector3(), on: false, color: ICE }; // of the weapon, for fx.trail()
    const cast = {
      actor, skin, edge,
      staff: hold,
      voice: null, // how the rival sounds while speaking
      armed: true, // false: the staff is gone
      swing: 0, // s the staff leaves a streak
      moves: { top: t.leap?.top ?? 0.75, cast: attack(actor, t, "cast", 0.95), slam: attack(actor, t, "slam", 0.95), sweep: attack(actor, t, "sweep", 0.62) },
      update(dt, speed) {
        mouth?.before();
        actor.update(dt, speed);
        mouth?.after(dt, cast.voice);
        const holds = cast.armed && !t.emptyHands?.includes(actor.move);
        show(staff.root, holds);
        if (holds) hold.close();
        staffSkin.ember.value = skin.ember.value;
        cast.swing -= dt;
        hold.point(0.35, edge.base);
        hold.point(0.95, edge.tip);
        edge.on = cast.swing > 0;
      },
    };
    return cast;
  }

  async function dragon() {
    const [model, emberMap, emberGlow] = await Promise.all([load("dragon"), other("dragon-ember"), other("dragon-ember-glow")]);
    const actor = createActor(model.put(), model.moves, { paces: paces("dragon") });
    const t = times.dragon;
    const joint = (pattern) => find(model.root, pattern);
    const head = joint(/^head$|Head$/i);
    const snout = joint(/^mouth$/i) ?? head;
    const necks = [];
    for (let b = head; b && necks.length < 4 && /head|neck/i.test(b.name); b = b.parent) necks.push(b);
    const axis = new Vector3();
    const now = { yaw: 0, pitch: 0 };
    const cast = {
      actor,
      skin: skinOf(model.root, { glow: 0.9, emberMap, emberGlow, even: 0.4 }),
      look: null, // { yaw, pitch }: where the head points while the breath sweeps
      mouth: (into) => whereIs(snout, into),
      moves: {
        claw: attack(actor, t, "claw", 0.8), tail: attack(actor, t, "tail", 0.85), breath: attack(actor, t, "breath", 1.0), dive: t?.dive?.hit ?? 0.34,
      },
      update(dt, speed) {
        actor.update(dt, speed);
        for (const key of ["yaw", "pitch"]) now[key] += ((cast.look?.[key] ?? 0) - now[key]) * Math.min(1, dt * 9);
        if (Math.abs(now.yaw) + Math.abs(now.pitch) < 0.01) return;
        const h = actor.root.rotation.y + now.yaw;
        for (const b of necks) {
          turnRound(b, axis.set(0, 1, 0), now.yaw / necks.length);
          turnRound(b, axis.set(Math.cos(h), 0, -Math.sin(h)), now.pitch / necks.length);
        }
      },
    };
    return cast;
  }

  const makers = { hero: heroine, fox, golem, rival, dragon };
  return Object.fromEntries(await Promise.all(
    who.map(async (name) => [name, await makers[name]()]),
  ));
}
