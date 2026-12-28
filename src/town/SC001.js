// Sequence 001, "The Dawnwing and the Morning Bell". Only what happens and when; what an event means is in dawn.js, how it is played in
// src/core/cinema.js, and what every field is for in docs/cinematics.md. Seconds from the beginning of the dive, metres, y as it is in the world.
// Up to second 5.2 it is told by the flight above the clouds (src/sky/), then the clouds open on the valley.

import { FALL } from "../sky/dives.js";

const BIRD = 1.6; // how large the Dawnwing is, so that it is seen well beside a house
const seen = (place) => place.map((v) => v * BIRD);

export const SC001 = {
  id: "SC001",
  bird: BIRD,
  from: 5.2, // the first second in the valley
  length: 27.92,
  music: "theme",
  volume: 1,
  fade: 3,

  /** The way of the Dawnwing. */
  flight: [
    { t: 3, at: [-23, 112, 88] }, { t: 5, at: [-23, 71, 82] }, { t: 6.3, at: [-22.4, 46, 74] }, { t: 7.92, at: [-14, 30, 49] },
    { t: 9.32, at: [-1, 20.5, 26] }, { t: 10.52, at: [8, 15.5, 9] }, { t: 11.62, at: [8.5, 13, -3.5] },
    { t: 12.62, at: [1.5, 11, -9.5] }, { t: 13.52, at: [-5, 9.4, -5.5] }, { t: 14.32, at: [-5.4, 7.9, 2] }, { t: 14.97, at: [-3, 6.8, 8.4] }, // `above`: m over where it sits on the beam
    { t: 15.47, above: 0.62 }, { t: 15.87, above: 0, rest: true },
  ],

  camera: [
    { // behind the bird, further and further away
      from: 5, to: 15.22, ride: "dawnwing", lag: 2.4,
      path: [
        { t: 5.2, from: seen(FALL.from), at: seen(FALL.at), fov: FALL.fov, rest: true }, // as the flight above the clouds has ended
        { t: 6.1, from: seen(FALL.from), at: seen(FALL.at), fov: FALL.fov, rest: true },
        { t: 7.3, from: [-0.5, 1.9, -4.4], at: [0.2, -2.4, 6.5], fov: 50 },
        { t: 8.32, from: [-1.6, 2.2, -5.2], at: [0.4, -2.2, 7], fov: 52 },
        { t: 11.32, from: [-1.2, 2, -5], at: [0, -1.4, 5], fov: 54 },
        { t: 13.82, from: [-0.6, 1.2, -4.4], at: [0, -0.4, 5], fov: 48 },
        { t: 15.22, from: [0, 1, -4.2], at: [0, 0, 5], fov: 44 },
      ],
    },
    { // on the tower, down to the gate and out of it
      from: 13.92, to: 27.92,
      path: [
        { t: 13.92, from: [-3.3, 5.9, 8.4], at: [0.2, 4.7, 15], fov: 44 },
        { t: 15.52, from: [-2.3, 5.4, 10.6], at: [0.2, 4.4, 14.8], fov: 43, tall: { at: [0.75, 4.5, 14.2], fov: 56 } },
        { t: 16.32, from: [-1.7, 5.05, 11.8], at: [0.02, 4.38, 15.2], fov: 43, tall: { at: [0.85, 4.45, 14.7], fov: 58 } },
        { t: 17.62, from: [-1.8, 5, 11.6], at: [-0.05, 4.5, 15.3], fov: 43, tall: { at: [0.8, 4.5, 14.8], fov: 58 } },
        { t: 18.82, from: [-2.9, 4.6, 10.7], at: [-1, 4.3, 16.2], fov: 43, tall: { at: [-1.6, 3.9, 16.6], fov: 52 } },
        { t: 20.02, from: [-3.8, 2.4, 13.7], at: [-4.9, 1.65, 20.2], fov: 41, tall: { at: [-5.05, 1.5, 20.2], fov: 50 } },
        { t: 21.32, from: [-3.2, 1.95, 15], at: [-4.75, 1.35, 19.4], fov: 45, tall: { at: [-4.7, 1.2, 19.4], fov: 58 } }, // past the lamp, to where one sees their faces
        { t: 22.62, from: [-2.95, 1.8, 15.4], at: [-4.3, 1.05, 18.2], fov: 48, tall: { at: [-4.2, 0.95, 18], fov: 62 } },
        { t: 23.62, from: [-3.1, 1.75, 15.2], at: [-4.45, 1, 18.4], fov: 48, tall: { at: [-4.3, 0.95, 18.2], fov: 62 } },
        { t: 25.02, from: [-4.6, 1.8, 15.1], at: [-4.9, 1.45, 20.4], fov: 46, tall: { fov: 60 } },
        { t: 27.92, from: [-5, 1.75, 17.5], at: [-5, 2, 24], fov: 48, tall: { at: [-5.05, 1.7, 24], fov: 62 } },
        { t: 29.52, from: [-5, 1.85, 19.6], at: [-4.9, 1.95, 26.4], fov: 48, tall: { fov: 62 } }, // seen only in SC002, which goes on from here: so there is no jolt
      ],
    },
  ],
  /** Where the light and the most detail are. */
  focus: [
    { t: 5, at: [-6, 0, 24] }, { t: 8.3, at: [-3, 0, 12] }, { t: 11.82, at: [0, 2, 0] }, { t: 13.82, at: [-2, 0, 10] }, { t: 15.32, at: [-1.5, 0, 14] }, { t: 19.32, at: [-3, 0, 17] }, { t: 27.92, at: [-5, 0, 21] },
  ],

  /** Sounds. `at` is a place in the world, without it they are everywhere. */
  sounds: [
    // One thing at a time, and the music above all
    { t: 0.1, name: "dive", volume: 0.35 },
    { t: 6.3, name: "wings", volume: 0.5 },
    { t: 7.4, name: "village", volume: 0.4 },
    { t: 8.42, name: "birds", volume: 0.25 },
    { t: 15.72, name: "land", volume: 0.7 },
    { t: 16.62, name: "rope", volume: 0.7 },
    { t: 17.27, name: "bell", volume: 1.1 },
    { t: 20.02, name: "bar", volume: 0.8 },
    { t: 23.17, name: "bar", volume: 0.7, rate: 0.82 },
    { t: 25.52, name: "gate", volume: 1 },
  ],

  events: [
    { t: 5.2, do: "stage" },
    { t: 8.42, do: "flock", value: "roofs" },
    { t: 15.92, do: "fetch" }, // what the next sequence shows
    { t: 17.27, do: "ring" },
    { t: 17.62, do: "flock", value: "bell" },
  ],
  /** What takes a while, from 0 to 1. soft: false goes evenly. */
  tracks: [
    { from: 15.92, to: 16.42, do: "notice" },
    { from: 16.07, to: 16.72, do: "smile" },
    { from: 16.42, to: 16.77, do: "grasp" },
    { from: 16.77, to: 17.32, do: "pull" },
    { from: 17.42, to: 18.52, do: "release" },
    { from: 19.02, to: 19.32, do: "glance" }, { from: 19.57, to: 19.87, do: "unglance" },
    { from: 19.32, to: 19.82, do: "hands" },
    { from: 19.92, to: 20.52, do: "lift" }, { from: 20.42, to: 22.72, do: "carry" }, { from: 22.52, to: 23.27, do: "lower" },
    { from: 23.37, to: 23.92, do: "rise" }, { from: 23.67, to: 25.42, do: "back" },
    { from: 25.17, to: 25.57, do: "lean" },
    { from: 25.52, to: 27.92, do: "push", soft: false },
  ],
  lines: [], // nobody speaks in this sequence
};
