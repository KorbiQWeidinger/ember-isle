import { scarf } from "./fox/scarf.js";
import { Scene, Group } from "three";
import assert from "node:assert/strict";
const scene = new Scene();
const rib = new Group();
const update = scarf(scene, rib);
const ends = scene.children[0].children.slice(-2);
const ranges = ends.map(() => [Infinity, -Infinity]);
for (let i = 0; i < 360; i++) {
  rib.rotation.x = 0.014 * Math.sin(i * 0.09);
  update(i / 30);
  ends.forEach((mesh, j) => {
    const { position: p } = mesh.geometry.attributes;
    for (const x of p.array) assert(Number.isFinite(x));
    const tip = p.getZ(p.count - 9);
    assert(p.getY(p.count - 9) > 0.12 && p.getY(p.count - 9) < 1.07);
    assert(Math.abs(p.getY(8) - 1.075) < 0.02);
    ranges[j][0] = Math.min(ranges[j][0], tip);
    ranges[j][1] = Math.max(ranges[j][1], tip);
  });
}
for (const [low, high] of ranges) assert(high - low > 0.05);
console.log("Scarf tip travel", ranges);
