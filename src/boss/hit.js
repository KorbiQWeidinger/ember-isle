// What one sees, hears and feels when her blow lands: the same in the whole game.
import { FIRE } from "./effects.js";

/** through: it went through the armour. at: where, away: { x, z } from the enemy to her, length 1. Returns the s of near standstill. */
export function land({ fx, sound, shake, rumble }, { at, away, through, damage }) {
  const hard = damage > 1;
  fx.scorch(at, away, through ? 0.7 + 0.3 * hard : 0.25);
  fx.flash(at, FIRE, through ? 1.6 : 0.6);
  sound.play(through ? "sword-hit-full" : "sword-hit", { at });
  shake(through ? 0.42 : 0.16);
  rumble(through ? 0.7 : 0.3, through ? 130 : 70);
  return through ? 0.07 + 0.03 * hard : 0.03;
}
