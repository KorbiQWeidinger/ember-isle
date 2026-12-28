// Somebody in a sequence: a body that walks, and on top of that takes hold of things, looks at somebody, bends and nods.
import { createActor } from "../boss/actor.js";
import { Vector3 } from "../core/babylon.js";
import { createHold, createLook, createSteps } from "../core/reach.js";
import { find, turnRound } from "../core/space.js";

const side = new Vector3();
const DOWN = Vector3.Down();

/** actor: from actor.js. wide: m from its middle to a foot. thick: m from the bones of a hand to its palm. */
export function figureOf(actor, { wide = 0.12, thick } = {}) {
  const { root, model } = actor;
  const joint = (name) => find(model, name);
  const [spine, neck] = [[/Spine$/, /Spine1$/].map(joint), joint(/Neck$/)];
  const turned = (joints, axis, angle) => {
    for (const one of joints) turnRound(one, axis, angle / joints.length);
  };
  const [face, right, spot] = [new Vector3(), new Vector3(), new Vector3()];
  const hold = createHold(model, { thick });
  const across = (roll = false) => (roll ? side.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)) : side.set(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y)));
  return {
    actor, root, back: joint(/Spine1$/), was: new Vector3(), hold, step: createSteps(root, { wide }), look: createLook(model), head: joint(/Head$/),
    /** rad forward, in the back. */
    bend: (angle) => turned(spine, across(), angle),
    /** rad to its left, in the back. */
    lean: (angle) => turned(spine, across(true), -angle),
    /** rad down with the head. */
    nod: (angle) => turned([neck], across(), angle),
    /** rad to its left with the head. */
    shake: (angle) => turned([neck], Vector3.UpReadOnly, angle),
    /** Both hands at work on something before them, one after the other. time: s. k: how firmly they are there, 0 to 1. */
    works(time, { x = 0.2, y, z = 0.45, pace = 1.7, wide = 0.12, curl = 0.7, lift: up = 0.09, k = 1 }) {
      face.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
      right.set(-face.z, 0, face.x);
      for (const [hand, s] of [["Left", -1], ["Right", 1]]) {
        const t = time * pace + (s > 0 ? 1.7 : 0);
        const lift = Math.max(0, Math.sin(t));
        spot.copyFrom(root.position).addInPlace(right.scale(s * x + wide * Math.sin(t * 0.61))).addInPlace(face.scale(z + 0.07 * Math.cos(t))).y += y + up * lift;
        hold(hand, spot, { palm: DOWN, along: face, k, curl: curl * (1 - 0.6 * lift) });
      }
    },
  };
}

/** One more body in the world: { root, meshes, moves } as from put() or copy() in stage.js. */
export function createFigure(light, { root, meshes, moves }, { paces, ...how } = {}) {
  root.rotationQuaternion = null;
  for (const move of moves) if (move.name === "stand" && !moves.some(({ name }) => name === "idle")) move.name = "idle";
  light.shade(meshes);
  for (const mesh of meshes) mesh.alwaysSelectAsActiveMesh = true; // its box does not follow the moves
  return figureOf(createActor(root, moves, { paces }), how);
}
