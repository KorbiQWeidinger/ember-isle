// The gate of the town and the bell tower beside it, from Korbi's sheet: a frame, two leaves, the bar that locks them, the tower, its bell and the rope.
import { Matrix, Quaternion, Vector3 } from "../core/babylon.js";
import { rad } from "../core/numbers.js";
import { holder, matrixOf, sibling } from "../core/space.js";
import { VIEW, WALL } from "../core/walk.js";
import { GATE, TOWER } from "./plan.js";

const CROOKED = rad(16.5); // so far Meshy's frame is turned in its file: it is set straight, or one of its posts stands away from the leaves
const FRAME = [0.97, 1, 0.55]; // it is given less depth, so that one walks through a gate and not through a tunnel
const LEAF = [1, 1, 0.5]; // and so are the leaves, which hang between its posts
const OUT = 0.5; // m they hang before its middle, and open to the road
const HINGE = 2.06; // m from the middle
const WIDE = 1.75; // rad they open
const BAR = [0.96, 0.5, 0.42];
/** Where the bar is: across the leaves, or on the ground beside the gate while that is open. x, y, z from the gate; turn: rad. */
export const BARRED = { x: 0, y: 1.8, z: 0.2, turn: 0 };
export const LAID = { x: 1.42, y: 0.2, z: -2.75, turn: Math.PI / 2 }; // along the road, on its left

/** kit: with the pieces of bell-gate.glb. */
export function createGate(scene, sky, kit, solids) {
  const one = (piece) => {
    const mesh = sibling(kit[piece][0]);
    sky.shade([mesh]);
    return mesh;
  };
  for (const mesh of kit["gate-frame"]) mesh.bakeTransformIntoVertices(Matrix.RotationY(-CROOKED));
  const frame = one("gate-frame");
  frame.position.set(GATE.x, 0, GATE.z);
  frame.rotation.y = Math.PI;
  frame.scaling.set(...FRAME);
  solids.model(kit["gate-frame"][0], [matrixOf(GATE.x, 0, GATE.z, Math.PI, FRAME)], WALL | VIEW);
  // Their fronts with the holds for the bar look into the town
  const leaves = [["left", 1], ["right", -1]].map(([name, side]) => {
    const leaf = one(`gate-door-${name}`);
    leaf.position.set(GATE.x + side * HINGE, 0.03, GATE.z + OUT);
    leaf.scaling.set(...LEAF);
    return { leaf, side };
  });
  const shut = solids.walls([{ x: GATE.x, z: GATE.z + OUT, hx: HINGE, hz: 0.2 }], WALL | VIEW);
  const bar = one("gate-bar");
  bar.scaling.set(...BAR);

  const tower = one("bell-tower");
  tower.position.set(TOWER.x, TOWER.y, TOWER.z);
  tower.rotation.y = rad(TOWER.turn);
  solids.model(kit["bell-tower"][0], [matrixOf(TOWER.x, TOWER.y, TOWER.z, rad(TOWER.turn))], WALL | VIEW);
  const [bell, rope] = [one("bell"), one("rope")];
  const chamber = holder("bell chamber", scene, bell, rope);
  chamber.position.copyFrom(tower.position);
  chamber.rotation.y = tower.rotation.y;
  bell.position.set(...TOWER.bell);
  rope.scaling.setAll(0.95);
  rope.rotationQuaternion = Quaternion.RotationAxis(new Vector3(0, 0, 1), -Math.PI / 2); // its knot below

  const gate = {
    frame, leaves, tower, bell, rope,
    bar: { ...LAID },
    swing: 0, // rad the bell hangs aside
    pull: 0, // m the rope has been drawn down
    /** A place in the bell chamber, in the world. */
    aloft: (x, y, z, into = new Vector3()) => Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, chamber.computeWorldMatrix(true), into),
    /** open: 0 to 1. */
    update(open) {
      for (const { leaf, side } of leaves) leaf.rotation.y = Math.PI + side * open * WIDE;
      shut.there = open < 0.5;
      const { x, y, z, turn } = gate.bar;
      bar.position.set(GATE.x + x, y, GATE.z + z);
      bar.rotation.set(0, turn, 0);
      bell.rotation.x = gate.swing;
      const [rx, ry, rz] = TOWER.rope;
      rope.position.set(rx, ry - gate.pull, rz);
    },
  };
  gate.update(1);
  return gate;
}
