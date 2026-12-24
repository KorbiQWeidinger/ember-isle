// Loads the characters and what they carry, and says which part of which clip is which move.
import * as THREE from "three";
import { createActor } from "./actor.js";
import { FIRE, ICE, createStreak } from "./effects.js";
import { createHold } from "./hold.js";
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

/** load(file): promise of a glTF from public/boss/characters. times: clips.json. */
export async function loadCast({ scene, loader, load, texture, times, ready }) {
  const paces = (file) => ({ walk: times[file]?.walk?.pace ?? 1.3, run: times[file]?.run?.pace ?? 3.6 });

  // ---- The heroine: body and clothes of the dressing room, with the moves of a fighter
  async function heroine() {
    const [body, moves, sword, shield] = await Promise.all([loadCharacter(loader, manifest.body), load("heroine-moves"), load("sword"), load("shield")]);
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
    const fresh = moves.animations.filter((c) => !named.some((n) => n.name === c.name));
    const actor = createActor(body.root, [...named, ...fresh], { paces: { walk: 1, run: 3.53 }, upper: ["block"] });
    const skin = createSkin(body.root, { glow: 0 });
    const holds = [createHold(body.root, "Right", sword.scene, { out: 0.03 })];
    // The shield is strapped to the forearm.
    const arm = body.root.getObjectByName("mixamorigLeftForeArm");
    const strapped = new THREE.Group().add(shield.scene);
    const hand = body.root.getObjectByName("mixamorigLeftHand");
    body.root.updateWorldMatrix(true, true);
    const down = arm.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
    const metre = 1 / arm.getWorldScale(new THREE.Vector3()).x;
    strapped.scale.setScalar(metre);
    arm.add(strapped);
    // Its face looks away from the outside of the arm, its top to the elbow or up, set for the pose of the block.
    const out = new THREE.Vector3(1, 0, 0.55).normalize().applyQuaternion(arm.getWorldQuaternion(new THREE.Quaternion()).invert());
    const along = down.clone().normalize();
    out.addScaledVector(along, -out.dot(along)).normalize();
    strapped.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(along, out).negate(), along.clone().negate(), out));
    strapped.position.copy(down).multiplyScalar(0.72).addScaledVector(out, 0.065 * metre);
    for (const thing of [sword.scene, shield.scene]) thing.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));

    const streak = createStreak(scene, FIRE);
    const [base, tip] = [new THREE.Vector3(), new THREE.Vector3()];
    const t = times["heroine-moves"];
    const blows = ["slash1", "slash2", "slash3"].map((clip, i) => {
      const { hit = 0.45, from, to } = t?.[clip] ?? {};
      const lead = [0.19, 0.2, 0.26][i];
      const rate = 1.25;
      const start = Math.max(from ?? 0, hit - lead * rate);
      const lands = (hit - start) / rate;
      const end = to ?? Math.min(actor.length(clip), hit + 0.5);
      return { clip, from: start, to: end, rate, hit: lands, next: lands + [0.13, 0.13, 0.3][i], length: lands + 0.34, damage: [1, 1, 2][i], speed: [4.2, 4, 5.4][i], reach: 1.35 };
    });
    const air = { from: 0.45, to: 0.82 };
    return {
      actor, skin, body,
      moves: { run: 4.5, blows, air },
      update(dt, speed, blow) {
        for (const hold of holds) hold.release();
        actor.update(dt, speed);
        actor.root.updateWorldMatrix(true, true);
        for (const hold of holds) hold.close();
        if (holds[0].point) {
          holds[0].point(0.16, base);
          holds[0].point(0.62, tip);
        }
        streak.update(dt, base, tip, Boolean(blow && blow.time > blow.hit - 0.14 && blow.time < blow.hit + 0.12));
      },
      hide: () => streak.update(9, base, tip, false),
    };
  }

  async function fox() {
    const gltf = await load("fox");
    const actor = createActor(gltf.scene, gltf.animations, { paces: paces("fox") });
    const skin = createSkin(gltf.scene, { glow: 0 });
    const hit = times.fox?.bite?.hit ?? 0.2;
    const rate = clamp(hit / 0.18, 0.8, 1.8);
    const lands = hit / rate;
    const bite = { clip: "bite", from: 0, to: actor.length("bite"), rate, hit: lands, next: lands + 0.2, length: lands + 0.3, damage: 0.5, speed: 8.5, reach: 0.95 };
    return {
      actor, skin,
      moves: { run: 7, blows: [bite], air: times.fox?.leap?.air ?? undefined },
      update: (dt, speed) => actor.update(dt, speed),
    };
  }

  async function golem() {
    const gltf = await load("golem");
    const actor = createActor(gltf.scene, withSink(gltf.animations), { paces: paces("golem") });
    const t = times.golem;
    return {
      actor,
      skin: createSkin(gltf.scene, { glow: 1, stone: 0.8 }),
      moves: { slam: attack(actor, t, "slam", 1.2, { ahead: 1.1 }), sweep: attack(actor, t, "sweep", 0.85) },
      update: (dt, speed) => actor.update(dt, speed),
    };
  }

  async function rival() {
    const [gltf, staff, emberMap] = await Promise.all([load("rival"), load("staff"), texture("characters/rival-ember.webp").catch(() => null)]);
    if (emberMap) emberMap.flipY = false;
    const actor = createActor(gltf.scene, withSink(gltf.animations), { paces: paces("rival") });
    const skin = createSkin(gltf.scene, { emberMap, glow: 0.8, color: 0x38b8ff });
    staff.scene.traverse((o) => o.isMesh && (o.castShadow = true));
    const staffSkin = createSkin(staff.scene, { glow: 1.2 });
    const hold = createHold(gltf.scene, "Right", staff.scene, { out: 0.025 });
    const streak = createStreak(scene, ICE);
    const [base, tip] = [new THREE.Vector3(), new THREE.Vector3()];
    const t = times.rival;
    const cast = {
      actor, skin,
      staff: hold.point ? hold : null,
      staffModel: staff.scene,
      swing: 0, // s the staff leaves a streak
      moves: { cast: attack(actor, t, "cast", 0.95), slam: attack(actor, t, "slam", 0.95), sweep: attack(actor, t, "sweep", 0.62) },
      update(dt, speed) {
        hold.release();
        actor.update(dt, speed);
        actor.root.updateWorldMatrix(true, true);
        hold.close();
        staffSkin.ember.value = skin.ember.value;
        staffSkin.gone.value = skin.gone.value;
        cast.swing -= dt;
        if (!hold.point) return;
        hold.point(0.35, base);
        hold.point(0.95, tip);
        streak.update(dt, base, tip, cast.swing > 0);
      },
    };
    return cast;
  }

  async function dragon() {
    const gltf = await load("dragon");
    const actor = createActor(gltf.scene, gltf.animations, { paces: paces("dragon") });
    const t = times.dragon;
    const bone = (pattern) => {
      let found = null;
      gltf.scene.traverse((o) => o.isBone && !found && pattern.test(o.name) && (found = o));
      return found;
    };
    const head = bone(/^head$|Head$/i);
    const necks = [];
    for (let b = head; b?.isBone && necks.length < 4 && /head|neck/i.test(b.name); b = b.parent) necks.push(b);
    const clean = necks.map((b) => b.quaternion.clone());
    const [q, parentQ, axis] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3()];
    let turned = false;
    const now = { yaw: 0, pitch: 0 };
    const cast = {
      actor,
      skin: createSkin(gltf.scene, { glow: 0.9, color: 0x38b8ff }),
      look: null, // { yaw, pitch }: where the head points while the breath sweeps
      mouth: head && ((into) => head.getWorldPosition(into).add(axis.set(Math.sin(actor.root.rotation.y + now.yaw) * 0.55, -0.12, Math.cos(actor.root.rotation.y + now.yaw) * 0.55))),
      moves: {
        claw: attack(actor, t, "claw", 0.8), tail: attack(actor, t, "tail", 0.85), breath: attack(actor, t, "breath", 1.0),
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

  const [hero, foxForm, golemCast, rivalCast, dragonCast] = await Promise.all([heroine(), fox(), golem(), rival(), dragon()].map((p) => p.then((one) => (ready(), one))));
  for (const one of [hero, foxForm, golemCast, rivalCast, dragonCast]) scene.add(one.actor.root);
  return { hero, fox: foxForm, golem: golemCast, rival: rivalCast, dragon: dragonCast };
}
