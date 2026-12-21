// Where the pines grow on the island.
import { plantForest } from "./forest.js";

const AREA = { x0: -30, x1: 34, z0: -44, z1: 22 };
const COTTAGE = { x: 4, z: -17 };

// Places to leave free: [x, z, radius]
const CLEARINGS = [
  [0, 0, 6.5], // start
  [-0.9, -2.6, 4], // lantern
  [-3, -9, 4.5], // where the ice wolf roams
  [COTTAGE.x, COTTAGE.z, 8],
];

/** Distance from the line of sight between the start and the cottage. */
function fromPath(x, z) {
  const t = Math.min(1, Math.max(0, (x * COTTAGE.x + z * COTTAGE.z) / (COTTAGE.x ** 2 + COTTAGE.z ** 2)));
  return Math.hypot(x - COTTAGE.x * t, z - COTTAGE.z * t);
}

export function islandTrees() {
  return plantForest({
    area: AREA,
    isOpen: (x, z, clearance) =>
      fromPath(x, z) > 4 + clearance && CLEARINGS.every(([cx, cz, r]) => Math.hypot(x - cx, z - cz) > r + clearance),
    // Loose near the path, dense further out.
    spacing: (x, z) => {
      const out = Math.hypot(x - 1, z + 8);
      return out > 34 ? Infinity : out < 14 ? 6 : 4.2;
    },
  });
}
