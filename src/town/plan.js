// Where everything in the opening stands: the woods, the way down to the gate, the main street and the square.
// x = east, z = south, metres, all walkable ground at y = 0. She wakes up at home, north-east of the square. The story is in docs/town.md.

export const GATE = { x: 0, z: 30, half: 1.9 };
export const SQUARE = { x: 0, z: -2, r: 11 };
export const CRYSTAL = { x: 0, z: -2 };
export const BASE = { x: 5.6, z: 4.2 }; // the empty stone base where the guardian stood
export const RIDGE = { x: 7, y: 11, z: -46 }; // where Sabri stands after the attack

/** Ways through the woods: [x, z, how far to each side one can walk]. */
export const PATH = [
  [-17, 107, 3.5], [-16, 96, 4], [-8, 86, 4.5], [3, 79, 4], [10, 70, 4.5], [13, 61, 7.5], [8, 51, 4.5], [1, 43, 4.5], [0, 34, 4.5], [0, 26, 2.4],
];
export const CLEARING = { x: 13, z: 61, r: 8 };

/** The town inside its wall, as a rounded box. */
export const TOWN = { x: 0, z: 1, halfX: 27, halfZ: 28, round: 12 };

// ---- Houses, put together from the pieces of one kit.
// Meshy's lantern: how far the arm of its post holds the lamp from the post, and how high.
export const LAMP = { x: 0.47, y: 2.3, z: 0.34 };
/** Where a post on a hook hangs its lamp, its arm turned towards the middle of the street. */
export function lampAt({ x, z }) {
  const [tx, tz] = Math.abs(x) < 5 && z > 8 ? [0, z] : [CRYSTAL.x, CRYSTAL.z];
  const turn = Math.atan2(tx - x, tz - z) - Math.atan2(LAMP.x, LAMP.z);
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return { turn, x: x + LAMP.x * c + LAMP.z * s, y: LAMP.y, z: z - LAMP.x * s + LAMP.z * c };
}

/** Her bed at home, in the coordinates of the house. */
export const BED = { x: -1.55, z: -1.2, high: 0.68 };
/** What stands about: [piece, x, z, turn in degrees, y]. In a house in its own coordinates: middle of the floor, front to +z. */
export const FURNITURE = {
  inn: [
    ["hearth", -2.4, -1.95, 0], ["shelf", 2.4, -2.2, 0, 0.75], ["barrel", 4.4, -2, 20], ["barrel", 3.7, -2.1, 80],
    ["table", -3.3, 0.3, 0], ["bench", -3.3, 1.1, 0], ["bench", -3.3, -0.5, 0], ["table", 3.6, 0.9, 90], ["bench", 4.4, 0.9, 90],
  ],
  forge: [["hearth", -0.2, -1.9, 0], ["anvil", 1.2, 0.3, 200], ["barrel", 2.9, -1.9, 0], ["table", -2.6, -1.6, 0], ["shelf", 2, -2.2, 0, 0.8]],
  // Two beds: the one at the wall belongs to the friend who is gone
  home: [["hearth", 0.6, -1.95, 0], ["bed", -3.05, -1.2, 0], ["bed", BED.x, BED.z, 0], ["table", 2.6, 1, 0], ["bench", 2.6, 1.7, 0], ["shelf", 2.65, -2.2, 0, 0.75]],
  workshop: [["table", -2.5, -1.7, 0], ["shelf", -0.3, -2.2, 0, 0.75], ["barrel", 1.2, -2, 0], ["bed", 3, -1.2, 0], ["table", 2.6, 1.4, 0]],
  small: [["hearth", -1.2, -1.95, 0], ["bed", 1.6, -1.2, 0]],
};
export const OUTDOORS = [
  ["well", -7.2, 6.8, 25], ["cart", 7.4, 9.4, -140], ["cart", -13.4, 15.6, 60], ["barrel", -11.9, 1.4, 0], ["barrel", -11.7, 2.3, 50], ["barrel", 6.1, 16.6, 0],
  ["barrel", 12.9, -4.2, 0], ["bench", -8.9, -11.6, 125], ["bench", 7.6, -11.4, 150], ["bench", -12.2, -7.4, 90],
];

export const KIT = { wide: 2.5, high: 2.7, thick: 0.24, rise: 2.75, eave: 0.55 };

/**
 * A house is one or more bodies, each two pieces deep under one roof, its front to +z before it is turned.
 * front, back: pieces from left to right as seen from the front. left, right: from the back to the front.
 * w wall, W window, d door, o open (forge), - nothing (where two bodies meet).
 */
export const HOUSES = [
  // The inn: two floors, and a wing towards the square
  { id: "inn", at: [-16.5, -3], turn: 90, bodies: [
    { front: "WWdW", back: "wWWw", left: "wW", right: "Ww", floors: 2, chimney: 3.6 },
  ], sign: true },
  { id: "forge", at: [16.8, 0.5], turn: -90, bodies: [
    { front: "ooo", back: "www", left: "wo", right: "ww", chimney: -2.4 },
  ] },
  { id: "home", at: [11, -17.5], turn: -28, bodies: [
    { front: "WdW", back: "wWw", left: "wW", right: "Ww", chimney: 0.6 },
  ] },
  { id: "workshop", at: [-10.5, -18.5], turn: 24, bodies: [
    { front: "wdW", back: "WwW", left: "Ww", right: "wW", chimney: -2.2 },
  ] },
  // Along the main street
  { id: "street-1", at: [-9.2, 20.5], turn: 90, bodies: [{ front: "Wdw", back: "www", left: "wW", right: "Ww", floors: 2, chimney: -2.3 }] },
  { id: "street-2", at: [9.4, 21.5], turn: -90, bodies: [{ front: "wdW", back: "wWw", left: "ww", right: "wW", chimney: 2.3 }] },
  { id: "street-3", at: [-10.2, 11.2], turn: 78, bodies: [{ front: "Wd", back: "ww", left: "Ww", right: "wW", chimney: -1.4 }] },
  { id: "street-4", at: [12.4, 12.6], turn: -112, bodies: [{ front: "dW", back: "ww", left: "wW", right: "Ww", floors: 2, chimney: 1.4 }] },
  { id: "back-1", at: [-21.5, 12.5], turn: 60, bodies: [{ front: "WdW", back: "www", left: "wW", right: "ww", chimney: 2.2 }] },
  { id: "back-2", at: [21.5, 15.5], turn: -70, bodies: [{ front: "wd", back: "ww", left: "Ww", right: "ww", chimney: 1.3 }] },
];

// ---- People. talk: which scene of lines.json they have before the feast.
// model: whose body it is, if not the own one. busy: what they do while nobody talks to them.
// again: the line for when she comes back later and has heard everything.
export const PEOPLE = [
  { id: "jory", x: 2.6, z: 27.4, turn: 180, talk: "jory", again: "jory-3" },
  { id: "halvard", house: "home", x: 1.1, z: -0.5, turn: -60, talk: "home", again: "back-halvard" },
  { id: "ferenc", house: "inn", x: 1.6, z: -1.1, turn: 10, talk: "fer", again: "back-ferenc" },
  { id: "maja", house: "workshop", x: -1.6, z: -0.8, turn: 20, talk: "maja", again: "back-maja" },
  { id: "kol", house: "forge", x: 0.4, z: -0.3, turn: 40, talk: "kol", again: "back-kol" },
  { id: "berta", x: -3.4, z: -10.4, turn: 30, talk: "berta", again: "berta-1" },
  { id: "child-1", x: BASE.x - 0.35, y: 0.55, z: BASE.z + 0.1, turn: -40, talk: "kids", again: "back-girl", model: "girl", busy: "cheer" },
  { id: "child-2", x: BASE.x + 0.55, y: 0.55, z: BASE.z - 0.2, turn: -70, talk: "boy", again: "back-boy", small: true, model: "boy" },
  // small: a few words in passing, the evening does not wait for them
  { id: "town-1", x: -4.4, z: 15.2, turn: 100, talk: "farm", again: "back-farmer", small: true, model: "farmer" },
  { id: "town-2", x: -3.5, z: 14.7, turn: -70, talk: "bake", again: "back-baker", small: true, model: "baker" },
  { id: "town-3", x: 4.9, z: 17.4, turn: -100, talk: "cut", again: "back-cutter", small: true, model: "farmer", size: 0.95 },
  { id: "town-4", x: -7.8, z: 4.4, turn: 140, talk: "well", again: "back-well", small: true, model: "baker", size: 0.97 },
  // Only in the memory at the inn table
  { id: "korbi", house: "inn", x: -1.9, z: 0.6, turn: -90, gone: true },
  { id: "sabri", house: "inn", x: -1.9, z: -0.3, turn: -80, gone: true },
];

/** Posts for the lanterns of the feast, from the gate to the square. The last one is the empty one. */
export const HOOKS = [
  ...[26, 20.5, 15, 10.5].flatMap((z) => [{ x: -3.4, z }, { x: 3.4, z: z - 1.6 }]),
  { x: -8.6, z: 5.4 }, { x: 9.8, z: 6.8 }, { x: 10.4, z: -6.4 }, { x: -9.4, z: -9.8 }, { x: 4.6, z: -12.2 },
  { x: -1.2, z: -13.2, empty: true },
];
