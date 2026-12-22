// Knocked off her feet: plays the falling clip, then the one for getting up, over whatever a form was doing.
// flat: seconds into the fall when she starts to get up, rate: how fast she gets up, end: seconds until she
// is back on her feet. A form without a clip for getting up is blended straight into its standing pose.
import * as THREE from "three";

const { clamp, smoothstep } = THREE.MathUtils;

export function createTumble({ fall, rise, flat, rate = 1, end }) {
  let time = -1;

  return {
    end,
    start() {
      time = 0;
      for (const a of [fall, rise]) if (a) a.reset().play().timeScale = 0;
    },
    /** Sets both clips and returns the share they take of the pose, 0 to 1. */
    update(dt) {
      if (time < 0) return 0;
      time += dt;
      if (time >= end) {
        time = -1;
        fall.stop();
        rise?.stop();
        return 0;
      }
      const into = smoothstep(time, 0, 0.08);
      const up = rise ? smoothstep(time, flat, flat + 0.25) : 0;
      const out = 1 - smoothstep(time, rise ? end - 0.35 : flat, end);
      fall.time = Math.min(time, fall.getClip().duration - 1e-3);
      fall.setEffectiveWeight(into * (1 - up) * out);
      if (rise) {
        rise.time = clamp((time - flat) * rate, 0, rise.getClip().duration - 1e-3);
        rise.setEffectiveWeight(up * out);
      }
      return into * out;
    },
  };
}
