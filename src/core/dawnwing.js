// The Dawnwing moves by itself: every joint is turned here, moment by moment, so that no movement ever comes round again.
// Who flies it says where it is and how it feels (effort, fold, flare, perch); how wings, tail and head follow is its own affair.
import { Quaternion, Vector3 } from "./babylon.js";
import { clamp, lerp, near, smoothstep, wrap } from "./numbers.js";
import { find, holder } from "./space.js";

/** From the middle of its body down to its soles when it stands, by its size. */
export const STANDS = 0.127;
const PLUNGE = -0.62; // rad it points down when it falls
const SITS = 0.55; // rad it leans forwards on its perch
const HIP = 0.03; // from the middle of its body down to where its legs begin
const PRONE = 1.05; // rad its body leans forwards in flight; the model stands upright
const JOINTS = ["body", "neck", "head", "crestL", "crestR", "tail", ...["L", "R"].flatMap((s) => ["arm", "fore", "hand", "leg", "foot"].map((part) => part + s)), ...["L", "R"].flatMap((s) => [1, 2, 3].map((i) => `plume${s}${i}`))];

/** A slow, uneven wave between -1 and 1 that does not repeat. */
export const sway = (t, seed = 0) => (Math.sin(t + seed * 1.7) + Math.sin(t * 0.618 + seed * 4.1) + 0.6 * Math.sin(t * 1.731 + seed * 2.3)) / 2.6;

/**
 * model: the root of dawnwing.glb. Returns the bird: `root` is what to place and turn.
 *   effort   0 glides, 1 beats its wings with all its strength      fold   0 to 1, wings drawn in for a dive
 *   flare    0 to 1, brakes before it lands                          perch  0 to 1, stands on its feet with closed wings
 *   fall     0 to 1, drops like a stone, always in the same pose
 *   gaze     { yaw, pitch }, where it looks, on top of its own small movements. pitch > 0: down
 */
export function createDawnwing(model) {
  const scene = model.getScene();
  model.rotationQuaternion = null;
  const lean = holder("dawnwing lean", scene, model);
  const root = holder("dawnwing", scene, lean);
  root.rotationQuaternion = new Quaternion();
  lean.rotationQuaternion = new Quaternion();

  // Every joint can be turned as seen on the upright model: x to its left, y up, z ahead
  const joints = {};
  for (const name of JOINTS) {
    const node = find(model, name);
    const above = Quaternion.Identity();
    for (let one = node.parent; one && one !== model; one = one.parent) if (one.rotationQuaternion) one.rotationQuaternion.multiplyToRef(above, above);
    joints[name] = { node, above, back: Quaternion.Inverse(above), rest: node.rotationQuaternion.clone() };
  }
  const [turned, together] = [new Quaternion(), new Quaternion()];
  function turn(name, x, y = 0, z = 0) {
    const { node, above, back, rest } = joints[name];
    Quaternion.RotationYawPitchRollToRef(y, x, z, turned);
    back.multiplyToRef(turned, together).multiplyToRef(above, together).multiplyToRef(rest, node.rotationQuaternion);
  }

  let time = 0;
  let beat = 0; // where in its stroke the wing is, rad
  let landed = 0; // s it has been sitting
  let strength = 0; // how far it swings now
  const slow = { yaw: 0, pitch: 0, roll: 0, look: 0, nod: 0, tail: 0, side: 0 };
  const last = { at: new Vector3(), yaw: 0, new: true };
  const speed = new Vector3();

  const bird = {
    root, effort: 0.3, fold: 0, flare: 0, perch: 0, fall: 0, gaze: { yaw: 0, pitch: 0 },
    /** Down in this moment: the wings push against the air. */
    get stroke() {
      return strength > 0.15 && Math.cos(beat) < 0;
    },
    get strength() {
      return strength;
    },

    /** Goes to a place and turns the way it flies. yaw: where it looks if it hardly moves. */
    go(at, dt, yaw = null) {
      if (last.new || dt <= 0) {
        if (last.new) last.at.copyFrom(at), (last.yaw = slow.yaw = yaw ?? 0);
        last.new = false;
        root.position.copyFrom(at);
        return;
      }
      at.subtractToRef(last.at, speed).scaleInPlace(1 / dt);
      last.at.copyFrom(at);
      const flat = Math.hypot(speed.x, speed.z);
      const still = bird.perch > 0.5 || flat < 0.3;
      const way = still ? (yaw ?? slow.yaw) : Math.atan2(speed.x, speed.z);
      const goal = yaw === null ? way : way + wrap(yaw - way) * smoothstep(bird.flare, 0.4, 1); // it lands facing where it wants to sit
      const before = slow.yaw;
      slow.yaw += wrap(goal - slow.yaw) * near(still ? 5 : 7, dt);
      const turning = wrap(slow.yaw - before) / dt;
      const flying = (1 - bird.perch) * (1 - 0.7 * bird.flare);
      const climb = lerp(still ? 0 : Math.atan2(speed.y, Math.max(flat, 0.5)), PLUNGE, bird.fall);
      slow.pitch += (climb * flying - slow.pitch) * near(6, dt);
      slow.roll += (clamp(-turning * 0.62, -0.95, 0.95) * flying * (1 - bird.fall) - slow.roll) * near(3.2, dt);
      root.position.copyFrom(at);
      Quaternion.RotationYawPitchRollToRef(slow.yaw, -slow.pitch, slow.roll, root.rotationQuaternion);
    },
    /** Forgets where it was: the next go() sets it down there. */
    leave: () => (last.new = true),

    update(dt) {
      time += dt;
      const { effort, fold, flare, perch } = bird;
      const air = 1 - perch;
      // On its perch it first finds its balance, then lays its wings on its back: the upper arm first, the long feathers last
      landed = perch > 0.5 ? landed + dt : 0;
      const inner = smoothstep(landed, 0.1, 0.75);
      const outer = smoothstep(landed, 0.3, 1.05);
      const half = perch * (1 - inner); // still held half open
      const rock = Math.exp(-landed * 3.2) * Math.sin(landed * 9);
      const lying = PRONE * air * (1 - 0.62 * flare) + (SITS + 0.3 * rock) * perch;
      const work = Math.max(effort, flare) * (1 - fold) * air;
      strength += (work - strength) * near(4.5, dt);
      beat = (beat + dt * lerp(5.5, 15.5, clamp(0.55 * strength + 0.5 * flare, 0, 1))) % (2 * Math.PI);
      const swing = strength * lerp(0.62, 0.78, flare);
      const open = (1 - fold) * air + 0.75 * half;
      const soar = 0.09 + 0.05 * sway(time * 0.9, 3); // a gliding wing is held a little up
      // Down goes quicker than up, and what is further out comes later
      const wave = (late) => Math.sin(beat - late + 0.35 * Math.sin(beat - late));
      const shut = fold * 0.82 * air;
      for (const s of [1, -1]) {
        const side = s > 0 ? "L" : "R";
        const own = 0.035 * sway(time * 1.7, 5 + s) * open; // each wing feels the air for itself
        const up = (soar + own + swing * (0.12 + wave(0))) * open + flare * 0.18 * open;
        const twist = swing * 0.24 * Math.cos(beat) * open;
        turn(`arm${side}`, twist - 0.12 * flare * open, s * (up + 0.3 * shut - 1.1 * inner), -s * (1.1 * shut + 1.3 * inner));
        turn(`fore${side}`, twist * 0.6, s * (swing * 0.5 * wave(0.75) - 0.05 * open - 0.1 * fold), s * (0.05 * sway(time * 0.7, 8) * open - 0.3 * outer));
        turn(`hand${side}`, twist * 0.8, s * (swing * 0.62 * wave(1.45) + 0.07 * open + own), -s * (0.4 * outer + 0.6 * shut + 0.08 * swing * (1 - wave(1.2)) * open));
        // Legs lie back in flight, reach forwards to land and stand when it sits
        const reach = flare * (1 - perch);
        turn(`leg${side}`, -lying * perch + 0.42 * air * (1 - reach) - 0.75 * reach + 0.02 * s * sway(time * 0.8, 20), 0, 0);
        turn(`foot${side}`, 0.7 * air * (1 - reach) - 0.25 * reach, 0, 0);
      }
      // The tail steers against the roll; its feathers follow late and each for itself
      slow.tail += (slow.pitch - slow.tail) * near(2.2, dt);
      slow.side += (slow.roll - slow.side) * near(2.6, dt);
      const lag = slow.pitch - slow.tail;
      const spread = 0.05 + 0.3 * flare + 0.07 * Math.abs(slow.roll) - 0.04 * fold;
      turn("tail", 0.3 * air + 0.12 * perch - 0.55 * flare * air - lag * 0.5 + 0.05 * sway(time * 1.1, 11) - 0.06 * swing * wave(0.6), slow.roll * 0.35 * air, 0);
      for (const s of [1, -1]) for (const i of [1, 2, 3]) {
        const late = 0.5 + i * 0.45;
        turn(`plume${s > 0 ? "L" : "R"}${i}`,
          0.07 * sway(time * (1.5 + 0.23 * i), 13 + i * s) * (0.35 + 0.65 * air) - lag * 0.3 * i * 0.4 - 0.05 * swing * wave(late),
          0, s * spread * (0.35 + 0.3 * i) + (slow.roll - slow.side) * 0.4 + 0.045 * sway(time * (1.2 + 0.17 * i), 17 + 3 * i * s) * air);
      }
      // The head stays level while the body moves, and looks about in small, quick turns
      const glance = Math.tanh(4 * sway(time * 0.55, 23)) * Math.tanh(3 * sway(time * 0.31, 29));
      slow.look += (bird.gaze.yaw + glance * lerp(0.22, 0.5, perch) * (1 - bird.fall) - slow.look) * near(7, dt);
      slow.nod += (bird.gaze.pitch + 0.08 * sway(time * 0.8, 31) - slow.nod) * near(6, dt);
      const lift = -0.43 * lying - 0.03 * swing * wave(0.4);
      turn("neck", lift + slow.nod * 0.45, slow.look * 0.45, -slow.roll * 0.2);
      turn("head", lift + slow.nod * 0.55, slow.look * 0.55, -slow.roll * 0.3);
      turn("crestL", 0.1 * sway(time * 2.1, 37) - 0.25 * fold - 0.1 * flare, 0, 0);
      turn("crestR", 0.1 * sway(time * 2.3, 41) - 0.25 * fold - 0.1 * flare, 0, 0);
      turn("body", 0.02 * sway(time * 1.3, 43) * perch, 0, 0);
      // The body answers each stroke
      Quaternion.RotationYawPitchRollToRef(0, lying + 0.05 * swing * wave(0.2), 0, lean.rotationQuaternion);
      // The soles stay where they are, however far it leans
      lean.position.set(0, -0.055 * swing * wave(0) * air - HIP * (1 - Math.cos(lying)) * perch, HIP * Math.sin(lying) * perch);
    },
  };
  return bird;
}
