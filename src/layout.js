// Where everything in the first chapter stands. x = east, z = south, 1 unit = 1 metre.
// She starts in front of her cottage and follows the path north, through the village gate, to the crystal.
export const START = { x: 0.7, z: 1.5, heading: Math.PI - 0.13 };
export const SHRINE = { x: -3, z: -42 }; // the ember crystal, in the middle of the golem's clearing
export const CLEARING = 12.5; // m around the crystal that stay level and free
export const GOLEM = { x: 1.8, z: -37.4, heading: 0.12 };
export const TERRITORY = 13.5;
export const GATE = { x: -1.2, z: -17, turn: 0.04 };
export const COTTAGE = { x: 8.6, z: -7.6, turn: -0.62 };
export const AGAIN = { x: -1.6, z: -24.5, heading: Math.PI }; // where she comes to after losing to the golem

export const PATHS = [
  [[-0.4, 9.4], [-0.2, 3], [0.1, -3], [-0.7, -10], [-1.2, -17], [-2.3, -23], [-3.2, -29], [-3, -36.4]],
  [[0, -2.4], [2.6, -3.4], [5.4, -3.6]], // to the cottage door
];

// The edge of the ground she can walk on, seen from HUB in every direction.
export const HUB = { x: -1, z: -20 };
export const EDGE = [
  [0, 10.5], [8, 9.5], [15, 5], [17, -4], [15.5, -12], [11.5, -19], [8.5, -26], [10, -34], [10.5, -42], [6.5, -51.5],
  [-3, -55], [-12.5, -51.5], [-16.5, -42], [-14, -33], [-11, -26], [-12.5, -19], [-14.5, -12], [-15, -3], [-12, 6], [-6, 9.8],
];
