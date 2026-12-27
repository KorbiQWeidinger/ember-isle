// Sequence 002, "A Village Awakens". It goes on where SC001 ends, without a cut: out through the gate, round, and through the waking village
// up to the healer's cottage and in at the bedroom window. What an event means is in morning.js, the fields are in docs/cinematics.md.
// Seconds from the end of SC001, metres, y as it is in the world.

const CUT = 44.4; // s: from here on the camera is in the bedroom itself, before that it looks in through the window

export const SC002 = {
  id: "SC002",
  from: 0,
  length: 53,
  music: "village",
  volume: 1,
  fade: 6,
  cut: CUT,

  camera: [
    {
      from: 0, to: 42.2,
      path: [
        { t: -2.9, from: [-4.6, 1.8, 15.1], at: [-4.9, 1.45, 20.4], fov: 46, tall: { fov: 60 } }, // as SC001 had it
        { t: 0, from: [-5, 1.75, 17.5], at: [-5, 2, 24], fov: 48, tall: { at: [-5.05, 1.7, 24], fov: 62 } },
        { t: 1.6, from: [-5, 1.85, 19.6], at: [-4.9, 1.95, 26.4], fov: 48, tall: { fov: 62 } },
        { t: 3, from: [-4.8, 2.1, 22.3], at: [-2.4, 1.9, 28], fov: 50, tall: { fov: 62 } },
        { t: 4.2, from: [-3.9, 2.4, 24.8], at: [0.6, 1.9, 26.8], fov: 50, tall: { fov: 62 } },
        { t: 5.3, from: [-3.4, 2.55, 26.4], at: [-0.9, 1.9, 21.6], fov: 50, tall: { fov: 62 } },
        { t: 6.5, from: [-4, 2.5, 26.4], at: [-4.6, 1.6, 20.5], fov: 48, tall: { fov: 62 } },
        { t: 8.1, from: [-4.8, 2.3, 23.7], at: [-5.2, 1.5, 17], fov: 48, tall: { fov: 62 } },
        { t: 9.7, from: [-4.5, 2.1, 20], at: [-5.7, 1.45, 14], fov: 48, tall: { fov: 62 } },
        { t: 11.3, from: [-4.1, 2.4, 15.9], at: [-5.6, 2.1, 9], fov: 48, tall: { fov: 62 } },
        { t: 12.9, from: [-5, 3.2, 11.4], at: [-5.4, 3.3, 4], fov: 48, tall: { fov: 62 } },
        { t: 14.6, from: [-5.3, 4.3, 6.8], at: [-2.9, 3.6, 0.6], fov: 48, tall: { fov: 62 } },
        { t: 16.4, from: [-3.4, 4.45, 3.7], at: [-0.6, 3.5, -1.8], fov: 48, tall: { fov: 62 } },
        { t: 18.2, from: [-2.3, 4.3, 1], at: [0.7, 3.4, -3.8], fov: 47, tall: { fov: 60 } },
        { t: 20.4, from: [-1.95, 4.2, -1.2], at: [1.3, 3.6, -4], fov: 46, tall: { fov: 60 } },
        { t: 22.4, from: [1.1, 4.35, -2.35], at: [7.4, 4.5, -5.4], fov: 46, tall: { fov: 60 } },
        { t: 24.4, from: [5.1, 4.75, -3.2], at: [11.6, 4.7, -7], fov: 45, tall: { fov: 58 } },
        { t: 26.4, from: [8.1, 4.85, -5.1], at: [11.6, 4.5, -7.6], fov: 42, tall: { fov: 56 } },
        { t: 28.8, from: [8.5, 4.85, -6.6], at: [11.7, 4.6, -7.9], fov: 42, tall: { fov: 56 } },
        { t: 30.6, from: [9.9, 5.8, -10.4], at: [12.2, 7, -15.6], fov: 46, tall: { fov: 60 } },
        { t: 32.4, from: [10.4, 7.8, -14], at: [12.4, 8.1, -20], fov: 48, tall: { fov: 62 } },
        { t: 34.2, from: [9.9, 8.5, -16.7], at: [11.8, 8.4, -20], fov: 46, tall: { fov: 58 } },
        { t: 36.4, from: [10.35, 8.6, -17.9], at: [11.3, 8.3, -19.9], fov: 42, tall: { fov: 50 } },
        { t: 38.4, from: [10.6, 8.75, -17.8], at: [11.5, 8.45, -19.8], fov: 42, tall: { fov: 50 } },
        { t: 40.4, from: [11.1, 9.35, -16.6], at: [12.7, 9.6, -18.6], fov: 46, tall: { fov: 56 } },
        { t: 42.2, from: [11.7, 9.8, -16.1], at: [12.95, 9.8, -18.4], fov: 48, tall: { fov: 58 } },
      ],
    },
    { // in the measures of the bedroom, also while it is still outside
      from: 40.6, to: 53, ride: "loft",
      path: [
        { t: 40.6, from: [-1.6, 1.2, -6.4], at: [-1.25, 1.45, -2.5], fov: 48, tall: { fov: 58 } },
        { t: 42.4, from: [-1.35, 1.45, -4.9], at: [-1, 1.35, -1], fov: 48, tall: { fov: 58 } },
        { t: 44.2, from: [-1.25, 1.47, -2.95], at: [0, 1.15, -0.2], fov: 50, tall: { fov: 60 } },
        { t: 45.8, from: [-1.15, 1.45, -1.5], at: [1.3, 0.95, -0.8], fov: 50, tall: { fov: 60 } },
        { t: 47.6, from: [-0.95, 1.4, 0.2], at: [1.2, 0.95, -0.95], fov: 48, tall: { fov: 60 } },
        { t: 49.4, from: [-0.75, 2.05, 1.8], at: [0.15, 0.7, -0.9], fov: 48, tall: { at: [0.3, 0.6, -0.9], fov: 56 } },
        { t: 51.2, from: [-0.65, 3.1, 3.6], at: [-0.5, 0.95, -0.65], fov: 48, tall: { fov: 58 } },
        { t: 53, from: [-0.55, 4.67, 4.59], at: [-0.55, 0.95, -0.62], fov: 46, rest: true }, // as the game will have it
      ],
    },
  ],
  focus: [
    { t: 0, at: [-5, 0, 21] }, { t: 6, at: [-5, 0, 19] }, { t: 11, at: [-5, 0, 12] }, { t: 15, at: [-2, 0, 1] }, { t: 19, at: [0, 0, -3] }, { t: 23, at: [6, 0, -5] }, { t: 28, at: [11, 0, -7.5] }, { t: 33, at: [11.5, 0, -18] }, { t: CUT, at: [12, 0, -18] },
  ],

  sounds: [
    // The music carries it, each place adds one calm sound of its own, and in the bedroom the room is louder than the music
    { t: 5.2, name: "cart", volume: 0.8 },
    { t: 12.6, name: "SC001/birds", volume: 0.2 },
    { t: 15.7, name: "children", volume: 0.8 },
    { t: 18.2, name: "innkeeper", volume: 0.9 },
    { t: 23.6, name: "forge", volume: 0.8 },
    { t: 29.4, name: "garden", volume: 0.9 },
    { t: 34.6, name: "mortar", volume: 0.9 },
    { t: 41.6, name: "room", volume: 1 },
    { t: 44.8, name: "linen", volume: 0.9 },
    { t: 49.7, name: "steps", volume: 0.6 },
  ],

  /** Who goes where. way: [{ t, at: [x, z] }]. face: from second t on somebody who stands looks there. */
  people: {
    "town-1": { way: [{ t: 5.8, at: [-6, 14.2], rest: true }, { t: 7.8, at: [-6.05, 14.9] }, { t: 11, at: [-6, 18.6] }, { t: 14, at: [-5.2, 22.4] }], face: [[0, -5.4, 22]] },
    "town-2": { way: [{ t: 0, at: [-3.15, 1.75] }], face: [[0, -4.4, 1.55]] },
    berta: { way: [{ t: 0, at: [-2.3, -5.7] }], face: [[0, -1.7, -6.2]] },
    "town-3": { way: [{ t: 9, at: [-6.2, -3] }, { t: 13, at: [-5, 1.8] }, { t: 17, at: [-6.4, 6.8] }], face: [] },
    "child-2": { way: [{ t: 15, at: [5.9, 2.8] }, { t: 16.1, at: [4.3, 0.2] }, { t: 17.15, at: [3, -2.4] }, { t: 17.75, at: [1.9, -4] }, { t: 18.25, at: [0.7, -4.75] }, { t: 19, at: [-1.2, -4.2] }, { t: 20, at: [-3.5, -2.7] }, { t: 21.2, at: [-6.5, -1.5] }, { t: 22.5, at: [-9.8, -2.3] }] },
    "child-1": { way: [{ t: 15.8, at: [6, 2.9] }, { t: 16.95, at: [4.4, 0.4] }, { t: 18, at: [3, -2] }, { t: 18.6, at: [1.8, -2.9] }, { t: 19.05, at: [0.7, -3.05] }, { t: 19.8, at: [-1.3, -3.3] }, { t: 20.7, at: [-3.5, -2.5] }, { t: 21.9, at: [-6.5, -1.5] }, { t: 23.2, at: [-9.8, -2.3] }] },
    ferenc: { way: [{ t: 13.6, at: [5.6, -2] }, { t: 18.1, at: [0.75, -3.9], rest: true }, { t: 22, at: [0.75, -3.9], rest: true }, { t: 28, at: [-6, -1.6] }], face: [[0, -4, -3], [18.4, -3, -4.4], [19.6, -4, -2.4]] },
    korbi: { way: [{ t: 0, at: [12.25, -7.15] }], face: [[0, 11.6, -7.5]] },
    sabri: { way: [{ t: 0, at: [10.98, -8.32] }], face: [[0, 11.3, -6.5]] },
    "town-4": { way: [{ t: 0, at: [18.4, -20.6] }], face: [[0, 19.2, -21.4]] },
  },

  cats: {
    stroller: { way: [{ t: 6.8, at: [-3.2, 12.6], rest: true }, { t: 8, at: [-3.8, 12.3] }, { t: 11.6, at: [-5.9, 11.8] }, { t: 12.8, at: [-6.4, 11.7], rest: true }] },
  },

  events: [
    { t: 0, do: "stage" },
    { t: 2.6, do: "hand" },
    { t: 12.6, do: "flock", value: "roofs" },
    { t: 38, do: "peek" },
    { t: CUT, do: "enter" },
    { t: CUT + 1, do: "inside" },
    { t: 49.7, do: "open" },
  ],
  tracks: [
    { from: 0, to: 2.3, do: "wide", soft: false },
    { from: 1.9, to: 2.6, do: "loosen" },
    { from: 2.7, to: 4.2, do: "aside" },
    { from: 5.2, to: 5.7, do: "greet" }, { from: 6.7, to: 7.2, do: "greeted" },
    { from: 6.6, to: 7.2, do: "answer" }, { from: 8.4, to: 9, do: "answered" },
    { from: 18.15, to: 18.5, do: "startle" }, { from: 18.8, to: 19.6, do: "steady" },
    { from: 19.6, to: 20.8, do: "amused", soft: false },
    { from: 24.6, to: 25.4, do: "smile" },
    { from: 44.9, to: 46.4, do: "sit" }, { from: 46.3, to: 47.9, do: "rub", soft: false }, { from: 47.7, to: 48.9, do: "edge" }, { from: 49, to: 49.8, do: "stand" }, { from: 49.8, to: 51.2, do: "walk" }, { from: 50.9, to: 52.8, do: "stretch", soft: false },
  ],
  lines: [],
};
