// Moves the lips and the jaw of someone who speaks to what is heard. Joints: `jaw`, `lipL`, `lipR`, from clips.json: { jaw, lips }.
import * as THREE from "three";

const { clamp } = THREE.MathUtils;
const near = (rate, dt) => 1 - Math.exp(-rate * dt);

/** model: with its joints. times: of this character in clips.json. Returns null if the mouth cannot move. */
export function createMouth(model, { jaw: angles, lips } = {}) {
  const jaw = model.getObjectByName("jaw");
  if (!jaw || !angles) return null;
  const sides = ["lipL", "lipR"].map((name) => model.getObjectByName(name)).filter(Boolean);
  const rest = sides.map((lip) => lip.position.clone());
  const clip = { jaw: jaw.rotation.x, lips: sides.map((lip) => lip.position.clone()) }; // what the moves left
  let open = 0;
  let wide = 0;
  let shout = 0; // s a cry still lasts
  return {
    /** A cry that goes with a blow. */
    cry(seconds = 0.3) {
      shout = seconds;
    },
    /** Before the mixer: it only writes what has changed, so it has to find its own pose. */
    before() {
      jaw.rotation.x = clip.jaw;
      sides.forEach((lip, i) => lip.position.copy(clip.lips[i]));
    },
    /** After the mixer. voice: { loud: rms, high: 0 deep to 1 sharp }, or null when someone else speaks or nobody does. */
    after(dt, voice) {
      clip.jaw = jaw.rotation.x;
      sides.forEach((lip, i) => clip.lips[i].copy(lip.position));
      const loud = voice ? clamp((voice.loud - 0.015) / 0.165, 0, 1) ** 0.7 : 0;
      shout -= dt;
      const want = Math.max(angles.talk * loud, shout > 0 ? angles.open * 0.8 : 0);
      open += (want - open) * near(want > open ? 25 : 11, dt);
      const to = loud > 0.05 && shout <= 0 ? THREE.MathUtils.lerp(-0.8, 0.7, voice.high) * Math.min(1, loud * 2) : 0;
      wide += (to - wide) * near(12, dt);
      jaw.rotation.x = Math.max(clip.jaw, open);
      if (!lips) return;
      const much = Math.abs(wide) * (1 - 0.8 * clamp(jaw.rotation.x / angles.open, 0, 1));
      const [x, y, z] = wide > 0 ? lips.wide : lips.round;
      sides.forEach((lip, i) => {
        if (much > 0.01) lip.position.set(rest[i].x + (i ? -x : x) * much, rest[i].y + y * much, rest[i].z + z * much);
      });
    },
  };
}
