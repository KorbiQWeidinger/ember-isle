// Sequence 001, "The Dawnwing and the Morning Bell". Only what happens and when; what an event means is in dawn.js, how it is played in
// src/core/cinema.js, and what every field is for in docs/cinematics.md. Seconds from the beginning of the dive, metres, y as it is in the world.
// Up to second 5.2 it is told by the flight above the clouds (src/sky/), then the clouds open on the valley.

export const SC001 = {
  id: "SC001",
  from: 5.2, // the first second in the valley
  length: 30,
  checkpoint: "wake", // the chapter that follows, also for whoever skips it
  music: "theme",
  volume: 1,
  fade: 3,

  /** The way of the Dawnwing. */
  flight: [
    { t: 5, at: [-9, 128, 219] }, { t: 6.1, at: [-10, 106, 198] }, { t: 7.4, at: [-12, 91, 176] }, { t: 9.2, at: [-17, 77, 144] }, { t: 11.2, at: [-23, 60, 108] },
    { t: 13, at: [-23, 44, 76] }, { t: 14.6, at: [-14, 30, 49] }, { t: 16, at: [-1, 20.5, 26] }, { t: 17.2, at: [8, 15.5, 9] }, { t: 18.3, at: [8.5, 13, -3.5] },
    { t: 19.3, at: [1.5, 11, -9.5] }, { t: 20.2, at: [-5, 9.4, -5.5] }, { t: 21, at: [-5.4, 7.6, 2] }, { t: 21.7, at: [-3, 5.9, 8.4] }, { t: 22.4, at: "beam", rest: true },
  ],

  camera: [
    { // behind the bird, further and further away
      from: 5, to: 21.9, ride: "dawnwing", lag: 2.4,
      path: [
        { t: 5.2, from: [0.4, 3, -2.4], at: [0, -1.6, 3], fov: 54 },
        { t: 6.6, from: [0.9, 1.6, -3.9], at: [0, -0.7, 6], fov: 52 },
        { t: 9, from: [-0.8, 1.3, -4.3], at: [0.2, -1.2, 9], fov: 46 },
        { t: 12.4, from: [-1.3, 1.7, -4.4], at: [0.4, -1.8, 9], fov: 46 },
        { t: 15, from: [-1.6, 2.2, -5.2], at: [0.4, -2.2, 7], fov: 52 },
        { t: 18, from: [-1.2, 2, -5], at: [0, -1.4, 5], fov: 54 },
        { t: 20.5, from: [-0.6, 1.2, -4.4], at: [0, -0.4, 5], fov: 48 },
        { t: 21.9, from: [0, 1, -4.2], at: [0, 0, 5], fov: 44 },
      ],
    },
    { // on the tower, down to the gate and into the light
      from: 20.6, to: 30,
      path: [
        { t: 20.6, from: [-3.3, 5.9, 8.4], at: [0.2, 4.7, 15], fov: 44 },
        { t: 22.2, from: [-2.3, 5.4, 10.6], at: [0.4, 4.55, 14.9], fov: 42 },
        { t: 23, from: [-1.7, 5.05, 11.8], at: [0.3, 4.6, 15.3], fov: 40 },
        { t: 24.3, from: [-1.8, 5, 11.6], at: [0.15, 4.75, 15.4], fov: 41 },
        { t: 25.5, from: [-2.9, 4.6, 10.7], at: [-1, 4.3, 16.2], fov: 43 },
        { t: 26.8, from: [-4.3, 2.9, 11.6], at: [-4.6, 1.95, 20.4], fov: 44 },
        { t: 28.4, from: [-4.9, 1.9, 13.8], at: [-5, 1.75, 21], fov: 44 },
        { t: 30, from: [-5, 1.7, 17.2], at: [-5, 2, 24], fov: 48 },
      ],
    },
  ],
  /** Where the light and the most detail are. */
  focus: [
    { t: 5, at: [-6, 0, 24] }, { t: 15, at: [-3, 0, 12] }, { t: 18.5, at: [0, 2, 0] }, { t: 20.5, at: [-2, 0, 10] }, { t: 22, at: [-1.5, 0, 14] }, { t: 26, at: [-3, 0, 17] }, { t: 30, at: [-5, 0, 21] },
  ],

  /** Sounds. `at` is a place in the world, without it they are everywhere. */
  sounds: [
    { t: 0.1, name: "dive", volume: 0.9 }, { t: 1.75, name: "feathers", volume: 0.8 },
    { t: 6.3, name: "wings", volume: 1 },
    { t: 13.4, name: "village", volume: 0.75 },
    { t: 15.1, name: "birds", volume: 0.5 },
    { t: 22.25, name: "land", volume: 1 },
    { t: 23.3, name: "rope", volume: 0.9 },
    { t: 23.95, name: "bell", volume: 1.15 },
    { t: 24.35, name: "birds", volume: 0.45 },
    { t: 26.6, name: "bar", volume: 1 },
    { t: 27.9, name: "gate", volume: 1.1 },
  ],

  events: [
    { t: 5.2, do: "stage" },
    { t: 15.1, do: "flock", value: "roofs" },
    { t: 23.95, do: "ring" },
    { t: 24.3, do: "flock", value: "bell" },
  ],
  /** What takes a while, from 0 to 1. soft: false goes evenly. */
  tracks: [
    { from: 7, to: 8.4, do: "title" }, { from: 10.6, to: 12.2, do: "untitle" },
    { from: 22.6, to: 23.1, do: "notice" },
    { from: 22.75, to: 23.4, do: "smile" },
    { from: 23.1, to: 23.45, do: "grasp" },
    { from: 23.45, to: 24, do: "pull" },
    { from: 24.1, to: 25.2, do: "release" },
    { from: 25.95, to: 26.35, do: "glance" }, { from: 26.75, to: 27.05, do: "unglance" },
    { from: 26.15, to: 26.7, do: "hands" },
    { from: 26.7, to: 27.9, do: "lift", soft: false },
    { from: 27.75, to: 28.1, do: "lean" },
    { from: 28, to: 30.3, do: "push", soft: false },
    { from: 29.3, to: 30, do: "sunlight" },
  ],
  lines: [], // nobody speaks in this sequence
};
