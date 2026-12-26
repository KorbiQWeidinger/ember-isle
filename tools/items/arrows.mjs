// Tries the arrows without a picture: do they meet what they should, at any frame rate? usage: node tools/items/arrows.mjs
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene, TransformNode, Vector3 } from "../../src/core/babylon.js";
import { createArrows, meets } from "../../src/items/arrows.js";

let failed = 0;
const is = (name, ok) => (console.log(ok ? "ok  " : "FAIL", name), (failed += !ok));
const V = (x, y, z) => new Vector3(x, y, z);
const nothing = () => {};
const scene = new Scene(new NullEngine());

function world({ wall = () => 1, bowls = [] } = {}) {
  const heard = [];
  const arrows = createArrows({
    light: { shade: nothing }, model: { root: new TransformNode("arrow", scene) }, place: { bowls, clearView: wall },
    fx: { scorch: nothing, burst: nothing, flash: nothing, particles: { emit: nothing } }, sound: { play: (name) => heard.push(name) },
  });
  return { arrows, heard };
}
/** A dragon that circles: speed in m/s, r and high of his circle in m. */
function dragon({ speed = 12, r = 16, high = 9 } = {}) {
  const shots = [];
  let a = 0;
  const foe = {
    alive: true, shots,
    move: (dt) => (a += (speed / r) * dt),
    targets: () => [["head", 1.6, 0.5], ["chest", 0, 0.9], ["wingL", -0.6, 0.8]].map(([name, ahead, size]) => ({ name, x: Math.sin(a + ahead / r) * r, y: high, z: Math.cos(a + ahead / r) * r, r: size })),
    shot: (target, strong) => (shots.push([target.name, strong]), true),
  };
  return foe;
}
function fly(arrows, foe, fps, seconds) {
  for (let t = 0; t < seconds; t += 1 / fps) {
    foe.move?.(1 / fps);
    arrows.update(1 / fps, foe);
  }
}

is("a ball in the middle of the way is met", Math.abs(meets(V(0, 0, 0), V(10, 0, 0), { x: 5, y: 0, z: 0, r: 1 }) - 0.4) < 1e-9);
is("a ball beside the way is not", meets(V(0, 0, 0), V(10, 0, 0), { x: 5, y: 1.1, z: 0, r: 1 }) === null);
is("a ball behind is not", meets(V(0, 0, 0), V(10, 0, 0), { x: -3, y: 0, z: 0, r: 1 }) === null);
is("a pillar is met from the side", meets(V(0, 1, 0), V(10, 1, 0), { x: 5, y: 0, z: 0, r: 1, high: 3 }) !== null);
is("and flown over", meets(V(0, 3.5, 0), V(10, 3.2, 0), { x: 5, y: 0, z: 0, r: 1, high: 3 }) === null);
is("and met from above", meets(V(5, 6, 0), V(5, 1, 0), { x: 5, y: 0, z: 0, r: 1, high: 3 }) !== null);

for (const fps of [20, 60, 120]) {
  let hits = 0;
  for (let n = 0; n < 40; n++) {
    const { arrows } = world();
    const foe = dragon({ speed: 6 + (n % 5) * 2.5 });
    fly(arrows, foe, fps, 0.6 + n * 0.11);
    const from = V(0, 1.1, 0);
    const { x, y, z } = foe.targets()[1];
    const dir = V(x, y, z).subtract(from).normalize();
    arrows.shoot(from, dir, { after: arrows.aim(from, dir, foe) });
    fly(arrows, foe, fps, 2);
    hits += foe.shots.length === 1;
  }
  is(`${fps} frames: a dragon at 6 to 16 m/s is hit when she aims at him (${hits} of 40)`, hits >= 38);
}
{
  const { arrows } = world();
  const foe = dragon({ speed: 12 });
  fly(arrows, foe, 60, 1);
  const from = V(0, 1.1, 0);
  const { x, z } = foe.targets()[1];
  const dir = V(-x, 1, -z).normalize();
  const before = dir.clone();
  is("whoever aims the other way gets no help", arrows.aim(from, dir, foe) === null && dir.equals(before));
  arrows.shoot(from, before);
  fly(arrows, foe, 60, 2);
  is("and misses", foe.shots.length === 0);
  is("a quick shot turns to him from anywhere", arrows.aim(from, dir, foe, Infinity) !== null);
  const now = foe.targets()[1];
  const steep = V(now.x, -30, now.z).normalize();
  is("a camera that looks down steeply does not spoil her aim", arrows.aim(from, steep, foe, 1.2) !== null && steep.y > 0);
}
{
  const { arrows } = world({ bowls: [{ x: 0, z: 3, fire: 1 }] });
  const foe = dragon({ speed: 0 });
  const dir = V(0, 0.02, 1).normalize();
  const arrow = arrows.shoot(V(0, 1.2, 0), dir);
  fly(arrows, foe, 60, 0.3);
  is("a burning bowl lights an arrow", arrow.lit);
  const cold = world({ bowls: [{ x: 0, z: 3, fire: 0 }] });
  const second = cold.arrows.shoot(V(0, 1.2, 0), dir);
  fly(cold.arrows, foe, 60, 0.3);
  is("a cold one does not", !second.lit);
}
{
  const hurt = [];
  const golem = { alive: true, pos: V(0, 0, 6), high: 3, solid: () => [{ x: 0, z: 6, r: 0.8 }], hurt: (damage, at) => (hurt.push([damage, at.clone()]), true) };
  const { arrows } = world();
  arrows.shoot(V(0, 1.2, 0), V(0, 0, 1), { strength: 2 });
  fly(arrows, golem, 30, 1);
  is("the golem is hit once, on his front, with the strength of the bow", hurt.length === 1 && hurt[0][0] === 2 && Math.abs(hurt[0][1].z - 5.2) < 0.01);
  is("and the arrow is gone", arrows.count === 0);
}
{
  const { arrows } = world();
  const arrow = arrows.shoot(V(0, 1.2, 0), V(0, -0.3, 1));
  fly(arrows, { alive: false }, 60, 1);
  is("an arrow sticks in the floor", arrow.stuck > 0 && arrow.pos.y > -0.1 && arrow.pos.y < 0.4);
  fly(arrows, { alive: false }, 60, 6);
  is("and goes after a while", arrows.count === 0);
  const wall = world({ wall: (a, b) => (b.z > 4 ? 0.5 : 1) });
  const stopped = wall.arrows.shoot(V(0, 1.2, 0), V(0, 0, 1));
  fly(wall.arrows, dragon(), 60, 0.5);
  is("a wall stops an arrow", stopped.stuck > 0 && stopped.pos.z < 4);
}
process.exit(failed ? 1 : 0);
