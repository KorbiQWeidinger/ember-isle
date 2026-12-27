// The gorge, put together from Meshy's pieces: cliffs under every ledge, stairs between them, the plaza over the stream,
// cobbles and turf on the ground, fences where it goes down. Where they belong follows from levels.js.
import { edgesOf, floorAt, landAt, LEDGES, offGround, offStream, STAIRS, STREAM, WATER } from "./levels.js";
import { CRYSTAL, GATE, HOUSES, RIDGE, WALL } from "./plan.js";

const { hypot, atan2, sin, cos, PI, max } = Math;
const RIM = 0.25; // m the cliffs stand out from the edge one can walk to
const WATERS = 1.3; // how much larger each piece of water is than its place
const BRIDGES = [[2.2, -7.9], [2, 8]]; // where the stream goes in and out under the square

/** Rock that stands out of the slopes around the town: { x, z, turn: where it faces, wide, high, piece }. */
export function planCrags() {
  const rnd = random(377);
  const crags = [];
  for (let tries = 0; crags.length < 74 && tries < 9000; tries++) {
    const [x, z] = [(rnd() - 0.5) * 92, -50 + rnd() * 92];
    const off = offGround(x, z);
    if (off < 5 || off > 27 || offStream(x, z) < 6 || (off > 13 && rnd() < 0.5)) continue;
    if (z > 18 && Math.abs(x - GATE.x) < 8) continue; // the road
    const e = 1.2;
    const [gx, gz] = [landAt(x + e, z) - landAt(x - e, z), landAt(x, z + e) - landAt(x, z - e)];
    if (hypot(gx, gz) < 0.25) continue; // where it slopes
    const wide = 4.4 + rnd() * 3 + off * 0.07;
    if (crags.some((c) => hypot(c.x - x, c.z - z) < (c.wide + wide) * 0.42)) continue;
    crags.push({ x, z, turn: atan2(-gx, -gz), wide, high: 1.5 + rnd() * 1.6 + off * 0.06, piece: rnd() < 0.55 ? "cliff-tall" : "cliff-long" });
  }
  return crags;
}

/** Is a place in the rock, or less than `near` m from it? */
export function inCrag(crag, x, z, near = 0) {
  const [dx, dz] = [x - crag.x, z - crag.z];
  const ahead = dx * sin(crag.turn) + dz * cos(crag.turn);
  return Math.abs(dx * cos(crag.turn) - dz * sin(crag.turn)) < crag.wide / 2 + near && ahead > -1.6 - near && ahead < 0.8 + near;
}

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
  /** A rock face as high as it has to be: several rows, the lower ones further out. */
  const stack = (piece, x, top, z, turn, wide, high) => {
    const { x: broad, y: tall } = size[piece];
    const rows = Math.max(1, Math.round(high / (tall * wide * 1.35)));
    for (let i = 0; i < rows; i++) {
      const out = i * 0.32;
      const aside = i % 2 ? broad * wide * 0.4 : 0;
      put(piece, x + sin(turn) * out + cos(turn) * aside, top - (high / rows) * i, z + cos(turn) * out - sin(turn) * aside, turn + (i ? (rnd() - 0.5) * 0.3 : 0), [wide, (high / rows / tall) * 1.08, wide]);
    }
  };
  const square = LEDGES.find((l) => l.id === "square");

  // ---- Cliffs, and on them a fence or a low wall
  for (const ledge of LEDGES) {
    for (const { x, z, turn, y, drop } of edgesOf(ledge, 2.2, 0.05)) {
      if (ledge.id === "road" && drop < 1.2 && drop > -1.2) continue; // a meadow, only where it is steep
      if (ledge === square && offStream(x, z) < 3) continue; // the bridges
      if (drop < -0.7) {
        // The slope rises behind it: a rock face that looks at whoever stands there
        const wide = (2.2 * 1.35) / size["cliff-tall"].x;
        stack("cliff-tall", x - sin(turn) * 0.1, y - drop + 0.25, z - cos(turn) * 0.1, turn + PI, wide, 0.8 - drop);
      }
      if (drop < 0.35) continue;
      const piece = drop < 2 ? "cliff-low" : rnd() < 0.45 ? "cliff-long" : "cliff-tall";
      const wide = (2.2 * 1.3) / size[piece].x;
      if (drop > 1.6 && rnd() < 0.3) put("ivy", x + sin(turn) * (RIM + 0.35), y - 1.55, z + cos(turn) * (RIM + 0.35), turn, 0.9 + rnd() * 0.3);
      stack(piece, x + sin(turn) * RIM, y - 0.04 - rnd() * 0.05, z + cos(turn) * RIM, turn + (rnd() - 0.5) * 0.16, wide, drop + 0.7);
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
    const piece = i % 2 ? "cliff-long" : "cliff-tall";
    stack(piece, x, top, z, -a, 5.6 / size[piece].x, top - foot);
  }

  // ---- The slopes: steps of rock, not bare hills
  for (const { x, z, turn, wide, high, piece } of planCrags()) {
    const parts = Math.round(wide / 2.6);
    for (let i = 0; i < parts; i++) {
      const aside = ((i + 0.5) / parts - 0.5) * wide;
      const [px, pz] = [x + cos(turn) * aside - sin(turn) * Math.abs(aside) * 0.25, z - sin(turn) * aside - cos(turn) * Math.abs(aside) * 0.25];
      const back = landAt(px - sin(turn) * 1.2, pz - cos(turn) * 1.2);
      const size1 = (wide / parts / size[piece].x) * 1.35;
      const tall = high * (1 - 0.3 * Math.abs(aside / wide)) * (0.85 + rnd() * 0.3);
      put(piece, px, back + tall * 0.45, pz, turn + (rnd() - 0.5) * 0.5, [size1, (tall * 1.5) / size[piece].y, size1]);
    }
    for (let i = 0; i < 2; i++) {
      const aside = (rnd() - 0.5) * wide;
      const [px, pz] = [x + cos(turn) * aside + sin(turn) * 1.5, z - sin(turn) * aside + cos(turn) * 1.5];
      put("boulders", px, landAt(px, pz) - 0.3, pz, rnd() * PI * 2, 0.6 + rnd() * 0.7);
    }
  }

  // The ridge above the town, highest where Sabri stands
  for (let i = -8; i <= 8; i++) {
    const [x, z] = [RIDGE.x + i * 3.6, RIDGE.z + 0.5 - Math.abs(i) * 0.35 + (i ? rnd() - 0.5 : 0)];
    const top = RIDGE.y - 0.35 - (i ? 0.3 + Math.abs(i) * 0.45 + rnd() * 1.2 : 0);
    stack("cliff-long", x, top, z, (rnd() - 0.5) * 0.3, 5 / size["cliff-long"].x, Math.max(2, top - landAt(x, z + 3) + 1));
  }

  // ---- Stairs: Meshy's flight goes up towards -z
  for (const { from, to, wide } of STAIRS) {
    const [low, high] = [floorAt(from[0] - (to[0] - from[0]) * 0.02, from[1] - (to[1] - from[1]) * 0.02), floorAt(to[0] + (to[0] - from[0]) * 0.02, to[1] + (to[1] - from[1]) * 0.02)];
    const long = hypot(to[0] - from[0], to[1] - from[1]);
    put("stairs", (from[0] + to[0]) / 2, low, (from[1] + to[1]) / 2, atan2(from[0] - to[0], from[1] - to[1]), [(wide + 0.7) / size.stairs.x, (high - low) / size.stairs.y, long / size.stairs.z]);
    // Rock on both sides of its upper end, where the row of cliffs leaves room for it
    const [ux, uz] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    for (const side of [-1, 1]) {
      const aside = side * (wide / 2 + 1.15);
      const at = (ahead) => [to[0] + uz * aside + ux * ahead, to[1] - ux * aside + uz * ahead];
      const edge = [-1.2, -0.8, -0.4, 0, 0.4, 0.8].find((k) => Math.abs(floorAt(...at(k)) - high) < 0.2);
      if (edge === undefined || high - landAt(...at(edge - 1.8)) < 0.6) continue;
      const [x, z] = at(edge - RIM);
      stack("cliff-tall", x, high - 0.06, z, atan2(-ux, -uz), 2 / size["cliff-tall"].x, high - landAt(...at(edge - 1.8)) + 0.7);
    }
  }

  // ---- The square over the stream
  put("plaza", CRYSTAL.x, square.y + 0.03, square.z, 0.4, (square.r * 2 - 0.3) / size.plaza.x);
  // Once more under it and turned, so that stones lie in its gaps and not a pit
  put("plaza", CRYSTAL.x, square.y - 0.015, square.z, 0.4 + 2.2, (square.r * 2 - 0.9) / size.plaza.x);
  for (const [x, z] of BRIDGES) put("bridge", x, WATER - 0.6, z, z < 0 ? PI : 0, [1, (square.y + 0.9 - WATER + 0.6) / size.bridge.y, 1]);
  for (const side of [-1, 1]) put("banner", BRIDGES[1][0] + side * 2.7, square.y - 1.05, BRIDGES[1][1] + size.bridge.z / 2 + 0.05, 0, 1.15);

  // ---- Water: every piece dips under its neighbours at its edges, see flow() in place.js
  for (let i = 1; i < STREAM.length; i++) {
    const [[ax, az], [bx, bz]] = [STREAM[i - 1], STREAM[i]];
    const long = hypot(bx - ax, bz - az);
    const n = Math.ceil(long / (size.stream.x * 0.94));
    for (let k = 0; k < n; k++) {
      const m = (k + 0.5) / n;
      const [ux, uz] = [(bx - ax) / long, (bz - az) / long];
      for (const row of [-1.5, -0.5, 0.5, 1.5]) { // side by side, each a little further, so that the waves don't stand in line
        const along = long * m + ((row + 1.5) % 3) * 0.9 - 0.9;
        const aside = row * size.stream.z * 0.95;
        put("stream", ax + ux * along - uz * aside, WATER - Math.abs(row) * 0.03, az + uz * along + ux * aside, atan2(ux, uz) - PI / 2, [(long / n / size.stream.x) * WATERS, 1, WATERS]);
      }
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
  // A landing at both ends of every flight
  for (const { from, to, wide } of STAIRS) {
    const long = hypot(to[0] - from[0], to[1] - from[1]);
    const [ux, uz] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    for (const [end, way] of [[from, -1], [to, 1]]) {
      const [x, z] = [end[0] + ux * way * 0.75, end[1] + uz * way * 0.75];
      paved.push([x, z]);
      put("cobbles", x, floorAt(x + ux * way, z + uz * way) + 0.012, z, atan2(ux, uz), [(wide + 0.5) / size.cobbles.x, 1, 1]);
    }
  }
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
