// How a story is told: one routine per chapter, each `yield` waits for the next frame.
import { MathUtils } from "three";

/** player: from player.js. lost(): the routine that follows when the cold has won. */
export function createTelling(player, lost) {
  let losing = false;
  const tell = {
    dt: 0,
    input: {},
    watching: false, // the player only looks on
    routine: null,
    *wait(seconds, each) {
      for (let t = 0; t < seconds; t += tell.dt) {
        each?.(MathUtils.clamp(t / seconds, 0, 1), t);
        yield;
      }
      each?.(1, seconds);
    },
    lookOn(on) {
      tell.watching = on;
      if (on) player.calm();
    },
    /** The time and what the player wants, for this frame. */
    tick(seconds, wishes) {
      tell.dt = seconds;
      tell.input = wishes;
      if (player.frozen && !losing) {
        losing = true;
        tell.routine = lost();
      }
      if (!player.frozen) losing = false;
    },
  };
  return tell;
}
