// The ledges of the gorge, the stairs between them, and what follows from that: how high the ground is, and where it ends.
// x = east, z = south, y = height, metres. The stream runs below, from the north under the square to the south-east.

/** Level ground: a round (r) or a rounded box (half, round, turn in degrees). */
export const LEDGES = [
  { id: "road", x: -5, z: 31, half: [2.6, 13], round: 1.5, y: 0 },
  { id: "yard", x: -9.5, z: 14.6, half: [7.5, 6], round: 3, y: 0 },
  { id: "square", x: 0, z: 0, r: 7, y: 2.4 },
  { id: "inn", x: -14.5, z: -4, half: [5.5, 5], round: 2, y: 3.6 },
  { id: "lamps", x: -6.5, z: -13.5, half: [5, 3.8], round: 2, y: 4.2 },
  { id: "forge", x: 12, z: -7, half: [4.8, 4.2], round: 1.5, y: 3.3 },
  { id: "hall", x: 13.5, z: -20.5, half: [7.5, 5.5], round: 2, y: 6.6 },
  { id: "mill", x: 14, z: 6.5, half: [5.6, 4.4], round: 1.5, y: 1.2 },
];
/** From the lower end to the upper one, and how wide. */
export const STAIRS = [
  { from: [-6.2, 8.4], to: [-5.2, 4.7], wide: 2.4 },
  { from: [-6.4, -1.4], to: [-9.6, -2.2], wide: 2.4 },
  { from: [-2.8, -6], to: [-4.2, -10.2], wide: 2.2 },
  { from: [6.4, -2.6], to: [8, -4.2], wide: 2.4 },
  { from: [12.4, -10.6], to: [13.2, -15.6], wide: 2.6 },
  { from: [8.5, 4.2], to: [6, 3.4], wide: 2.4 },
];

const { hypot, max, min, sin, cos, sqrt, PI } = Math;

/** How far outside a ledge a place is, less than 0 on it. */
function offLedge({ x: mx, z: mz, r, half, round = 0, turn = 0 }, x, z) {
  const [dx, dz] = [x - mx, z - mz];
  if (r) return hypot(dx, dz) - r;
  const a = (turn * PI) / 180;
  const u = Math.abs(dx * cos(a) - dz * sin(a)) - half[0] + round;
  const v = Math.abs(dx * sin(a) + dz * cos(a)) - half[1] + round;
  return hypot(max(u, 0), max(v, 0)) + min(max(u, v), 0) - round;
}
const RAMPS = STAIRS.map(({ from, to, wide }) => {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const long = sqrt(dx * dx + dz * dz);
  return { from, to, wide, long, dx: dx / long, dz: dz / long };
});
/** Along a flight, 0 at its foot, and to its side. */
function onRamp({ from, dx, dz }, x, z) {
  const [px, pz] = [x - from[0], z - from[1]];
  return [px * dx + pz * dz, px * dz - pz * dx];
}
const offRamp = (ramp, x, z) => {
  const [along, aside] = onRamp(ramp, x, z);
  return max(-0.5 - along, along - ramp.long - 0.5, Math.abs(aside) - ramp.wide / 2); // reaches a little onto both ledges
};
function ledgeAt(x, z) {
  let best = LEDGES[0];
  let least = Infinity;
  for (const ledge of LEDGES) {
    const off = offLedge(ledge, x, z);
    if (off < least) [best, least] = [ledge, off];
  }
  return best;
}
for (const ramp of RAMPS) [ramp.low, ramp.high] = [ramp.from, ramp.to].map(([x, z]) => ledgeAt(x, z).y);

/** How high the ground is. Beside the ledges it is the nearest one's height. */
export function floorAt(x, z) {
  for (const ramp of RAMPS) {
    const [along, aside] = onRamp(ramp, x, z);
    if (along < 0 || along > ramp.long || Math.abs(aside) > ramp.wide / 2 + 0.3) continue;
    return ramp.low + ((ramp.high - ramp.low) * along) / ramp.long;
  }
  return ledgeAt(x, z).y;
}
/** How far beyond the edge of all ground a place is, less than 0 where one can walk. */
export function offGround(x, z) {
  let least = Infinity;
  for (const ledge of LEDGES) least = min(least, offLedge(ledge, x, z));
  for (const ramp of RAMPS) least = min(least, offRamp(ramp, x, z));
  return least;
}
