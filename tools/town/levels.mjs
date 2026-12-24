// Checks the ledges and stairs of the gorge: everything can be reached, and nowhere is a step too high to walk.
// The same for what stands there: people, lanterns and things on firm ground, every door with room before it.
// usage: node tools/town/levels.mjs
import { floorAt, LEDGES, offGround } from "../../src/town/levels.js";
import { BASE, CRYSTAL, HOOKS, HOUSES, OUTDOORS, PEOPLE } from "../../src/town/plan.js";

const STEP = 0.2;
const ROOM = 0.3; // m around her
const HIGHEST = 0.34; // m on one STEP, steeper is a cliff
const key = (i, j) => `${i},${j}`;
/** m to the nearest house, less than 0 in it. */
const offHouse = (x, z, but = null) => Math.min(...HOUSES.filter((h) => h.id !== but && h.door !== undefined).map(({ at, turn, half }) => {
  const a = (turn * Math.PI) / 180;
  const [dx, dz] = [x - at[0], z - at[1]];
  return Math.max(Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - half[0], Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - half[1]);
}));
const free = (i, j) => offGround(i * STEP, j * STEP) < -ROOM && offHouse(i * STEP, j * STEP) > ROOM;
const start = [Math.round(LEDGES[0].x / STEP), Math.round(LEDGES[0].z / STEP)];
const seen = new Map([[key(...start), 0]]);
const queue = [start];
const cliffs = [];
for (let n = 0; n < queue.length; n++) {
  const [i, j] = queue[n];
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const [a, b] = [i + di, j + dj];
    if (!free(a, b)) continue;
    const up = floorAt(a * STEP, b * STEP) - floorAt(i * STEP, j * STEP);
    if (Math.abs(up) > HIGHEST) {
      cliffs.push([(a * STEP).toFixed(1), (b * STEP).toFixed(1), up.toFixed(2)].join(" "));
      continue;
    }
    if (seen.has(key(a, b))) continue;
    seen.set(key(a, b), seen.get(key(i, j)) + STEP);
    queue.push([a, b]);
  }
}
let bad = cliffs.length;
/** How far it is to somewhere within 5 m. */
const near = (x, z) => [...seen].filter(([k]) => { const [i, j] = k.split(","); return Math.hypot(i * STEP - x, j * STEP - z) < 5; }).map(([, far]) => far).sort((a, b) => a - b)[0];
for (const { id, x, z } of LEDGES) {
  const far = near(x, z);
  if (far === undefined) bad++;
  console.log(far === undefined ? "NOT REACHED" : `${far.toFixed(0).padStart(4)} m`, id);
}
if (cliffs.length) console.log(`${cliffs.length} steps too high, for example`, cliffs.slice(0, 8));
const wrong = (...text) => (bad++, console.log("WRONG", ...text));
const things = [["crystal", CRYSTAL.x, CRYSTAL.z, 1], ["base", BASE.x, BASE.z, 1.4], ...HOOKS.map(({ x, z }, i) => [`hook ${i}`, x, z, 0.3]), ...OUTDOORS.map(([piece, x, z]) => [piece, x, z, 0.5]), ...PEOPLE.filter((p) => !p.house).map(({ id, x, z }) => [id, x, z, 0.3])];
for (const [name, x, z, r] of things) {
  if (offGround(x, z) > -r) wrong(name, "stands over the edge", offGround(x, z).toFixed(2));
  if (offHouse(x, z) < r - 0.2) wrong(name, "stands in a house", offHouse(x, z).toFixed(2));
}
for (const { id, at, turn, half, door } of HOUSES) {
  const a = (turn * Math.PI) / 180;
  const point = (side, ahead) => [at[0] + Math.cos(a) * side + Math.sin(a) * ahead, at[1] - Math.sin(a) * side + Math.cos(a) * ahead];
  const y = floorAt(...at);
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) if (offGround(...point(u * half[0], v * half[1])) > 1) wrong(id, "hangs over the edge at", u, v, offGround(...point(u * half[0], v * half[1])).toFixed(2));
  const out = point(door ?? 0, half[1] + 2.2);
  if (offGround(...out) > -0.3 || Math.abs(floorAt(...out) - y) > 0.1) wrong(id, "has no room before the door", offGround(...out).toFixed(2), (floorAt(...out) - y).toFixed(2));
  if (offHouse(...out) < 0.5 || seen.get(key(...out.map((v) => Math.round(v / STEP)))) === undefined) wrong(id, "cannot be reached");
  for (const [name, x, z, r] of things) if (Math.hypot(x - out[0], z - out[1]) < r + 0.7 && !name.startsWith("kol")) wrong(name, "stands before the door of", id);
}
for (let z = -27; z <= 24; z += 1.5) console.log(Array.from({ length: 58 }, (_, i) => (offGround(-22 + i * 0.75, z) < 0 ? offHouse(-22 + i * 0.75, z) < 0 ? "#" : Math.round(floorAt(-22 + i * 0.75, z)) : "·")).join(""));
process.exit(bad ? 1 : 0);
