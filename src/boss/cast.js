// Loads the characters and what they carry, and says which part of which clip is which move.
import * as THREE from "three";
import { createActor } from "./actor.js";
import { FIRE, ICE } from "./effects.js";
import { createFitted, createGrip } from "./hold.js";
import { createMouth } from "./mouth.js";
import { createSkin } from "./skin.js";
import { loadCharacter } from "../wardrobe/character.js";
import { createWardrobe } from "../wardrobe/wardrobe.js";
import manifest from "../wardrobe/manifest.json";

const { clamp } = THREE.MathUtils;

/** Leaves out the up and down of the hips above standing height: in the air the game moves her itself. */
function onTheSpot(clip, standing) {
  for (const track of clip.tracks) {
    if (!/Hips\.position$/.test(track.name)) continue;
    for (let i = 0; i < track.values.length; i += 3) track.values[i + 1] = Math.min(track.values[i + 1], standing);
  }
  return clip;
}

/** The same move from its end to its beginning. */
function backwards(clip, name) {
  const tracks = clip.tracks.map((track) => {
    const turned = track.clone();
    const n = track.getValueSize();
    const count = track.times.length;
    for (let i = 0; i < count; i++) {
      turned.times[i] = clip.duration - track.times[count - 1 - i];
      for (let k = 0; k < n; k++) turned.values[i * n + k] = track.values[(count - 1 - i) * n + k];
    }
    return turned;
  });
  return new THREE.AnimationClip(name, clip.duration, tracks);
}
/** Going down on a knee is getting up, played backwards. */
function withSink(clips) {
  const rise = clips.find((c) => c.name === "rise");
  return rise ? [...clips, backwards(rise, "sink")] : clips;
}

/** Sideways with a drawn bow, to the left: she stands with her hips turned to the right, so her legs walk backwards. */
function sidestep(aim, walk, name) {
  const legs = /(Leg|Foot|ToeBase|Toe_End)\.quaternion$/;
  const steps = backwards(walk, name).tracks.filter((t) => legs.test(t.name));
  // As long as the steps; the arms breathe a little faster
  const rest = aim.tracks.filter((t) => !legs.test(t.name)).map((t) => {
    const copy = t.clone();
    copy.times = copy.times.map((s) => (s * walk.duration) / aim.duration);
    return copy;
  });
  return new THREE.AnimationClip(name, walk.duration, [...rest, ...steps]);
}
/** Walks with these legs under that upper body. */
function under(top, legs, name) {
  const low = /(Hips|Leg|Foot|ToeBase|Toe_End)\./;
  const high = top.tracks.filter((t) => !low.test(t.name)).map((t) => {
    const copy = t.clone();
    copy.times = copy.times.map((s) => (s * legs.duration) / top.duration);
    return copy;
  });
  return new THREE.AnimationClip(name, legs.duration, [...high, ...legs.tracks.filter((t) => low.test(t.name))]);
}

/** The string is part of Meshy's bow: its points follow the arrow's nock. Returns (pull 0..1, nock: Object3D). */
function createString(bow, { x, z, top, bottom }) {
  let mesh = null;
  bow.traverse((o) => o.isMesh && (mesh = o));
  mesh.geometry = mesh.geometry.clone();
  const place = mesh.geometry.attributes.position;
  const rest = place.array.slice();
  const points = [];
  for (let i = 0; i < place.count; i++) if (Math.abs(rest[i * 3] - x) < 0.007 && Math.abs(rest[i * 3 + 2]) < 0.009 && rest[i * 3 + 1] > bottom[1] && rest[i * 3 + 1] < top[1]) points.push(i);
  const at = new THREE.Vector3();
  let pulled = false;
  return (pull, nock) => {
    if (!pull && !pulled) return;
    pulled = pull > 0;
    mesh.worldToLocal(nock.getWorldPosition(at));
    const high = clamp(at.y, bottom[1] + 0.05, top[1] - 0.05);
    for (const i of points) {
      const y = rest[i * 3 + 1];
      const k = pull * (y > high ? (top[1] - y) / (top[1] - high) : (y - bottom[1]) / (high - bottom[1]));
      place.setX(i, rest[i * 3] + (at.x - x) * k);
      place.setZ(i, rest[i * 3 + 2] + (at.z - z) * k);
    }
    place.needsUpdate = true;
  };
}

/** The lantern hangs upright from her hand and sways when she moves. */
const [hung, before, now] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3()];
const level = new THREE.Euler(0, 0, 0, "YXZ");
function hang(group, heading, swing, dt) {
  group.getWorldPosition(now);
  const ahead = dt > 0 ? ((now.x - swing.last.x) * Math.sin(heading) + (now.z - swing.last.z) * Math.cos(heading)) / dt : 0;
  swing.last.copy(now);
  const drag = clamp(ahead * 0.09, -0.45, 0.45);
  swing.speed += ((drag - swing.turn) * 60 - swing.speed * 5) * Math.min(dt, 0.03);
  swing.turn = clamp(swing.turn + swing.speed * dt, -0.7, 0.7);
  group.parent.getWorldQuaternion(before).invert();
  group.quaternion.copy(before.multiply(hung.setFromEuler(level.set(swing.turn, heading, 0, "YXZ"))));
  group.updateMatrixWorld(true);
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

/** The town loads just the heroine and the fox, and lends her its lamp. The fight also supplies the belt items. */
export async function loadCast({ scene, loader, load, items, texture, times, ready, who = ["hero", "fox", "golem", "rival", "dragon"] }) {
  const paces = (file) => ({ walk: times[file]?.walk?.pace ?? 1.3, run: times[file]?.run?.pace ?? 3.6 });

  /** A second picture for a model, on the same coordinates as its own. Without it the shader's colours do. */
  const other = (name) =>
    texture(`characters/${name}.webp`).then(
      (picture) => Object.assign(picture, { flipY: false }),
      () => null,
    );

  // ---- The heroine: body and clothes of the dressing room, with the moves of a fighter
  async function heroine() {
    const parts = { body: "body", band: "band", coat: "tunic", trousers: "trousers", boots: "boots" }; // material -> name of its pictures
    const looks = {};
    const [body, moves, more, sword, shield, bow, arrow, quiver, hammer, lantern] = await Promise.all([
      loadCharacter(loader, manifest.body), load("heroine-moves"), load("heroine-item-moves"), load("sword"), load("shield"),
      ...["bow", "arrow", "quiver", "hammer", "lantern"].map((name) => items?.[name].then((gltf) => gltf.scene.clone(true))),
      ...Object.entries(parts).map(async ([material, name]) => {
        const [ice, frozen] = await Promise.all([other(`heroine-ice-${name}`), other(`heroine-frozen-${name}`)]);
        if (ice && frozen) looks[material] = { ice, frozen };
      }),
    ]);
    const wardrobe = createWardrobe({ character: body, items: manifest.items, loader, prepare: async () => {} });
    for (const id of manifest.body.wears) await wardrobe.equip(id);
    body.mixer.stopAllAction();
    const named = Object.entries(manifest.body.moves).map(([name, clip]) => {
      const copy = THREE.AnimationClip.findByName(body.clips, clip).clone();
      copy.name = name;
      return copy;
    });
    const hips = body.skeleton.bones[0].position.y;
    onTheSpot(named.find((c) => c.name === "jump"), hips);
    const fresh = [...moves.animations, ...more.animations].filter((c) => !named.some((n) => n.name === c.name));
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
    const skin = createSkin(body.root, { glow: 0, bare: ["body"], looks, even: 0.4 });
    const arms = [sword.scene, shield.scene, bow, arrow, quiver, hammer, lantern].filter(Boolean).map((thing) => createSkin(thing, { glow: 0 }));
    const mouth = createMouth(body.root, t);
    const fit = (side, thing, how, grip) => createFitted(body.root, side, thing, how, grip);
    const { items: at } = t;
    const lamp = (thing) => [fit("Left", thing, at.lantern, at.lantern.grip)];
    const sets = {
      sword: [fit("Right", sword.scene, t.sword, t.grip), fit("Left", shield.scene, t.shield, t.grip)],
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
    const back = ["Spine", "Spine1", "Spine2"].map((name) => ({ bone: body.root.getObjectByName(`mixamorig${name}`), clean: new THREE.Quaternion() }));
    let bent = false;
    const [q, parentQ, axis] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3()];
    let swing = { turn: 0, speed: 0, last: new THREE.Vector3() }; // of the lantern
    for (const thing of [sword.scene, shield.scene, bow, arrow, quiver, hammer, lantern]) thing?.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));

    const edge = { base: new THREE.Vector3(), tip: new THREE.Vector3(), on: false, color: FIRE }; // of the weapon, for fx.trail()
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
      actor, skin, body, edge, mouth,
      armed: true, // false: she has no sword and no shield yet
      voice: null, // how she sounds while she speaks
      moves: { run: 4.5, blows, air, bow: t["bow-shot"] },
      hammering,
      /** What she holds: sword, bow, hammer or lantern. here: its pictures are there. */
      hold(id, here = true) {
        if (id !== hand) for (const hold of sets[hand]) hold.release();
        hand = id;
        for (const [name, set] of Object.entries(sets)) for (const { group } of set) group.visible = name === id && here && (id !== "sword" || this.armed);
      },
      /** Something the story hands her, to hold like her own lantern: its grip at the origin. */
      lend(thing) {
        sets.lantern = lamp(thing);
      },
      nocked: false, // an arrow lies on the string
      pull: 0, // 0 to 1, how far the string follows it
      pitch: null, // rad she aims upwards, or null
      /** Where the arrow lies, into a vector. */
      nock: (into) => nock.group.getWorldPosition(into),
      lampAt: (into) => sets.lantern[0].group.getWorldPosition(into),
      update(dt, speed, blow) {
        const holds = sets[hand];
        for (const hold of holds) hold.release();
        second?.release();
        mouth?.before();
        if (bent) for (const { bone, clean } of back) bone.quaternion.copy(clean);
        actor.update(dt, speed);
        lean += ((this.pitch ?? 0) - lean) * Math.min(1, dt * (this.pitch === null ? 7 : 14));
        bent = Math.abs(lean) > 0.004;
        if (bent) {
          actor.root.updateWorldMatrix(true, true);
          const turn = actor.root.rotation.y;
          axis.set(-Math.cos(turn), 0, Math.sin(turn)); // to her right
          for (const { bone, clean } of back) {
            clean.copy(bone.quaternion);
            bone.parent.getWorldQuaternion(parentQ).invert();
            bone.quaternion.premultiply(q.setFromAxisAngle(axis.clone().applyQuaternion(parentQ), lean / back.length));
            bone.updateMatrixWorld(true);
          }
        }
        mouth?.after(dt, skin.solid.value > 0.1 ? null : this.voice);
        actor.root.updateWorldMatrix(true, true);
        const bare = hand === "sword" && !this.armed;
        if (!items) for (const hold of holds) hold.group.visible = !bare;
        if (!bare) for (const hold of holds) hold.close();
        if (hand === "hammer" && actor.move?.startsWith("hammer") && actor.time > 0.15) second.close();
        if (hand === "bow") {
          nock.group.visible = this.nocked && sets.bow[0].group.visible;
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
    const [gltf, ice, frozen] = await Promise.all([load("fox"), other("fox-ice"), other("fox-frozen")]);
    const actor = createActor(gltf.scene, gltf.animations, { paces: paces("fox"), quickest: 1.7 });
    const skin = createSkin(gltf.scene, { glow: 0, tail: 0.5, even: 0.4, looks: ice && frozen && { fox: { ice, frozen } } });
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
    const gltf = await load("golem");
    const actor = createActor(gltf.scene, withSink(gltf.animations), { paces: paces("golem") });
    const t = times.golem;
    return {
      actor,
      skin: createSkin(gltf.scene, { glow: 1, all: 1, even: 1 }),
      push: t.push, // when and where his hands move the gate
      moves: { slam: attack(actor, t, "slam", 1.2, { ahead: 1.1 }), sweep: attack(actor, t, "sweep", 0.85) },
      update: (dt, speed) => actor.update(dt, speed),
    };
  }

  async function rival() {
    const [gltf, staff, emberMap] = await Promise.all([load("rival"), load("staff"), other("rival-ember")]);
    const actor = createActor(gltf.scene, withSink(gltf.animations), { paces: paces("rival") });
    const skin = createSkin(gltf.scene, { emberMap, glow: 0.8 });
    staff.scene.traverse((o) => o.isMesh && (o.castShadow = true));
    const staffSkin = createSkin(staff.scene, { glow: 1.2, all: 1 });
    const t = times.rival;
    const hold = createFitted(gltf.scene, "Right", staff.scene, t.staff, t.grip);
    const mouth = createMouth(gltf.scene, t);
    const edge = { base: new THREE.Vector3(), tip: new THREE.Vector3(), on: false, color: ICE }; // of the weapon, for fx.trail()
    const cast = {
      actor, skin, edge,
      staff: hold,
      voice: null, // how the rival sounds while speaking
      armed: true, // false: the staff is gone
      swing: 0, // s the staff leaves a streak
      moves: { top: t.leap?.top ?? 0.75, cast: attack(actor, t, "cast", 0.95), slam: attack(actor, t, "slam", 0.95), sweep: attack(actor, t, "sweep", 0.62) },
      update(dt, speed) {
        hold.release();
        mouth?.before();
        actor.update(dt, speed);
        mouth?.after(dt, cast.voice);
        actor.root.updateWorldMatrix(true, true);
        const holds = cast.armed && !t.emptyHands?.includes(actor.move);
        staff.scene.visible = holds;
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
    const [gltf, emberMap, emberGlow] = await Promise.all([load("dragon"), other("dragon-ember"), other("dragon-ember-glow")]);
    const actor = createActor(gltf.scene, gltf.animations, { paces: paces("dragon") });
    const t = times.dragon;
    const bone = (pattern) => {
      let found = null;
      gltf.scene.traverse((o) => o.isBone && !found && pattern.test(o.name) && (found = o));
      return found;
    };
    const head = bone(/^head$|Head$/i);
    const snout = bone(/^mouth$/i) ?? head;
    const necks = [];
    for (let b = head; b?.isBone && necks.length < 4 && /head|neck/i.test(b.name); b = b.parent) necks.push(b);
    const clean = necks.map((b) => b.quaternion.clone());
    const [q, parentQ, axis] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3()];
    let turned = false;
    const now = { yaw: 0, pitch: 0 };
    const cast = {
      actor,
      skin: createSkin(gltf.scene, { glow: 0.9, emberMap, emberGlow, even: 0.4 }),
      look: null, // { yaw, pitch }: where the head points while the breath sweeps
      mouth: (into) => snout.getWorldPosition(into),
      moves: {
        claw: attack(actor, t, "claw", 0.8), tail: attack(actor, t, "tail", 0.85), breath: attack(actor, t, "breath", 1.0), dive: t?.dive?.hit ?? 0.34,
      },
      update(dt, speed) {
        if (turned) necks.forEach((b, i) => b.quaternion.copy(clean[i]));
        actor.update(dt, speed);
        for (const key of ["yaw", "pitch"]) now[key] += ((cast.look?.[key] ?? 0) - now[key]) * Math.min(1, dt * 9);
        turned = Math.abs(now.yaw) + Math.abs(now.pitch) > 0.01;
        if (!turned) return;
        actor.root.updateWorldMatrix(true, true);
        necks.forEach((b, i) => {
          clean[i].copy(b.quaternion);
          b.parent.getWorldQuaternion(parentQ).invert();
          b.quaternion.premultiply(q.setFromAxisAngle(axis.set(0, 1, 0).applyQuaternion(parentQ), now.yaw / necks.length));
          const h = actor.root.rotation.y + now.yaw;
          b.quaternion.premultiply(q.setFromAxisAngle(axis.set(Math.cos(h), 0, -Math.sin(h)).applyQuaternion(parentQ), now.pitch / necks.length));
          b.updateMatrixWorld(true);
        });
      },
    };
    return cast;
  }

  const makers = { hero: heroine, fox, golem, rival, dragon };
  const cast = Object.fromEntries(await Promise.all(
    who.map(async (name) => {
      const one = await makers[name]();
      ready();
      return [name, one];
    }),
  ));
  for (const one of Object.values(cast)) scene.add(one.actor.root);
  return cast;
}
