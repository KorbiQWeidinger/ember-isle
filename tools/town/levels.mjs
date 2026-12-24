// Checks the ledges and stairs of the gorge: everything can be reached, and nowhere is a step too high to walk.
// usage: node tools/town/levels.mjs
import { floorAt, LEDGES, offGround } from "../../src/town/levels.js";

const STEP = 0.2;
const ROOM = 0.3; // m around her
const HIGHEST = 0.32; // m on one STEP, steeper is a cliff
const key = (i, j) => `${i},${j}`;
const free = (i, j) => offGround(i * STEP, j * STEP) < -ROOM;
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
for (const { id, x, z } of LEDGES) {
  const far = seen.get(key(Math.round(x / STEP), Math.round(z / STEP)));
  if (far === undefined) bad++;
  console.log(far === undefined ? "NOT REACHED" : `${far.toFixed(0).padStart(4)} m`, id);
}
if (cliffs.length) console.log(`${cliffs.length} steps too high, for example`, cliffs.slice(0, 8));
for (let z = -27; z <= 24; z += 1.5) console.log(Array.from({ length: 58 }, (_, i) => (offGround(-22 + i * 0.75, z) < 0 ? Math.round(floorAt(-22 + i * 0.75, z)) : "·")).join(""));
process.exit(bad ? 1 : 0);
