// Where everything in the opening stands: a hamlet of six houses in a small gorge. The ground itself is in levels.js.
// x = east, z = south, metres, y counted from the ground. She wakes up in the elder's hall, the highest house. The story is in docs/town.md.

export const GATE = { x: -5, z: 20.6, half: 1.9 };
/** The bell tower at the water, right behind the gate. In its own measures: bell and rope, where they hang; stand: the bellkeeper; beam: where a bird can sit, at its edge, so that the tail hangs free. */
export const TOWER = { x: 0.1, y: -0.05, z: 16.3, turn: 100, bell: [-0.8, 5.35, -0.3], rope: [0.75, 5.35, 0.18], stand: [0.5, 3.4, 0.41], beam: [2.18, 4.06, 1.3] };
export const CRYSTAL = { x: 0, z: -0.6 };
export const BASE = { x: -10.8, z: 17.4 }; // the empty stone base where the guardian stood
export const RIDGE = { x: 9, y: 17, z: -52 }; // where Sabri stands after the attack; y as it is, not from the ground
/** The palisade on both sides of the gate. */
export const WALL = [[[-7.6, 20.6], [-18.4, 18.8]], [[-2.4, 20.6], [2.6, 18.2]]];

// Meshy's lantern: how far the arm of its post holds the lamp from the post, and how high.
export const POST = 0.84; // its size, so that it stands beside a house and not before it
export const LAMP = { x: 0.47 * POST, y: 2.3 * POST, z: 0.34 * POST };
/** Where a post on a hook hangs its lamp, its arm turned towards the way. y from the ground. */
export function lampAt({ x, z }) {
  const [tx, tz] = z > 8 ? [GATE.x, z] : [CRYSTAL.x, CRYSTAL.z];
  const turn = Math.atan2(tx - x, tz - z) - Math.atan2(LAMP.x, LAMP.z);
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return { turn, x: x + LAMP.x * c + LAMP.z * s, y: LAMP.y, z: z - LAMP.x * s + LAMP.z * c };
}

/** Her bed at home, in the coordinates of the house. */
export const BED = { x: -1.72, z: -1.35, high: 0.72 };
/** What stands in the rooms: [piece, x, z, turn in degrees, y], from the middle of the floor, front to +z. */
export const FURNITURE = {
  inn: [
    ["hearth", -0.9, -1.95, 0], ["shelf", 1.9, -2.2, 0, 0.95], ["barrel", 4.4, -2, 20], ["barrel", 3.7, -2.1, 80], ["counter", 1.8, -0.75, 0],
    ["table", -3.3, 0.3, 0], ["bench", -3.3, 1.1, 0], ["bench", -3.3, -0.5, 0], ["table", 3.6, 0.9, 90], ["bench", 4.4, 0.9, 90],
  ],
  home: [["hearth", 0, -1.95, 0], ["pot", 0.5, -1.2, 0], ["house-stairs", 2.6, -1.98, 0],
    // Oruun's workplace: where the sick lie, his shelf and his table. And the small table where they eat
    ["cot", BED.x, BED.z, 90], ["healer-shelf", -2.95, -2.1, 0], ["journal", -1.15, 1.3, 15, 0.8],
    ["table", -1.7, 1.2, 0], ["mortar", -1.7, 0.85, 0, 0.8], ["bottle", -2.25, 1.05, 20, 0.8], ["bottle", -2.42, 1.3, 150, 0.8], ["herb-rail", -1.55, -2.3, 0, 1.35], ["shelf", 3.4, -0.3, -90], ["strange-pots", -2.95, 2.0, 60], ["breakfast", 2.45, 1, 0, 0.8],
    ["table", 2.6, 1, 0], ["bench", 2.6, 1.7, 0], ["chair", 1.35, 1.05, 90], ["chest", -3.25, 0.7, 90]],
  workshop: [["workbench", -2.4, -1.6, 0], ["lantern-rack", 0.2, -1.95, 0], ["barrel", 1.7, -2, 0], ["bed", 3, -1.2, 0], ["table", 2.6, 1.4, 0]],
  mill: [["hearth", -1.6, -1.95, 0], ["millstones", 1.1, -1.5, 0], ["sacks", 2.95, -1.7, -20], ["crates", -2.9, 0.7, 80], ["barrel", -3.2, -1.95, 40], ["table", 3.05, 1, 90], ["bench", 2.2, 1, 90]],
  cottage: [["hearth", -0.15, -1.95, 0], ["bed", 1.7, -1.2, 0], ["chest", -2.05, 0.7, 90]],
  loft: [["bed", 1.62, -1.2, 0], ["chest", 2.02, 0.85, -90], ["door", -2.42, 1.25, 90],
    ["desk", -1.93, -0.75, 90], ["stool", -1.35, -0.62, 80], ["books", -1.95, -0.98, 75, 0.86], ["map", -2.34, -0.86, 90, 1.68], ["drawing", -2.34, -0.13, 90, 1.4],
    ["clothes-rack", 0.48, -1.98, 0], ["rack-empty", 0.48, -1.98, 0], ["stones", -0.24, -2.35, 0, 1.3], ["pressed-flowers", 2.35, 0.85, -90, 1.5],
    ["frame", 2.05, 0.95, -70, 0.62], ["portrait", 2.05, 0.95, -70, 0.62], ["training-sword", 1.24, 0.12, 0, 0.085, -14], ["view", -1.52, -2.65, 0, 1.45], ["curtains", -1.25, -2.3, 0, 2.05]],
};
/** What stands about: [piece, x, z, turn in degrees, y]. */
export const OUTDOORS = [
  ["stall", -4.3, 1.6, 100], ["cart", -16.4, 17.8, 80], ["barrel", -12.6, -6.8, 0], ["barrel", 12.6, -3.6, 0], ["anvil", 11.6, -7.6, 200], ["bench", 4.6, -3.9, 130],
  ["bench", -11.4, 0.2, 180], ["crates", 9.6, 8.7, 20], ["sacks", 10.6, 9.6, -30], ["firewood", -4.2, -15.6, -20], ["flower-barrel", -3.1, -11.2, 0], ["flower-barrel", -13, -0.4, 0],
  ["laundry", 19.2, -21.4, 80], ["flower-box", 6.1, 1.5, -75], ["draw-well", 8, -19.6, 25], ["flower-box", 10.55, -18.75, -28], ["flower-barrel", 8.5, -19.2, 0], ["roots", 18.2, 3.6, 50], ["firewood", 19.4, -17.4, -90],
  ["flower-barrel", -1.7, -6.2, 40], ["herb-rail", 9.7, -20.3, -5], ["herb-bed", 8.9, -17.5, 10], ["strange-pots", 10.2, -18.15, -20],
];

/** The healer's herb beds: one corner, and what grows in each row. */
export const HERBS = [[7.6, -18.3, ["flowers", "fern", "flowers"]]];

/** The cats, of one model. spots: [x, z], where they sit down in turn. sleeps: stays where it is. y: m from the ground. coat: in cats.js, else as Meshy made it. */
export const CATS = [
  { id: "stroller", spots: [[-6.4, 11.7], [-3.5, 14.6], [-6.6, 16.4]], turn: -90, coat: "magpie" },
  { id: "sleeper", spots: [[11.5, -5.9]], turn: 120, sleeps: true, coat: "cream" },
];

export const PAVED = 0.05; // m the stones and the grass lie above the ground they are laid on
export const KIT = { wide: 2.5, high: 2.7, thick: 0.24, rise: 2.75, eave: 0.55 };

/**
 * Behind every door lies a room of its own, far away, two pieces deep with its front to +z.
 * front, back: pieces from left to right as seen from the front. left, right: from the back to the front. w wall, W window, V open window, d door.
 * The loft is Ylvi's bedroom, upstairs in the hall.
 * A wall with a hearth has no windows.
 */
export const ROOMS = {
  inn: { front: "WWdW", back: "wwww", left: "WW", right: "WW" },
  home: { front: "WdW", back: "www", left: "WW", right: "wW" },
  workshop: { front: "wdW", back: "WwW", left: "Ww", right: "wW" },
  mill: { front: "Wdw", back: "www", left: "wW", right: "Ww" },
  cottage: { front: "Wd", back: "ww", left: "Ww", right: "wW" },
  loft: { front: "ww", back: "Vw", left: "wd", right: "ww", day: [-1.25, 1.5, -1.9], sun: [-5, 6, -9], closes: true }, // day: where its daylight comes from, if not from its door. sun: from where it shines in. closes: has a front wall and a ceiling, see houses.closed
};
/** Doors between two rooms: { from: room, at: [x, z], out: turn in degrees of who walks through, to: room, in: [x, z], turn: how one looks there }. */
export const INNER = [
  { from: "home", at: [1.4, -1.75], out: 90, to: "loft", in: [-1.6, 1.25], turn: 90 },
  { from: "loft", at: [-2.3, 1.25], out: -90, to: "home", in: [1.35, -0.75], turn: -68 },
];
/** Her bed upstairs, and where she stands when she has got up: in the coordinates of the loft. */
export const NEST = { x: 1.62, z: -1.2, stand: [-0.55, -0.62], turn: 205 };
/** The houses as one sees them, each one model. half: m to the side and to the front. door: m from its middle to the side; none: it is open.
 * chimney: where its smoke comes out, x, y, z in the house. */
export const HOUSES = [
  { id: "inn", model: "inn", at: [-16.6, -4.1], turn: 80, half: [3.4, 2.5], door: -0.65, chimney: [0.35, 8.6, 0.5] },
  { id: "workshop", model: "bell-tower", at: [-7.4, -14.6], turn: 28, half: [2.6, 1.3], door: 1.3 },
  { id: "forge", model: "forge", at: [14.3, -7.2], turn: -88, half: [2.5, 2.8], chimney: [0.35, 5.6, -2.1] },
  { id: "home", model: "hall", at: [14.2, -21.6], turn: -28, half: [2.7, 4.6], door: 0 },
  { id: "mill", model: "mill", at: [15.2, 6.6], turn: -74, half: [3.4, 2.5], door: -2.1, chimney: [-1.6, 5.8, 1] },
  { id: "cottage", model: "cottage", at: [-15.4, 12.2], turn: 85, half: [3.1, 2.1], door: -0.3, chimney: [0.3, 3.9, -0.1] },
];

// ---- People. talk: which scene of lines.json they have before the feast.
// model: whose body it is, if not the own one. busy: what they do while nobody talks to them.
// again: the line for when she comes back later and has heard everything.
export const PEOPLE = [
  { id: "jory", x: -3.6, z: 18.4, turn: 180, talk: "jory", again: "jory-3" },
  { id: "halvard", house: "home", x: 1.1, z: -0.5, turn: -60, talk: "home", again: "back-halvard" },
  { id: "ferenc", house: "inn", x: 1.6, z: -1.5, turn: 5, talk: "fer", again: "back-ferenc" },
  { id: "maja", house: "workshop", x: -1.6, z: -0.8, turn: 20, talk: "maja", again: "back-maja" },
  { id: "kol", x: 10.9, z: -6.4, turn: -70, talk: "kol", again: "back-kol" },
  { id: "berta", x: -4.4, z: -4.2, turn: 60, talk: "berta", again: "berta-1" },
  { id: "child-1", x: BASE.x - 0.35, y: 0.55, z: BASE.z + 0.1, turn: 60, talk: "kids", again: "back-girl", model: "girl", busy: "cheer" },
  { id: "child-2", x: BASE.x + 0.55, y: 0.55, z: BASE.z - 0.2, turn: 100, talk: "boy", again: "back-boy", small: true, model: "boy" },
  // small: a few words in passing, the evening does not wait for them
  { id: "town-1", x: 11, z: 4.2, turn: -60, talk: "farm", again: "back-farmer", small: true, model: "farmer" },
  { id: "town-2", x: -3.2, z: 3.4, turn: 100, talk: "bake", again: "back-baker", small: true, model: "baker" },
  { id: "town-3", x: -3.6, z: -13.6, turn: 20, talk: "cut", again: "back-cutter", small: true, model: "farmer", size: 0.95 },
  { id: "town-4", x: 7.4, z: -18.1, turn: 40, talk: "well", again: "back-well", small: true, model: "baker", size: 0.97 },
  // Only in the memory at the inn table
  { id: "korbi", house: "inn", x: -1.9, z: 0.6, turn: -90, gone: true },
  { id: "sabri", house: "inn", x: -1.9, z: -0.3, turn: -80, gone: true },
];

/** Posts for the lanterns of the feast, from the gate to the square and up to the houses. The last one is the empty one. */
export const HOOKS = [
  { x: -7.4, z: 18.2 }, { x: -2.5, z: 13.7 }, { x: -8.6, z: 13.4 }, { x: -3.2, z: 11.2 }, { x: -6.4, z: 1.9 }, { x: 2.6, z: 6.1 }, { x: 3.7, z: -5.4 },
  { x: -10.6, z: -4.6 }, { x: 8.1, z: -8.6 }, { x: -3.4, z: -12.6 }, { x: 13.2, z: -15.4 }, { x: 9.2, z: 6.6 },
  { x: 1.4, z: -5.2, empty: true },
];
