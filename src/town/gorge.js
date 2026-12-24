// The gorge, put together from Meshy's pieces: cliffs under every ledge, stairs between them, the plaza over the stream,
// cobbles and turf on the ground, fences where it goes down. Where they belong follows from levels.js.
import { edgesOf, floorAt, landAt, LEDGES, offGround, offStream, STAIRS, STREAM, WATER } from "./levels.js";
import { CRYSTAL, GATE, HOUSES, WALL } from "./plan.js";

const { hypot, atan2, sin, cos, PI, max } = Math;
const RIM = 0.25; // m the cliffs stand out from the edge one can walk to
const BRIDGES = [[2.2, -7.9], [2, 8]]; // where the stream goes in and out under the square

/** The same gorge every time. */
function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** piece -> [[x, y, z, turn, size or [x, y, z]]], y as it is. size: piece -> its measures { x, y, z }. */
export function planGorge(size) {
  const rnd = random(812);
  const out = {};
  const put = (piece, ...spot) => (out[piece] ??= []).push(spot);
  const square = LEDGES.find((l) => l.id === "square");

  // ---- Cliffs, and on them a fence or a low wall
  for (const ledge of LEDGES) {
    if (ledge.id !== "road") for (const { x, z, turn, y, drop } of edgesOf(ledge, 2.2)) {
      if (ledge === square && offStream(x, z) < 3) continue; // the bridges
      if (drop < -0.7) {
        // The slope rises behind it: a rock face that looks at whoever stands there
        const wide = (2.2 * 1.35) / size["cliff-tall"].x;
        put("cliff-tall", x - sin(turn) * 0.1, y - drop + 0.25, z - cos(turn) * 0.1, turn + PI, [wide, (0.8 - drop) / size["cliff-tall"].y, wide]);
      }
      if (drop < 0.35) continue;
      const piece = drop < 2 ? "cliff-low" : rnd() < 0.45 ? "cliff-long" : "cliff-tall";
      const wide = (2.2 * 1.3) / size[piece].x;
      put(piece, x + sin(turn) * RIM, y - 0.04 - rnd() * 0.05, z + cos(turn) * RIM, turn + (rnd() - 0.5) * 0.16, [wide, (drop + 0.7) / size[piece].y, wide]);
    }
    const fence = ledge === square ? "stone-wall" : "railing";
    const wide = size[fence].x * 0.98;
    if (ledge.id !== "road") for (const { x, z, turn, y, drop } of edgesOf(ledge, wide)) {
      if (drop < 0.9 || (ledge === square && offStream(x, z) < 3.6)) continue;
      if (STAIRS.some(({ from, to, wide: w }) => [from, to].some(([sx, sz]) => hypot(x - sx, z - sz) < w / 2 + wide * 0.62))) continue;
      put(fence, x - sin(turn) * 0.05, y, z - cos(turn) * 0.05, turn);
    }
  }

  // The head of the gorge, where the stream comes out of the rock
  for (let i = 0; i < 9; i++) {
    const a = ((i - 4) / 4) * 1.25;
    const [x, z] = [STREAM[0][0] + sin(a) * 11, STREAM[0][1] + 7 - cos(a) * 11];
    const [foot, top] = [Math.min(landAt(x, z), 1) - 3, 8 + rnd() * 3];
    put(i % 2 ? "cliff-long" : "cliff-tall", x, top, z, -a, [(5.6 / size[i % 2 ? "cliff-long" : "cliff-tall"].x), (top - foot) / size[i % 2 ? "cliff-long" : "cliff-tall"].y, 2.4]);
  }

  // ---- Stairs: Meshy's flight goes up towards -z
  for (const { from, to, wide } of STAIRS) {
    const [low, high] = [floorAt(from[0] - (to[0] - from[0]) * 0.02, from[1] - (to[1] - from[1]) * 0.02), floorAt(to[0] + (to[0] - from[0]) * 0.02, to[1] + (to[1] - from[1]) * 0.02)];
    const long = hypot(to[0] - from[0], to[1] - from[1]);
    put("stairs", (from[0] + to[0]) / 2, low, (from[1] + to[1]) / 2, atan2(from[0] - to[0], from[1] - to[1]), [(wide + 0.7) / size.stairs.x, (high - low) / size.stairs.y, long / size.stairs.z]);
  }

  // ---- The square over the stream
  put("plaza", CRYSTAL.x, square.y + 0.03, square.z, 0.4, (square.r * 2 - 0.3) / size.plaza.x);
  for (const [x, z] of BRIDGES) put("bridge", x, square.y + 0.55 - size.bridge.y * (7 / size.bridge.x), z, 0, 7 / size.bridge.x);

  // ---- Water
  for (let i = 1; i < STREAM.length; i++) {
    const [[ax, az], [bx, bz]] = [STREAM[i - 1], STREAM[i]];
    const long = hypot(bx - ax, bz - az);
    const n = Math.ceil(long / (size.stream.x * 0.94));
    for (let k = 0; k < n; k++) {
      const m = (k + 0.5) / n;
      put("stream", ax + (bx - ax) * m, WATER, az + (bz - az) * m, atan2(bx - ax, bz - az) - PI / 2, [long / n / size.stream.x + 0.06, 1, 6.4 / size.stream.z]);
    }
  }

  // ---- Ways: cobbles from the gate up to the square and to every door, trodden earth outside
  const paved = [];
  const free = (x, z, near) => paved.every(([a, b]) => hypot(a - x, b - z) > near) && offGround(x, z) < -0.3 && hypot(x - square.x, z - square.z) > square.r - 0.4;
  const pave = (piece, points, every) => {
    for (let i = 1; i < points.length; i++) {
      const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
      const long = hypot(bx - ax, bz - az);
      for (let d = every / 2; d < long; d += every) {
        const [x, z] = [ax + ((bx - ax) * d) / long, az + ((bz - az) * d) / long];
        if (!free(x, z, every * 0.8) || onStairs(x, z)) continue;
        paved.push([x, z]);
        put(piece, x, floorAt(x, z) + 0.03 + rnd() * 0.025, z, atan2(bx - ax, bz - az) + PI / 2 + (rnd() < 0.5 ? PI : 0) + (rnd() - 0.5) * 0.2, 1);
      }
    }
  };
  pave("cobbles", [[GATE.x, GATE.z + 2.5], [GATE.x, 14.5], STAIRS[0].from], size.cobbles.x * 0.8);
  for (const { at: [x, z], turn, half, door = 0 } of HOUSES) {
    const a = (turn * PI) / 180;
    const before = (side, ahead) => [x + cos(a) * side + sin(a) * ahead, z - sin(a) * side + cos(a) * ahead];
    const y = floorAt(x, z);
    const ends = STAIRS.flatMap(({ from, to }) => [from, to]).filter(([sx, sz]) => hypot(sx - x, sz - z) < 14 && Math.abs(floorAt(sx, sz) - y) < 0.4);
    for (const end of ends) pave("cobbles", [before(door, half[1] + 0.5), before(door, half[1] + 1.7), end], size.cobbles.x * 0.8);
  }
  pave("earth-path", [[GATE.x, 44], [GATE.x, GATE.z + 2.5]], size["earth-path"].x * 0.8);

  // ---- Turf on what is left of the ledges
  const under = (x, z, more) => HOUSES.some(({ at, half }) => hypot(at[0] - x, at[1] - z) < Math.min(...half) + more);
  for (const ledge of LEDGES) {
    if (ledge === square) continue;
    const step = size.turf.x * 0.72;
    const reach = 15;
    for (let x = ledge.x - reach; x < ledge.x + reach; x += step) for (let z = ledge.z - reach; z < ledge.z + reach; z += step) {
      const [px, pz] = [x + (rnd() - 0.5) * 0.7, z + (rnd() - 0.5) * 0.7];
      if (Math.abs(floorAt(px, pz) - ledge.y) > 0.05 || offGround(px, pz) > -0.5 || onStairs(px, pz) || under(px, pz, 0.6)) continue;
      if (!free(px, pz, size.turf.x * 0.62)) continue;
      put("turf", px, ledge.y + 0.02 + rnd() * 0.04, pz, rnd() * PI * 2, 0.85 + rnd() * 0.3);
    }
  }

  // ---- Boulders at the foot of the slopes and along the water
  for (let i = 0; i < 400; i++) {
    const [x, z] = [(rnd() - 0.5) * 62, -34 + rnd() * 66];
    const water = offStream(x, z);
    if (offGround(x, z) < 1.6 || water < 2.6 || (water > 5 && rnd() < 0.8)) continue;
    put("boulders", x, landAt(x, z) - 0.25, z, rnd() * PI * 2, 0.7 + rnd() * 0.9);
  }
  // ---- The palisade beside the gate
  for (const [[ax, az], [bx, bz]] of WALL) {
    const long = hypot(bx - ax, bz - az);
    const n = Math.round(long / 1.98);
    for (let k = 0; k < n; k++) {
      const m = (k + 0.5) / n;
      const [x, z] = [ax + (bx - ax) * m, az + (bz - az) * m];
      put("palisade", x, max(landAt(x, z), -0.4) - 0.05 - (k % 3) * 0.06, z, atan2(bx - ax, bz - az) + PI / 2, 1);
    }
  }
  return out;
}
/** Under a flight of stairs lies no other floor, and nothing grows on it. */
export function onStairs(x, z) {
  return STAIRS.some(({ from: [ax, az], to: [bx, bz], wide }) => {
    const long = hypot(bx - ax, bz - az);
    const along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long;
    const aside = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / long;
    return along > -0.7 && along < long + 0.7 && Math.abs(aside) < wide / 2 + 0.7;
  });
}
