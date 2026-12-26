// The ledges of the gorge, the stairs between them, and what follows from that: how high the ground is, and where it ends.
// x = east, z = south, y = height, metres. The stream runs below, from the north under the square to the south-east.

/** Level ground: a round (r) or a rounded box (half, round, turn in degrees). */
export const LEDGES = [
  { id: "road", x: -5, z: 31, half: [2.6, 13], round: 1.5, y: 0 },
  { id: "yard", x: -10.2, z: 14.6, half: [8.2, 6], round: 3, y: 0 },
  { id: "square", x: 0, z: 0, r: 7, y: 2.4 },
  { id: "inn", x: -15.3, z: -4, half: [6.3, 5], round: 2, y: 3.6 },
  { id: "lamps", x: -6.5, z: -13.5, half: [5, 3.8], round: 2, y: 4.2 },
  { id: "forge", x: 12, z: -7, half: [4.8, 4.2], round: 1.5, y: 3.3 },
  { id: "hall", x: 13.5, z: -21, half: [7.5, 6], round: 2, y: 6.6 },
  { id: "mill", x: 14, z: 6.5, half: [5.6, 4.4], round: 1.5, y: 1.2 },
];
/** From the lower end to the upper one, and how wide. */
export const STAIRS = [
  { from: [-6.2, 8.4], to: [-5.2, 4.7], wide: 2.4 },
  { from: [-6.4, -1.4], to: [-9.6, -2.2], wide: 2.4 },
  { from: [-2.8, -6], to: [-4.2, -10.2], wide: 2.2 },
  { from: [6.4, -2.6], to: [8, -4.2], wide: 2.4 },
  { from: [10.2, -10.6], to: [11.2, -15.6], wide: 2.6 },
  { from: [8.5, 4.2], to: [6, 3.4], wide: 2.4 },
];

const { hypot, max, min, sin, cos, sqrt, PI } = Math;

/** How far outside a ledge a place is, less than 0 on it. */
export function offLedge({ x: mx, z: mz, r, half, round = 0, turn = 0 }, x, z) {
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

/** Rooms lie far away from the town, on level ground of their own. */
export const ROOMS = 300; // x from which they do
/** How high the ground is where one walks. Beside the ledges it is the nearest one's height. */
export function floorAt(x, z) {
  if (x > ROOMS) return 0;
  const ramp = rampAt(x, z);
  if (ramp) return ramp.low + (ramp.high - ramp.low) * min(1, max(0, onRamp(ramp, x, z)[0] / ramp.long));
  return ledgeAt(x, z).y;
}
function rampAt(x, z) {
  return RAMPS.find((ramp) => {
    const [along, aside] = onRamp(ramp, x, z);
    return along >= 0 && along <= ramp.long && Math.abs(aside) <= ramp.wide / 2 + 0.3;
  });
}
/** How far beyond the edge of all ground a place is, less than 0 where one can walk. */
export function offGround(x, z, except = null) {
  let least = Infinity;
  for (const ledge of LEDGES) if (ledge !== except) least = min(least, offLedge(ledge, x, z));
  for (const ramp of RAMPS) least = min(least, offRamp(ramp, x, z));
  return least;
}

// ---- What nobody walks on: the stream and the slopes on both sides of it
export const STREAM = [[4, -37], [2.6, -14], [0.6, 0], [2.4, 9], [6.5, 15.5], [16, 20], [32, 27], [60, 33]];
export const WATER = -1.1; // m, its surface
export function offStream(x, z) {
  let least = Infinity;
  for (let i = 1; i < STREAM.length; i++) {
    const [[ax, az], [bx, bz]] = [STREAM[i - 1], STREAM[i]];
    const k = min(1, max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    least = min(least, hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k));
  }
  return least;
}
const soft = (v, from, to) => {
  const k = min(1, max(0, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
/** The slopes: up from the stream, steeper towards the mountains, low where the road comes in. */
function slope(x, z) {
  const away = max(0, offStream(x, z) - 2.6);
  const rough = sin(x * 0.37 + sin(z * 0.29) * 1.6) * 0.35 + sin(z * 0.53 + x * 0.17) * 0.25;
  const steep = 0.42 - 0.3 * soft(z, 12, 27);
  return -2.2 + min(away * steep, 9 + away * 0.12) + soft(-z, 6, 24) * soft(away, 2, 12) * 3 + soft(-z, 36, 60) * 7 + rough * min(1, away);
}
/** Hollows between the ledges, filled so far that one gets out again: { x, z, r, y }. */
const FILLED = [{ x: -6, z: -6.4, r: 4.5, y: 2.05 }, { x: -15.5, z: 20.4, r: 3.4, y: 1.3 }];
const filled = (x, z) => FILLED.reduce((y, f) => max(y, f.y - 3 * max(0, hypot(x - f.x, z - f.z) / f.r - 0.7)), -9);
/** What plants and stones stand on: the ledges to their edge, the slopes beyond. */
export const topAt = (x, z) => (offGround(x, z) < 0.15 ? floorAt(x, z) : landAt(x, z));
/** The ground as one sees it, stream and slopes included. Under stairs and under the square it lies lower than what stands on it. */
export function landAt(x, z) {
  const bed = offStream(x, z);
  if (bed < 2.4) return -2.2;
  const off = offGround(x, z);
  // Under the rim of the cliffs, so that they stand before it; where it rises beyond the edge, behind the rock face
  if (off > -0.6 && !rampAt(x, z)) {
    const beyond = max(slope(x, z), filled(x, z));
    const { y } = ledgeAt(x, z);
    return off > 0.9 || beyond < y ? beyond : y - 0.02;
  }
  const ramp = rampAt(x, z);
  return ramp ? floorAt(x, z) - 0.5 : ledgeAt(x, z).y - 0.02;
}
/** Points around a ledge, `out` m beyond its edge, for the angle a. */
const rim = (ledge, a, out = 0) => {
  let d = 0;
  for (let i = 0; i < 40; i++) d -= (offLedge(ledge, ledge.x + sin(a) * d, ledge.z + cos(a) * d) - out) * 0.8;
  return [ledge.x + sin(a) * d, ledge.z + cos(a) * d];
};
/** What one walks on where people have built, as flat pieces: [[x, y, z], ...], each round its first point. The slopes beyond are landAt. */
export const walks = (lift = 0) => [
  ...LEDGES.map((ledge) => [[ledge.x, ledge.y + lift, ledge.z], ...Array.from({ length: 73 }, (_, i) => rim(ledge, (i / 72) * 2 * PI, 0.25)).map(([x, z]) => [x, ledge.y + lift, z])]),
  ...RAMPS.map(({ from: [ax, az], to: [bx, bz], dx, dz, low, high, wide }) => {
    const s = wide / 2 + 0.3;
    return [[ax + dz * s, low + lift, az - dx * s], [bx + dz * s, high + lift, bz - dx * s], [bx - dz * s, high + lift, bz + dx * s], [ax - dz * s, low + lift, az + dx * s]];
  }),
];
/** Points along the edge of a ledge, every `every` metres and at least `clear` from any other ground: { x, z, turn: outwards, y, drop: m down to what lies beyond, less than 0 where it rises }. */
export function edgesOf(ledge, every, clear = 0.4) {
  const out = [];
  const point = (a) => rim(ledge, a);
  let last = point(0);
  let left = 0;
  const steps = 720;
  for (let i = 1; i <= steps; i++) {
    const at = point((i / steps) * 2 * PI);
    left += hypot(at[0] - last[0], at[1] - last[1]);
    if (left >= every) {
      left = 0;
      const e = 0.05;
      const [x, z] = at;
      const turn = Math.atan2(offLedge(ledge, x + e, z) - offLedge(ledge, x - e, z), offLedge(ledge, x, z + e) - offLedge(ledge, x, z - e));
      if (offGround(x, z, ledge) > clear) out.push({ x, z, turn, y: ledge.y, drop: ledge.y - landAt(x + sin(turn) * 1.8, z + cos(turn) * 1.8) });
    }
    last = at;
  }
  return out;
}

// ---- The way from one ledge to another
const LINKS = RAMPS.map((ramp) => ({ ramp, ends: [ramp.from, ramp.to], ledges: [ledgeAt(...ramp.from), ledgeAt(...ramp.to)] }));
LINKS.push({ ends: [[-5, 19.4], [-5, 21.4]], ledges: [LEDGES[1], LEDGES[0]] }); // through the gate
const steps = new Map(); // goal ledge -> Map(ledge -> how many stairs are between them)
for (const goal of LEDGES) {
  const far = new Map([[goal, 0]]);
  for (let again = true; again; ) {
    again = false;
    for (const { ledges: [a, b] } of LINKS) for (const [one, other] of [[a, b], [b, a]]) {
      if (far.has(one) && !(far.get(other) <= far.get(one) + 1)) again = Boolean(far.set(other, far.get(one) + 1));
    }
  }
  steps.set(goal, far);
}
/** Where to walk now to get from one place to the other: a point at a flight of stairs, or the goal itself. */
export function nextTo(from, to) {
  if (from.x > ROOMS || to.x > ROOMS) return to;
  const goal = ledgeAt(to.x, to.z);
  const far = steps.get(goal);
  const ramp = rampAt(from.x, from.z);
  const link = ramp && LINKS.find((l) => l.ramp === ramp);
  if (link) {
    if (rampAt(to.x, to.z) === ramp) return to;
    const [x, z] = link.ends[far.get(link.ledges[0]) < far.get(link.ledges[1]) ? 0 : 1];
    const [mx, mz] = link.ends[far.get(link.ledges[0]) < far.get(link.ledges[1]) ? 1 : 0];
    return { x: x + (x - mx) * 0.3, z: z + (z - mz) * 0.3 };
  }
  const here = ledgeAt(from.x, from.z);
  if (here === goal) return to;
  for (const { ends, ledges } of LINKS) for (const i of [0, 1]) {
    if (ledges[i] !== here || far.get(ledges[1 - i]) !== far.get(here) - 1) continue;
    const [[x, z], [tx, tz]] = [ends[i], ends[1 - i]];
    return hypot(from.x - x, from.z - z) < 0.7 ? { x: tx, z: tz } : { x, z };
  }
  return to;
}
/** Can one walk from one to the other without stairs? */
export const sameGround = (a, b) => ledgeAt(a.x, a.z) === ledgeAt(b.x, b.z);
