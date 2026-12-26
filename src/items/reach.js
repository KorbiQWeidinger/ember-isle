// While an enemy is up in the air and she holds something that does not get there, her bow floats beside her, with embers.
// The next strike takes it and shoots. When the enemy is down again, she has in her hands what she had before. No word, no button.
import { FIRE } from "../boss/effects.js";
import { Vector3 } from "../core/babylon.js";
import { between, near } from "../core/numbers.js";
import { eyeAxis, holder, show } from "../core/space.js";
import { centred, kindle } from "./show.js";

const spread = (wide) => between(-wide / 2, wide / 2);
const FIRST = 0.7; // s in the air until it comes
const LATER = 3; // the same for someone who has shot already

export function createReach({ scene, camera, belt, models, ready, fx, sound }) {
  const place = new Vector3();
  const side = new Vector3();
  let bow = null;
  let shown = 0;
  let up = 0; // s the enemy has been in the air
  let before = null; // what she had in her hands
  let known = false;

  return {
    /** strike: she wants to strike now. able: she is herself and can move. */
    update(dt, { player, foe, strike, able }) {
      const aloft = Boolean(foe?.alive && foe.aloft);
      up = aloft ? up + dt : 0;
      if (belt.hand === "bow") known ||= player.drawn >= 0;
      if (before && !aloft && player.drawn < 0) {
        if (belt.hand === "bow") belt.take(belt.slots.indexOf(before));
        before = null;
      }
      const offers = aloft && able && player.bow && belt.hand !== "bow";
      const wants = offers && ready("bow") && up > (known ? LATER : FIRST);
      let taken = false;
      if (offers && strike) {
        const had = belt.hand;
        taken = belt.take(belt.slots.indexOf("bow"));
        if (taken) {
          before = had;
          sound.play("shield-up", { volume: 0.5, rate: 1.3 });
          for (let i = 0; i < 14; i++) fx.particles.emit(0, player.pos.x + spread(0.5), player.pos.y + 0.9 + spread(0.6), player.pos.z + spread(0.5), spread(1.6), 1.2, spread(1.6), 0.03, 0.6, FIRE);
        }
      }
      shown += ((wants && !taken ? 1 : 0) - shown) * near(wants ? 7 : 16, dt);
      if (shown < 0.02) {
        if (bow) show(bow, false);
        return;
      }
      if (!bow) {
        // The bow alone, glowing in its own colours, so that it stands out in the dusk
        const model = centred(models("items/bow"));
        kindle(model, 0xffa050, 1.6);
        model.rotation.z = -0.4;
        bow = holder("bow that waits", scene, model);
      }
      eyeAxis(camera, 0, side).scaleAndAddToRef(0.95, place.copyFrom(player.pos));
      show(bow, true);
      bow.position.set(place.x, player.pos.y + 1.25 + Math.sin(up * 2.6) * 0.07, place.z);
      eyeAxis(camera, 2, side);
      bow.rotation.y = Math.atan2(side.x, side.z) + Math.sin(up * 1.8) * 0.4; // it faces the camera
      bow.scaling.setAll(1.7 * shown);
      if (Math.random() < dt * 26) fx.particles.emit(0, place.x + spread(0.7), player.pos.y + 0.8 + spread(0.5), place.z + spread(0.7), 0, 0.9, 0, 0.026, 0.9, FIRE);
    },
  };
}
