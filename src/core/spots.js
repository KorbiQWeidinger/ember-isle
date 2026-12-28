// Things she can look at or use when she stands before them. The nearest one lights up a little and shows which key it is.
import { Vector3 } from "./babylon.js";
import { near, wrap } from "./numbers.js";

const ASIDE = 1.25; // rad it may be off to her side
const point = new Vector3();

/**
 * words: from words.js. camera: whose picture the prompt lies on.
 * A spot: { at: where it is, a Vector3; stand: where she stands for it, if not anywhere around it; reach: m; word: what the key does; use(); lit(k): shows
 * itself, 0 to 1; off(): not now }.
 */
export function createSpots(camera, words) {
  let list = [];
  let chosen = null;
  const glow = new Map(); // spot -> 0 to 1
  const how = (spot, { pos, heading }) => {
    const [dx, dz] = [spot.at.x - pos.x, spot.at.z - pos.z];
    const from = spot.stand ?? spot.at;
    const far = Math.hypot(from.x - pos.x, from.z - pos.z);
    if (far > spot.reach || spot.off?.()) return Infinity;
    const aside = Math.abs(wrap(Math.atan2(dx, dz) - heading));
    return far > 0.45 && aside > ASIDE && Math.hypot(dx, dz) > 0.45 ? Infinity : far + aside * 0.35;
  };
  return {
    set list(spots) {
      for (const spot of list) spot.lit?.(0);
      glow.clear();
      list = spots;
      chosen = null;
    },
    /** The one she stands before, or null. */
    get chosen() {
      return chosen;
    },
    /** able: may she use something at all? pressed: the key, or a tap on the prompt. more(spot): how much one shines by itself, 0 to 1. */
    update(dt, player, { able, pressed, more = () => 0 }) {
      chosen = !able ? null : list.map((spot) => [how(spot, player), spot]).filter(([far]) => far < Infinity).sort(([a], [b]) => a - b)[0]?.[1] ?? null;
      for (const spot of list) {
        if (!spot.lit) continue;
        const k = glow.get(spot) ?? 0;
        const next = k + (Math.max(spot === chosen ? 0.45 : 0, more(spot)) - k) * near(5, dt);
        glow.set(spot, next);
        spot.lit(next < 0.004 ? 0 : next);
      }
      const tapped = words.tapped();
      if (chosen && (pressed || tapped)) chosen.use();
    },
    /** When the camera stands. */
    show(device) {
      if (!chosen) return words.prompt(null);
      Vector3.TransformCoordinatesToRef(chosen.at, camera.getScene().getTransformMatrix(), point);
      const { clientWidth: w, clientHeight: h } = document.documentElement;
      words.prompt({ x: Math.min(Math.max((point.x + 1) * 0.5 * w, 50), w - 190), y: Math.min(Math.max((1 - point.y) * 0.5 * h, 60), h - 60) }, chosen.word, device);
    },
  };
}
