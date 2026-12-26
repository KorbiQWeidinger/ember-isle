// Moves the lips and the jaw of someone who speaks to what is heard. Joints: `jaw`, `lipL`, `lipR`, from clips.json: { jaw, lips }.
import { Axis, Quaternion } from "../core/babylon.js";
import { clamp, lerp, near } from "../core/numbers.js";
import { find } from "../core/space.js";

const tilt = new Quaternion();
/** How far a joint nods, rad. */
const nodOf = ({ x, y, z, w }) => Math.atan2(2 * (x * w - y * z), 1 - 2 * (x * x + y * y));

/** model: with its joints. times: of this character in clips.json. Returns null if the mouth cannot move. */
export function createMouth(model, { jaw: angles, lips } = {}) {
  const jaw = find(model, "jaw");
  if (!jaw || !angles) return null;
  const sides = ["lipL", "lipR"].map((name) => find(model, name)).filter(Boolean);
  const rest = sides.map((lip) => lip.position.clone());
  const shut = jaw.rotationQuaternion.clone();
  let open = 0;
  let wide = 0;
  let shout = 0; // s a cry still lasts
  return {
    /** A cry that goes with a blow. */
    cry(seconds = 0.3) {
      shout = seconds;
    },
    /** Ahead of the moves, for not all of them have a jaw. */
    before() {
      jaw.rotationQuaternion.copyFrom(shut);
      sides.forEach((lip, i) => lip.position.copyFrom(rest[i]));
    },
    /** After the moves. voice: { loud: rms, high: 0 deep to 1 sharp }, or null when someone else speaks or nobody does. */
    after(dt, voice) {
      const loud = voice ? clamp((voice.loud - 0.015) / 0.165, 0, 1) ** 0.7 : 0;
      shout -= dt;
      const want = Math.max(angles.talk * loud, shout > 0 ? angles.open * 0.8 : 0);
      open += (want - open) * near(want > open ? 25 : 11, dt);
      const to = loud > 0.05 && shout <= 0 ? lerp(-0.8, 0.7, voice.high) * Math.min(1, loud * 2) : 0;
      wide += (to - wide) * near(12, dt);
      const moved = nodOf(jaw.rotationQuaternion);
      const nod = Math.max(moved, open);
      if (nod > moved) Quaternion.RotationAxisToRef(Axis.X, nod - moved, tilt).multiplyToRef(jaw.rotationQuaternion, jaw.rotationQuaternion);
      if (!lips) return;
      const much = Math.abs(wide) * (1 - 0.8 * clamp(nod / angles.open, 0, 1));
      const [x, y, z] = wide > 0 ? lips.wide : lips.round;
      sides.forEach((lip, i) => {
        if (much > 0.01) lip.position.set(rest[i].x + (i ? -x : x) * much, rest[i].y + y * much, rest[i].z + z * much);
      });
    },
  };
}
